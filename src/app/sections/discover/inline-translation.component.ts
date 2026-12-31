import {ChangeDetectionStrategy, Component, computed, inject, input, OnChanges, OnDestroy, output, signal} from '@angular/core';
import {Subscription} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {LanguageNameService} from '../../services/language-name.service';
import {PassageTranslationService} from '../../services/passage-translation.service';
import {UserInfoService} from '../../services/user-info.service';
import {httpStatus} from '../../shared/http-error';
import {DiscoverLookup} from './discover.service';

@Component({
  selector: 'app-inline-translation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (available()) {
      <button type="button" [attr.aria-expanded]="open()" (click)="$event.stopPropagation(); toggle()"
              [attr.title]="description()" [attr.aria-label]="ukrainian() ? ukrainianLabel + ' · ' + description() : description()">
        @if (ukrainian()) { <span lang="uk">{{ ukrainianLabel }}</span> }
        @else { <span i18n>Translate into {{ language() }}</span> }
      </button>
      @if (open()) {
        <div aria-live="polite">
          @switch (state()) {
            @case ('loading') { <small i18n>Translating…</small> }
            @case ('guest') {
              <button type="button" (click)="$event.stopPropagation(); signIn.emit()" i18n>Sign in to translate with Google</button>
            }
            @case ('limited') { <small i18n>Translation limit reached. Try again later.</small> }
            @case ('failed') { <small i18n>Translation unavailable. Try again.</small> }
            @case ('ready') {
              <p dir="auto" [attr.lang]="lookup().translationLanguage.toLowerCase()">{{ translation() }}</p>
              @if (!supplied()?.trim()) {
                <a href="https://translate.google.com/" target="_blank" rel="noopener noreferrer"
                   (click)="$event.stopPropagation()" aria-label="Google Translate" i18n-aria-label>
                  <img class="wordmark-light" src="assets/google-translate/color.png" alt="" width="176" height="16">
                  <img class="wordmark-dark" src="assets/google-translate/white.png" alt="" width="176" height="16">
                </a>
              }
            }
          }
        </div>
      }
    }
  `,
  styles: `
    :host:empty { display: none; }
    :host { display: block; color: var(--subhead-color); font: .9rem/1.45 var(--font-family-reading); overflow-wrap: anywhere; }
    button { display: inline-flex; align-items: center; gap: .5rem; padding: .3rem 0; border: 0; background: transparent;
      color: var(--link-color); font: 500 .8rem var(--font-family-ui); cursor: pointer; }
    button[aria-expanded]::after { content: ''; width: .35rem; height: .35rem; border: solid currentColor;
      border-width: 0 1.5px 1.5px 0; transform: translateY(-.1rem) rotate(45deg); }
    button[aria-expanded=true]::after { transform: translateY(.1rem) rotate(225deg); }
    @media (pointer: coarse) { button { min-height: 44px; } }
    div { border-inline-start: 2px solid var(--control-border-color); padding-inline-start: .65rem; margin-bottom: .5rem; }
    p { margin: 0 0 .4rem; }
    small { font: .82rem var(--font-family-ui); }
    a { display: block; width: fit-content; line-height: 0; }
    img { max-width: 100%; height: auto; }
    .wordmark-dark { display: none; }
  `,
})
export class InlineTranslationComponent implements OnChanges, OnDestroy {
  readonly lookup = input.required<DiscoverLookup>();
  readonly text = input.required<string>();
  readonly supplied = input<string | null>();
  readonly privateContext = input(false);
  readonly signIn = output<void>();
  private readonly names = inject(LanguageNameService);
  private readonly translations = inject(PassageTranslationService);
  private readonly user = inject(UserInfoService);
  private request?: Subscription;
  protected readonly available = computed(() => {
    const {language, translationLanguage} = this.lookup();
    return !!this.text().trim() && !!translationLanguage && language !== translationLanguage
      && (!!this.supplied()?.trim() || Array.from(this.text()).length <= 2000);
  });
  protected readonly language = computed(() => this.names.getLanguageName(this.lookup().translationLanguage));
  protected readonly ukrainianLabel = 'Українською';
  protected readonly ukrainian = computed(() => this.lookup().translationLanguage === LanguageCode.UK);
  protected readonly description = computed(() => this.supplied()?.trim()
    ? $localize`Translate into ${this.language()}:INTERPOLATION:`
    : $localize`Translate into ${this.language()}:INTERPOLATION: with Google`);
  protected readonly open = signal(false);
  protected readonly state = signal<'idle' | 'loading' | 'ready' | 'guest' | 'limited' | 'failed'>('idle');
  protected readonly translation = signal('');

  ngOnChanges(): void {
    this.request?.unsubscribe();
    this.open.set(false);
    this.state.set('idle');
    this.translation.set('');
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }

  protected toggle(): void {
    this.open.update(value => !value);
    if (!this.open() || this.state() === 'ready' || this.state() === 'loading') return;
    const supplied = this.supplied()?.trim();
    if (supplied) {
      this.translation.set(supplied);
      this.state.set('ready');
      return;
    }
    this.state.set('loading');
    const {language, translationLanguage} = this.lookup();
    // The reader’s own sentence may come from a private import or a conversation.
    const mode = !this.user.currentUserInfo ? 'cache' : this.privateContext() ? 'reader' : 'discover';
    this.request = this.translations.translate(language, translationLanguage, [this.text()], mode).subscribe({
      next: ([line]) => {
        this.translation.set(line);
        this.state.set(line ? 'ready' : 'guest');
      },
      error: error => this.state.set(httpStatus(error) === 429 ? 'limited' : 'failed'),
    });
  }
}
