import { Interval } from './models';

export const INTERVAL_MS = 15 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Posto tarifário de ponta: dias úteis, 18h às 21h (horário local). */
export function isPonta(d: Date): boolean {
  const dow = d.getDay();
  const h = d.getHours();
  return dow >= 1 && dow <= 5 && h >= 18 && h < 21;
}

/**
 * Excedente reativo (UFER) de um intervalo, conforme REN ANEEL 1.000/2021:
 * indutivo apurado das 6h às 24h, capacitivo das 0h às 6h, sempre que FP < 0,92.
 */
export function reactiveExcess(
  iv: Interval,
  pfRef = 0.92,
): { inductive: number; capacitive: number } {
  const p = iv.kwh;
  const q = Math.abs(iv.kvarh);
  if (p <= 0) return { inductive: 0, capacitive: 0 };
  const pf = p / Math.hypot(p, q);
  if (pf >= pfRef) return { inductive: 0, capacitive: 0 };
  const excess = p * (pfRef / pf - 1);
  const h = new Date(iv.t).getHours();
  if (iv.kvarh > 0 && h >= 6) return { inductive: excess, capacitive: 0 };
  if (iv.kvarh < 0 && h < 6) return { inductive: 0, capacitive: excess };
  return { inductive: 0, capacitive: 0 };
}

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function startOfMonth(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

export function floorInterval(t: number): number {
  return Math.floor(t / INTERVAL_MS) * INTERVAL_MS;
}
