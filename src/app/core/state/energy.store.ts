import { Injectable, computed, inject, signal } from '@angular/core';
import { CceeService } from '../data/ccee.service';
import { FEED_CONFIG, isDemo } from '../config/feed.config';
import { Interval, Period } from '../domain/models';
import { ModbusService } from '../data/modbus.service';
import { DAY_MS, reactiveExcess, startOfDay, startOfMonth } from '../domain/tariff';

export interface DayTotal {
  t: number;
  ponta: number;
  fora: number;
  total: number;
  peakKw: number;
}

export interface MonthCurve {
  key: string;
  label: string;
  t: number;
  /** consumo acumulado por dia do mês (índice 0 = dia 1) */
  cum: number[];
  current: boolean;
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const monthLabel = (t: number) => {
  const d = new Date(t);
  return `${MONTHS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`;
};

@Injectable({ providedIn: 'root' })
export class EnergyStore {
  readonly cfg = inject(FEED_CONFIG);
  readonly ccee = inject(CceeService);
  readonly modbus = inject(ModbusService);

  readonly demo = isDemo(this.cfg);
  readonly period = signal<Period>('month');
  readonly meter = signal(this.cfg.meters[0]);
  readonly contract = signal(this.cfg.contract);
  /** O histórico anda no ritmo da CCEE, não das leituras ao vivo. */
  private clock = computed(() => this.ccee.consolidatedUntil() || Date.now());

  constructor() {
    this.connect();
  }

  selectMeter(id: string) {
    const m = this.cfg.meters.find((x) => x.id === id);
    if (m && m !== this.meter()) {
      this.meter.set(m);
      this.connect();
    }
  }

  async connect() {
    const m = this.meter();
    await this.ccee.start(m.id);
    await this.modbus.start(m.serial, this.ccee.profile());
  }

  /** Só dados oficiais da CCEE: os totais precisam bater com a fatura. */
  readonly intervals = this.ccee.intervals;

  /**
   * Energia medida pelo Modbus depois do último intervalo consolidado.
   * Mostrada como aviso, nunca somada aos totais.
   */
  readonly pendingKwh = computed(() => {
    const until = this.ccee.consolidatedUntil();
    if (!until) return 0;
    const closed = this.modbus
      .closed()
      .filter((i) => i.t >= until)
      .reduce((s, i) => s + i.kwh, 0);
    return closed + this.modbus.windowEnergy();
  });

  readonly range = computed(() => {
    const now = this.clock();
    const d = new Date(now);
    switch (this.period()) {
      case 'month':
        return { from: startOfMonth(now), to: now };
      case 'year':
        return { from: new Date(d.getFullYear(), 0, 1).getTime(), to: now };
      case 'last12': {
        const from = new Date(d.getFullYear(), d.getMonth() - 11, 1).getTime();
        return { from, to: now };
      }
    }
  });

  readonly slice = computed(() => {
    const { from, to } = this.range();
    return this.intervals().filter((i) => i.t >= from && i.t < to);
  });

  readonly days = computed<DayTotal[]>(() => {
    const map = new Map<number, DayTotal>();
    for (const i of this.slice()) {
      const k = startOfDay(i.t);
      let d = map.get(k);
      if (!d) map.set(k, (d = { t: k, ponta: 0, fora: 0, total: 0, peakKw: 0 }));
      if (i.ponta) d.ponta += i.kwh;
      else d.fora += i.kwh;
      d.total += i.kwh;
      d.peakKw = Math.max(d.peakKw, i.kw);
    }
    return [...map.values()].sort((a, b) => a.t - b.t);
  });

  readonly kpis = computed(() => {
    const xs = this.slice();
    const c = this.contract();
    let ponta = 0,
      fora = 0,
      ind = 0,
      cap = 0,
      peak: Interval | undefined,
      overCount = 0;
    const limit = c.demandKw * (1 + c.tolerance);
    for (const i of xs) {
      if (i.ponta) ponta += i.kwh;
      else fora += i.kwh;
      const ex = reactiveExcess(i, c.pfRef);
      ind += ex.inductive;
      cap += ex.capacitive;
      if (!peak || i.kw > peak.kw) peak = i;
      if (i.kw > limit) overCount++;
    }
    const days = this.days();
    const fullDays = days.filter((d) => d.t + DAY_MS <= this.range().to);
    const avg = fullDays.length ? fullDays.reduce((s, d) => s + d.total, 0) / fullDays.length : 0;
    return {
      total: ponta + fora,
      ponta,
      fora,
      inductive: ind,
      capacitive: cap,
      peakKw: peak?.kw ?? 0,
      peakAt: peak?.t ?? 0,
      limit,
      overCount,
      avgDaily: avg,
      dayCount: days.length,
    };
  });

