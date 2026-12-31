import {HttpClient, HttpErrorResponse, HttpEventType} from '@angular/common/http';
import {afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, Injector, viewChild} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {RouterLink} from '@angular/router';
import {catchError, combineLatest, distinctUntilChanged, filter, map, Observable, of, Subscription, switchMap} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {LanguageNameService} from '../../services/language-name.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';

type Mode = 'write' | 'translate' | 'imitate';
type Slot = Mode | 'practice';
interface Fix { before: string; after: string; kind: string; why: string; practice?: string | null; pattern?: string | null }
interface Review { id: string; kind: string; source: string; pattern: string }
interface Exercise { source: string; example: string }
interface Tone { text: string; why: string }
interface Feedback {
  natural: string;
  note: string;
  fixes: Fix[];
  variety?: {clue: string; why: string};
  casual: Tone;
  formal: Tone;
}

type Preview = Pick<Feedback, 'natural' | 'fixes'> & Partial<Feedback>;

@Component({
  selector: 'app-fluency',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, RouterLink],
  templateUrl: './fluency.component.html',
  styleUrl: './fluency.component.less',
})
export class FluencyComponent {
  private readonly http = inject(HttpClient);
  private readonly user = inject(UserInfoService);
  private readonly injector = inject(Injector);
  private readonly comparison = viewChild<ElementRef<HTMLElement>>('comparison');
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');
  private request?: Subscription;
  private lastCheck?: {key: string; result: Feedback};

  protected readonly names = inject(LanguageNameService);
  protected language = LanguageCode.EN;
  protected mode: Mode = 'write';
  protected exercises: Exercise[] = [];
  protected index = 0;
  protected drafts = {write: '', translate: '', imitate: '', practice: ''};
  protected practice?: {source: string; focus: string; kind: string; pattern?: string | null; previous?: Preview};
  protected reviews: Review[] = [];
  protected forgetting?: string;
  protected feedback?: Preview;
  private targets: Partial<Record<Slot, string>> = {};
  protected revealing = false;

  protected get slot(): Slot {
    return this.practice ? 'practice' : this.mode;
  }

  protected practise(fix: Fix) {
    if (this.busy || !this.feedback || !fix.practice) return;
    this.practice = {
      source: fix.practice, kind: fix.kind,
      focus: `${fix.kind}: ${fix.before} → ${fix.after}. ${fix.why}`.slice(0, 800),
      pattern: fix.pattern,
      previous: this.practice ? this.practice.previous : this.feedback,
    };
    this.drafts.practice = '';
    delete this.targets.practice;
    this.revealing = false;
    this.feedback = undefined;
    this.error = '';
    this.focusField();
  }

  protected revisit(review: Review) {
    this.practice = {...review, focus: review.pattern.replaceAll('-', ' ')};
    this.error = '';
    this.focusField();
  }

  protected forget(review: Review) {
    if (this.forgetting) return;
    this.forgetting = review.id;
    this.http.delete(this.reviewUrl + '/' + review.id, {withCredentials: true}).subscribe({
      next: () => {
        this.reviews = this.reviews.filter(item => item.id !== review.id);
        if (this.forgetting === review.id) this.forgetting = undefined;
      },
      error: () => {
        if (this.forgetting !== review.id) return;
        this.forgetting = undefined;
        this.error = $localize`Couldn’t forget this pattern. Try again.`;
      },
    });
  }

  private get reviewUrl() {
    return AppConstants.API_URL + '/fluency/' + this.language + '/reviews';
  }

  protected backToFeedback() {
    if (!this.practice || this.busy) return;
    const {previous} = this.practice;
    this.clearPractice();
    this.error = '';
    if (previous) this.show(previous);
    else this.feedback = undefined;
  }

  private clearPractice() {
    this.practice = undefined;
    this.drafts.practice = '';
    delete this.targets.practice;
    this.revealing = false;
  }

  private focusField() {
    afterNextRender(() => this.field()?.nativeElement.focus(), {injector: this.injector});
  }

  protected get target() {
    return this.targets[this.slot];
  }

