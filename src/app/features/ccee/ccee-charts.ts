/** Opções dos gráficos da página Histórico CCEE. */
import type { EChartsCoreOption } from 'echarts/core';
import { Contract } from '../../core/domain/models';
import { DayTotal, MonthCurve } from '../../core/state/energy.store';
import {
  C,
  nf,
  nf1,
  dtf,
  df,
  base,
  timeAxis,
  valueAxis,
  row,
  zoom,
  legend,
  tooltip,
} from '../../shared/charts/chart-theme';

export function demandOption(
  points: [number, number][],
  c: Contract,
  daily: boolean,
): EChartsCoreOption {
  const limit = c.demandKw * (1 + c.tolerance);
  const color = (kw: number) => (kw > limit ? C.crit : C.cyan);
  const lines = {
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
  };
  return {
    ...base(),
    tooltip: {
      ...tooltip(),
      ...(daily
        ? { axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(142,153,181,0.08)' } } }
        : {}),
      formatter: (ps: any) => {
        const p = Array.isArray(ps) ? ps[0] : ps;
        const [t, kw] = p.value as [number, number];
        const over = kw > limit;
        return `<div style="color:${C.muted};margin-bottom:6px">${daily ? df.format(t) : dtf.format(t)}</div>
          ${row(color(kw), daily ? 'Maior demanda do dia' : 'Demanda', `${nf1.format(kw)} kW`)}
          ${over ? `<div style="color:${C.crit};margin-top:6px">Acima do limite de ${nf1.format(limit)} kW</div>` : ''}`;
      },
    },
    xAxis: timeAxis(),
    yAxis: {
      ...valueAxis('kW'),
      max: (v: { max: number }) => Math.ceil(Math.max(v.max, limit * 1.08) / 5) * 5,
    },
    dataZoom: zoom(),
    series: daily
      ? [
          {
            name: 'Maior demanda do dia',
            type: 'bar',
            barMaxWidth: 10,
            data: points.map(([t, kw]) => ({
              value: [t, kw],
              itemStyle: { color: color(kw), borderRadius: [2, 2, 0, 0] },
            })),
            markLine: lines,
          },
        ]
      : [
          {
            name: 'Demanda',
            type: 'line',
            color: C.cyan,
            showSymbol: false,
            sampling: 'lttb',
            lineStyle: { width: 1.25 },
            areaStyle: { opacity: 0.12 },
            data: points,
            markLine: lines,
          },
          {
            name: 'Acima do limite',
            type: 'scatter',
            color: C.crit,
            symbolSize: 7,
            itemStyle: { borderColor: C.surface, borderWidth: 2 },
            data: points.filter(([, kw]) => kw > limit),
          },
        ],
  };
}

export function dailyOption(days: DayTotal[]): EChartsCoreOption {
  const avg7 = days.map((d, i) => {
    const w = days.slice(Math.max(0, i - 6), i + 1);
    return [d.t + 12 * 3_600_000, w.reduce((s, x) => s + x.total, 0) / w.length];
  });
  // em visões longas a barra fica fina demais para levar o filete de separação
  const long = days.length > 62;
  const bar = {
    type: 'bar',
    stack: 'd',
    barMaxWidth: 18,
    itemStyle: { borderColor: C.surface, borderWidth: long ? 0 : 1 },
  };
  return {
    ...base(),
    legend: legend(['Fora ponta', 'Ponta', 'Média 7 dias']),
    grid: { left: 8, right: 16, top: 52, bottom: 8, containLabel: true },
    tooltip: {
      ...tooltip(),
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(142,153,181,0.08)' } },
      formatter: (ps: any[]) => {
        const d = days[ps[0].dataIndex];
        if (!d) return '';
        return `<div style="color:${C.muted};margin-bottom:6px">${df.format(d.t)}</div>
          ${row(C.cyan, 'Fora ponta', `${nf.format(d.fora)} kWh`)}
          ${row(C.sLime, 'Ponta', `${nf.format(d.ponta)} kWh`)}
          <div style="border-top:1px solid ${C.axis};margin:6px 0"></div>
          ${row('transparent', 'Total', `${nf.format(d.total)} kWh`)}`;
      },
    },
    xAxis: timeAxis(),
    yAxis: valueAxis('kWh'),
    dataZoom: zoom(),
    series: [
      {
        ...bar,
        name: 'Fora ponta',
        color: C.cyan,
        data: days.map((d) => [d.t + 12 * 3_600_000, d.fora]),
      },
      {
        ...bar,
        name: 'Ponta',
        color: C.sLime,
        itemStyle: { ...bar.itemStyle, borderRadius: long ? 0 : [3, 3, 0, 0] },
        data: days.map((d) => [d.t + 12 * 3_600_000, d.ponta]),
      },
      {
        name: 'Média 7 dias',
        type: 'line',
        color: C.ink,
        showSymbol: false,
        smooth: 0.3,
        lineStyle: { width: 1.5, type: [4, 4], opacity: 0.8 },
        data: avg7,
      },
    ],
  };
}

export function monthlyOption(
  curves: MonthCurve[],
  projection: (number | null)[],
): EChartsCoreOption {
  const past = curves.filter((m) => !m.current);
  const current = curves.find((m) => m.current);
  const ramp = (i: number) => 0.18 + 0.62 * ((i + 1) / Math.max(1, past.length)); // mais recente = mais forte
  return {
    ...base(),
    tooltip: {
      ...tooltip(),
      formatter: (ps: any[]) => {
        const day = ps[0].axisValue;
        const hasReal = ps.some((q) => q.seriesName.endsWith('(atual)') && q.value != null);
        const rows = ps
          .filter((p) => p.value != null && !(p.seriesName === 'Previsto' && hasReal))
          .sort((a, b) => b.value - a.value);
        return (
          `<div style="color:${C.muted};margin-bottom:6px">Até o dia ${day}</div>` +
          rows
            .map((p) =>
              row(p.color, p.seriesName, `${nf.format(p.value)} kWh`, p.seriesName === 'Previsto'),
            )
            .join('')
        );
      },
    },
    xAxis: {
      type: 'category',
      data: Array.from({ length: 31 }, (_, i) => i + 1),
      boundaryGap: false,
      axisLine: { lineStyle: { color: C.axis } },
      axisTick: { show: false },
      axisLabel: { color: C.muted, interval: 4 },
      name: 'dia do mês',
      nameLocation: 'end',
      nameTextStyle: { color: C.faint, verticalAlign: 'top', padding: [8, 0, 0, 0] },
    },
    yAxis: valueAxis('kWh'),
    grid: { left: 8, right: 64, top: 30, bottom: 8, containLabel: true },
    series: [
      ...past.map((m, i) => ({
        name: m.label,
        type: 'line',
        showSymbol: false,
        color: C.cyan,
        lineStyle: { width: 1.25, opacity: ramp(i) },
        emphasis: { focus: 'series', lineStyle: { width: 2.5, opacity: 1 } },
        data: m.cum,
      })),
      ...(current
        ? [
            {
              name: 'Previsto',
              type: 'line',
              color: C.lime,
              showSymbol: false,
              lineStyle: { width: 2, type: [6, 5], opacity: 0.55 },
              endLabel: { show: true, color: C.muted, formatter: 'previsto', fontFamily: C.font },
              data: projection,
            },
            {
              name: `${current.label} (atual)`,
              type: 'line',
              color: C.lime,
              z: 10,
              showSymbol: false,
              lineStyle: { width: 2.5 },
              data: current.cum,
            },
          ]
        : []),
    ],
  };
}

export function reactiveOption(
  rows: [number, { ind: number; cap: number }][],
  daily: boolean,
  range: { from: number; to: number },
): EChartsCoreOption {
  const bar = {
    type: 'bar',
    stack: 'r',
    barMaxWidth: daily ? 10 : 6,
    barMinHeight: 1,
    large: !daily,
  };
  return {
    ...base(),
    legend: legend(['Indutivo (6h–24h)', 'Capacitivo (0h–6h)']),
    grid: { left: 8, right: 16, top: 52, bottom: 8, containLabel: true },
    tooltip: {
      ...tooltip(),
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(142,153,181,0.08)' } },
      formatter: (ps: any[]) =>
        `<div style="color:${C.muted};margin-bottom:6px">${daily ? df.format(ps[0].value[0]) : dtf.format(ps[0].value[0])}</div>` +
        ps
          .filter((p) => p.value[1] > 0)
          .map((p) => row(p.color, p.seriesName.split(' ')[0], `${nf1.format(p.value[1])} kVArh`))
          .join(''),
    },
    xAxis: timeAxis({ min: range.from, max: range.to }),
    yAxis: valueAxis('kVArh'),
    dataZoom: zoom(),
    series: [
      { ...bar, name: 'Indutivo (6h–24h)', color: C.cyan, data: rows.map(([t, r]) => [t, r.ind]) },
      { ...bar, name: 'Capacitivo (0h–6h)', color: C.rose, data: rows.map(([t, r]) => [t, r.cap]) },
    ],
  };
}
