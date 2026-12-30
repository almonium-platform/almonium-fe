import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {DatePipe} from '@angular/common';
import {HttpErrorResponse} from '@angular/common/http';
import {afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, Injector, viewChild} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {distinctUntilChanged, Subscription} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {LanguageNameService} from '../../services/language-name.service';
import {LearningActivityService} from '../../services/learning-activity.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';
import {EncountersService} from '../../shared/word-history/encounters.service';
import {WordCardComponent} from '../read/word-card/word-card.component';
import {DailyReadService, Issue, Shelf, Summary} from './daily-read.service';
import {Part, partsOf} from './reading-words';

@Component({
  selector: 'app-daily-read',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [EmblemComponent, RouterLink, DatePipe, WordCardComponent],
  templateUrl: './daily-read.component.html',
  styleUrl: './daily-read.component.less',
})
export class DailyReadComponent {
  private readonly injector = inject(Injector);
  private readonly api = inject(DailyReadService);
  private readonly history = inject(EncountersService);
  private readonly activity = inject(LearningActivityService);
  private readonly user = inject(UserInfoService);
  private readonly names = inject(LanguageNameService);
  protected readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private readonly article = viewChild<ElementRef<HTMLElement>>('story');
  private requests = new Subscription();
  protected language = LanguageCode.EN;
  protected languageName = '';
  protected shelf?: Shelf;
  protected issue?: Issue;
  protected paragraphs: Part[][] = [];
  protected selected?: {entry: string; context: string; start: number};
  protected mode: 'today' | 'history' | 'saved' = 'today';
  protected items: Summary[] = [];
  protected more = false;
  protected queue = true;
  protected highlight = false;
  protected busy = '';
  protected error = '';

  constructor() {
    inject(DestroyRef).onDestroy(() => this.reset());
    inject(TargetLanguageDropdownService).currentLanguage$.pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(language => {
        this.language = language;
        this.languageName = this.names.getLanguageName(language);
        this.today();
      });
  }

  protected get fluent() {
    return this.user.currentUserInfo?.fluentLangs.find(code => code !== this.language)
      ?? (this.language === LanguageCode.EN ? LanguageCode.UK : LanguageCode.EN);
  }

  private reset() {
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.activity.stop();
    if (this.selected) this.sheet().nativeElement.close();
    this.selected = undefined;
    this.issue = undefined;
    this.shelf = undefined;
    this.error = '';
    this.items = [];
    this.more = false;
    this.busy = '';
  }

  protected today() {
    this.reset();
    this.mode = 'today';
    this.busy = $localize`Opening today’s read…`;
    this.requests.add(this.api.shelf(this.language).subscribe({
      next: shelf => {
        this.shelf = shelf;
        this.busy = '';
        this.queue = !!shelf.candidates;
        if (shelf.today) this.read(shelf.today);
      },
      error: () => this.fail($localize`Couldn’t open today’s read.`),
    }));
  }

  protected generate() {
    this.error = '';
    this.busy = $localize`Writing your story…`;
    this.requests.add(this.api.create(this.language, this.queue).subscribe({
      next: issue => this.read(issue),
      error: (err: HttpErrorResponse) => this.fail(err.status === 409 ? $localize`Your story is still being written. Try again in a moment.`
        : err.status === 503 ? $localize`Daily Read is temporarily unavailable. This didn’t use an attempt. Please try again later.`
        : err.status === 429 ? $localize`Couldn’t finish today’s story. Come back tomorrow.` : $localize`Couldn’t write your story. Please try again.`),
    }));
  }

  protected archive(saved: boolean, append = false) {
    if (!append) this.reset();
    this.mode = saved ? 'saved' : 'history';
    this.error = '';
    this.busy = $localize`Opening earlier reads…`;
    this.requests.add(this.api.history(this.language, saved, this.items.at(-1)?.day).subscribe({
      next: page => {
        this.items.push(...page.items);
        this.more = page.more;
        this.busy = '';
      },
      error: () => this.fail($localize`Couldn’t load earlier reads.`),
    }));
  }

  protected open(item: Summary) {
    this.reset();
    this.busy = $localize`Opening story…`;
    this.requests.add(this.api.open(this.language, item.id).subscribe({
      next: issue => this.read(issue),
      error: () => this.fail($localize`Couldn’t open that story.`),
    }));
  }

  protected bookmark(issue: Issue) {
    this.error = '';
    this.busy = $localize`Updating bookmark…`;
    this.requests.add(this.api.bookmark(this.language, issue.id, !issue.bookmarked).subscribe({
      next: () => {
        issue.bookmarked = !issue.bookmarked;
        this.busy = '';
      },
      error: () => this.fail($localize`Couldn’t update this bookmark. Please try again.`),
    }));
  }

  private fail(message: string) {
    this.error = message;
    this.busy = '';
  }

  private read(issue: Issue) {
    this.issue = issue;
    this.busy = '';
    this.highlight = false;
    this.paragraphs = issue.passage.paragraphs.map(text => partsOf(text, this.language, issue.passage.words));
    this.activity.start('READ', this.language);
    // A generated story alone is never an encounter. Observe the rendered words, including after a scroll.
    const visit = crypto.randomUUID();
    const seen = new Set<string>();
    const timers = new Map<Element, ReturnType<typeof setTimeout>>();
    const observer = new IntersectionObserver(entries => {
      for (const {target, intersectionRatio} of entries) {
        clearTimeout(timers.get(target));
        const entry = target.getAttribute('data-word');
        if (!entry || intersectionRatio < .99) continue;
        timers.set(target, setTimeout(() => {
          if (document.hidden || this.selected || seen.has(entry)) return;
          seen.add(entry);
          this.history.record({language: this.language, entries: [entry], kind: 'DISPLAYED', source: 'READER',
            bookTitle: issue.passage.title, visit});
        }, 600));
      }
    }, {threshold: .99});
    const render = afterNextRender(() => {
      this.article()?.nativeElement.querySelectorAll('[data-word]').forEach((node: Element) => observer.observe(node));
    }, {injector: this.injector});
    this.requests.add(() => {
      render.destroy();
      timers.forEach(timer => clearTimeout(timer));
      observer.disconnect();
    });
  }

  protected lookUp(part: Part, context: string) {
    this.selected = {entry: part.text, context, start: part.start};
    this.sheet().nativeElement.showModal();
  }
}
