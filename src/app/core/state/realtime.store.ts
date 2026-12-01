import { Injectable, computed, inject } from '@angular/core';
import { EnergyStore } from './energy.store';
import { Interval } from '../domain/models';
import { INTERVAL_MS, startOfDay } from '../domain/tariff';

export type EventKind = 'over' | 'tolerance' | 'pf' | 'comm-lost' | 'comm-back';

export interface RtEvent {
  t: number;
  end?: number;
  kind: EventKind;
  text: string;
}

const hm = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fmt = (v: number, d = 1) =>
  v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

export const intervalPf = (i: Interval) => (i.kwh > 0 ? i.kwh / Math.hypot(i.kwh, i.kvarh) : 1);

/** Visão operacional do dia corrente, só com dados do Modbus. */
@Injectable({ providedIn: 'root' })
export class RealtimeStore {
  readonly energy = inject(EnergyStore);
  readonly modbus = this.energy.modbus;
  readonly contract = this.energy.contract;
  readonly limit = computed(() => this.contract().demandKw * (1 + this.contract().tolerance));

  /** Intervalos fechados hoje. */
  readonly today = computed(() => {
    const day = startOfDay(this.modbus.windowStart());
    return this.modbus.closed().filter((i) => i.t >= day);
  });

  readonly todayStats = computed(() => {
    const xs = this.today();
    const kwh = xs.reduce((s, i) => s + i.kwh, 0) + this.modbus.windowEnergy();
    let peak: Interval | undefined;
    for (const i of xs) if (!peak || i.kw > peak.kw) peak = i;
    const pfs = xs.map(intervalPf);
    return {
      kwh,
      peakKw: peak?.kw ?? 0,
      peakAt: peak?.t ?? 0,
      minPf: pfs.length ? Math.min(...pfs) : 1,
    };
  });

  /** Eventos do dia, mais recentes primeiro. */
  readonly events = computed<RtEvent[]>(() => {
    const c = this.contract();
    const limit = this.limit();
    const out: RtEvent[] = [];
    // ultrapassagens e tolerância: intervalos seguidos do mesmo tipo viram um evento
    let dem: { kind: 'over' | 'tolerance'; t: number; end: number; max: number } | undefined;
    const flushDem = () => {
      if (!dem) return;
      const span = `até ${hm.format(dem.end)}`;
      out.push({
        t: dem.t,
        end: dem.end,
        kind: dem.kind,
        text:
          dem.kind === 'over'
            ? `Ultrapassagem do limite ${span}, máximo de ${fmt(dem.max)} kW`
            : `Acima da contratada ${span}, dentro da tolerância (máximo de ${fmt(dem.max)} kW)`,
      });
      dem = undefined;
    };
    for (const i of this.today()) {
      const kind = i.kw > limit ? 'over' : i.kw > c.demandKw ? 'tolerance' : undefined;
      if (kind && dem && dem.kind === kind && dem.end === i.t) {
        dem.end = i.t + INTERVAL_MS;
        dem.max = Math.max(dem.max, i.kw);
      } else {
        flushDem();
        if (kind) dem = { kind, t: i.t, end: i.t + INTERVAL_MS, max: i.kw };
      }
    }
    flushDem();
    // fator de potência baixo, agrupando intervalos seguidos
    let run: { t: number; end: number; min: number } | undefined;
    const flush = () => {
      if (run)
        out.push({
          t: run.t,
          end: run.end,
          kind: 'pf',
          text: `Fator de potência abaixo de ${fmt(c.pfRef, 2)} até ${hm.format(run.end)}, mínimo de ${fmt(run.min, 2)}`,
        });
      run = undefined;
    };
    for (const i of this.today()) {
      const pf = intervalPf(i);
      if (pf < c.pfRef) {
        if (run && run.end === i.t) {
          run.end = i.t + INTERVAL_MS;
          run.min = Math.min(run.min, pf);
        } else {
          flush();
          run = { t: i.t, end: i.t + INTERVAL_MS, min: pf };
        }
      } else flush();
    }
    flush();
    for (const e of this.modbus.commLog()) {
      if (e.state === 'live')
        out.push({ t: e.t, kind: 'comm-back', text: 'Comunicação com o medidor restabelecida' });
      else
        out.push({
          t: e.t,
          kind: 'comm-lost',
          text: e.state === 'stale' ? 'Medidor sem enviar leituras' : 'Gateway Modbus sem resposta',
        });
    }
    return out.sort((a, b) => b.t - a.t);
  });
}