  protected get showSource() {
    const task = this.exercise;
    if (!task) return false;
    const source = task.source.trim();
    if (this.target) return source !== this.target && source !== task.example.trim();
    return this.mode === 'translate' || source !== task.example.trim();
  }

  protected get matched() {
    return !!this.feedback && this.target === this.drafts[this.slot].trim();
  }

  protected retry(fromMemory: boolean) {
    if (this.busy || !this.feedback) return;
    if (fromMemory) {
      this.targets[this.slot] = this.feedback.natural.trim();
      this.drafts[this.slot] = '';
      this.hidden = true;
    } else {
      delete this.targets[this.slot];
    }
    this.feedback = undefined;
    this.revealing = false;
    this.error = '';
    this.focusField();
  }

  protected newSentence() {
    this.cancel();
    delete this.targets.write;
    this.drafts.write = '';
  }

  protected original: {text: string; marked: boolean}[] = [];
  protected hidden = false;
  protected busy: 'check' | 'prepare' | '' = '';
  protected get status() {
    return this.busy === 'check' ? $localize`Checking your phrasing…` : $localize`Preparing three sentences…`;
  }
  protected error = '';

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
    combineLatest([inject(TargetLanguageDropdownService).currentLanguage$, this.user.userInfo$]).pipe(
      map(([language, user]) => ({language, userId: user?.id,
        bridge: user?.fluentLangs.find(l => l !== language) ?? language,
        level: user?.learners.find(l => l.language === language)?.selfReportedLevel})),
      distinctUntilChanged((a, b) => a.language === b.language && a.userId === b.userId && a.bridge === b.bridge && a.level === b.level),
      switchMap(({language, userId, bridge}) => {
        this.cancel();
        this.lastCheck = undefined;
        this.targets = {};
        this.language = language;
        this.mode = 'write';
        this.drafts = {write: '', translate: '', imitate: '', practice: ''};
        this.exercises = [];
        this.index = 0;
        this.reviews = [];
        this.forgetting = undefined;
        if (!userId) return of([]);
        return this.http.get<Review[]>(this.reviewUrl, {withCredentials: true, params: {bridge}})
          .pipe(catchError(() => of([])));
      }),
      takeUntilDestroyed(),
    ).subscribe(reviews => this.reviews = Array.isArray(reviews) ? reviews : []);
  }

  protected get level() {
    return this.user.currentUserInfo?.learners.find(l => l.language === this.language)?.selfReportedLevel ?? 'B1';
  }

  protected get bridge() {
    return this.user.currentUserInfo?.fluentLangs.find(l => l !== this.language) ?? this.language;
  }

  protected get exercise() {
    return this.mode === 'write' ? undefined : this.exercises[this.index];
  }

  private cancel() {
    this.request?.unsubscribe();
    this.clearPractice();
    this.feedback = undefined;
    this.error = this.busy = '';
    this.hidden = false;
  }

  protected choose(mode: Mode) {
    if (mode === this.mode) return;
    if (this.busy === 'prepare' && !this.exercise && mode !== 'write') {
      this.mode = mode;
      return;
    }
    this.cancel();
    this.mode = mode;
    if (mode !== 'write' && !this.exercise) this.more();
  }

  protected more() {
    if (this.busy) return;
    if (this.index + 1 < this.exercises.length) {
      this.advance(this.index + 1);
      return;
    }
    this.send(this.http.post<{exercises: Exercise[]}>(AppConstants.API_URL + '/fluency/' + this.language + '/prompts',
      null, {withCredentials: true, params: {bridge: this.bridge}}), 'prepare', result => {
      this.exercises = result.exercises;
      this.advance(0);
    });
  }

  private advance(index: number) {
    this.index = index;
    delete this.targets.translate;
    delete this.targets.imitate;
    this.clearPractice();
    this.feedback = undefined;
    this.error = '';
    this.hidden = false;
    this.drafts.translate = this.drafts.imitate = '';
  }

  protected check() {
    if (this.busy) return;
    const text = this.drafts[this.slot].trim();
    if (!text) {
      this.error = $localize`Write a phrase first.`;
      return;
    }
    this.revealing = false;
    if (this.target === text) {
      this.error = '';
      this.feedback = {natural: text, fixes: []};
      return;
    }
    const body = this.practice
      ? {text, bridge: this.bridge, source: this.practice.source, focus: this.practice.focus, pattern: this.practice.pattern ?? undefined}
      : {text, bridge: this.bridge, source: this.exercise?.source, example: this.mode === 'imitate' ? this.exercise?.example : undefined};
    const key = JSON.stringify([this.level, body]);
    const response = this.lastCheck?.key === key ? of(this.lastCheck.result) :
      this.stream(body);
    this.send(response, 'check', result => {
      this.lastCheck = {key, result};
      if (this.practice) this.reviews = this.reviews.filter(review => review.pattern !== this.practice?.pattern);
      this.show(result);
    });
  }

  private stream(body: {text: string}): Observable<Feedback> {
    let offset = 0;
    let final: Feedback | undefined;
    return this.http.post(AppConstants.API_URL + '/fluency/' + this.language + '/feedback/stream', body, {
      withCredentials: true, observe: 'events', reportDownloadProgress: true, responseType: 'text',
    }).pipe(
      map(event => {
        const complete = event.type === HttpEventType.Response;
        const data = complete ? event.body : event.type === HttpEventType.DownloadProgress ? event.partialText : '';
        // Angular delivers cumulative text. A progress event can split a JSON line anywhere.
        if (data) {
          let end: number;
          while ((end = data.indexOf('\n', offset)) >= 0) {
            const frame = JSON.parse(data.slice(offset, end)) as {draft?: Preview; feedback?: Feedback};
            offset = end + 1;
            if (frame.draft) this.show(frame.draft);
            else if (frame.feedback) final = frame.feedback;
            else throw new Error('Feedback interrupted');
          }
        }
        if (complete && !final) throw new Error('Missing final feedback');
        return complete ? final : undefined;
      }),
      filter((result): result is Feedback => !!result),
    );
  }

  private show(result: Preview) {
    const animate = this.feedback?.natural !== result.natural;
    this.feedback = result;
    const text = this.drafts[this.slot].trim();
    let cursor = 0;
    this.original = [];
    for (const fix of result.fixes) {
      const start = text.indexOf(fix.before, cursor);
      this.original.push({text: text.slice(cursor, start), marked: false}, {text: fix.before, marked: true});
      cursor = start + fix.before.length;
    }
    this.original.push({text: text.slice(cursor), marked: false});
    if (animate) afterNextRender(() => this.animate(), {injector: this.injector});
  }

  private send<T>(call: Observable<T>, operation: 'check' | 'prepare', done: (result: T) => void) {
    this.error = '';
    this.busy = operation;
    this.request = call.subscribe({
      next: result => { this.busy = ''; done(result); },
      error: (e: HttpErrorResponse) => {
        this.busy = '';
        if (operation === 'check') this.feedback = undefined;
        this.error = e.status === 429 ? $localize`Take a minute, then try again.` : $localize`The trainer couldn’t answer. Please try again.`;
      },
    });
  }

  protected words(text: string) {
    return text.match(/\S+|\s+/gu) ?? [];
  }

  // Match each word once, including when a phrase moves across a line break.
  protected animate() {
    const root = this.comparison()?.nativeElement;
    if (!root || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const old = Array.from(root.querySelectorAll('.original span'));
    root.querySelectorAll('.natural span').forEach((word, i) => {
      if (!word.textContent?.trim()) return;
      const key = (node: Element) => node.textContent?.toLowerCase().replace(/\p{P}/gu, '');
      const index = old.findIndex(candidate => key(word) && key(candidate) === key(word));
      const from = index < 0 ? null : old.splice(index, 1)[0].getBoundingClientRect();
      const to = word.getBoundingClientRect();
      const transform = from ? 'translate(' + (from.x - to.x) + 'px,' + (from.y - to.y) + 'px)' : 'translateY(.6em)';
      word.animate([{transform, opacity: from ? .55 : 0}, {transform: 'none', opacity: 1}],
        {duration: 540, delay: Math.min(280, i * 22), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards'});
    });
  }
}
