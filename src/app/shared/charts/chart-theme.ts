/**
 * Tema visual dos gráficos ECharts: cores da marca, eixos, tooltip e legenda.
 * Os gráficos de cada página montam suas opções a partir destes blocos.
 */
import type { EChartsCoreOption } from 'echarts/core';

/** Mesmos valores de src/styles.scss — o canvas não lê variáveis CSS. */
export const C = {
  surface: '#131A33',
  ink: '#E8ECF4',
  muted: '#8E99B5',
  faint: '#5A6688',
  grid: 'rgba(142,153,181,0.10)',
  axis: '#2A3558',
  lime: '#D4E04F', // filete da marca
  sLime: '#A9B93A', // limão ajustado para série (validado p/ daltonismo)
  cyan: '#35A2DA',
  rose: '#D9739A',
  crit: '#FF6B5B',
  font: '"IBM Plex Sans", system-ui, sans-serif',
};

export const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
export const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
export const nf2 = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const dtf = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
export const df = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
});

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const base = (): EChartsCoreOption => ({
  // desenha ao carregar ou trocar de período; atualizações ao vivo só deslizam
  animation: !reducedMotion(),
  animationDuration: 650,
  animationEasing: 'cubicOut',
  animationDurationUpdate: 300,
  animationThreshold: 4000,
  aria: { enabled: true },
  textStyle: { fontFamily: C.font, color: C.muted, fontSize: 11 },
  grid: { left: 8, right: 16, top: 30, bottom: 8, containLabel: true },
  tooltip: {
    trigger: 'axis',
    backgroundColor: '#0D1430',
    borderColor: C.axis,
    borderWidth: 1,
    padding: [8, 12],
    textStyle: { color: C.ink, fontFamily: C.font, fontSize: 12 },
    axisPointer: { type: 'line', lineStyle: { color: C.muted, width: 1, type: 'dashed' } },
    extraCssText: 'border-radius:6px; box-shadow:0 8px 24px rgba(0,0,0,.35);',
  },
});

export const timeAxis = (extra: object = {}) => ({
  type: 'time',
  axisLine: { lineStyle: { color: C.axis } },
  axisTick: { show: false },
  axisLabel: { color: C.muted, hideOverlap: true },
  splitLine: { show: false },
  ...extra,
});

export const valueAxis = (unit: string) => ({
  type: 'value',
  name: unit,
  nameTextStyle: { color: C.faint, align: 'left' },
  axisLabel: { color: C.muted, formatter: (v: number) => nf.format(v) },
  splitLine: { lineStyle: { color: C.grid } },
});

export const row = (color: string, label: string, value: string, dash = false) =>
  `<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;min-width:180px">
     <span style="display:flex;gap:8px;align-items:center;color:${C.muted}">
       <i style="width:12px;height:${dash ? 0 : 3}px;border-top:${dash ? `2px dashed ${color}` : 'none'};background:${dash ? 'none' : color};border-radius:2px"></i>${label}
     </span>
     <b style="font-weight:500;font-variant-numeric:tabular-nums">${value}</b>
   </div>`;

export const zoom = () => [{ type: 'inside', filterMode: 'none' }];

export const hmf = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function legend(names: string[]) {
  return {
    data: names,
    top: 0,
    left: 0,
    icon: 'roundRect',
    itemWidth: 12,
    itemHeight: 3,
    itemGap: 18,
    textStyle: { color: C.muted, fontFamily: C.font, fontSize: 12 },
    inactiveColor: C.faint,
  };
}

/** Tooltip padrão, para estender por gráfico. */
export const tooltip = () => base()['tooltip'] as object;
