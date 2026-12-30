import {ChatShareService} from '../../social/share/chat-share.service';
import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {DirectoryService} from '../directory/directory.service';
import {HttpErrorResponse, HttpResponse} from '@angular/common/http';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {ActivatedRoute, Router, convertToParamMap, ParamMap, provideRouter} from '@angular/router';
import {BehaviorSubject, Subject, of} from 'rxjs';

import {AppHttpError} from '../../../shared/app-http-error';
import {PopupTemplateStateService} from '../../../shared/modals/popup-template/popup-template-state.service';
import {PassageTranslationService} from '../../../services/passage-translation.service';
import {LanguageCode} from '../../../models/language.enum';
import {UserInfoService} from '../../../services/user-info.service';
import {ProfileSettingsService} from '../../settings/profile/profile-settings.service';
import {DEFAULT_UI_PREFERENCES} from '../../../models/userinfo.model';
import {CardService} from '../../../services/card.service';
import {ParallelModeService} from '../parallel-mode.service';
import {ReadService} from '../read.service';
import {ReaderComponent, contextMarks, expressionPieces, glossHeadword} from './reader.component';
import {sentenceAround, wordContext} from '../word-card/word-context';
import {ReaderDomService} from './reader-dom.service';
import {PASSAGE_HIGHLIGHT} from './passage-search';
import {ReaderProgressTracker} from './reader-progress-tracker.service';

