import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EnergyStore, monthLabel } from '../../core/state/energy.store';
import { Period } from '../../core/domain/models';
import { ChartDirective } from '../../shared/charts/chart.directive';
import { CountUpDirective } from '../../shared/ui/count-up.directive';
import { dailyOption, demandOption, monthlyOption, reactiveOption } from './ccee-charts';
import { Panel } from '../../shared/ui/panel';

const dayHm = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const monthYear = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long' });

/** valor na URL ↔ período */
const PARAM: Record<string, Period> = { mes: 'month', ano: 'year', '12m': 'last12' };
const PARAM_OF: Record<Period, string> = { month: 'mes', year: 'ano', last12: '12m' };

@Component({
  selector: 'oc-ccee-page',
  imports: [DecimalPipe, RouterLink, ChartDirective, CountUpDirective, Panel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ccee-page.html',
  styleUrl: './ccee-page.scss',
})
export class CceePage {
  readonly store = inject(EnergyStore);
  private router = inject(Router);
  readonly k = this.store.kpis;
  readonly f = this.store.forecast;

  readonly periods: { id: Period; label: string }[] = [
    { id: 'month', label: 'Mês atual' },
    { id: 'year', label: 'Ano' },
    { id: 'last12', label: 'Últimos 12 meses' },
  ];

  readonly demandOpt = computed(() => {
    const d = this.store.demandSeries();
    return demandOption(d.points, this.store.contract(), d.daily);
  });
  readonly dailyOpt = computed(() => dailyOption(this.store.days()));
  readonly monthlyOpt = computed(() =>
    monthlyOption(this.store.monthCurves(), this.f().projection),
  );
  readonly reactiveOpt = computed(() => {
    const r = this.store.reactiveSeries();
    return reactiveOption(r.rows, r.daily, this.store.range());
  });

  readonly demandTitle = computed(() =>
    this.store.demandSeries().daily ? 'Maior demanda de cada dia' : 'Demanda em 15 minutos',
  );
  readonly demandNote = computed(() =>
    this.store.demandSeries().daily
      ? 'Dias com algum intervalo acima do limite aparecem em vermelho'
      : 'Intervalos acima do limite aparecem em vermelho',
  );

  readonly until = computed(() => {
    const t = this.store.ccee.consolidatedUntil();
    return t ? dayHm.format(t) : '';
  });

  readonly periodLabel = computed(() => {
    const { from, to } = this.store.range();
    switch (this.store.period()) {
      case 'month':
        return cap(monthYear.format(from));
      case 'year':
        return `${new Date(from).getFullYear()} até agora`;
      default:
        return `${cap(monthLabel(from))} a ${monthLabel(to)}`;
    }
  });

  readonly currentMonth = computed(() => cap(monthName.format(this.f().monthT)));
  readonly prevMonth = computed(() => {
    const d = new Date(this.f().monthT);
    return cap(monthName.format(new Date(d.getFullYear(), d.getMonth() - 1, 1)));
  });
  readonly delta = computed(() => {
    const { projected, prevTotal } = this.f();
    if (!prevTotal) return '';
    const pct = Math.round(((projected - prevTotal) / prevTotal) * 100);
    const vs = this.prevMonth().toLowerCase();
    return pct === 0 ? `igual a ${vs}` : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}% sobre ${vs}`;
  });

  constructor() {
    const p = PARAM[inject(ActivatedRoute).snapshot.queryParamMap.get('periodo') ?? ''];
    if (p) this.store.period.set(p);
  }

  setPeriod(p: Period) {
    this.store.period.set(p);
    this.router.navigate([], {
      queryParams: { periodo: p === 'month' ? null : PARAM_OF[p] },
      replaceUrl: true,
    });
  }

  fmt(t: number) {
    return dayHm.format(t);
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
