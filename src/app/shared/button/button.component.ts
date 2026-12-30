import {EmblemComponent} from '../emblem/emblem.component';
import { Component, EventEmitter, Input, Output, TemplateRef, inject, ChangeDetectionStrategy } from '@angular/core';
import {Observable} from 'rxjs';
import {AsyncPipe} from "@angular/common";
import {Router} from "@angular/router";
import {TuiHintDirection, TuiHintDirective} from "@taiga-ui/core/portals";

@Component({
  selector: 'app-button',
  template: `
    @let loading = (loading$ | async) ?? false;
    <button
      (click)="onClick()"
      [disabled]="disabled || loading"
      [attr.aria-disabled]="!satisfiable || null"
      [type]="type"
      [attr.aria-busy]="loading"
      class="relative flex items-center justify-center w-full base"
      [class]="class + ' ' + customClass"
      [style.flex-direction]="reverse ? 'row-reverse' : 'row'"
      [style.width]="width === 'fit' ? 'fit-content' : width === 'full' ? '100%' : null"
      [style.padding]="padding"
      [style.font-size.px]="fontSize"
      [style.font-weight]="fontWeight"
      [style.color]="color"
      [style.opacity]="appearance === 'text' && disabled ? 0.5 : 1"
      [style.gap]="gap"
      [tuiHint]="hint"
      [tuiHintAppearance]="hintAppearance"
      [tuiHintDirection]="hintDirection"
      [title]="title"
      (mouseenter)="isHovered = true"
      (mouseleave)="isHovered = false"
      (focus)="isHovered = true"
      (blur)="isHovered = false"
    >
      @if (loading) {
        <app-emblem class="loader" [mono]="true" size="1.35rem" [looped]="true" />
      }

      <!-- Anything projected from outside (like <i> icons) goes here -->
      <div [style.visibility]="loading ? 'hidden' : 'visible'" class="flex items-center">
        <ng-content></ng-content>
      </div>

      <span [style.color]="loading ? 'transparent' : 'inherit'">
          {{ isHovered && hoverLabel ? hoverLabel : label }}
      </span>
    </button>
  `,
  /* Foundations, buttons: every label is weight 600, and the full-size button is about 48px high. */
  styles: [`
    .solid-button,
    .gradient-button {
      min-height: 3rem;
      padding: .75rem 1.375rem;
      font-size: 15.5px;
      font-weight: 600;
    }
  `],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    EmblemComponent,
    AsyncPipe,
    TuiHintDirective,
  ],
})
export class ButtonComponent {
  private router = inject(Router);

  @Input() loading$?: Observable<boolean>;
  @Input() label!: string;
  @Input() hoverLabel?: string;
  @Input() disabled = false;
  @Input() satisfiable = true;
  @Input() appearance: 'bw' | 'gradient' | 'solid' | 'underline' | 'text' = 'solid';
  @Input() customClass = '';
  @Input() fontSize?: number;
  @Input() fontWeight?: number;
  @Input() color?: string;
  @Input() gap?: string = '0';
  @Input() reverse?: boolean = false;
  @Input() width?: 'fit' | 'full' | 'unset' = 'unset';
  @Input() title?: string = '';
  @Input() padding?: string = '';
  @Input() type?: 'button' | 'submit' | 'reset' = 'submit';
  @Input() redirectUrl?: string;
  @Output() clickFunction = new EventEmitter<void>();

  // Hint-related inputs
  @Input() hint: string | TemplateRef<unknown> = '';
  @Input() hintAppearance = 'onDark';
  @Input() hintDirection: TuiHintDirection = 'top';

  protected isHovered = false;

  get class() {
    if (this.appearance === 'bw') {
      return 'secondary-outline-button';
    }
    if (this.appearance === 'underline') {
      return 'underline-button';
    }
    if (this.appearance === 'gradient') {
      return 'gradient-button';
    }
    if (this.appearance === 'solid') {
      return this.satisfiable ? 'solid-button' : 'solid-button incomplete-button';
    }
    return '';
  }

  onClick() {
    if (this.redirectUrl) {
      void this.router.navigate([this.redirectUrl]).then();
      return;
    }
    this.clickFunction.emit();
  }
}
