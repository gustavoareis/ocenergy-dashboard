import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

/** Moldura de gráfico com título, nota e botão de ampliar. */
@Component({
  selector: 'oc-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.wide]': 'wide()',
    '(document:keydown.escape)': 'expanded.set(false)',
  },
  template: `
    <article class="panel" [class.expanded]="expanded()">
      <header>
        <div>
          <h3>{{ heading() }}</h3>
          @if (note()) {
            <p>{{ note() }}</p>
          }
        </div>
        @if (expandable()) {
          <button
            type="button"
            class="icon"
            (click)="expanded.set(!expanded())"
            [attr.aria-label]="expanded() ? 'Reduzir ' + heading() : 'Ampliar ' + heading()"
            [attr.aria-expanded]="expanded()"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              @if (expanded()) {
                <path d="M4 4l8 8M12 4l-8 8" />
              } @else {
                <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9" />
              }
            </svg>
          </button>
        }
      </header>
      <ng-content />
    </article>
    @if (expanded()) {
      <div class="scrim" (click)="expanded.set(false)" aria-hidden="true"></div>
    }
  `,
})
export class Panel {
  readonly heading = input.required<string>();
  readonly note = input('');
  readonly wide = input(false);
  readonly expandable = input(true);
  readonly expanded = signal(false);
}