describe('ReaderComponent', () => {
  let fixture: ComponentFixture<ReaderComponent>;
  let translate: jasmine.Spy;
  let baseResponse$: Subject<HttpResponse<ArrayBuffer>>;
  let vocabulary$: Subject<never>;
  /** The address the reader opens with; a test names its query before the book loads. */
  let address: {queryParamMap: ReturnType<typeof convertToParamMap>};
  const uploadId = '01989f47-4c2a-7a10-9e5b-751983624a99';
  const upload = {id: uploadId, title: 'My Upload', author: 'A Friend', language: 'EN', readingPercentage: 0};
  let paramMap: BehaviorSubject<ParamMap>;
  let getChapters: jasmine.Spy;
  let loadText: jasmine.Spy;
  let getChapterVocabulary: jasmine.Spy;
  let tracker: {startBook: jasmine.Spy; update: jasmine.Spy; saveOnExit: jasmine.Spy};
  const chapters = [
    {id: '01989f47-4c2a-7a10-9e5b-751983624a25', sequence: 11, title: 'CHAPTER V.', analysisStatus: 'complete', cefrEstimate: 'B2', descriptions: ['A long labour ends on a stormy night.']},
    {id: '01989f47-4c2a-7a10-9e5b-751983624a26', sequence: 12, title: 'CHAPTER VI.', analysisStatus: 'complete', cefrEstimate: 'C1', descriptions: ['A letter from Geneva.']},
  ];
  const bookHtml = '<section class="chapter"><h2 class="chapter-title" id="chapter-11">CHAPTER V.</h2><p>It was on a dreary night of November.</p></section>'
    + '<section class="chapter"><h2 class="chapter-title" id="chapter-12">CHAPTER VI.</h2><p>Clerval placed the letter in my hands.</p></section>';

  beforeEach(async () => {
    translate = jasmine.createSpy('translate').and.returnValue(of(['На березі річки.']));
    baseResponse$ = new Subject<HttpResponse<ArrayBuffer>>();
    vocabulary$ = new Subject<never>();
    address = {queryParamMap: convertToParamMap({})};
    tracker = {
      startBook: jasmine.createSpy('startBook').and.returnValue(null),
      update: jasmine.createSpy('update'),
      saveOnExit: jasmine.createSpy('saveOnExit'),
    };

    paramMap = new BehaviorSubject(convertToParamMap({slug: 'modern-flirtations', sequence: '11'}));
    getChapters = jasmine.createSpy('getChapters').and.returnValue(of(chapters));
    loadText = jasmine.createSpy('loadText').and.returnValue(baseResponse$);
    getChapterVocabulary = jasmine.createSpy('getChapterVocabulary').and.callFake(() => vocabulary$);

    await TestBed.configureTestingModule({
      imports: [ReaderComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        {provide: PassageTranslationService, useValue: {translate}},
        {provide: DirectoryService, useValue: {index: of({authors: [], series: []})}},
        {
          provide: ActivatedRoute,
          useValue: {paramMap, snapshot: address},
        },
        {
          provide: ReadService,
          useValue: {
            getChapters,
            getPublicBook: () => of({
              id: '01989f47-4c2a-7a10-9e5b-751983624a25',
              title: 'Modern Flirtations',
              author: 'Catherine Sinclair',
              language: 'EN',
              cefrLevel: 'B2',
              languageVariants: [],
            }),
            getBookImport: () => of(upload),
            loadText,
            getChapterVocabulary,
          },
        },
        {provide: CardService, useValue: {getCardsInLanguage: () => of([])}},
        {provide: ParallelModeService, useValue: {mode$: new BehaviorSubject('inline'), setMode: () => undefined}},
        {provide: PopupTemplateStateService, useValue: {open: () => undefined}},
        {provide: UserInfoService, useValue: {currentUserInfo: null}},
        {provide: ProfileSettingsService, useValue: {saveUiPreferences: () => of(undefined)}},
      ],
    })
      .overrideComponent(ReaderComponent, {
        set: {
          providers: [
            ReaderDomService,
            {provide: ReaderProgressTracker, useValue: tracker},
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ReaderComponent);
  });

  function loadBook(html = bookHtml): HTMLElement {
    fixture.detectChanges();
    baseResponse$.next(new HttpResponse({status: 200, body: new TextEncoder().encode(html).buffer}));
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function selectPassage(host: HTMLElement, text: string): void {
    const paragraph = host.querySelector('.reader-content p')!;
    paragraph.textContent = text;
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    paragraph.dispatchEvent(new MouseEvent('mouseup', {bubbles: true}));
    fixture.detectChanges();
  }

  it('offers a chapter link for a signed-in reader selecting a published passage', () => {
    const host = loadBook();
    const open = spyOn(TestBed.inject(ChatShareService), 'open').and.resolveTo();
    const text = 'It was on a dreary night of November.';
    selectPassage(host, text);
    expect(host.querySelector('.share-passage')).toBeNull();
    Object.assign(fixture.componentInstance, {signedIn: true});
    selectPassage(host, text);
    host.querySelector<HTMLButtonElement>('.share-passage')!.click();
    expect(open).toHaveBeenCalledOnceWith('/books/modern-flirtations/11?passage=' + encodeURIComponent(text));
    Object.assign(fixture.componentInstance, {bookSlug: null});
    selectPassage(host, text);
    expect(host.querySelector('.share-passage')).toBeNull();
  });

  it('translates longer selections only on request and drops stale responses', () => {
    const host = loadBook();
    Object.assign(fixture.componentInstance, {signedIn: true});
    const pending = new Subject<string[]>();
    translate.and.returnValues(pending, of(['На березі річки.']));
    const text = 'I sat on the river bank opposite the bank where I keep my money. Then I walked home.';
    selectPassage(host, text);
    expect(translate).not.toHaveBeenCalled();
    const action = () => host.querySelector<HTMLButtonElement>('.selection-actions button')!.click();
    action();
    expect(translate).toHaveBeenCalledOnceWith(LanguageCode.EN, LanguageCode.UK, [text], 'reader');
    selectPassage(host, 'By the river bank.');
    pending.next(['stale']);
    fixture.detectChanges();
    expect(host.textContent).not.toContain('stale');
    action();
    fixture.detectChanges();
    expect(host.querySelector('.selection-lookup p')?.textContent).toBe('На березі річки.');
    expect(host.querySelector('.selection-lookup .lookup-action')).toBeTruthy();
    host.querySelector<HTMLButtonElement>('.selection-lookup .dismiss')!.click();
    fixture.detectChanges();
    expect(host.querySelector('.selection-lookup')).toBeNull();
  });

  it('offers sign-in and handles oversized selections without sending text', () => {
    const host = loadBook();
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    selectPassage(host, 'Are you there?');
    host.querySelector<HTMLButtonElement>('.selection-actions button')!.click();
    expect(navigate).toHaveBeenCalledWith(['/auth'], {fragment: 'sign-in'});
    selectPassage(host, 'a'.repeat(2001));
    expect(host.querySelector('.selection-lookup')?.textContent).toContain('2,000');
    expect(translate).not.toHaveBeenCalled();
    window.getSelection()?.removeAllRanges();
  });

  it('reads the reader’s own upload as a library book is read: chapters, words, author and a place kept on the account', () => {
    paramMap.next(convertToParamMap({id: uploadId, sequence: '11'}));
    const host = loadBook();
    const source = {importId: uploadId};
    expect(getChapters).toHaveBeenCalledOnceWith(source);
    expect(loadText).toHaveBeenCalledOnceWith(source);
    expect(getChapterVocabulary).toHaveBeenCalledWith(source, 11);
    expect(tracker.startBook).toHaveBeenCalledOnceWith(`private:${uploadId}`, source);
    expect(host.querySelector('.chapter-head__book')?.textContent).toContain('A Friend');
    expect(host.querySelector('app-chapter-vocabulary')).not.toBeNull();
    expect(host.querySelector('app-certificate-moment')).toBeNull();
  });

  it('says plainly that a book its text answers 451 for is not available in the reader’s country', () => {
    fixture.detectChanges();
    baseResponse$.error(new AppHttpError(new HttpErrorResponse({status: 451, error: {success: false, message: 'This book isn’t available in your country.'}})));
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('app-unavailable-in-country')?.textContent).toContain('This book isn’t available in your country');
    expect(host.querySelector('a[href="/read"]')?.textContent).toContain('Back to the shelf');
    expect(host.querySelector('.error-message')).toBeNull();
    expect(host.querySelector('.pagination-controls')).toBeNull();
  });

  it('opens a reader note under its phrase, marks the phrase open, and closes it on Escape', () => {
    const html = '<section class="chapter"><h2 class="chapter-title" id="chapter-11">CHAPTER V.</h2>'
      + '<p>Mr. Kirwin is <span class="almonium-gloss" role="button" tabindex="0" data-gloss-note="A local official.">a magistrate</span>; and you are.</p></section>';
    const host = loadBook(html);
    const mark = host.querySelector<HTMLElement>('.almonium-gloss')!;
    mark.click();
    fixture.detectChanges();
    const note = host.querySelector<HTMLElement>('.gloss-note')!;
    expect(note.textContent).toContain('A local official.');
    expect(note.querySelector('.gloss-note__look-up')?.textContent).toContain('magistrate');
    expect(mark.classList).toContain('is-open');
    expect(mark.getAttribute('aria-expanded')).toBe('true');

    window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    fixture.detectChanges();
    expect(host.querySelector('.gloss-note')).toBeNull();
    expect(mark.classList).not.toContain('is-open');
  });

  it('closes a reader note on a click outside it, and Look up opens the word card in the rail', () => {
    const html = '<section class="chapter"><h2 class="chapter-title" id="chapter-11">CHAPTER V.</h2>'
      + '<p>Mr. Kirwin is <span class="almonium-gloss" role="button" tabindex="0" data-gloss-note="A local official.">a magistrate</span>; and you are.</p></section>';
    const host = loadBook(html);
    const component = fixture.componentInstance as unknown as {railView: string; wordCard: {entry: string} | null};
    host.querySelector<HTMLElement>('.almonium-gloss')!.click();
    fixture.detectChanges();
    document.body.click();
    fixture.detectChanges();
    expect(host.querySelector('.gloss-note')).toBeNull();

    host.querySelector<HTMLElement>('.almonium-gloss')!.click();
    fixture.detectChanges();
    host.querySelector<HTMLElement>('.gloss-note__look-up')!.click();
    fixture.detectChanges();
    expect(host.querySelector('.gloss-note')).toBeNull();
    expect(component.railView).toBe('card');
    expect(component.wordCard?.entry).toBe('magistrate');
  });

  it('opens the chapter cast from a brief and switches back to navigation', () => {
    const cast = JSON.stringify([
      {name: 'Victor', aliases: ['Vic'], reminder: 'A student.', mentioned: true},
      {name: 'Walton', aliases: [], reminder: 'An explorer.', mentioned: false},
    ]);
    const host = loadBook(bookHtml.replace('<section', `<section data-character-cast='${cast}'`)
      .replace('It was', '<span class="almonium-character" data-character-name="Victor" data-character-reminder="A student.">Vic</span> was'));
    host.querySelector<HTMLElement>('.almonium-character')!.click();
    fixture.detectChanges();
    host.querySelector<HTMLElement>('.gloss-note__look-up')!.click();
    fixture.detectChanges();
    expect(host.querySelector('.gloss-note')).toBeNull();
    const groups = host.querySelectorAll('.cast-group');
    expect(groups[0].textContent).toContain('In this chapter');
    expect(groups[0].textContent).toContain('also Vic');
    expect(groups[1].textContent).toContain('Met earlier');
    expect(groups[1].textContent).toContain('An explorer.');
    host.querySelector<HTMLElement>('.contents-tabs button')!.click();
    fixture.detectChanges();
    expect(host.querySelectorAll('.content-map__row').length).toBe(2);
  });

  it('opens an annotated name from a click or keyboard and leaves selected text to lookup', () => {
    const html = '<section class="chapter"><h2 class="chapter-title" id="chapter-11">CHAPTER V.</h2>'
      + '<p><span class="almonium-character" tabindex="0" data-character-name="Victor Frankenstein" '
      + 'data-character-reminder="The stranger who tells Walton his story."><span data-sense-id="example">Victor</span></span> spoke.</p></section>';
    const host = loadBook(html);
    const mark = host.querySelector<HTMLElement>('.almonium-character')!;
    const selected = window.getSelection()!;
    selected.selectAllChildren(mark);
    try {
      mark.click();
      fixture.detectChanges();
      expect(host.querySelector('.gloss-note')).toBeNull();
    } finally {
      selected.removeAllRanges();
    }
    mark.querySelector<HTMLElement>('[data-sense-id]')!.click();
    fixture.detectChanges();
    const note = host.querySelector('.gloss-note')!;
    expect(note.textContent).toContain('Character');
    expect(note.textContent).toContain('Victor Frankenstein');
    expect(note.textContent).toContain('The stranger who tells Walton his story.');
    expect(note.querySelector('.gloss-note__look-up')).toBeNull();
    const key = new KeyboardEvent('keydown', {key: 'Escape'});
    window.dispatchEvent(key);
    mark.dispatchEvent(new KeyboardEvent('keydown', {key: ' ', bubbles: true, cancelable: true}));
    fixture.detectChanges();
    expect(mark.getAttribute('aria-expanded')).toBe('true');
  });

  it('ends a first chapter by asking for the rest, and only where nothing follows it', () => {
    const service = TestBed.inject(ReadService) as unknown as {getPublicBook: () => unknown};
    const sampled = {id: '01989f47-4c2a-7a10-9e5b-751983624a25', title: 'Modern Flirtations', author: 'Catherine Sinclair', language: 'EN', cefrLevel: 'B1', languageVariants: [], sample: {chapters: 1, of: 21, next: 13}};
    service.getPublicBook = () => of(sampled);
    const host = loadBook();
    expect(host.querySelector('app-rest-ask')).toBeNull();
    paramMap.next(convertToParamMap({slug: 'modern-flirtations', sequence: '12'}));
    fixture.detectChanges();
    expect(host.querySelector('app-rest-ask')?.textContent).toContain('That was chapter 1 of 21.');
    expect(host.querySelector('.chapter-end__account')).toBeNull();
  });

  it('shows the chapter the route names: a four-line header, its text, and the next chapter after it', () => {
    const host = loadBook();
    expect(host.querySelector('.chapter-head__book')?.textContent).toContain('Modern Flirtations');
    expect(host.querySelector('.chapter-head__book')?.textContent).not.toContain('B2');
    expect(host.querySelector('.chapter-head__place')?.textContent).toContain('1 of 2');
    expect(host.querySelector('.chapter-head__place')?.textContent).toContain('Estimated B2');
    expect(host.querySelector('.chapter-head__title')?.textContent).toBe('Chapter V');
    expect(host.querySelector('.chapter-head__description')?.textContent).toContain('A long labour ends');
    expect(host.querySelector('.reader-content')?.textContent).toContain('dreary night');
    expect(host.querySelector('.reader-content')?.textContent).not.toContain('Clerval');
    expect(host.querySelector('.reader-content h2')).toBeNull();
    const next = host.querySelector<HTMLAnchorElement>('.chapter-end__link--next')!;
    expect(next.getAttribute('href')).toBe('/books/modern-flirtations/12');
    expect(next.textContent).toContain('Estimated C1');
    expect(next.textContent).toContain('A letter from Geneva.');
    expect(host.querySelector('.chapter-end__link--previous')).toBeNull();
    expect(host.querySelector('.chapter-end__account')?.textContent).toContain('Your place is kept on this device');
    expect(document.title).toContain('Chapter V — Modern Flirtations (English, B2)');
  });

  it('shows the edition level beside the book when the chapter has a different estimate', () => {
    paramMap.next(convertToParamMap({slug: 'modern-flirtations', sequence: '12'}));
    const host = loadBook();
    expect(host.querySelector('.chapter-head__book')?.textContent).toContain('B2');
    expect(host.querySelector('.chapter-head__place')?.textContent).toContain('Estimated C1');
  });

  it('starts a new reader at the story when the front door meets a preface', () => {
    const withPreface = bookHtml.replace('<section class="chapter">', '<section class="chapter" data-front="true">');
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    address.queryParamMap = convertToParamMap({resume: '1'});
    loadBook(withPreface);
    expect(navigate).toHaveBeenCalledOnceWith(['/books', 'modern-flirtations', '12'], {queryParams: {resume: 1}, replaceUrl: true});
  });

  it('opens a preface that was asked for by its own link', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const host = loadBook(bookHtml.replace('<section class="chapter">', '<section class="chapter" data-front="true">'));
    expect(navigate).not.toHaveBeenCalled();
    expect(host.querySelector('.reader-content')?.textContent).toContain('dreary night');
  });

  it('lists every chapter as a link with its level, describing only the current one', () => {
    const host = loadBook();
    const component = fixture.componentInstance as unknown as {contentsOpen: boolean; cdRef: {markForCheck(): void}};
    component.contentsOpen = true;
    component.cdRef.markForCheck();
    fixture.detectChanges();
    const rows = host.querySelectorAll<HTMLAnchorElement>('.content-map__row');
    expect(rows.length).toBe(2);
    expect(rows[0].classList.contains('is-current')).toBeTrue();
    expect(rows[0].getAttribute('aria-current')).toBe('page');
    expect(rows[1].getAttribute('href')).toBe('/books/modern-flirtations/12');
    expect(rows[1].querySelector('.content-map__level')?.textContent).toBe('C1');
    expect(rows[1].querySelector('.content-map__name')?.textContent).toBe('Chapter VI');
    expect(rows[1].textContent).not.toContain('Estimated');
  });

  it('names the part of a chapter cut by size and lists the parts under it', () => {
    const row = (sequence: number, title: string, part?: {first: number; number: number; count: number}) =>
      ({...chapters[0], id: `01989f47-4c2a-7a10-9e5b-7519836240${sequence}`, sequence, title, ...(part ? {part} : {})});
    getChapters.and.returnValue(of([
      row(10, 'Amok'),
      row(11, 'Der Amokläufer', {first: 11, number: 1, count: 2}), row(12, '', {first: 11, number: 2, count: 2}),
      row(13, 'Phantastische Nacht', {first: 13, number: 1, count: 2}), row(14, '', {first: 13, number: 2, count: 2}),
    ]));
    paramMap.next(convertToParamMap({slug: 'modern-flirtations', sequence: '12'}));
    const section = (key: number, title: string) => `<section class="chapter"><h2 class="chapter-title" id="chapter-${key}">${title}</h2><p>Text.</p></section>`;
    const host = loadBook(section(10, 'Amok') + section(11, 'Der Amokläufer') + section(12, 'Chapter 3') + section(13, 'Phantastische Nacht') + section(14, 'Chapter 5'));
    expect(host.querySelector('.chapter-head__place')?.textContent?.replace(/\s+/g, ' ')).toContain('2 of 3 · Part 2 of 2 · Estimated B2');
    expect(host.querySelector('.chapter-head__title')?.textContent).toBe('Der Amokläufer');
    expect(host.querySelector('.chapter-end__link--previous span')?.textContent).toBe('Der Amokläufer');
    expect(host.querySelector('.chapter-end__link--next span')?.textContent).toBe('Phantastische Nacht');
    expect(document.title).toContain('Der Amokläufer · Part 2 — ');

    const component = fixture.componentInstance as unknown as {contentsOpen: boolean; cdRef: {markForCheck(): void}};
    component.contentsOpen = true;
    component.cdRef.markForCheck();
    fixture.detectChanges();
    const names = () => Array.from(host.querySelectorAll('.content-map__name'), name => name.textContent);
    expect(names()).toEqual(['Amok', 'Der Amokläufer', 'Part 1', 'Part 2', 'Phantastische Nacht']);
    expect(host.querySelector('.content-map__row.is-current')?.textContent).toContain('Part 2');
    host.querySelectorAll<HTMLButtonElement>('.content-map__row--parts')[1].click();
    fixture.detectChanges();
    expect(names()).toEqual(['Amok', 'Der Amokläufer', 'Part 1', 'Part 2', 'Phantastische Nacht', 'Part 1', 'Part 2']);
  });

  it('turns to the next chapter when the arrow is pressed at the end of this one', () => {
    loadBook();
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.resolveTo(true);
    const component = fixture.componentInstance as unknown as {isAtScrollBottom: boolean; nextPage(): void; canGoForward: boolean};
    component.isAtScrollBottom = true;
    expect(component.canGoForward).toBeTrue();
    component.nextPage();
    expect(navigate).toHaveBeenCalledWith(['/books', 'modern-flirtations', '12'], {queryParams: {}});
  });

  it('opens a listed word as the card in the rail, with a way back to the list', () => {
    const host = loadBook();
    const component = fixture.componentInstance as unknown as {
      toggleWords(): void; railView: string; openWordFromList(word: unknown): void; railFromWords: boolean;
    };
    component.toggleWords();
    fixture.detectChanges();
    expect(component.railView).toBe('words');
    expect(host.querySelector('.reader-rail app-chapter-vocabulary')).not.toBeNull();
    component.openWordFromList({lemma: 'dreary', surface: 'dreary', context: '…It was on a dreary night.…', blockId: 'c11.p1'});
    fixture.detectChanges();
    expect(component.railView).toBe('card');
    expect(component.railFromWords).toBeTrue();
    expect(host.querySelector('.reader-rail__back')).not.toBeNull();
    expect(host.querySelector('.reader-rail app-chapter-vocabulary')).toBeNull();
  });

  it('selects every sentence of the group on click, on both sides, and clears on a second click or Esc', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      currentParallelMode: string; isParallelViewActive: boolean;
      readerContentRef: {nativeElement: HTMLElement}; onContentClick(event: Event): void; handleKeyboardEvent(event: KeyboardEvent): void; isLoading: boolean;
    };
    component.isLoading = false;
    const content = document.createElement('div');
    content.className = 'reader-content';
    content.innerHTML = '<p><span data-alignment="11-2-0">One.</span><span data-alignment="11-2-0">Two.</span> Plain. <span data-alignment="11-2-1">Other.</span></p>'
      + '<p><span class="companion-source"><span class="segment"><span data-alignment="11-2-0">Both.</span></span></span></p>';
    component.readerContentRef = {nativeElement: content};
    component.isParallelViewActive = true;
    content.addEventListener('click', event => component.onContentClick(event));
    for (const mode of ['side', 'inline', 'demand']) {
      component.currentParallelMode = mode;
      (content.firstElementChild!.firstElementChild as HTMLElement).click();
      expect(content.querySelectorAll('.is-aligned-current').length).withContext(mode).toBe(3);
      expect(content.querySelector('[data-alignment="11-2-1"]')?.classList.contains('is-aligned-current')).toBeFalse();
      (content.firstElementChild!.firstElementChild as HTMLElement).click();
      expect(content.querySelectorAll('.is-aligned-current').length).withContext(`${mode} again`).toBe(0);
    }
    (content.firstElementChild!.firstElementChild as HTMLElement).click();
    expect(content.querySelectorAll('.is-aligned-current').length).toBe(3);
    component.handleKeyboardEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    expect(content.querySelectorAll('.is-aligned-current').length).toBe(0);
    const selection = window.getSelection()!;
    const range = document.createRange();
    document.body.appendChild(content);
    (content.firstElementChild!.firstElementChild as HTMLElement).click();
    range.selectNodeContents(content.querySelector('[data-alignment="11-2-1"]')!);
    // Chrome keeps one range: a caret another spec left behind would make this addRange a no-op.
    selection.removeAllRanges();
    selection.addRange(range);
    content.querySelector<HTMLElement>('[data-alignment="11-2-1"]')!.click();
    expect(content.querySelectorAll('.is-aligned-current').length).toBe(3);
    selection.removeAllRanges();
    content.remove();
  });

  it('keeps a guest\'s sentence-pairs switch for the visit and a member\'s on the account', () => {
    fixture.detectChanges();
    const userInfo = TestBed.inject(UserInfoService) as unknown as {currentUserInfo: unknown; updateUserInfo?: jasmine.Spy};
    const profileSettings = TestBed.inject(ProfileSettingsService);
    const save = spyOn(profileSettings, 'saveUiPreferences').and.returnValue(of(undefined));
    const component = fixture.componentInstance as unknown as {showPairs: boolean; toggleShowPairs(): void};
    expect(component.showPairs).toBeFalse();
    component.toggleShowPairs();
    expect(component.showPairs).toBeTrue();
    expect(save).not.toHaveBeenCalled();

    const preferences = structuredClone(DEFAULT_UI_PREFERENCES);
    userInfo.currentUserInfo = {uiPreferences: preferences};
    userInfo.updateUserInfo = jasmine.createSpy('updateUserInfo');
    component.toggleShowPairs();
    expect(component.showPairs).toBeFalse();
    expect(userInfo.updateUserInfo).toHaveBeenCalledWith({uiPreferences: jasmine.objectContaining({reader: jasmine.objectContaining({showPairs: false})})});
    expect(save).toHaveBeenCalledWith(jasmine.objectContaining({reader: jasmine.objectContaining({showPairs: false}), navbar: preferences.navbar}));
    // The stored preferences are not mutated in place: the copy carries the change.
    expect(preferences.reader.showPairs).toBeFalse();
    component.toggleShowPairs();
    expect(save).toHaveBeenCalledWith(jasmine.objectContaining({reader: jasmine.objectContaining({showPairs: true})}));
  });

  it('opens one companion block under the paragraph in on-demand mode and closes it with the selection', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      currentParallelMode: string; isParallelViewActive: boolean;
      readerContentRef: {nativeElement: HTMLElement}; onContentClick(event: Event): void; clearSelection(): boolean;
    };
    const content = document.createElement('div');
    content.innerHTML = '<p><span class="segment" data-pair="0"><span data-alignment="11-2-0">One.</span> <span data-alignment="11-2-1">Two.</span></span>'
      + '<span class="companion-source"><span class="segment" lang="uk"><span data-alignment="11-2-0">Раз.</span> <span data-alignment="11-2-1">Два.</span></span></span></p>';
    component.readerContentRef = {nativeElement: content};
    component.isParallelViewActive = true;
    component.currentParallelMode = 'demand';
    content.addEventListener('click', event => component.onContentClick(event));
    content.querySelector<HTMLElement>('[data-alignment="11-2-0"]')!.click();
    expect(content.querySelector('[data-alignment="11-2-0"] + .companion-block')?.textContent).toBe('Раз.');
    content.querySelector<HTMLElement>('[data-alignment="11-2-1"]')!.click();
    expect(content.querySelectorAll('.companion-block').length).toBe(1);
    expect(content.querySelector('.companion-block')?.textContent).toBe('Два.');
    expect(component.clearSelection()).toBeTrue();
    expect(content.querySelector('.companion-block')).toBeNull();
    expect(component.clearSelection()).toBeFalse();
  });

  describe('opened at a passage', () => {
    const sentence = 'The rain pattered dismally against the panes.';
    const filler = '<p>It was on a dreary night of November that I beheld the accomplishment of my toils.</p>'.repeat(120);
    const longChapter = `<section class="chapter"><h2 class="chapter-title" id="chapter-11">CHAPTER V.</h2>${filler}<p>My candle was nearly burnt out. ${sentence} I saw the dull yellow eye open.</p>${filler}</section>`
      + '<section class="chapter"><h2 class="chapter-title" id="chapter-12">CHAPTER VI.</h2><p>Clerval placed the letter in my hands.</p></section>';
    const painted = (): string[] => (Array.from(CSS.highlights.get(PASSAGE_HIGHLIGHT) ?? []) as Range[]).map(range => range.toString());
    let navigate: jasmine.Spy;

    beforeEach(() => {
      navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    });

    afterEach(() => CSS.highlights.delete(PASSAGE_HIGHLIGHT));

    it('scrolls to the sentence, tints it, and takes the passage out of the address', () => {
      address.queryParamMap = convertToParamMap({passage: sentence});
      const host = loadBook(longChapter);
      const wrapper = host.querySelector<HTMLElement>('.reader-content-wrapper')!;
      expect(wrapper.scrollTop).toBeGreaterThan(0);
      expect(painted()).toEqual([sentence]);
      const shown = CSS.highlights.get(PASSAGE_HIGHLIGHT)!.values().next().value as Range;
      const top = shown.getBoundingClientRect().top - wrapper.getBoundingClientRect().top;
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(wrapper.clientHeight);
      expect(navigate).toHaveBeenCalledOnceWith([], jasmine.objectContaining({queryParams: {passage: null}, queryParamsHandling: 'merge', replaceUrl: true}));
    });

    /** The reader scrolls by hand, after the pause in which the reader ignores the scroll it made itself. */
    async function scrollBy(wrapper: HTMLElement, distance: number): Promise<void> {
      await new Promise(resolve => setTimeout(resolve, 200));
      wrapper.scrollTop += distance;
      wrapper.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
    }

    it('does not move the reader’s place: nothing is kept on arrival, on looking around the sentence, or on leaving', async () => {
      address.queryParamMap = convertToParamMap({passage: sentence});
      const host = loadBook(longChapter);
      const wrapper = host.querySelector<HTMLElement>('.reader-content-wrapper')!;
      await scrollBy(wrapper, wrapper.clientHeight / 2);
      expect(painted()).toEqual([sentence]);
      // Closing the tab (`beforeunload`), then leaving the page.
      fixture.componentInstance.unloadNotification();
      fixture.destroy();
      expect(tracker.update).not.toHaveBeenCalled();
      expect(tracker.saveOnExit).not.toHaveBeenCalled();
      expect(painted()).toEqual([]);
    });

    it('keeps the place again, and drops the tint, once the reader turns the page', () => {
      address.queryParamMap = convertToParamMap({passage: sentence});
      loadBook(longChapter);
      expect(tracker.update).not.toHaveBeenCalled();
      window.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight'}));
      fixture.detectChanges();
      expect(painted()).toEqual([]);
      expect(tracker.update).toHaveBeenCalled();
      expect(tracker.update.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({chapter: 11}));
      fixture.destroy();
      expect(tracker.saveOnExit).toHaveBeenCalled();
    });

    it('keeps the place again once the reader has scrolled a whole page on from the sentence', async () => {
      address.queryParamMap = convertToParamMap({passage: sentence});
      const host = loadBook(longChapter);
      const wrapper = host.querySelector<HTMLElement>('.reader-content-wrapper')!;
      await scrollBy(wrapper, wrapper.clientHeight + 10);
      expect(painted()).toEqual([]);
      expect(tracker.update).toHaveBeenCalled();
    });

    it('opens the chapter as usual, with no error, when it does not hold the sentence, and still keeps no place', () => {
      address.queryParamMap = convertToParamMap({passage: 'A sentence this chapter never had.'});
      const host = loadBook(longChapter);
      expect(host.querySelector('.reader-content-wrapper')!.scrollTop).toBe(0);
      expect(host.querySelector('.chapter-head__title')?.textContent).toContain('Chapter V');
      expect(host.querySelector('.reader-content')?.textContent).toContain('My candle was nearly burnt out.');
      expect(host.querySelector('.error-message')).toBeNull();
      expect(painted()).toEqual([]);
      expect(tracker.update).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledOnceWith([], jasmine.objectContaining({queryParams: {passage: null}}));
    });

    it('keeps the place as ever on a visit that names no passage', () => {
      loadBook(longChapter);
      expect(tracker.update).toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      fixture.destroy();
      expect(tracker.saveOnExit).toHaveBeenCalled();
    });
  });
});

