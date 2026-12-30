import {ChangeDetectionStrategy, Component, computed, input, output} from '@angular/core';
import {languageName} from './summaries/summary.model';

@Component({
  selector: 'app-library-languages',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './library-languages.component.less',
  template: `
    @if (choices().length > 1 || selected()) {
      <div class="filter-group" role="group" i18n-aria-label aria-label="Reading language">
        <button type="button" class="filter-chip" [class.active]="!selected()" [attr.aria-pressed]="!selected()" (click)="choose.emit('')" i18n>Any language</button>
        @for (choice of options(); track choice.language) {
          <button type="button" class="filter-chip" [class.active]="selected() === choice.language" [attr.aria-pressed]="selected() === choice.language" (click)="choose.emit(selected() === choice.language ? '' : choice.language)"><span [attr.lang]="choice.language">{{ languageName(choice.language) }}</span><span class="filter-chip__count">{{ choice.count }}</span></button>
        }
      </div>
    }
  `,
})
export class LibraryLanguagesComponent {
  readonly choices = input.required<{language: string; count: number}[]>();
  readonly selected = input.required<string>();
  readonly choose = output<string>();
  protected readonly languageName = languageName;
  protected readonly options = computed(() => {
    const language = this.selected();
    const choices = this.choices();
    return language && !choices.some(choice => choice.language === language)
      ? [{language, count: 0}, ...choices] : choices;
  });
}
