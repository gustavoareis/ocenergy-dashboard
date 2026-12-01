import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { FEED_CONFIG } from '../config/feed.config';
import { generateHistory, HourlyProfile, profileFromCceeCsv } from './demo-generator';
import { FeedState, Interval } from '../domain/models';
import { startOfMonth } from '../domain/tariff';

const HOUR_MS = 3_600_000;

/**
 * Dados consolidados da CCEE. A CCEE publica a medição com atraso, por isso
 * este feed é a "verdade" do faturamento, mas não cobre a hora corrente:
 * esse trecho é preenchido pelo Modbus.
 */
@Injectable({ providedIn: 'root' })
export class CceeService {
  private http = inject(HttpClient);
  private cfg = inject(FEED_CONFIG);

  readonly intervals = signal<Interval[]>([]);
  readonly state = signal<FeedState>('connecting');
  /** Fim do último intervalo consolidado. */
  readonly consolidatedUntil = signal<number>(0);
  readonly lastSync = signal<number>(0);
  readonly profile = signal<HourlyProfile | undefined>(undefined);

  private timer?: ReturnType<typeof setInterval>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  async start(meterId: string): Promise<void> {
    clearInterval(this.timer);
    this.state.set('connecting');
    try {
      if (this.cfg.cceeApiUrl) await this.pollApi(meterId, true);
      else await this.bootDemo();
      this.state.set('live');
    } catch {
      this.state.set('offline');
    }
    this.timer = setInterval(() => {
      (this.cfg.cceeApiUrl ? this.pollApi(meterId, false) : this.extendDemo()).then(
        () => this.state.set('live'),
        () => this.state.set('stale'),
      );
    }, this.cfg.cceePollMs);
  }

  private historyStart(now: number): number {
    const d = new Date(startOfMonth(now));
    d.setMonth(d.getMonth() - 12);
    return d.getTime();
  }

  /** CCEE consolida até a última hora cheia anterior. */
  private cutoff(now: number): number {
    return Math.floor(now / HOUR_MS) * HOUR_MS - HOUR_MS;
  }

  private async bootDemo() {
    const csv = await firstValueFrom(
      this.http.get('data/ccee_metering_demo.csv', { responseType: 'text' }),
    );
    const profile = profileFromCceeCsv(csv);
    this.profile.set(profile);
    const now = Date.now();
    const until = this.cutoff(now);
    this.intervals.set(generateHistory(this.historyStart(now), until, profile));
    this.consolidatedUntil.set(until);
    this.lastSync.set(now);
  }

  private async extendDemo() {
    const now = Date.now();
    const until = this.cutoff(now);
    const from = this.consolidatedUntil();
    if (until > from) {
      // regenera a janela inteira para manter a semente estável e corta o novo trecho
      const fresh = generateHistory(this.historyStart(now), until, this.profile()).filter(
        (i) => i.t >= from,
      );
      this.intervals.update((xs) => [...xs, ...fresh]);
      this.consolidatedUntil.set(until);
    }
    this.lastSync.set(now);
  }

  private async pollApi(meterId: string, full: boolean) {
    const now = Date.now();
    const from = full ? this.historyStart(now) : this.consolidatedUntil();
    const data = await firstValueFrom(
      this.http.get<Interval[]>(this.cfg.cceeApiUrl, { params: { meter: meterId, from, to: now } }),
    );
    const sorted = [...data].sort((a, b) => a.t - b.t);
    this.intervals.update((xs) => (full ? sorted : [...xs, ...sorted.filter((i) => i.t >= from)]));
    const last = sorted.at(-1);
    if (last) this.consolidatedUntil.set(last.t + 15 * 60_000);
    this.lastSync.set(now);
  }
}
