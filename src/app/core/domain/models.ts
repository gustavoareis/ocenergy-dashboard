/** Intervalo de integração de 15 minutos, como consolidado pela CCEE (SCDE). */
export interface Interval {
  /** Início do intervalo (epoch ms). */
  t: number;
  /** Energia ativa consumida no intervalo (kWh). */
  kwh: number;
  /** Energia reativa no intervalo (kVArh). Positivo = indutivo, negativo = capacitivo. */
  kvarh: number;
  /** Demanda média integrada no intervalo (kW) = kwh * 4. */
  kw: number;
  /** Horário de ponta (dias úteis, 18h–21h). */
  ponta: boolean;
}

/** Leitura instantânea do multimedidor via Modbus (mapa de registradores do OC0001). */
export interface ModbusReading {
  serial: string;
  t: number;
  vab: number;
  vbc: number;
  vca: number;
  ia: number;
  ib: number;
  ic: number;
  /** Potência ativa total (W). */
  ptot: number;
  /** Demanda (W) calculada pelo medidor. */
  dem: number;
  /** Energia ativa acumulada, sentido direto (kWh). */
  eptotFwd: number;
  /** Fator de potência total. */
  pf: number;
}

export interface Contract {
  /** Demanda contratada (kW). */
  demandKw: number;
  /** Tolerância de ultrapassagem (ANEEL: 5%). */
  tolerance: number;
  /** Fator de potência de referência (ANEEL: 0,92). */
  pfRef: number;
}

export type Period = 'month' | 'year' | 'last12';

export type FeedState = 'connecting' | 'live' | 'stale' | 'offline';

export interface Meter {
  id: string;
  name: string;
  serial: string;
}