  /** Curvas de consumo acumulado por mês, para comparar ritmo entre meses. */
  readonly monthCurves = computed<MonthCurve[]>(() => {
    const { from } = this.range();
    // no modo "mês atual" ainda vale comparar com os 5 meses anteriores
    const start =
      this.period() === 'month'
        ? new Date(new Date(from).setMonth(new Date(from).getMonth() - 5)).getTime()
        : from;
    const map = new Map<number, number[]>();
    const nowMonth = startOfMonth(this.clock());
    for (const i of this.intervals()) {
      if (i.t < start) continue;
      const m = startOfMonth(i.t);
      let arr = map.get(m);
      if (!arr) map.set(m, (arr = []));
      const day = new Date(i.t).getDate() - 1;
      arr[day] = (arr[day] ?? 0) + i.kwh;
    }
    return [...map.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([t, arr]) => {
        let acc = 0;
        const cum: number[] = [];
        for (let k = 0; k < arr.length; k++) cum.push((acc += arr[k] ?? 0));
        return { key: String(t), t, label: monthLabel(t), cum, current: t === nowMonth };
      });
  });

  /**
   * Mês corrente (ciclo de faturamento): consolidado até agora + projeção até o fim do mês,
   * pela média do mesmo tipo de dia (útil, sábado, domingo) nos últimos 28 dias.
   * Independe do período selecionado.
   */
  readonly forecast = computed(() => {
    const all = this.intervals();
    const lastT = all.at(-1)?.t ?? Date.now();
    const m0 = startOfMonth(lastT);
    const md = new Date(m0);
    const daysInMonth = new Date(md.getFullYear(), md.getMonth() + 1, 0).getDate();
    const today = startOfDay(lastT);
    const kind = (t: number) => {
      const w = new Date(t).getDay();
      return w === 0 ? 2 : w === 6 ? 1 : 0;
    };

    const byDay = new Map<number, number>();
    const prevM0 = new Date(md.getFullYear(), md.getMonth() - 1, 1).getTime();
    const refFrom = Math.min(m0, today - 28 * DAY_MS);
    let prevTotal = 0;
    for (const i of all) {
      if (i.t >= prevM0 && i.t < m0) prevTotal += i.kwh;
      if (i.t < refFrom) continue;
      const k = startOfDay(i.t);
      byDay.set(k, (byDay.get(k) ?? 0) + i.kwh);
    }
    const sums = [0, 0, 0],
      counts = [0, 0, 0];
    for (const [k, v] of byDay) {
      if (k >= today || k < today - 28 * DAY_MS) continue;
      sums[kind(k)] += v;
      counts[kind(k)]++;
    }
    const ref = [0, 1, 2].map((k) => (counts[k] ? sums[k] / counts[k] : 0));

    // acumulado consolidado do mês, por dia
    const real: number[] = [];
    let acc = 0;
    for (let d = 0; d * DAY_MS + m0 <= today && d < daysInMonth; d++) {
      const k = new Date(md.getFullYear(), md.getMonth(), d + 1).getTime();
      acc += byDay.get(k) ?? 0;
      real.push(acc);
    }
    const todayIdx = real.length - 1;
    // projeção: completa o dia de hoje e soma os dias restantes
    const projection: (number | null)[] = real.map((_, i) => (i === todayIdx ? acc : null));
    let proj = acc + Math.max(0, ref[kind(today)] - (byDay.get(today) ?? 0));
    if (todayIdx >= 0) projection[todayIdx] = acc;
    for (let d = todayIdx + 1; d < daysInMonth; d++) {
      const t = new Date(md.getFullYear(), md.getMonth(), d + 1).getTime();
      proj += ref[kind(t)];
      projection.push(proj);
    }
    return { real, projection, realTotal: acc, projected: proj, prevTotal, monthT: m0 };
  });

  /** Excedente reativo: por hora no mês, por dia nas visões longas. */
  readonly reactiveSeries = computed(() => {
    const c = this.contract();
    const daily = this.period() !== 'month';
    const map = new Map<number, { ind: number; cap: number }>();
    for (const i of this.slice()) {
      const ex = reactiveExcess(i, c.pfRef);
      if (!ex.inductive && !ex.capacitive) continue;
      const b = daily ? startOfDay(i.t) + 12 * 3_600_000 : Math.floor(i.t / 3_600_000) * 3_600_000;
      const row = map.get(b) ?? { ind: 0, cap: 0 };
      row.ind += ex.inductive;
      row.cap += ex.capacitive;
      map.set(b, row);
    }
    return { daily, rows: [...map.entries()].sort((a, b) => a[0] - b[0]) };
  });

  /** Demanda: intervalos de 15 min no mês, máxima diária nas visões longas. */
  readonly demandSeries = computed(() => {
    if (this.period() === 'month') {
      return { daily: false, points: this.slice().map((i) => [i.t, i.kw] as [number, number]) };
    }
    return {
      daily: true,
      points: this.days().map((d) => [d.t + 12 * 3_600_000, d.peakKw] as [number, number]),
    };
  });
}
