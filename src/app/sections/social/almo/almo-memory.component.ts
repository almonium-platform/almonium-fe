import {AfterViewInit, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild, viewChildren} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {HttpErrorResponse} from '@angular/common/http';
import {LanguageNameService} from '../../../services/language-name.service';
import {SharedLucideIconsModule} from '../../../shared/shared-lucide-icons.module';
import {AlmoChat, AlmoMemory, AlmoNote} from './almo-chat.model';
import {AlmoChatService} from './almo-chat.service';

type MemoryDraft = Omit<AlmoMemory, 'notes' | 'personalNotes'> & {notes: AlmoNote[]};

@Component({
  selector: 'app-almo-memory',
  imports: [SharedLucideIconsModule],
  templateUrl: './almo-memory.component.html',
  styleUrl: './almo-memory.component.less',
})
export class AlmoMemoryComponent implements AfterViewInit {
  readonly chat = input.required<AlmoChat>();
  readonly suggestion = input<AlmoNote | null>(null);
  readonly dismiss = output<void>();
  private readonly api = inject(AlmoChatService);
  private readonly languages = inject(LanguageNameService);
  protected readonly languageName = computed(() => this.languages.getLanguageName(this.chat().language));
  private readonly destroyRef = inject(DestroyRef);
  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private readonly fields = viewChildren<ElementRef<HTMLTextAreaElement>>('note');
  protected readonly draft = signal<MemoryDraft | null>(null);
  protected readonly error = signal('');
  protected readonly conflict = signal(false);
  protected readonly saving = signal(false);
  protected readonly limit = 8;
  protected readonly personalCount = computed(() => this.draft()?.notes.filter(note => note.scope === 'personal').length ?? 0);
  protected readonly scopeLabel = (number: number) => $localize`Use note ${number} in`;
  protected readonly noteLabel = (number: number) => $localize`Note ${number}`;
  protected readonly forgetLabel = (number: number) => $localize`Forget note ${number}`;

  ngAfterViewInit(): void {
    this.sheet().nativeElement.showModal();
    this.load(true);
  }

  protected load(includeSuggestion = false): void {
    this.error.set('');
    this.conflict.set(false);
    this.draft.set(null);
    this.api.memory(this.chat().language).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: memory => {
        const {personalNotes, notes, ...settings} = memory;
        const entries: AlmoNote[] = [
          ...personalNotes.map(text => ({text, scope: 'personal' as const})),
          ...notes.map(text => ({text, scope: 'language' as const})),
        ];
        const suggestion = includeSuggestion && memory.enabled ? this.suggestion() : null;
        if (suggestion && !entries.some(note => note.text === suggestion.text)
            && entries.filter(note => note.scope === suggestion.scope).length < this.limit) {
          entries.unshift(suggestion);
        }
        if (memory.enabled && !entries.length) entries.push({text: '', scope: 'personal'});
        this.draft.set({...settings, notes: entries});
      },
      error: () => this.error.set($localize`Couldn’t load Almo’s memory. Please try again.`),
    });
  }

  protected change(patch: Partial<MemoryDraft>): void {
    this.draft.update(current => current && {...current, ...patch});
    if (!this.conflict()) this.error.set('');
  }

  protected edit(index: number, patch: Partial<AlmoNote>): void {
    const notes = [...this.draft()!.notes];
    notes[index] = {...notes[index], ...patch};
    this.change({notes});
  }

  protected add(): void {
    const notes = this.draft()!.notes;
    const blank = notes.findIndex(note => !note.text.trim());
    if (blank < 0 && notes.length < 2 * this.limit) {
      this.change({notes: [...notes, {text: '', scope: this.personalCount() < this.limit ? 'personal' : 'language'}]});
    }
    requestAnimationFrame(() => {
      if (!this.destroyRef.destroyed) this.fields().at(blank < 0 ? -1 : blank)?.nativeElement.focus();
    });
  }

  protected forget(index: number): void {
    this.change({notes: this.draft()!.notes.filter((_, i) => i !== index)});
  }

  protected save(): void {
    const memory = this.draft();
    if (!memory || this.saving() || this.conflict()) return;
    const forScope = (scope: AlmoNote['scope']) => memory.notes.filter(note => note.scope === scope)
      .map(note => note.text.trim()).filter(Boolean);
    const notes = forScope('language');
    const personalNotes = forScope('personal');
    if (notes.length > this.limit || personalNotes.length > this.limit) {
      this.error.set($localize`You can save eight notes for all languages and eight for this language. Move or remove a note to continue.`);
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.api.saveMemory(this.chat().language, {...memory, notes, personalNotes}).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.sheet().nativeElement.close(),
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.conflict.set(error.status === 409);
        if (this.conflict()) this.error.set($localize`Memory changed on another device. Reload to see the latest notes.`);
        else if (error.status === 400) this.error.set($localize`Use distinct short notes without contact details, links or instructions.`);
        else this.error.set($localize`Couldn’t save memory. Please try again.`);
      },
    });
  }
}
