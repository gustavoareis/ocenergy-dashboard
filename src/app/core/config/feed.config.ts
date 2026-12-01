import { InjectionToken } from '@angular/core';
import { Contract, Meter } from '../domain/models';

export interface FeedConfig {
  /**
   * Endpoint que devolve intervalos de 15 min consolidados da CCEE (SCDE) em JSON
   * (`Interval[]`), aceitando `?meter=&from=&to=` em epoch ms.
   * Vazio = modo demonstração, gerado a partir de `public/data/ccee_metering_demo.csv`.
   */
  cceeApiUrl: string;
  /** Intervalo de consulta à CCEE (ms). */
  cceePollMs: number;
  /**
   * WebSocket do gateway Modbus, que publica `ModbusReading` em JSON a cada leitura.
   * Vazio = simulação a partir de `public/data/modbus_metering_OC0001.csv`.
   */
  modbusWsUrl: string;
  /** Período de leitura simulado (ms). */
  modbusTickMs: number;
  /** Sem leitura por este tempo, o feed é marcado como atrasado. */
  staleAfterMs: number;
  meters: Meter[];
  contract: Contract;
}

export const FEED_CONFIG = new InjectionToken<FeedConfig>('FEED_CONFIG', {
  providedIn: 'root',
  factory: () => ({
    cceeApiUrl: '',
    cceePollMs: 60_000,
    modbusWsUrl: '',
    modbusTickMs: 2_000,
    staleAfterMs: 10_000,
    meters: [{ id: 'MED001', name: 'Entrada principal', serial: 'OC0001' }],
    contract: { demandKw: 46, tolerance: 0.05, pfRef: 0.92 },
  }),
});

export const isDemo = (c: FeedConfig) => !c.cceeApiUrl || !c.modbusWsUrl;