describe('glossHeadword', () => {
  it('is the one word of the phrase, after an article', () => {
    expect(glossHeadword('a magistrate')).toBe('magistrate');
    expect(glossHeadword('eyry')).toBe('eyry');
    expect(glossHeadword("the ne'er-do-well,")).toBe("ne'er-do-well");
  });

  it('is absent for a longer phrase', () => {
    expect(glossHeadword('in some degree')).toBeNull();
  });
});

describe('expressionPieces', () => {
  const page = (html: string) => {
    const host = document.createElement('div');
    host.innerHTML = html;
    return host;
  };
  const turn = 'data-sense-id="12345678-1234-1234-1234-123456789abc"';
  const the = 'data-sense-id="22345678-1234-1234-1234-123456789abc"';

  it('finds the other pieces of a separated expression in the same paragraph only', () => {
    const host = page(`<p>She <span ${turn} data-sense-unit="1">turned</span> <span ${the}>the</span> job <span ${turn} data-sense-unit="1">down</span>,`
      + ` then <span ${turn} data-sense-unit="2">turned</span> him <span ${turn} data-sense-unit="2">down</span>.</p>`
      + `<p>He <span ${turn} data-sense-unit="1">turns</span> it <span ${turn} data-sense-unit="1">down</span>.</p>`);
    const pieces = host.querySelectorAll<HTMLElement>('[data-sense-unit]');
    expect(expressionPieces(pieces[1]).map(piece => piece.textContent)).toEqual(['turned', 'down']);
    expect(expressionPieces(pieces[1])).toEqual([pieces[0], pieces[1]]);
    expect(expressionPieces(pieces[2])).toEqual([pieces[2], pieces[3]]);
    expect(expressionPieces(pieces[5])).toEqual([pieces[4], pieces[5]]);
  });

  it('leaves a word that stands by itself alone', () => {
    const host = page(`<p>She took <span ${the}>the</span> job and <span ${the}>the</span> car.</p>`);
    expect(expressionPieces(host.querySelector<HTMLElement>('[data-sense-id]')!)).toEqual([]);
  });

  it('places every piece in the quoted sentence', () => {
    const paragraph = 'It rained. She turned the job down. He left.';
    const tapped = paragraph.indexOf('down');
    const place = wordContext(paragraph, 'down', tapped);
    expect(place.context).toBe('She turned the job down.');
    expect(contextMarks(place, tapped, [{index: paragraph.indexOf('turned'), length: 6}, {index: tapped, length: 4}]))
      .toEqual([{start: 4, length: 6}, {start: 19, length: 4}]);
    expect(contextMarks(place, tapped, [{index: tapped, length: 4}])).toBeUndefined();
    expect(contextMarks(place, tapped, [{index: 0, length: 2}, {index: tapped, length: 4}])).toBeUndefined();
  });
});

