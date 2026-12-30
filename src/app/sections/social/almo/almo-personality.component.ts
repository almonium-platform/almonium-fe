import {Component, DestroyRef, ElementRef, OnChanges, SimpleChanges, computed, inject, input, signal, viewChild} from '@angular/core';
import {HttpErrorResponse} from '@angular/common/http';
import {LanguageNameService} from '../../../services/language-name.service';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Subscription} from 'rxjs';
import {SharedLucideIconsModule} from '../../../shared/shared-lucide-icons.module';
import {AlmoPreferences, corrections, defaultPreferences, personalities, replyLengths} from './almo-chat.model';
import {AlmoChatService} from './almo-chat.service';

@Component({
  selector: 'app-almo-personality',
  imports: [SharedLucideIconsModule],
  templateUrl: './almo-personality.component.html',
  styleUrl: './almo-personality.component.less',
})
export class AlmoPersonalityComponent implements OnChanges {
  readonly language = input.required<string>();
  readonly chatName = input.required<string>();
  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private readonly api = inject(AlmoChatService);
  private readonly languages = inject(LanguageNameService);
  protected readonly languageName = computed(() => this.languages.getLanguageName(this.language()));
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  protected readonly draft = signal<AlmoPreferences>(defaultPreferences);
  protected readonly state = signal<'loading' | 'ready' | 'failed' | 'saving' | 'saveFailed' | 'conflict'>('loading');
  protected readonly personalities = personalities;
  protected readonly frequencies = corrections;
  protected readonly lengths = replyLengths;
  protected readonly labels = {
    FRIENDLY: $localize`Friendly`, PLAYFUL: $localize`Playful`, CURIOUS: $localize`Curious`, DIRECT: $localize`Direct`,
    ON_REQUEST: $localize`When I ask`, AS_NEEDED: $localize`As needed`, OFTEN: $localize`Often`,
    BRIEF: $localize`Brief`, REGULAR: $localize`Regular`,
  };
  protected readonly examples = {
    FRIENDLY: $localize`That sounds like a long morning. Did you catch the next train?`,
    PLAYFUL: $localize`Your train won the race today. Ready for a rematch tomorrow?`,
    CURIOUS: $localize`What happened on your way to the station?`,
    DIRECT: $localize`How did you get to work instead?`,
  };
  protected readonly briefExamples = {
    FRIENDLY: $localize`Did you catch the next one?`,
    PLAYFUL: $localize`Did the next train wait for you?`,
    CURIOUS: $localize`What held you up?`,
    DIRECT: $localize`What did you do next?`,
  };
  protected readonly hints = {
    ON_REQUEST: $localize`Almo waits for you to ask for feedback.`,
    AS_NEEDED: $localize`Almo points out mix-ups and anything that makes your meaning unclear.`,
    OFTEN: $localize`Almo suggests one useful correction when you make a mistake.`,
  };

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['language'] && !changes['language'].firstChange) {
      this.request?.unsubscribe();
      this.sheet().nativeElement.close();
    }
  }

  protected open(): void {
    const dialog = this.sheet().nativeElement;
    if (!dialog.open) dialog.showModal();
    this.request?.unsubscribe();
    this.state.set('loading');
    this.request = this.api.preferences(this.language()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: prefs => {
        this.draft.set(prefs);
        this.state.set('ready');
      },
      error: () => this.state.set('failed'),
    });
  }

  protected change(patch: Partial<AlmoPreferences>): void {
    this.draft.update(current => ({...current, ...patch}));
  }

  protected share(enabled: boolean): void {
    const {personality, sharedPersonality} = this.draft();
    this.change({useSharedPersonality: enabled, personality: enabled ? sharedPersonality : personality});
  }

  protected reset(): void {
    const {sharedPersonality, useSharedPersonality} = this.draft();
    this.draft.set({...defaultPreferences, sharedPersonality,
      personality: useSharedPersonality ? defaultPreferences.personality : sharedPersonality});
  }

  protected save(): void {
    if (this.state() === 'saving') return;
    this.state.set('saving');
    this.request = this.api.savePreferences(this.language(), this.draft()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.sheet().nativeElement.close(),
      error: (error: HttpErrorResponse) => this.state.set(error.status === 409 ? 'conflict' : 'saveFailed'),
    });
  }
}
