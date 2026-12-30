import {AfterViewInit, Component, DestroyRef, ElementRef, inject, input, output, signal, viewChild, viewChildren} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {HttpErrorResponse} from '@angular/common/http';
import {SharedLucideIconsModule} from '../../../shared/shared-lucide-icons.module';
import {AlmoChat, AlmoMemory} from './almo-chat.model';
import {AlmoChatService} from './almo-chat.service';

@Component({
  selector: 'app-almo-memory',
  imports: [SharedLucideIconsModule],
  templateUrl: './almo-memory.component.html',
  styleUrl: './almo-memory.component.less',
})
export class AlmoMemoryComponent implements AfterViewInit {
  readonly chat = input.required<AlmoChat>();
  readonly suggestion = input<string | null>(null);
  readonly dismiss = output<void>();
  private readonly api = inject(AlmoChatService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private readonly fields = viewChildren<ElementRef<HTMLTextAreaElement>>('note');
  protected readonly draft = signal<AlmoMemory | null>(null);
  protected readonly error = signal('');
  protected readonly conflict = signal(false);
  protected readonly saving = signal(false);
  protected readonly limit = 8;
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
        const text = includeSuggestion ? this.suggestion() : null;
        const notes = [...memory.notes];
        if (memory.enabled && notes.length < this.limit && text && !notes.includes(text)) notes.push(text);
        if (memory.enabled && !notes.length) notes.push('');
        this.draft.set({...memory, notes});
      },
      error: () => this.error.set($localize`Couldn’t load Almo’s memory. Please try again.`),
    });
  }

  protected change(patch: Partial<AlmoMemory>): void {
    this.draft.update(current => current && {...current, ...patch});
    if (!this.conflict()) this.error.set('');
  }

  protected edit(index: number, value: string): void {
    const notes = [...this.draft()!.notes];
    notes[index] = value;
    this.change({notes});
  }

  protected add(): void {
    const notes = this.draft()!.notes;
    const blank = notes.findIndex(note => !note.trim());
    if (blank < 0 && notes.length < this.limit) this.change({notes: [...notes, '']});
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
    const notes = memory.notes.map(note => note.trim()).filter(Boolean);
    this.saving.set(true);
    this.error.set('');
    this.api.saveMemory(this.chat().language, {...memory, notes}).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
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
