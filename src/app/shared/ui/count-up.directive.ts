import { Directive, ElementRef, effect, inject, input, OnDestroy } from '@angular/core';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Mostra um número formatado em pt-BR e, quando o valor muda (troca de período,
 * nova consolidação), conta do valor anterior até o novo.
 */
@Directive({ selector: '[ocCount]' })
export class CountUpDirective implements OnDestroy {
  readonly ocCount = input.required<number>();
  readonly decimals = input(0);

  private el = inject(ElementRef<HTMLElement>);
  private shown: number | null = null;
  private raf = 0;
  private settle?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      const target = this.ocCount();
      const fmt = new Intl.NumberFormat('pt-BR', {
        minimumFractionDigits: this.decimals(),
        maximumFractionDigits: this.decimals(),
      });
      cancelAnimationFrame(this.raf);
      clearTimeout(this.settle);
      const from = this.shown ?? 0;
      if (reduced() || !Number.isFinite(target) || Math.abs(target - from) < 1e-9) {
        this.paint(target, fmt);
        return;
      }
      const t0 = performance.now();
      const dur = 700;
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - p, 3);
        this.paint(from + (target - from) * e, fmt);
        if (p < 1) this.raf = requestAnimationFrame(step);
        else this.paint(target, fmt);
      };
      this.raf = requestAnimationFrame(step);
      // garante o valor final mesmo se o navegador pausar os frames (aba em segundo plano)
      this.settle = setTimeout(() => {
        cancelAnimationFrame(this.raf);
        this.paint(target, fmt);
      }, dur + 150);
    });
  }

  private paint(v: number, fmt: Intl.NumberFormat) {
    this.shown = v;
    this.el.nativeElement.textContent = fmt.format(v);
  }

  ngOnDestroy() {
    clearTimeout(this.settle);
    cancelAnimationFrame(this.raf);
  }
}
