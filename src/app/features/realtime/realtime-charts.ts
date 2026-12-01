/** Opções dos gráficos da página Tempo real. */
import type { EChartsCoreOption } from 'echarts/core';
import { Contract, Interval } from '../../core/domain/models';
import {
  C,
  base,
  hmf,
  nf,
  nf1,
  nf2,
  row,
  timeAxis,
  tooltip,
  valueAxis,
} from '../../shared/charts/chart-theme';

const DAY_MS = 24 * 3_600_000;
const HALF_INTERVAL = 7.5 * 60_000;

const dayAxis = (dayStart: number) =>
  timeAxis({
    min: dayStart,
    max: dayStart + DAY_MS,
    interval: 3 * 3_600_000,
    axisLabel: { color: C.muted, formatter: (v: number) => hmf.format(v) },
  });

/** Demanda de hoje em barras de 15 min; o intervalo em andamento aparece vazado, com a projeção. */
export function todayDemandOption(
  xs: Interval[],
  current: { t: number; projected: number },
  c: Contract,
  dayStart: number,
): EChartsCoreOption {
  const limit = c.demandKw * (1 + c.tolerance);
  const color = (kw: number) => (kw > limit ? C.crit : C.cyan);
  const tip = (t: number, kw: number, live: boolean) =>
    `<div style="color:${C.muted};margin-bottom:6px">${hmf.format(t)}–${hmf.format(t + 2 * HALF_INTERVAL)}${live ? ', em andamento' : ''}</div>` +
    row(color(kw), live ? 'Projetada' : 'Demanda', `${nf1.format(kw)} kW`, live) +
    (kw > limit
      ? `<div style="color:${C.crit};margin-top:6px">Acima do limite de ${nf1.format(limit)} kW</div>`
      : '');
  return {
    ...base(),
    tooltip: {
      ...tooltip(),
      trigger: 'item',
      formatter: (p: any) =>
        tip(p.value[0] - HALF_INTERVAL, p.value[1], p.seriesName === 'Em andamento'),
    },
    xAxis: dayAxis(dayStart),
    yAxis: {
      ...valueAxis('kW'),
      max: (v: { max: number }) => Math.ceil(Math.max(v.max, limit * 1.1) / 5) * 5,
    },
    series: [
      {
        name: 'Demanda',
        type: 'bar',
        barWidth: '70%',
        data: xs.map((i) => ({
          value: [i.t + HALF_INTERVAL, i.kw],
          itemStyle: { color: color(i.kw), borderRadius: [2, 2, 0, 0] },
        })),
        markLine: {
          symbol: 'none',
          silent: true,
          label: {
            color: C.muted,
            position: 'insideEndTop',
            fontFamily: C.font,
            fontSize: 11,
            backgroundColor: C.surface,
            padding: [1, 4],
            borderRadius: 3,
          },
          data: [
            {
              yAxis: c.demandKw,
              lineStyle: { color: C.muted, type: 'dashed', width: 1 },
              label: {
                formatter: `Contratada ${nf.format(c.demandKw)} kW`,
                position: 'insideStartBottom',
              },
            },
            {
              yAxis: limit,
              lineStyle: { color: C.crit, width: 1, opacity: 0.7 },
              label: { formatter: 'Limite +5%', color: C.crit },
            },
          ],
        },
      },
      {
        name: 'Em andamento',
        type: 'bar',
        barGap: '-100%',
        barWidth: '70%',
        data: current.projected
          ? [
              {
                value: [current.t + HALF_INTERVAL, current.projected],
                itemStyle: {
                  color: 'transparent',
                  borderColor: current.projected > limit ? C.crit : C.lime,
                  borderWidth: 1.5,
                  borderType: [3, 2],
                },
              },
            ]
          : [],
      },
    ],
  };
}

/** Fator de potência por intervalo, com a faixa abaixo da referência destacada. */
export function pfOption(
  points: [number, number][],
  ref: number,
  dayStart: number,
): EChartsCoreOption {
  return {
    ...base(),
    tooltip: {
      ...tooltip(),
      formatter: (ps: any[]) => {
        const [t, pf] = ps[0].value;
        return (
          `<div style="color:${C.muted};margin-bottom:6px">${hmf.format(t)}</div>` +
          row(pf < ref ? C.rose : C.cyan, 'Fator de potência', nf2.format(pf)) +
          (pf < ref
            ? `<div style="color:${C.rose};margin-top:6px">Abaixo de ${nf2.format(ref)}: gera excedente reativo</div>`
            : '')
        );
      },
    },
    xAxis: dayAxis(dayStart),
    yAxis: {
      ...valueAxis(''),
      min: (v: { min: number }) => Math.min(0.8, Math.floor(v.min * 20) / 20),
      max: 1,
      axisLabel: { color: C.muted, formatter: (v: number) => nf2.format(v) },
    },
    series: [
      {
        name: 'Fator de potência',
        type: 'line',
        color: C.cyan,
        showSymbol: false,
        step: 'end',
        lineStyle: { width: 1.5 },
        data: points,
        markArea: {
          silent: true,
          itemStyle: { color: 'rgba(217,115,154,0.08)' },
          data: [[{ yAxis: 0 }, { yAxis: ref }]],
        },
        markLine: {
          symbol: 'none',
          silent: true,
          label: {
            color: C.rose,
            position: 'insideEndTop',
            fontFamily: C.font,
            fontSize: 11,
            formatter: `Referência ${nf2.format(ref)}`,
          },
          lineStyle: { color: C.rose, type: 'dashed', width: 1 },
          data: [{ yAxis: ref }],
        },
      },
      {
        name: 'Abaixo da referência',
        type: 'scatter',
        color: C.rose,
        symbolSize: 6,
        itemStyle: { borderColor: C.surface, borderWidth: 1.5 },
        data: points.filter(([, pf]) => pf < ref),
      },
    ],
  };
}
