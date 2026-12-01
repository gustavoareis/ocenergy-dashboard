import { Directive, ElementRef, effect, inject, input, OnDestroy } from '@angular/core';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, ScatterChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  AriaComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import langPtBr from 'echarts/i18n/langPT-br-obj.js';
import type { EChartsCoreOption } from 'echarts/core';

echarts.use([
  BarChart,
  LineChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  AriaComponent,
  CanvasRenderer,
]);
echarts.registerLocale('PT-br', langPtBr);

/** Desenha um gráfico ECharts no elemento hospedeiro e acompanha o tamanho dele. */
@Directive({ selector: '[ocChart]' })
export class ChartDirective implements OnDestroy {
  readonly ocChart = input.required<EChartsCoreOption>();
  /** Atualizações ao vivo: mescla em vez de redesenhar, preservando tooltip e hover. */
  readonly ocChartLive = input(false);
  private el = inject(ElementRef<HTMLElement>);
  private chart = echarts.init(this.el.nativeElement, undefined, {
    renderer: 'canvas',
    locale: 'PT-br',
  });
  private frame = 0;
  // adia para o próximo frame: redimensionar dentro do callback realimenta o layout flex
  private ro = new ResizeObserver(() => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.chart.resize());
  });

  constructor() {
    this.ro.observe(this.el.nativeElement);
    effect(() => {
      const opt = this.ocChart();
      if (this.ocChartLive())
        this.chart.setOption(opt, { replaceMerge: ['series'], lazyUpdate: true });
      // agregados só mudam quando a CCEE consolida, então redesenhar é barato
      else this.chart.setOption(opt, { notMerge: true, lazyUpdate: true });
    });
  }

  ngOnDestroy() {
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.chart.dispose();
  }
}
