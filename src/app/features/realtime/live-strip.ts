import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { EnergyStore } from '../../core/state/energy.store';
import { INTERVAL_MS } from '../../core/domain/tariff';

const hm = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

/**
 * O "agora" da instalação: potência instantânea do Modbus e a demanda que o
 * intervalo de 15 min vai fechar. O filete limão da marca vira o medidor.
 */
@Component({
  selector: 'oc-live-strip',
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="live" aria-labelledby="live-title">
      <h2 id="live-title" class="sr-only">Medição ao vivo</h2>
      @if (r(); as r) {
        <div class="now">
          <p class="label">Potência agora</p>
          <p class="reading" aria-live="off">
            <span class="num">{{ r.ptot / 1000 | number: '1.1-1' }}</span>
            <span class="unit">kW</span>
          </p>
          <svg
            class="spark"
            viewBox="0 0 200 40"
            preserveAspectRatio="none"
            role="img"
            [attr.aria-label]="
              'Potência nos últimos 10 minutos, entre ' +
              (spark().min | number: '1.1-1') +
              ' e ' +
              (spark().max | number: '1.1-1') +
              ' kW'
            "
          >
            <path [attr.d]="spark().area" class="spark-area" />
            <path [attr.d]="spark().line" class="spark-line" />
          </svg>
          <p class="spark-cap">últimos 10 min</p>
        </div>

        <div class="window">
          <div class="window-head">
            <p class="label">
              Demanda projetada do intervalo {{ windowLabel() }}
              <span class="elapsed">{{ elapsed() }} de 15:00 decorridos</span>
            </p>
            <p class="proj" [class.over]="status() === 'over'">
              <span class="num">{{ projected() | number: '1.1-1' }}</span>
              <span class="unit">kW</span>
            </p>
          </div>

          <div
            class="rule"
            role="meter"
            aria-label="Demanda projetada do intervalo"
            [attr.aria-valuenow]="projected() | number: '1.1-1'"
            aria-valuemin="0"
            [attr.aria-valuemax]="scaleMax()"
            [attr.aria-valuetext]="statusText()"
          >
            <div class="track"></div>
            <div
              class="fill"
              [class.over]="status() === 'over'"
              [style.width.%]="pct(projected())"
            ></div>
            <div class="tick" [style.left.%]="pct(contract().demandKw)">
              <span>contratada {{ contract().demandKw }} kW</span>
            </div>
            <div class="tick limit" [style.left.%]="pct(limit())">
              <span>limite {{ limit() | number: '1.0-1' }}</span>
            </div>
          </div>
          <p class="status" [attr.data-status]="status()">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
              @switch (status()) {
                @case ('ok') {
                  <path d="M3 7.5l2.5 2.5L11 4.5" />
                }
                @case ('tolerance') {
                  <path d="M7 3.5v4M7 10v.5" />
                }
                @case ('over') {
                  <path d="M4 4l6 6M10 4l-6 6" />
                }
              }
            </svg>
            {{ statusText() }}
          </p>
        </div>

        <dl class="phases">
          <div>
            <dt>Tensão de linha</dt>
            <dd>
              <span>{{ r.vab | number: '1.1-1' }}</span
              ><span>{{ r.vbc | number: '1.1-1' }}</span
              ><span>{{ r.vca | number: '1.1-1' }}</span
              ><small>V</small>
            </dd>
          </div>
          <div>
            <dt>Corrente por fase</dt>
            <dd>
              <span>{{ r.ia | number: '1.1-1' }}</span
              ><span>{{ r.ib | number: '1.1-1' }}</span
              ><span>{{ r.ic | number: '1.1-1' }}</span
              ><small>A</small>
            </dd>
          </div>
          <div>
            <dt>Fator de potência</dt>
            <dd [class.warn]="r.pf < contract().pfRef">
              <span>{{ r.pf | number: '1.2-2' }}</span>
              @if (r.pf < contract().pfRef) {
                <small>abaixo de 0,92</small>
              }
            </dd>
          </div>
          <div>
            <dt>Energia acumulada</dt>
            <dd>
              <span>{{ r.eptotFwd | number: '1.1-1' }}</span
              ><small>kWh</small>
            </dd>
          </div>
        </dl>
      } @else {
        <p class="waiting">
          @if (store.modbus.state() === 'offline') {
            Sem resposta do gateway Modbus. Confira se o serviço está ativo e a URL em
            <code>feed.config.ts</code>.
          } @else {
            Conectando ao medidor {{ store.meter().serial }}…
          }
        </p>
      }
    </section>
  `,
  styleUrl: './live-strip.scss',
})
export class LiveStrip {
  readonly store = inject(EnergyStore);
  readonly r = this.store.modbus.reading;
  readonly contract = this.store.contract;
  readonly projected = this.store.modbus.projectedDemand;
  readonly limit = computed(() => this.contract().demandKw * (1 + this.contract().tolerance));
  readonly scaleMax = computed(() => Math.ceil(this.limit() * 1.3));

  readonly status = computed(() => {
    const p = this.projected();
    if (p > this.limit()) return 'over';
    if (p > this.contract().demandKw) return 'tolerance';
    return 'ok';
  });

  readonly statusText = computed(() => {
    const gap = this.contract().demandKw - this.projected();
    switch (this.status()) {
      case 'ok':
        return `Folga de ${gap.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kW até a demanda contratada`;
      case 'tolerance':
        return 'Acima da contratada, ainda dentro da tolerância de 5%';
      default:
        return 'Vai ultrapassar o limite neste intervalo. Reduza carga agora para evitar multa';
    }
  });

  readonly windowLabel = computed(() => {
    const s = this.store.modbus.windowStart();
    return `${hm.format(s)}–${hm.format(s + INTERVAL_MS)}`;
  });

  readonly elapsed = computed(() => {
    const ms = this.store.modbus.windowProgress() * INTERVAL_MS;
    const m = Math.floor(ms / 60_000);
    const s = Math.floor((ms % 60_000) / 1000);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  });

  readonly spark = computed(() => {
    const xs = this.store.modbus.recent();
    if (xs.length < 2) return { line: '', area: '', min: 0, max: 0 };
    const vals = xs.map((x) => x.ptot / 1000);
    const min = Math.min(...vals),
      max = Math.max(...vals);
    const t0 = xs[0].t,
      span = Math.max(1, xs.at(-1)!.t - t0);
    const pad = (max - min) * 0.15 || 1;
    const y = (v: number) => 38 - ((v - min + pad) / (max - min + 2 * pad)) * 36;
    const pts = xs.map((x, i) => `${((x.t - t0) / span) * 200},${y(vals[i]).toFixed(1)}`);
    const line = 'M' + pts.join('L');
    return { line, area: `${line}L200,40L0,40Z`, min, max };
  });

  pct(v: number) {
    return Math.min(100, (v / this.scaleMax()) * 100);
  }
}