describe('sentenceAround', () => {
  it('offers original-derived translations honestly and lets readers hide them', () => {
    interface Variant {editionSlug: string; editionType: string; language?: string; sourceEditionSlug?: string}
    const component = Object.create(ReaderComponent.prototype) as {
      primaryEdition: Variant; parallelVersions: Variant[]; includeOtherEditionTranslations: boolean;
      companionSlug: string | null; selectOption: jasmine.Spy;
      hasOtherEditionTranslations: boolean; availableEditions: Variant[];
      editionLabel(edition: Variant): string; toggleOtherEditionTranslations(): void;
    };
    component.primaryEdition = {editionSlug: 'b2', editionType: 'adaptation'};
    const original = {editionSlug: 'original', editionType: 'original', language: 'EN'};
    const inherited = {editionSlug: 'uk', editionType: 'machine_translation', sourceEditionSlug: 'original', language: 'UK'};
    const direct = {editionSlug: 'b2-uk', editionType: 'machine_translation', sourceEditionSlug: 'b2', language: 'UK'};
    component.parallelVersions = [original, inherited, direct];
    component.includeOtherEditionTranslations = true;
    component.companionSlug = 'uk';
    component.selectOption = jasmine.createSpy();
    expect(component.hasOtherEditionTranslations).toBeTrue();
    expect(component.editionLabel(inherited)).toContain('not this adaptation');
    component.toggleOtherEditionTranslations();
    expect(component.availableEditions).toEqual([original, direct]);
    expect(component.selectOption).toHaveBeenCalledWith(null);
    component.toggleOtherEditionTranslations();
    component.companionSlug = null;
    expect(component.availableEditions).toEqual([original, inherited, direct]);
  });

  it('keeps the selected occurrence when cutting a sentence or a long excerpt', () => {
    const paragraph = 'A bank. 🙂 The river bank by the bank. Later.';
    expect(wordContext(paragraph, 'bank', paragraph.lastIndexOf('bank')))
      .toEqual({context: '🙂 The river bank by the bank.', wordStart: 24});
    const long = 'bank ' + '🙂'.repeat(300) + ' bank.';
    const {context, wordStart} = wordContext(long, 'bank', long.lastIndexOf('bank'));
    expect(context.length).toBeLessThanOrEqual(500);
    expect(Array.from(context).slice(wordStart).join('')).toBe('bank.');
  });

  it('cuts the paragraph to the sentence that holds the word', () => {
    const paragraph = 'It was late. The Publishers of the Standard Novels expressed a wish. I complied, gladly.';
    expect(sentenceAround(paragraph, 'Publishers')).toBe('The Publishers of the Standard Novels expressed a wish.');
  });

  it('keeps a closing quotation mark with its sentence', () => {
    const paragraph = 'He said "go home." She stayed.';
    expect(sentenceAround(paragraph, 'home')).toBe('He said "go home."');
  });

  it('returns the whole paragraph when the word is not in it', () => {
    expect(sentenceAround('One. Two.', 'three')).toBe('One. Two.');
  });
});
