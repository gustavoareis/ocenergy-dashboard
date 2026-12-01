import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RealtimeStore, intervalPf } from '../../core/state/realtime.store';
import { startOfDay } from '../../core/domain/tariff';
import { ChartDirective } from '../../shared/charts/chart.directive';
import { pfOption, todayDemandOption } from './realtime-charts';
import { LiveStrip } from './live-strip';
import { Panel } from '../../shared/ui/panel';

const hm = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

@Component({
  selector: 'oc-realtime-page',
  imports: [DecimalPipe, ChartDirective, LiveStrip, Panel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './realtime-page.html',
  styleUrl: './realtime-page.scss',
})
export class RealtimePage {
  readonly rt = inject(RealtimeStore);
  readonly s = this.rt.todayStats;

  private dayStart = computed(() => startOfDay(this.rt.modbus.windowStart()));

  readonly demandOpt = computed(() =>
    todayDemandOption(
      this.rt.today(),
      { t: this.rt.modbus.windowStart(), projected: this.rt.modbus.projectedDemand() },
      this.rt.contract(),
      this.dayStart(),
    ),
  );

  readonly pfOpt = computed(() =>
    pfOption(
      this.rt.today().map((i) => [i.t, intervalPf(i)] as [number, number]),
      this.rt.contract().pfRef,
      this.dayStart(),
    ),
  );

  hm(t: number) {
    return hm.format(t);
  }
}
