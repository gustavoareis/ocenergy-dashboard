import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { FEED_CONFIG } from '../config/feed.config';
import {
  expectedKw,
  generateHistory,
  HourlyProfile,
  readingsFromModbusCsv,
  rng,
} from './demo-generator';
import { FeedState, Interval, ModbusReading } from '../domain/models';
import { floorInterval, INTERVAL_MS, isPonta, startOfDay } from '../domain/tariff';

const SPARK_WINDOW_MS = 10 * 60_000;

/**
 * Leituras instantâneas do multimedidor via gateway Modbus.
 * Integra a potência em janelas de 15 min, igual ao medidor de faturamento,
 * para projetar a demanda do intervalo corrente antes de ele fechar.
 */
@Injectable({ providedIn: 'root' })
export class ModbusService {
  private http = inject(HttpClient);
  private cfg = inject(FEED_CONFIG);

  readonly reading = signal<ModbusReading | undefined>(undefined);
  readonly recent = signal<ModbusReading[]>([]);
  private _state = signal<FeedState>('connecting');
  readonly state = this._state.asReadonly();
  /** Mudanças de comunicação com o gateway, para a lista de eventos. */
  readonly commLog = signal<{ t: number; state: FeedState }[]>([]);
  /** Intervalos de 15 min fechados a partir das leituras locais. */
  readonly closed = signal<Interval[]>([]);

  readonly windowStart = signal(floorInterval(Date.now()));
  private windowKwh = signal(0);
  /** Energia já medida no intervalo corrente (kWh). */
  readonly windowEnergy = this.windowKwh.asReadonly();
  private windowKvarh = signal(0);
  /** Primeira leitura da janela: a janela pode ter começado antes de conectarmos. */
  private windowFirstT = signal(0);
  private lastT = 0;

  /** Demanda que o intervalo corrente vai fechar, mantida a potência atual (kW). */
  readonly projectedDemand = computed(() => {
    const r = this.reading();
    if (!r) return 0;
    const end = this.windowStart() + INTERVAL_MS;
    const remainingH = Math.max(0, end - r.t) / 3_600_000;
    const covered = r.t - this.windowFirstT();
    // extrapola o trecho da janela anterior à conexão com a média observada
    const soFar = covered > 0 ? this.windowKwh() * ((r.t - this.windowStart()) / covered) : 0;
    return (soFar + (r.ptot / 1000) * remainingH) * 4;
  });

  /** Fração decorrida da janela de 15 min (0–1). */
  readonly windowProgress = computed(() => {
    const r = this.reading();
    return r ? Math.min(1, (r.t - this.windowStart()) / INTERVAL_MS) : 0;
  });

  private timer?: ReturnType<typeof setInterval>;
  private ws?: WebSocket;
  private watchdog?: ReturnType<typeof setInterval>;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private setState(st: FeedState) {
    const prev = this._state();
    if (prev === st) return;
    this._state.set(st);
    // registra quedas e a volta da comunicação, não a conexão inicial
    if (st !== 'connecting' && !(prev === 'connecting' && st === 'live')) {
      this.commLog.update((xs) => [...xs.slice(-50), { t: Date.now(), state: st }]);
    }
  }

  stop() {
    clearInterval(this.timer);
    clearInterval(this.watchdog);
    this.ws?.close();
  }

  async start(serial: string, profile?: HourlyProfile): Promise<void> {
    this.stop();
    // novo medidor: descarta a janela e o histórico do anterior
    this.lastT = 0;
    this.recent.set([]);
    this.closed.set([]);
    this.setState('connecting');
    this.watchdog = setInterval(() => {
      const r = this.reading();
      if (r && Date.now() - r.t > this.cfg.staleAfterMs && this._state() === 'live')
        this.setState('stale');
    }, 2_000);
    if (this.cfg.modbusWsUrl) this.connect(serial);
    else await this.simulate(serial, profile);
  }

  private connect(serial: string) {
    const ws = new WebSocket(`${this.cfg.modbusWsUrl}?serial=${encodeURIComponent(serial)}`);
    this.ws = ws;
    ws.onmessage = (ev) => this.ingest(JSON.parse(ev.data) as ModbusReading);
    ws.onclose = () => {
      this.setState('offline');
      setTimeout(() => this.ws === ws && this.connect(serial), 5_000);
    };
  }

  private async simulate(serial: string, profile?: HourlyProfile) {
    const csv = await firstValueFrom(
      this.http.get('data/modbus_metering_OC0001.csv', { responseType: 'text' }),
    );
    const seed = readingsFromModbusCsv(csv);
    const ref = seed.at(-1)!;
    // memória de massa do medidor: intervalos de hoje antes da conexão
    const now = Date.now();
    this.closed.set(generateHistory(startOfDay(now), floorInterval(now), profile));
    const r = rng(Date.now() & 0xffff);
    let energy = ref.eptotFwd;
    let wander = 1;
    let pf = ref.pf;
    // Perfil horário vem do CSV da CCEE; sem ele, usa a potência do CSV Modbus.
    const baseKw = (t: number) => (profile ? expectedKw(profile, t) : ref.ptot / 1000);
    const tick = () => {
      const t = Date.now();
      wander = Math.min(1.25, Math.max(0.8, wander + (r() - 0.5) * 0.04));
      pf = Math.min(0.995, Math.max(0.86, pf + (r() - 0.5) * 0.008));
      const kw = baseKw(t) * wander * (0.97 + r() * 0.06);
      const ptot = kw * 1000;
      const v = () => 220 + (r() - 0.5) * 2.2;
      const vab = v(),
        vbc = v(),
        vca = v();
      const iBase = ptot / (Math.sqrt(3) * ((vab + vbc + vca) / 3) * pf);
      const i = () => iBase * (0.97 + r() * 0.06);
      energy += kw * (this.cfg.modbusTickMs / 3_600_000);
      this.ingest({
        serial,
        t,
        vab,
        vbc,
        vca,
        ia: i(),
        ib: i(),
        ic: i(),
        ptot,
        dem: this.projectedDemand() * 1000,
        eptotFwd: energy,
        pf,
      });
    };
    tick();
    this.timer = setInterval(tick, this.cfg.modbusTickMs);
  }

  private ingest(rd: ModbusReading) {
    const ws = floorInterval(rd.t);
    if (ws !== this.windowStart() || !this.lastT) {
      if (this.lastT) this.closeWindow();
      this.windowStart.set(ws);
      this.windowKwh.set(0);
      this.windowKvarh.set(0);
      this.windowFirstT.set(rd.t);
    } else if (this.lastT) {
      const h = (rd.t - this.lastT) / 3_600_000;
      const p = rd.ptot / 1000;
      const q = p * Math.tan(Math.acos(Math.min(1, rd.pf)));
      this.windowKwh.update((e) => e + p * h);
      this.windowKvarh.update((e) => e + q * h);
    }
    this.lastT = rd.t;
    this.reading.set(rd);
    this.recent.update((xs) => [...xs.filter((x) => rd.t - x.t < SPARK_WINDOW_MS), rd]);
    this.setState('live');
  }

  private closeWindow() {
    const t = this.windowStart();
    const covered = this.lastT - this.windowFirstT();
    if (covered < INTERVAL_MS / 2) return; // janela parcial demais para fechar
    const scale = INTERVAL_MS / covered;
    const kwh = this.windowKwh() * scale;
    this.closed.update((xs) => [
      ...xs.slice(-191),
      { t, kwh, kvarh: this.windowKvarh() * scale, kw: kwh * 4, ponta: isPonta(new Date(t)) },
    ]);
  }
}
