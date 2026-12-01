import { Interval, ModbusReading } from '../domain/models';
import { INTERVAL_MS, isPonta } from '../domain/tariff';

/** PRNG determinístico (mulberry32) para que a demonstração seja estável entre recargas. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface HourlyProfile {
  kwh: number[]; // 24 valores
  kvarh: number[]; // 24 valores
}

/** Lê o CSV de medição da CCEE e extrai o perfil horário médio. */
export function profileFromCceeCsv(csv: string): HourlyProfile {
  const kwh = new Array(24).fill(0);
  const kvarh = new Array(24).fill(0);
  const n = new Array(24).fill(0);
  const lines = csv.trim().split(/\r?\n/);
  const head = lines[0].split(';');
  const iT = head.indexOf('DataHora');
  const iP = head.indexOf('ConsumoAtivo_kWh');
  const iQ = head.indexOf('ConsumoReativo_kVArh');
  for (const line of lines.slice(1)) {
    const c = line.split(';');
    const h = Number(c[iT].slice(11, 13));
    kwh[h] += Number(c[iP]);
    kvarh[h] += Number(c[iQ]);
    n[h]++;
  }
  return {
    kwh: kwh.map((v, h) => v / (n[h] || 1)),
    kvarh: kvarh.map((v, h) => v / (n[h] || 1)),
  };
}

/** Lê o CSV de leituras Modbus. */
export function readingsFromModbusCsv(csv: string): ModbusReading[] {
  const lines = csv.trim().split(/\r?\n/);
  return lines.slice(1).map((line) => {
    const c = line.split(';');
    return {
      serial: c[0],
      t: new Date(c[1].replace(' ', 'T')).getTime(),
      vab: +c[2],
      vbc: +c[3],
      vca: +c[4],
      ia: +c[5],
      ib: +c[6],
      ic: +c[7],
      ptot: +c[8],
      dem: +c[9],
      eptotFwd: +c[10],
      pf: +c[11],
    };
  });
}

const FALLBACK: HourlyProfile = {
  kwh: [
    15, 15, 14, 13, 12, 12, 13, 19, 22, 22, 21, 21, 20, 19, 22, 25, 29, 32, 36, 38, 37, 33, 28, 22,
  ],
  kvarh: [5, 5, 5, 5, 4.5, 4.3, 4.8, 6, 7, 7, 6.5, 6.7, 6.3, 6, 7, 8, 9, 10, 11, 12, 11, 10, 9, 7],
};

/** Potência média esperada (kW) num instante, a partir do perfil. Usado pela simulação ao vivo. */
export function expectedKw(profile: HourlyProfile, t: number): number {
  const d = new Date(t);
  const h = d.getHours();
  const frac = d.getMinutes() / 60;
  const a = profile.kwh[h];
  const b = profile.kwh[(h + 1) % 24];
  return (a + (b - a) * frac) * dayFactor(d);
}

function dayFactor(d: Date): number {
  const dow = d.getDay();
  const week = dow === 0 ? 0.45 : dow === 6 ? 0.66 : 1;
  // Verão (dez–mar) puxa ar-condicionado: até +14%
  const doy = (d.getMonth() * 30.5 + d.getDate()) / 365;
  const season = 1 + 0.14 * Math.cos(2 * Math.PI * (doy - 0.04));
  return week * season;
}

/**
 * Gera o histórico de intervalos de 15 min entre `from` e `to`, ancorado no perfil
 * horário real do CSV da CCEE. Inclui episódios de fator de potência baixo
 * (banco de capacitores desligado) e capacitivo na madrugada (banco esquecido ligado).
 */
export function generateHistory(
  from: number,
  to: number,
  profile: HourlyProfile = FALLBACK,
): Interval[] {
  const out: Interval[] = [];
  const r = rng(20241);
  let dayKey = -1;
  let dayNoise = 1;
  let lowPf = false;
  let capNight = false;
  for (let t = from; t < to; t += INTERVAL_MS) {
    const d = new Date(t);
    const key = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();
    if (key !== dayKey) {
      dayKey = key;
      dayNoise = 0.86 + r() * 0.28;
      // episódios persistem alguns dias
      if (lowPf ? r() < 0.25 : r() < 0.06) lowPf = !lowPf;
      if (capNight ? r() < 0.4 : r() < 0.05) capNight = !capNight;
    }
    const h = d.getHours();
    const frac = d.getMinutes() / 60;
    const p0 = profile.kwh[h];
    const p1 = profile.kwh[(h + 1) % 24];
    const base = (p0 + (p1 - p0) * frac) * dayFactor(d) * dayNoise;
    // ruído de processo + picos de partida de motores
    const spike = r() < 0.012 ? 1.18 + r() * 0.12 : 1;
    const kw = Math.max(1.5, base * (0.92 + r() * 0.16) * spike);
    const kwh = kw / 4;
    const ratio = profile.kvarh[h] / profile.kwh[h];
    let q = kwh * ratio * (0.9 + r() * 0.2);
    if (lowPf && h >= 6) q = kwh * (0.5 + r() * 0.22);
    if (capNight && h < 6) q = -kwh * (0.45 + r() * 0.25);
    out.push({ t, kwh, kvarh: q, kw, ponta: isPonta(d) });
  }
  return out;
}
