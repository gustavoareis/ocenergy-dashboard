import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { EnergyStore } from './core/state/energy.store';
import { FeedState } from './core/domain/models';

const SIDEBAR_KEY = 'oc.sidebar.collapsed';
const hm = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

@Component({
  selector: 'app-root',
  imports: [DecimalPipe, RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.scss',
  host: {
    '[class.collapsed]': 'collapsed()',
    '(document:keydown)': 'onKey($event)',
  },
})
export class App {
  readonly store = inject(EnergyStore);
  readonly contract = this.store.contract;
  readonly limit = computed(() => this.contract().demandKw * (1 + this.contract().tolerance));

  /** menu lateral recolhido; a escolha fica salva no navegador */
  readonly collapsed = signal(localStorage.getItem(SIDEBAR_KEY) === '1');

  toggle() {
    this.collapsed.update((c) => !c);
    localStorage.setItem(SIDEBAR_KEY, this.collapsed() ? '1' : '0');
  }

  onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (
      e.key === '[' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !/INPUT|SELECT|TEXTAREA/.test(t.tagName)
    )
      this.toggle();
  }

  /** relógio de 1 s só para os textos "há X s" */
  private now = signal(Date.now());

  readonly modbusFeed = computed(() => {
    const st = this.store.modbus.state();
    const r = this.store.modbus.reading();
    const ago = r ? Math.max(0, Math.round((this.now() - r.t) / 1000)) : null;
    let detail = 'aguardando leitura';
    if (st === 'offline') detail = 'gateway sem resposta';
    else if (ago != null) detail = ago < 3 ? 'leitura agora' : `leitura há ${ago} s`;
    return { state: st, detail, label: stateLabel(st) };
  });

  readonly cceeFeed = computed(() => {
    const st = this.store.ccee.state();
    const until = this.store.ccee.consolidatedUntil();
    let detail = 'carregando histórico';
    if (st === 'offline') detail = 'sem resposta da API';
    else if (until) detail = `consolidado até ${hm.format(until)}`;
    return { state: st, detail, label: stateLabel(st) };
  });

  constructor() {
    const id = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }
}

function stateLabel(st: FeedState) {
  switch (st) {
    case 'live':
      return 'conectado';
    case 'connecting':
      return 'conectando';
    case 'stale':
      return 'atrasado';
    default:
      return 'sem resposta';
  }
}
