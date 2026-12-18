import { Component, DestroyRef, computed, forwardRef, inject, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { LucideAngularModule } from 'lucide-angular';
import { externalUrl } from './sheet-config';

@Component({
  selector: 'tl-url-input',
  imports: [LucideAngularModule],
  providers: [{provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => UrlInput), multi: true}],
  template: `
    <div class="url-control">
      <input #field class="control" type="url" [id]="inputId()" [value]="value()" [disabled]="disabled()" [readOnly]="readOnly()"
        [attr.aria-label]="label()" [attr.data-column]="column()" [attr.title]="value() || null"
        (input)="update(field.value)" (blur)="touch()">
      <div class="url-control-actions">
        @if (href(); as link) {
          <a class="icon-button" [href]="link" target="_blank" rel="noopener noreferrer" [attr.aria-label]="openLabel()" title="Open in a new tab">
            <lucide-icon name="external-link" size="14"></lucide-icon>
          </a>
        } @else {
          <button class="icon-button" type="button" disabled [attr.aria-label]="openLabel()" title="Enter a valid URL to open">
            <lucide-icon name="external-link" size="14"></lucide-icon>
          </button>
        }
        <button class="icon-button" type="button" [disabled]="!href()" [attr.aria-label]="'Copy '+label()"
          [title]="feedback() || 'Copy full URL'" [class.url-copied]="feedback()==='Copied'" (click)="copy()">
          <lucide-icon [name]="feedback()==='Copied'?'check':'copy'" size="14"></lucide-icon>
        </button>
      </div>
      <span class="sr-only" role="status">{{feedback()}}</span>
    </div>
  `,
})
export class UrlInput implements ControlValueAccessor {
  readonly label = input.required<string>();
  readonly inputId = input('');
  readonly column = input<string>();
  readonly readOnly = input(false);
  readonly source = input(false);
  protected readonly value = signal('');
  protected readonly disabled = signal(false);
  protected readonly href = computed(() => this.disabled() ? null : externalUrl(this.value()));
  protected readonly openLabel = computed(() => this.source() ? 'Open Source' : 'Open '+this.label());
  protected readonly feedback = signal('');
  private timer?: ReturnType<typeof setTimeout>;
  private propagate: (value: string) => void = () => {};
  protected touch: () => void = () => {};

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  writeValue(value: string | null): void {
    this.value.set(value == null ? '' : String(value));
    this.feedback.set('');
  }

  registerOnChange(propagate: (value: string) => void): void { this.propagate = propagate; }
  registerOnTouched(touch: () => void): void { this.touch = touch; }
  setDisabledState(disabled: boolean): void { this.disabled.set(disabled); }

  protected update(value: string): void {
    this.value.set(value);
    this.feedback.set('');
    this.propagate(value);
  }

  protected async copy(): Promise<void> {
    if (!this.href()) return;
    const value = this.value();
    let message = 'Copied';
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      message = 'Unable to copy. Select the URL to copy manually.';
    }
    if (this.value() !== value) return;
    clearTimeout(this.timer);
    this.feedback.set(message);
    this.timer = setTimeout(() => this.feedback.set(''), 1600);
  }
}
