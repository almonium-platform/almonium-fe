import {PassageTranslationService} from '../../services/passage-translation.service';
import {ChatShareService} from '../social/share/chat-share.service';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick} from '@angular/core/testing';
import {ActivatedRoute, Router, convertToParamMap, provideRouter} from '@angular/router';
import {BehaviorSubject, Observable, Subject, of, throwError} from 'rxjs';
import {HttpErrorResponse} from '@angular/common/http';
import {AppHttpError} from '../../shared/app-http-error';
import {ReturnPathService} from '../../services/return-path.service';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {CEFRLevel, DEFAULT_UI_PREFERENCES, Learner, UserInfo} from '../../models/userinfo.model';
import {CardDto} from '../../models/card.model';
import {CardService} from '../../services/card.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';
import {DiscoverComponent, ENTRY_FAILED_PAUSE_MS, ENTRY_HOLD_SECONDS, ENTRY_UNHELD_PAUSE_MS, ENTRY_WAIT_MS} from './discover.component';
import {DiscoverBreakdownService, SentencePart} from './discover-breakdown.service';
import {readRecents} from './discover-field';
import {DiscoverLookup, DiscoverPronunciation, DiscoverService, DiscoverSuggestion, DiscoverWantedNews, DiscoverWantedState, NO_ENTRY} from './discover.service';
import {environment} from '../../../environments/environment';
import {EntryReportService} from './report/entry-report.service';
import {BookExample} from './book-examples';
import {PLAIN_LETTERS_KEY} from './said';

describe('DiscoverComponent', () => {
  const british: DiscoverPronunciation = {variety: 'en-GB', ipa: 'ˈkʌlə', clipUrl: '/public/lexicon/clips/clip-gb', clipStatus: 'verified',
    segments: [{text: 'ˈkʌl', differs: false}, {text: 'ə', differs: true}], senses: [1, 2]};
  const american: DiscoverPronunciation = {variety: 'en-US', ipa: 'ˈkʌlɚ', clipUrl: null, clipStatus: null,
    segments: [{text: 'ˈkʌl', differs: false}, {text: 'ɚ', differs: true}], senses: [1, 2]};
  const australian: DiscoverPronunciation = {variety: 'en-AU', ipa: 'ˈkalə', clipUrl: '/public/lexicon/clips/clip-au', clipStatus: 'unverified', segments: null, senses: [1, 2]};

  function lookupOf(pronunciations: DiscoverPronunciation[]): DiscoverLookup {
    return {
      entry: 'colour', sourceContext: null, language: LanguageCode.EN, translationLanguage: LanguageCode.UK, provider: 'lexicon',
      frequency: null, pronunciations, homophones: [], lexemes: [],
      requestedLanguage: null, availableLanguages: [], scriptMismatch: false, miss: null, wanted: null,
      senses: [
        {
          index: 1, key: null, headword: 'colour', partOfSpeech: 'noun', transcription: null, translations: ['колір'],
          definition: 'The property of an object that depends on the light it reflects.', cefr: 'A1',
          examples: [{text: 'What colour is it?', translation: 'Якого воно кольору?'}], ...NO_ENTRY,
        },
        {index: 2, key: null, headword: 'colour', partOfSpeech: 'verb', transcription: null, translations: ['фарбувати'], definition: null, cefr: null, examples: [], ...NO_ENTRY},
      ],
    };
  }

  let fixture: ComponentFixture<DiscoverComponent>;
  let allowance: jasmine.Spy;
  let resolveWord: jasmine.Spy;
  let lookupSpy: jasmine.Spy;
  let recognizesSpy: jasmine.Spy;
  let requestEntrySpy: jasmine.Spy;
  let wantedSpy: jasmine.Spy;
  /** Every question of how far an entry has come, each held open until a test answers it. */
  let wantedAsks: Subject<DiscoverWantedNews>[] = [];
  let suggestSpy: jasmine.Spy;
  let explainSpy: jasmine.Spy;
  /** What the book-sentences question answers; a test that wants an answer sets it before `render`. */
  let bookExamplesAnswer: () => Observable<Map<string, BookExample[]>> = () => of(new Map<string, BookExample[]>());
  let bookExamplesSpy: jasmine.Spy;
  let createCardSpy: jasmine.Spy;
  let reportSpy: jasmine.Spy;
  let savedCards: CardDto[] = [];
  const SUGGESTIONS: DiscoverSuggestion[] = [
    {availability: 'SERVED_BY_LEXICON', headword: 'Ausgabe', partOfSpeech: 'NOUN', gender: 'Fem', gloss: 'edition'},
    {availability: 'SERVED_BY_LEXICON', headword: 'ausgehen', partOfSpeech: 'VERB', gender: null, gloss: 'go out'},
    {availability: 'SERVED_BY_LEXICON', headword: 'Ausgang', partOfSpeech: 'NOUN', gender: 'Masc', gloss: null},
  ];

  /** Every lookup answers `lookup`, or, when `then` is given, the first does and the ones after answer `then`. */
  async function render(lookup: DiscoverLookup, variety: string | null, query: Record<string, string> = {text: 'colour'}, then = lookup, premium = false): Promise<HTMLElement> {
    lookupSpy = jasmine.createSpy('lookup').and.callFake(() => of(lookupSpy.calls.count() === 1 ? lookup : then));
    wantedAsks = [];
    wantedSpy = jasmine.createSpy('wanted').and.callFake(() => {
      const ask = new Subject<DiscoverWantedNews>();
      wantedAsks.push(ask);
      return ask;
    });
    suggestSpy = jasmine.createSpy('suggest').and.returnValue(of(SUGGESTIONS));
    createCardSpy = jasmine.createSpy('createCard').and.returnValue(of({id: 'card-new'}));
    reportSpy = jasmine.createSpy('report').and.returnValue(of({id: 'report-1'}));
    explainSpy = jasmine.createSpy('explainDifference').and.callFake((_first: string, _second: string, _language: LanguageCode, generate: boolean) =>
      of({summary: generate ? 'Colour is the noun; paint is what you put on a wall.' : null, capped: false}));
    recognizesSpy = jasmine.createSpy('recognizes').and.returnValue(of(false));
    requestEntrySpy = jasmine.createSpy('requestEntry').and.returnValue(of({word: 'look upon', state: 'QUEUED'}));
    bookExamplesSpy = jasmine.createSpy('bookExamples').and.callFake(() => bookExamplesAnswer());
    allowance = jasmine.createSpy('contextAllowance').and.returnValue(of({premium: false, remaining: 2}));
    resolveWord = jasmine.createSpy('resolveWord').and.returnValue(of({...lookup, resolutionStatus: 'matched'}));
    const discoverService = {contextAllowance: allowance, resolveWord,
      formations: (_language: string, word: string) => of(word === 'happiness'
        ? [{form: '-ness', kind: 'suffix', base: 'happy', baseAvailable: true}] : []),
      affixes: () => of([{
      form: '-ness', language: 'en', kind: 'suffix', variants: [], caution: 'Watch the spelling.',
      patterns: [{baseClass: 'adjective', resultClass: 'noun', meaning: 'A quality', productivity: 'Works with many adjectives.',
        examples: [{base: 'happy', word: 'happiness', gloss: 'the state of being happy', baseAvailable: false, wordAvailable: true}]}],
    }]), recognizes: recognizesSpy, requestEntry: requestEntrySpy, lookup: lookupSpy, wanted: wantedSpy, suggest: suggestSpy, explainDifference: explainSpy, bookExamples: bookExamplesSpy};
    const learners = variety === null ? [] : [new Learner('learner-1', LanguageCode.EN, CEFRLevel.B1, true, variety)];
    await TestBed.configureTestingModule({
      imports: [DiscoverComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        {provide: ActivatedRoute, useValue: {paramMap: of(convertToParamMap({})), queryParamMap: of(convertToParamMap(query))}},
        {provide: DiscoverService, useValue: discoverService},
        {provide: EntryReportService, useValue: {report: reportSpy}},
        {provide: CardService, useValue: {createCard: createCardSpy, deleteCard: jasmine.createSpy('deleteCard'), getCardsInLanguage: () => of(savedCards)}},
        {provide: TargetLanguageDropdownService, useValue: {currentLanguage$: of(LanguageCode.EN), setCurrentLanguage: () => undefined}},
        {provide: UserInfoService, useValue: {currentUserInfo: variety === null ? null : {premium, learners, fluentLangs: [LanguageCode.UK], activeTargetLangs: [LanguageCode.EN], uiPreferences: DEFAULT_UI_PREFERENCES} as unknown as UserInfo}},
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DiscoverComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('hides the Chrome offer for the local unpacked extension', async () => {
    const icon = spyOn(window, 'fetch').and.resolveTo(new Response());
    const view = await render(lookupOf([]), null, {});
    expect(icon).toHaveBeenCalledWith(`chrome-extension://${environment.unpackedExtensionId}/icons/icon48.png`, jasmine.anything());
    expect(view.querySelector('.extension')).toBeNull();
  });

  it('shows the offer until the store extension is installed and the reader returns', async () => {
    const icon = spyOn(window, 'fetch').and.rejectWith(new TypeError('Extension unavailable'));
    const view = await render(lookupOf([]), null, {});
    expect(view.querySelector('.extension a')?.getAttribute('href')).toBe('https://chromewebstore.google.com/detail/peapdeiljhemkeifmblpbnegnbfbhhgm');

    icon.and.callFake(url => {
      const storeIcon = 'chrome-extension://peapdeiljhemkeifmblpbnegnbfbhhgm/icons/icon48.png';
      return Promise.resolve(new Response(null, {status: url === storeIcon ? 200 : 404}));
    });
    window.dispatchEvent(new Event('focus'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(view.querySelector('.extension')).toBeNull();
  });

  it('records an intentional lookup once and leaves history closed', async () => {
    const view = await render(lookupOf([british]), 'en-GB', {text: 'colour'});
    expect(view.querySelector('.entry-jumps, .entry-grid')).toBeNull();
    const http = TestBed.inject(HttpTestingController);
    const request = http.expectOne(req => req.url.endsWith('/encounters'));
    expect(request.request.body).toEqual(jasmine.objectContaining({
      source: 'DISCOVER', kind: 'INSPECTED', language: 'EN', entries: ['colour'],
    }));
    request.flush(null);
    expect(view.querySelector('app-word-history button')?.getAttribute('aria-expanded')).toBe('false');
    http.verify();
  });

  it('keeps the sounds and meanings of each parent on an independent sheet', async () => {
    const phrase = 'marry into money';
    const parent = (word: string, ipa: string, definition: string) => {
      const lookup = lookupOf([{...british, ipa, segments: null, senses: [1]}]);
      lookup.entry = phrase;
      lookup.senses = [{...lookup.senses[0], headword: word, translations: [], definition, collocations: [phrase]}];
      return lookup;
    };
    const lookup = parent('marry into', '/mæɹi/', 'join a family');
    lookup.senses[0].partOfSpeech = 'VERB';
    lookup.additionalEntries = [parent('money', '/mʌni/', 'wealth')];
    const view = await render(lookup, null, {text: phrase, language: 'en'});
    expect(view.querySelectorAll('#discover-search').length).toBe(1);
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    expect(view.querySelector('.usage-heading')).toBeNull();
    expect(view.querySelector('button.run')?.textContent).toContain('Look up');
    const cards = Array.from(view.querySelectorAll('.word-sheet'));
    expect(cards.map(card => card.querySelector('h2')?.textContent)).toEqual(['marry into', 'money']);
    const jumps = Array.from(view.querySelectorAll<HTMLButtonElement>('.entry-jumps button'));
    expect(jumps.map(button => button.textContent?.trim())).toEqual(['marry into · verb', 'money · noun']);
    for (const index of [1, 0]) {
      const title = cards[index].querySelector('h2')!;
      const scroll = spyOn(cards[index], 'scrollIntoView');
      expect(jumps[index].getAttribute('aria-controls')).toBe(title.id);
      jumps[index].click();
      expect(document.activeElement).toBe(title);
      expect(scroll).toHaveBeenCalledWith({block: 'start'});
    }
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    expect(cards.map(card => card.querySelector('.usage-match')?.textContent)).toEqual([phrase, phrase]);
    expect(cards[0].textContent).toContain('mæɹi');
    expect(cards[0].textContent).not.toContain('mʌni');
    expect(cards[1].textContent).toContain('mʌni');
    expect(cards[1].textContent).not.toContain('join a family');
  });

  for (const phrase of ['bright colour', 'colour of sth']) {
    it(`highlights the searched usage ${phrase} under its parent`, async () => {
      const lookup = lookupOf([]);
      lookup.entry = phrase.toUpperCase();
      lookup.senses = [{...lookup.senses[0], frames: ['colour of sth'], collocations: ['bright colour', 'colour of the sky']}];
      const view = await render(lookup, null, {text: lookup.entry, language: 'en'});
      expect(view.querySelector('#entry-title')?.textContent).toContain('colour');
      expect(Array.from(view.querySelectorAll('.usage-match'), el => el.textContent)).toEqual([phrase]);
    });
  }

  it('brings a guest back to the passage after signing in to translate', async () => {
    const text = 'I sat on the bank. The bank was closed.';
    const passage = {language: LanguageCode.EN, unresolvedText: text, sentences: [{text, notes: [], translation: null}]};
    spyOn(DiscoverBreakdownService.prototype, 'breakdown').and.returnValue(of(passage));
    const translate = spyOn(DiscoverBreakdownService.prototype, 'translatePassage').and.returnValue(of([]));
    const view = await render(lookupOf([]), null, {text});
    const router = TestBed.inject(Router);
    const remember = spyOn(TestBed.inject(ReturnPathService), 'remember');
    const navigate = spyOn(router, 'navigate');
    const button = view.querySelector<HTMLButtonElement>('.passage-translation button')!;
    expect(button.textContent).toContain('Sign in to translate with Google');
    button.click();
    expect(router.parseUrl(remember.calls.mostRecent().args[0]).queryParams).toEqual({text});
    expect(navigate).toHaveBeenCalledWith(['/auth'], {fragment: 'sign-in'});
    expect(translate).toHaveBeenCalledOnceWith(passage, LanguageCode.UK, false);
  });

  it('explains a translation limit without sending the reader to pricing', async () => {
    const text = 'I sat on the bank.';
    const passage = {language: LanguageCode.EN, sentences: [{text, rows: [], notes: [], translation: null}]};
    spyOn(DiscoverBreakdownService.prototype, 'breakdown').and.returnValue(of(passage));
    spyOn(DiscoverBreakdownService.prototype, 'translatePassage').and.returnValues(of([]),
      throwError(() => new AppHttpError(new HttpErrorResponse({status: 429}))));
    const view = await render(lookupOf([]), 'GB', {text});
    view.querySelector<HTMLButtonElement>('.passage-translation button')!.click();
    fixture.detectChanges();
    expect(view.querySelector('.passage-translation')?.textContent).toContain('Translation limit');
    expect(view.querySelector('.passage-translation a')).toBeNull();
  });

  it('lets Free members translate on request and keeps the original and rows usable through a retry', async () => {
    const text = 'I sat on the bank. The bank was closed.';
    const sentences = ['I sat on the bank.', 'The bank was closed.'].map(line =>
      ({text: line, rows: [], notes: [], translation: null}));
    const passage = {language: LanguageCode.EN, sentences};
    spyOn(DiscoverBreakdownService.prototype, 'breakdown').and.returnValue(of(passage));
    const pending = new Subject<string[]>();
    const translate = spyOn(DiscoverBreakdownService.prototype, 'translatePassage')
      .and.returnValues(of([]), throwError(() => new Error('offline')), pending);
    const lookup = lookupOf([]);
    const view = await render(lookup, 'GB', {text});
    expect(translate).toHaveBeenCalledOnceWith(passage, LanguageCode.UK, false);
    const click = () => {
      view.querySelector<HTMLButtonElement>('.passage-translation button')!.click();
      fixture.detectChanges();
    };
    click();
    expect(view.textContent).toContain('Translation unavailable');
    click();
    expect(view.querySelector('.passage-translation app-emblem [aria-label="Translating"]')).not.toBeNull();
    expect(translate.calls.mostRecent().args[2]).toBeTrue();
    const lines = ['Я сидів на березі.', 'Банк був зачинений.'];
    pending.next(lines);
    fixture.detectChanges();
    expect(Array.from(view.querySelectorAll('.sentence-copy + .translation'), el => el.textContent)).toEqual(lines);
    expect(view.querySelector('.passage-translation')).toBeNull();
    expect(view.querySelectorAll('.translation-credit')).toHaveSize(2);
  });

  it('shows a cached full breakdown to guests and opens the chosen occurrence without reanalysis', async () => {
    const text = 'A river bank opposite the bank.';
    const rows = [
      {text: 'river bank', unit: {headword: 'riverbank', status: 'matched', parts: [[2,7],[8,12]], senseId: 'shore', definition: 'Land by water'}},
      {text: 'bank', unit: {headword: 'bank', status: 'matched', parts: [[26,30]], senseId: 'finance', definition: 'A financial institution'}},
    ] satisfies SentencePart[];
    const breakdown = spyOn(DiscoverBreakdownService.prototype, 'breakdown').and.returnValue(of({
      language: LanguageCode.EN, sentences: [{text, rows, parts: rows, notes: [], translation: null}],
    }));
    const sentenceTranslation = spyOn(DiscoverBreakdownService.prototype, 'translatePassage')
      .and.returnValue(of(['Берег річки навпроти банку.']));
    const translations = spyOn(DiscoverBreakdownService.prototype, 'translations')
      .and.returnValues(throwError(() => new Error('offline')), of(new Map([['shore', 'берег']])));
    const view = await render(lookupOf([]), null, {text});
    expect(recognizesSpy).not.toHaveBeenCalled();
    const toggle = view.querySelector<HTMLButtonElement>('.breakdown-toggle')!;
    expect(toggle.textContent).toContain('Hide breakdown');
    expect(view.querySelector('.resolve-context')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const buttons = view.querySelectorAll<HTMLButtonElement>('.breakdown-rows button');
    expect(buttons.length).toBe(2);
    expect(buttons[0].textContent).toContain('Land by water');
    expect(buttons[1].textContent).toContain('A financial institution');
    const modes = view.querySelectorAll<HTMLButtonElement>('.sentence-card .modes button');
    expect(translations).not.toHaveBeenCalled();
    modes[0].click();
    fixture.detectChanges();
    expect(view.textContent).toContain('Translations are unavailable');
    expect(buttons[0].textContent).toContain('Land by water');
    view.querySelector<HTMLButtonElement>('.sentence-card .correction-action')!.click();
    fixture.detectChanges();
    expect(modes[0].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[0].textContent).toContain('берег');
    expect(buttons[1].textContent).toContain('A financial institution');
    expect(buttons[1].textContent).toContain('No translation available');
    modes[1].click();
    fixture.detectChanges();
    expect(buttons[0].textContent).toContain('Land by water');
    modes[0].click();
    fixture.detectChanges();
    expect(translations).toHaveBeenCalledTimes(2);
    expect(translations.calls.mostRecent().args[1]).toBe(LanguageCode.UK);
    buttons[1].click();
    fixture.detectChanges();
    expect(lookupSpy.calls.mostRecent().args.slice(4)).toEqual([false, 'finance', true, 26, undefined]);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(buttons[1].classList).toContain('active');
    expect(modes[0].getAttribute('aria-pressed')).toBe('true');
    expect(view.querySelector('.breakdown-rows .entry-jump')).not.toBeNull();
    expect(breakdown).toHaveBeenCalledTimes(1);
    expect(sentenceTranslation).toHaveBeenCalledTimes(1);
    expect(sentenceTranslation.calls.first().args[2]).toBeFalse();
    expect(view.querySelector('.translation')?.textContent).toContain('Берег річки навпроти банку.');
    expect(resolveWord).not.toHaveBeenCalled();
  });

  it('keeps the grammar of two identical spellings apart when opening a saved breakdown', async () => {
    const text = 'I read yesterday what I usually read on Sundays.';
    const rows = [2, text.lastIndexOf('read')].map((start, i) => ({
      text: 'read', unit: {headword: 'read', status: 'matched' as const, parts: [[start, start + 4]] as [number, number][],
        senseId: 'same', grammar: i ? {label: 'Present simple', explanation: 'Usually marks a habit.', verbForm: 'present'}
          : {label: 'Past simple', explanation: 'Yesterday places it in the past.', verbForm: 'past',
            topics: [{id: 'past-simple', title: 'Past simple'}]}},
    }));
    spyOn(DiscoverBreakdownService.prototype, 'breakdown').and.returnValue(of({
      language: LanguageCode.EN, sentences: [{text, rows, parts: rows, notes: [], translation: null, analysis: {
        label: 'A habit and a past event', explanation: 'One reading is complete and one is habitual.',
        groups: [{label: 'Main clause', text: 'I read yesterday'}, {label: 'Object clause', text: 'what I usually read on Sundays'}],
      }}],
    }));
    spyOn(DiscoverBreakdownService.prototype, 'translatePassage').and.returnValue(of([]));
    const view = await render(lookupOf([]), null, {text});
    expect(view.querySelector('.sentence-analysis')?.textContent).toContain('A habit and a past event');
    expect(view.querySelector('.sentence-analysis .group')?.textContent).toContain('I read yesterday');
    expect(view.querySelector('.breakdown-rows .grammar-note a')?.getAttribute('href')).toBe('/languages/en/grammar/past-simple');
    expect(view.querySelector('.breakdown-rows button a')).toBeNull();
    const toggle = view.querySelector<HTMLButtonElement>('.breakdown-toggle')!;
    toggle.click();
    fixture.detectChanges();
    expect(toggle.textContent).toContain('Show full breakdown');
    expect(view.querySelector('.sentence-analysis')).toBeNull();
    toggle.click();
    fixture.detectChanges();
    expect(view.querySelector('.sentence-analysis')).not.toBeNull();
    const words = view.querySelectorAll<HTMLButtonElement>('.sentence-copy button');
    for (const [i, form] of ['past', 'present'].entries()) {
      words[i].click();
      fixture.detectChanges();
      expect(lookupSpy.calls.mostRecent().args.at(-1)).toBe(form);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(view.querySelector('.sentence-analysis')).not.toBeNull();
      expect(view.querySelector('.breakdown-rows .active + .grammar-note')?.textContent).toContain(rows[i].unit.grammar.label);
      expect(view.querySelectorAll('.grammar-note').length).toBe(2);
    }
    toggle.click();
    fixture.detectChanges();
    words[0].click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(view.querySelector('.grammar-note')?.textContent).toContain('Past simple');
  });

  it('opens an affix without asking the word writer and links its examples', async () => {
    const view = await render(lookupOf([]), 'en-GB', {text: '-ness'});
    expect(lookupSpy).not.toHaveBeenCalled();
    expect(recognizesSpy).not.toHaveBeenCalled();
    expect(view.querySelector('.guide h1')?.textContent).toBe('-ness');
    expect(view.querySelector('.guide')?.textContent).toContain('Works with many adjectives.');
    expect(view.querySelector('.example .base')?.tagName).toBe('SPAN');
    expect(view.querySelector('.example .derived')?.getAttribute('href')).toContain('text=happiness');
    expect(view.querySelector('.example .derived .affix')?.textContent).toBe('ness');
    expect(view.querySelector('nav [aria-current="page"]')?.textContent).toBe('-ness');
  });

  it('keeps the list of affixes folded on the empty page', async () => {
    const view = await render(lookupOf([]), 'en-GB', {});
    expect(view.querySelector('app-affix-guide details')?.hasAttribute('open')).toBeFalse();
  });

  it('links a checked word to its base even with a spelling change', async () => {
    const view = await render({...lookupOf([]), entry: 'happiness', provider: 'lexicon'}, 'en-GB', {text: 'happiness'});
    expect(view.querySelector('.formation')?.textContent).toContain('happy');
    expect(view.querySelector('.formation')?.textContent).toContain('-ness');
  });

  it('does not guess a formation from a matching ending', async () => {
    const view = await render({...lookupOf([]), entry: 'business', provider: 'lexicon'}, 'en-GB', {text: 'business'});
    expect(view.querySelector('.formation')).toBeNull();
  });

  describe('meaning in context', () => {
    const word = {language: 'EN', text: 'colour', context: 'What colour is the sky?'};
    function request(view: HTMLElement) {
      view.querySelector<HTMLButtonElement>('app-word-context-action button')!.click();
      fixture.detectChanges();
    }

    it('does not select a ranked sense until a reader chooses one', async () => {
      const view = await render(lookupOf([]), 'en-GB', word);
      expect(view.querySelector('.sense.selected, .sense[aria-current], .sense .keep')).toBeNull();
      view.querySelector<HTMLElement>('.sense')!.click();
      fixture.detectChanges();
      expect(view.querySelector('.sense.selected .number')?.textContent?.trim()).toBe('1');
    });

    it('leaves the entry readable while finding a contextual meaning', async () => {
      const sheet = lookupOf([]);
      const view = await render(sheet, 'en-GB', word, sheet, true);
      const pending = new Subject<DiscoverLookup>();
      resolveWord.and.returnValue(pending);
      request(view);
      expect(view.querySelector('.sentence-card [role=status]')?.textContent).toContain('Finding the meaning');
      expect(view.querySelector('.sense')).not.toBeNull();
      expect(view.querySelector('.sense.selected, app-word-context-menu, .resolve-context')).toBeNull();
      pending.next({...sheet, resolutionStatus: 'matched'});
      pending.complete();
      fixture.detectChanges();
      expect(view.querySelector('.sense.selected')).not.toBeNull();
    });

    it('shows the meaning and marks both parts of a separated verb in the sentence and quote', async () => {
      const context = '🙂 She turned the job down';
      const sheet = {...lookupOf([]), entry: 'turn down', sourceContext: context,
        contextGrammar: {label: 'Past simple', explanation: 'Turned describes a completed action.', verbForm: 'past'},
        resolutionStatus: 'matched' as const, contextParts: [[6, 12], [21, 25]] as [number, number][]};
      sheet.senses[0] = {...sheet.senses[0], headword: 'turn down', translations: ['відхилити'], definition: 'to refuse an offer'};
      const view = await render(sheet, 'en-GB', {...word, text: 'down', context, wordStart: '21'}, sheet, true);
      for (const selector of ['.sentence-copy .active', 'blockquote mark']) {
        expect(Array.from(view.querySelectorAll(selector), el => el.textContent)).toEqual(['turned', 'down']);
      }
      expect(view.querySelector('.grammar-note')?.textContent).toContain('Past simple');
      expect(view.querySelector('.context-answer')?.textContent).toMatch(/turn down.*відхилити.*refuse an offer/);
      expect(view.querySelector('.resolve-context')?.textContent).toContain('Explain the grammar and vocabulary');
    });

    it('opens one piece without context or a new analysis and restores the phrase from memory', async () => {
      const context = 'She turned the job down';
      const phrase = {...lookupOf([]), entry: 'turn down', sourceContext: context, resolutionStatus: 'matched' as const,
        contextParts: [[4, 10], [19, 23]] as [number, number][]};
      const view = await render(phrase, 'en-GB', {...word, text: 'down', context, wordStart: '19'}, {...lookupOf([]), entry: 'down'});
      const words = view.querySelectorAll<HTMLButtonElement>('.phrase-words button');
      expect(Array.from(words, b => b.textContent)).toEqual(['turned', 'down']);
      words[1].click();
      fixture.detectChanges();
      expect(lookupSpy.calls.mostRecent().args).toEqual(['down', LanguageCode.EN, LanguageCode.UK, undefined, false]);
      expect(view.querySelector('.context-answer, app-word-context-menu, blockquote')).toBeNull();
      view.querySelector<HTMLButtonElement>('.sentence-card > .correction-action')!.click();
      fixture.detectChanges();
      expect(view.querySelector('.context-answer')).not.toBeNull();
      expect(view.querySelectorAll('blockquote mark').length).toBe(2);
      expect(lookupSpy).toHaveBeenCalledTimes(2);
      expect(resolveWord).not.toHaveBeenCalled();
    });

    it('keeps unmatched results neutral', async () => {
      const view = await render({...lookupOf([]), resolutionStatus: 'unmatched'}, 'en-GB', word);
      expect(view.querySelector('.sense.selected')).toBeNull();
    });

    it('hides the sign-in prompt for a single sense and gates the optional check', async () => {
      const single = lookupOf([]);
      single.senses = single.senses.slice(0, 1);
      const view = await render(single, null, word);
      const navigate = spyOn(TestBed.inject(Router), 'navigate');
      spyOn(TestBed.inject(ReturnPathService), 'remember');
      expect(view.querySelector('app-word-context-action')).toBeNull();
      expect(view.textContent).not.toContain('Sign in to find');
      view.querySelector<HTMLButtonElement>('app-word-context-menu .trigger')!.click();
      fixture.detectChanges();
      expect(view.querySelector('.actions')?.textContent).toContain('Check meaning in context');
      expect(navigate).not.toHaveBeenCalled();
      request(view);
      expect(navigate).toHaveBeenCalledWith(['/auth'], {fragment: 'sign-in'});
      expect(allowance).not.toHaveBeenCalled();
      expect(resolveWord).not.toHaveBeenCalled();
    });

    it('offers the default context action for a miss', async () => {
      const view = await render({...lookupOf([]), senses: []}, 'en-GB', word);
      expect(view.querySelector('.sentence-card app-word-context-action')?.textContent).toContain('What does “colour” mean here?');
    });

    it('reopens a cached result without signing in or resolving again', async () => {
      const view = await render({...lookupOf([]), resolutionStatus: 'matched'}, null, word);
      view.querySelector<HTMLButtonElement>('app-word-context-menu .trigger')!.click();
      fixture.detectChanges();
      view.querySelector<HTMLButtonElement>('app-word-context-menu .actions button')!.click();
      fixture.detectChanges();
      expect(view.querySelector('.actions [role=status]')?.textContent).toContain('property of an object');
      expect(resolveWord).not.toHaveBeenCalled();
      expect(allowance).not.toHaveBeenCalled();
    });

    it('returns guests to their word and passage without asking for a resolution', async () => {
      const passage = word.context + ' It looks blue.';
      const view = await render(lookupOf([]), null, {...word, passage});
      const router = TestBed.inject(Router);
      const remember = spyOn(TestBed.inject(ReturnPathService), 'remember');
      const navigate = spyOn(router, 'navigate');
      expect(view.querySelectorAll('.sentence-copy').length).toBe(2);
      request(view);
      const path = router.parseUrl(remember.calls.mostRecent().args[0]);
      expect(path.queryParams).toEqual({text: word.text, context: word.context, passage});
      expect(navigate).toHaveBeenCalledWith(['/auth'], {fragment: 'sign-in'});
      expect(allowance).not.toHaveBeenCalled();
      expect(resolveWord).not.toHaveBeenCalled();
    });

    it('confirms one Free attempt for the selected surface only and reveals a match', async () => {
      const lookup = lookupOf([]);
      lookup.senses[1] = {...lookup.senses[0], index: 2};
      const view = await render(lookup, 'en-GB', word);
      expect(view.querySelector('.resolve-context')).toBeNull();
      expect(allowance).not.toHaveBeenCalled();
      request(view);
      expect(view.textContent).toContain('2 left');
      expect(resolveWord).not.toHaveBeenCalled();
      request(view);
      expect(resolveWord).toHaveBeenCalledOnceWith('colour', LanguageCode.EN, LanguageCode.UK, word.context, undefined);
      expect(view.querySelector('.context-answer')?.textContent).toContain('property of an object');
      expect(view.querySelector('.sense.selected')).not.toBeNull();
      expect(view.querySelector('app-word-context-action')).toBeNull();
    });

    it('highlights and resolves only the selected occurrence after an emoji', async () => {
      const context = '🙂 colour by colour.';
      const sheet = lookupOf([]);
      const view = await render(sheet, 'en-GB', {...word, context, wordStart: '2'}, sheet, true);
      const buttons = view.querySelectorAll<HTMLButtonElement>('.sentence-copy button');
      expect(buttons[0].classList.contains('active')).toBeTrue();
      buttons[2].click();
      fixture.detectChanges();
      expect(view.querySelectorAll('.sentence-copy .active').length).toBe(1);
      expect(buttons[2].classList.contains('active')).toBeTrue();
      expect(lookupSpy.calls.mostRecent().args[7]).toBe(12);
      request(view);
      expect(resolveWord).toHaveBeenCalledOnceWith('colour', LanguageCode.EN, LanguageCode.UK, context, 12);
    });

    it('drops confirmation on a different word and offers Premium when exhausted', async () => {
      const view = await render(lookupOf([]), 'en-GB', word);
      request(view);
      view.querySelector<HTMLButtonElement>('.sentence-copy button')!.click();
      fixture.detectChanges();
      expect(view.textContent).not.toContain('2 left');
      allowance.and.returnValue(of({premium: false, remaining: 0}));
      request(view);
      expect(resolveWord).not.toHaveBeenCalled();
      expect(view.querySelector('app-word-context-action a')?.getAttribute('href')).toBe('/pricing');
    });

    it('ignores a late allowance for the previous word', async () => {
      const view = await render(lookupOf([]), 'en-GB', word);
      const late = new Subject<{premium: boolean; remaining: number}>();
      allowance.and.returnValue(late);
      request(view);
      view.querySelector<HTMLButtonElement>('.sentence-copy button')!.click();
      fixture.detectChanges();
      late.next({premium: true, remaining: 0});
      fixture.detectChanges();
      expect(resolveWord).not.toHaveBeenCalled();
      expect(view.querySelector('.sentence-copy .active')?.textContent).toBe('What');
      expect(view.querySelector('app-word-context-action')?.textContent).toContain('What does “What” mean here?');
    });

    it('handles the last attempt having been spent elsewhere without losing the sheet', async () => {
      const view = await render(lookupOf([]), 'en-GB', word);
      resolveWord.and.returnValue(throwError(() => new AppHttpError(new HttpErrorResponse({status: 403}))));
      request(view);
      request(view);
      expect(view.querySelector('app-word-context-action a')).not.toBeNull();
      expect(view.querySelector('.word-sheet')).not.toBeNull();
    });

    it('keeps a manual Reader selection eligible for a fresh match', async () => {
      const lookup = lookupOf([]);
      lookup.senses[1].key = 'manual';
      const view = await render(lookup, 'en-GB', {...word, selectedSense: 'manual'});
      expect(lookupSpy.calls.mostRecent().args.slice(3)).toEqual([word.context]);
      expect(view.querySelector('.sense.selected .number')?.textContent?.trim()).toBe('2');
      expect(view.querySelector('app-word-context-action')).not.toBeNull();
    });

    it('allows Premium to choose a word directly or analyze the whole passage', async () => {
      const sheet = lookupOf([]);
      const view = await render(sheet, 'en-GB', word, sheet, true);
      expect(view.querySelector('.resolve-context')).not.toBeNull();
      request(view);
      expect(allowance).not.toHaveBeenCalled();
      expect(resolveWord).toHaveBeenCalledTimes(1);
    });

    it('shows existing matches without prompting or charging', async () => {
      const view = await render({...lookupOf([]), resolutionStatus: 'matched'}, null, word);
      expect(view.querySelector('app-word-context-action')).toBeNull();
      expect(allowance).not.toHaveBeenCalled();
      expect(resolveWord).not.toHaveBeenCalled();
    });
  });

  it('forwards the confirmed reader sense when opening the full sheet', async () => {
    await render(lookupOf([]), null, {language: 'FR', text: 'six', context: 'six heures', senseId: 'saved'});
    expect(lookupSpy.calls.mostRecent().args.slice(3)).toEqual(['six heures', false, 'saved', true, undefined, undefined]);
  });

  for (const target of ['second', 'retired']) {
    it('opens a family link for ' + target + ' with all meanings available', async () => {
      const lookup = lookupOf([]);
      lookup.lexemes = ['first', 'second'].map((id, i) => ({
        id, index: i + 1, lemma: 'colour', partOfSpeech: 'NOUN', kind: 'word',
        grammar: {}, spellings: [], forms: [], relations: [],
      }));
      lookup.senses = lookup.senses.map((s, i) => ({...s, lexeme: i + 1, partOfSpeech: 'NOUN'}));
      const element = await render(lookup, null, {text: 'colour', lexeme: target});
      expect(element.querySelectorAll('.group').length).toBe(2);
      expect(element.querySelector('.linked-group')).toBe(target === 'second' ? element.querySelectorAll('.group')[1] : null);
    });
  }

  describe('sentences from books', () => {
    const book = (editionType: BookExample['book']['editionType'], title = 'Dubliners'): BookExample['book'] =>
      ({editionSlug: 'dubliners-en-original-b1', title, author: 'James Joyce', cefrLevel: 'B1', editionType});
    const sentence = (text: string, word: string, editionType: BookExample['book']['editionType'] = 'adaptation'): BookExample =>
      ({text, wordStart: Array.from(text.slice(0, text.indexOf(word))).length, wordEnd: Array.from(text.slice(0, text.indexOf(word))).length + Array.from(word).length, chapterSequence: 3, book: book(editionType)});
    const keyed = (): DiscoverLookup => {
      const lookup = lookupOf([]);
      lookup.senses = lookup.senses.map(sense => ({...sense, key: `key-${sense.index}`}));
      return lookup;
    };
    const senses = (element: HTMLElement) => Array.from(element.querySelectorAll<HTMLElement>('.sense'));

    afterEach(() => bookExamplesAnswer = () => of(new Map<string, BookExample[]>()));

    it('asks for them apart from the lookup, by the word and its language, and shows each under its own sense', async () => {
      bookExamplesAnswer = () => of(new Map([['key-2', [sentence('𝒜 painter came to colour the wall.', 'colour')]]]));
      const element = await render(keyed(), null);
      expect(bookExamplesSpy).toHaveBeenCalledOnceWith('colour', LanguageCode.EN);
      const [noun, verb] = senses(element);
      expect(noun.querySelector('.from-books')).toBeNull();
      // The dictionary's own example stays where it was, above.
      expect(noun.querySelector('.example-text')?.textContent).toBe('What colour is it?');
      const fromBooks = verb.querySelector('.from-books')!;
      expect(fromBooks.querySelector('.label')?.textContent).toBe('From books');
      expect(fromBooks.querySelector('.example-text')?.textContent).toBe('𝒜 painter came to colour the wall.');
      expect(fromBooks.querySelector('.example-text .word')?.textContent).toBe('colour');
    });

    it('says under the sentence which book it is from and whose text it is, as the link into the reader', async () => {
      bookExamplesAnswer = () => of(new Map([
        ['key-1', [sentence('What colour was the door?', 'colour', 'adaptation')]],
        ['key-2', [sentence('They colour the eggs red.', 'colour', 'original')]],
      ]));
      const element = await render(keyed(), null);
      const sources = Array.from(element.querySelectorAll<HTMLAnchorElement>('.from-books .source'));
      expect(sources.map(source => source.textContent)).toEqual(['Dubliners · B1 version', 'Dubliners · James Joyce']);
      const link = new URL(sources[0].href);
      expect(link.pathname).toBe('/books/dubliners-en-original-b1/3');
      expect(link.searchParams.get('passage')).toBe('What colour was the door?');
    });

    it('shows the first sentence of a sense and opens the others on request', async () => {
      bookExamplesAnswer = () => of(new Map([['key-1', [
        sentence('What colour was the door?', 'colour'), sentence('The colour had gone from her face.', 'colour', 'machine_translation'), sentence('He liked the colour.', 'colour'),
      ]]]));
      const element = await render(keyed(), null);
      const noun = senses(element)[0];
      expect(noun.querySelectorAll('.book-example').length).toBe(1);
      const more = noun.querySelector<HTMLButtonElement>('.more-books')!;
      expect(more.textContent).toBe('More from books');
      more.click();
      fixture.detectChanges();
      expect(Array.from(noun.querySelectorAll('.book-example .source')).map(source => source.textContent))
        .toEqual(['Dubliners · B1 version', 'Dubliners · translation', 'Dubliners · B1 version']);
      expect(noun.querySelector('.more-books')).toBeNull();
    });

    it('reveals supplied examples locally and translates each additional sentence independently', async () => {
      const lookup = keyed();
      lookup.senses[0].examples.push({text: 'We chose a colour.', translation: null});
      const excerpt = 'The colour had gone from her face.';
      bookExamplesAnswer = () => of(new Map([['key-1', [sentence(excerpt, 'colour')]]]));
      const view = await render(lookup, 'en-GB');
      const http = TestBed.inject(HttpTestingController);
      const url = AppConstants.API_URL + '/discover/translate/EN/UK';
      const [first, extra] = Array.from(view.querySelectorAll<HTMLButtonElement>('.example-translation button'));
      expect(view.textContent).not.toContain('Якого воно кольору?');
      first.click();
      fixture.detectChanges();
      expect(view.textContent).toContain('Якого воно кольору?');
      expect(view.querySelector('.example-translation a')).toBeNull();
      http.expectNone(url);
      extra.click();
      const request = http.expectOne(url);
      expect(request.request.body).toEqual(['We chose a colour.']);
      request.flush({lines: ['Ми вибрали колір.']});
      view.querySelector<HTMLButtonElement>('.book-example button')!.click();
      const bookRequest = http.expectOne(url);
      expect(bookRequest.request.body).toEqual([excerpt]);
      bookRequest.flush({lines: ['Вона зблідла.']});
      fixture.detectChanges();
      expect(view.textContent).toContain('Ми вибрали колір.');
      expect(view.querySelector('.book-example')?.textContent).toContain('Вона зблідла.');
      expect(view.querySelector('.book-example .source')?.textContent).toContain('Dubliners');
    });

    it('offers no more when a sense has one sentence, and asks for none when no sense has a key', async () => {
      bookExamplesAnswer = () => of(new Map([['key-1', [sentence('What colour was the door?', 'colour')]]]));
      const element = await render(keyed(), null);
      expect(element.querySelectorAll('.book-example').length).toBe(1);
      expect(element.querySelector('.more-books')).toBeNull();
      TestBed.resetTestingModule();
      const unkeyed = await render(lookupOf([]), null);
      expect(bookExamplesSpy).not.toHaveBeenCalled();
      expect(unkeyed.querySelector('.from-books')).toBeNull();
    });

    it('leaves the sheet as it is, and says nothing, when the question fails', async () => {
      bookExamplesAnswer = () => throwError(() => new Error('502'));
      const element = await render(keyed(), null);
      expect(bookExamplesSpy).toHaveBeenCalled();
      expect(senses(element).length).toBe(2);
      expect(element.querySelector('.from-books')).toBeNull();
      expect(element.querySelector('.message.error')).toBeNull();
    });

    it('shows the sheet without waiting for them, and drops an answer that comes after another word was looked up', async () => {
      const asks: Subject<Map<string, BookExample[]>>[] = [];
      bookExamplesAnswer = () => {
        const ask = new Subject<Map<string, BookExample[]>>();
        asks.push(ask);
        return ask;
      };
      const paint: DiscoverLookup = {...keyed(), entry: 'paint'};
      const element = await render(keyed(), null, {text: 'colour'}, paint);
      expect(senses(element).length).toBe(2);
      expect(element.querySelector('.from-books')).toBeNull();

      (fixture.componentInstance as unknown as {lookupWord(word: string): void}).lookupWord('paint');
      fixture.detectChanges();
      expect(bookExamplesSpy.calls.allArgs()).toEqual([['colour', LanguageCode.EN], ['paint', LanguageCode.EN]]);
      // The first word's sentences arrive late, under keys the second sheet's senses share: they are not its sentences.
      asks[0].next(new Map([['key-1', [sentence('What colour was the door?', 'colour')]]]));
      fixture.detectChanges();
      expect(element.querySelector('.from-books')).toBeNull();

      asks[1].next(new Map([['key-1', [sentence('The paint was still wet.', 'paint')]]]));
      fixture.detectChanges();
      expect(element.querySelector('.from-books .example-text')?.textContent).toBe('The paint was still wet.');
    });
  });

  function pronunciationRows(element: HTMLElement): HTMLElement[] {
    return Array.from(element.querySelectorAll<HTMLElement>('.pronunciations .accent'));
  }

  it('shows each condition beside the reading it qualifies', async () => {
    const conditions = ['alone or at the end of a phrase', 'before a vowel sound'];
    const element = await render(lookupOf(conditions.map(context => ({...british, context}))), null);
    const voices = Array.from(element.querySelectorAll('.pronunciations .voice'));
    expect(voices.map(voice => voice.querySelector('.reading-context')?.textContent)).toEqual(conditions);
  });

  it('offers a Premium request only after an eligible lookup and waits after the click', async () => {
    const result: DiscoverLookup = {...lookupOf([]), entry: 'look upon', provider: null, senses: [],
      miss: {kind: 'NOT_WRITTEN', word: 'look upon', suggestions: [], generation: 'ON_DEMAND'}};
    const element = await render(result, 'en-GB', {text: 'look upon'}, result, true);
    expect(requestEntrySpy).not.toHaveBeenCalled();
    Array.from(element.querySelectorAll('button')).find(button => button.textContent.trim() === 'Generate dictionary entry')!.click();
    fixture.detectChanges();
    expect(requestEntrySpy).toHaveBeenCalledOnceWith('look upon', LanguageCode.EN);
    expect(wantedSpy).toHaveBeenCalled();
  });

  it('lets a member have a shortened spelling written, and says it is being written in place of calling it a misspelling', async () => {
    const result: DiscoverLookup = {...lookupOf([]), entry: 'thx', provider: null, senses: [],
      miss: {kind: 'SHORTENED_OR_MISSPELLED', word: 'thx', suggestions: ['the'], generation: 'ON_DEMAND'}};
    const element = await render(result, 'en-GB', {text: 'thx'}, result, true);
    requestEntrySpy.and.returnValue(of({word: 'thx', state: 'QUEUED'}));
    expect(element.querySelector('.empty-sense')?.textContent).toContain('an abbreviation or a misspelling');
    Array.from(element.querySelectorAll('button')).find(button => button.textContent.trim() === 'Generate dictionary entry')!.click();
    fixture.detectChanges();
    expect(requestEntrySpy).toHaveBeenCalledOnceWith('thx', LanguageCode.EN);
    expect(wantedSpy).toHaveBeenCalled();
    expect(element.querySelector('.empty-sense')?.textContent).toContain('We’re writing the entry for');
    expect(element.querySelector('.empty-sense')?.textContent).not.toContain('a misspelling');
    expect(Array.from(element.querySelectorAll('button')).some(button => button.textContent.trim() === 'Generate dictionary entry')).toBeFalse();
  });

  it('says how a word is usually written and in which meaning, and the phrase it lives in before that phrase has an entry', async () => {
    const lookup = lookupOf([]);
    lookup.lexemes = [{
      index: 1, lemma: 'colour', partOfSpeech: 'NOUN', kind: 'word', grammar: {}, forms: [],
      spellings: [{text: 'colour', varieties: [], preReform: false}, {text: 'Colour', varieties: [], preReform: false, frequency: 'mainly'}],
      relations: [{type: 'only_in', lemma: 'off colour', partOfSpeech: null, senses: [], features: null}],
    }];
    lookup.senses = lookup.senses.map((sense, at) => ({...sense, lexeme: 1, partOfSpeech: 'NOUN', senseSpellings: at ? ['colour', 'Colour'] : ['colour']}));
    const element = await render(lookup, null);
    const facts = Array.from(element.querySelectorAll('.word-facts .fact')).map(fact => Array.from(fact.children).map(part => part.textContent?.trim()));
    expect(facts).toEqual([['colour'], ['Colour', 'usually', 'meaning 2'], ['only in', 'off colour']]);
    const phrase = element.querySelector<HTMLAnchorElement>('.word-facts a')!;
    expect(phrase.getAttribute('href')).toContain('text=off%20colour');
    expect(phrase.getAttribute('href')).not.toContain('lexeme=');
  });

  it('links a keyed sense to its published headword, preserving case, spaces and accents', async () => {
    const lookup = lookupOf([]);
    lookup.senses = [{...lookup.senses[0], key: 'key-1', headword: 'Café au lait'}];
    const element = await render(lookup, null);
    expect(element.querySelector('.dictionary-credit a')?.getAttribute('href')).toBe('/dictionary/en/Caf%C3%A9%20au%20lait');
    expect(element.querySelector('.dictionary-credit a:last-child')?.getAttribute('href')).toBe('/lexicon-api');
    expect(element.querySelectorAll('.dictionary-credit').length).toBe(1);
    expect(element.querySelector('.more .dictionary-credit')).toBeNull();
  });

  it('puts the dictionary links at the end of the line that shows more meanings', async () => {
    const lookup = lookupOf([]);
    const sense = {...lookup.senses[0], key: 'key-1', headword: 'colour'};
    lookup.senses = [1, 2, 3, 4].map(index => ({...sense, index, translations: [`colour ${index}`]}));
    const element = await render(lookup, null);
    expect(element.querySelectorAll('.dictionary-credit').length).toBe(1);
    expect(element.querySelector('.more .dictionary-credit a')?.getAttribute('href')).toBe('/dictionary/en/colour');
  });

  it('omits the dictionary link when no published sense was selected', async () => {
    const element = await render(lookupOf([]), null);
    expect(element.querySelector('.dictionary-credit')).toBeNull();
  });

  describe('words said alike', () => {
    it('link to their own sheets, saying where and for which meanings they hold when not everywhere', async () => {
      const lookup = lookupOf([british, american]);
      lookup.homophones = [{word: 'culler', varieties: ['en-GB', 'en-US'], senses: [1, 2]}, {word: 'cullah', varieties: ['en-GB'], senses: [1]}];
      const element = await render(lookup, null);
      const line = element.querySelector<HTMLElement>('.homophones')!;
      expect(line.querySelector('.label')?.textContent).toBe('Sounds like');
      const links = Array.from(line.querySelectorAll('a:not(.compare)'));
      expect(links.map(link => link.textContent)).toEqual(['culler', 'cullah']);
      expect(line.querySelector('a.compare')?.getAttribute('href')).toBe('/discover/en?text=colour%20vs%20culler');
      expect(links[0].getAttribute('href')).toBe('/discover/en?text=culler');
      expect(Array.from(line.querySelectorAll('.note')).map(note => note.textContent)).toEqual(['(British, meaning 1)']);
    });

    it('show nothing when there are none', async () => {
      const element = await render(lookupOf([british]), null);
      expect(element.querySelector('.homophones')).toBeNull();
    });
  });

  describe('sharing', () => {
    let copy: jasmine.Spy;
    function keyed(): DiscoverLookup {
      const lookup = lookupOf([british]);
      lookup.senses = lookup.senses.map(sense => ({...sense, key: `abcdef0${sense.index}-1111-4111-8111-111111111111`}));
      return lookup;
    }

    beforeEach(() => {
      copy = spyOn(navigator.clipboard, 'writeText').and.resolveTo();
      spyOn(window, 'matchMedia').and.returnValue({matches: false, addEventListener: () => undefined, removeEventListener: () => undefined} as unknown as MediaQueryList);
    });

    async function press(element: HTMLElement, selector: string): Promise<HTMLElement> {
      element.querySelector<HTMLButtonElement>(`${selector} .share button`)!.click();
      // Not whenStable: that also waits for the note to go away.
      await new Promise(resolve => setTimeout(resolve));
      fixture.detectChanges();
      return element.querySelector<HTMLElement>(`${selector} .share-note`)!;
    }

    it('shares a kept card by its public id separately from the dictionary meaning', async () => {
      const element = await render(keyed(), 'en-GB');
      const open = spyOn(TestBed.inject(ChatShareService), 'open').and.resolveTo();
      createCardSpy.and.returnValue(of({id: 'private', publicId: 'public'}));
      element.querySelectorAll<HTMLElement>('.sense')[1].click();
      fixture.detectChanges();
      element.querySelector<HTMLButtonElement>('button.keep')!.click();
      fixture.detectChanges();
      element.querySelector<HTMLButtonElement>('.card-share button')!.click();
      expect(open).toHaveBeenCalledOnceWith(environment.feUrl + '/c/public');
      element.querySelector<HTMLButtonElement>('[aria-label="Share this meaning"]')!.click();
      expect(open).toHaveBeenCalledWith(environment.feUrl + '/dictionary/en/colour?sense=abcdef02');
      expect(copy).not.toHaveBeenCalled();
    });

    it('copies the public page opened at the chosen meaning, or the word’s own page', async () => {
      const element = await render(keyed(), null);
      element.querySelectorAll<HTMLElement>('.sense')[1].click();
      fixture.detectChanges();
      expect(element.querySelectorAll('.sense .share').length).toBe(1);
      const note = await press(element, '.sense');
      expect(copy).toHaveBeenCalledOnceWith(`${environment.feUrl}/dictionary/en/colour?sense=abcdef02`);
      expect(note.textContent?.trim()).toBe('Link copied');
      expect(element.querySelector('.entry-header .share-note')?.textContent?.trim()).toBe('');
      await press(element, '.entry-header');
      expect(copy.calls.mostRecent().args).toEqual([`${environment.feUrl}/dictionary/en/colour?via=share`]);
    });

    it('says so when the link cannot be copied', async () => {
      copy.and.rejectWith(new Error('denied'));
      const note = await press(await render(keyed(), null), '.sense');
      expect(note.textContent?.trim()).toBe('Couldn’t copy the link');
    });

    it('offers nothing to share when the meaning has no public page', async () => {
      const element = await render(lookupOf([british]), 'en-GB');
      expect(element.querySelector('.share')).toBeNull();
    });
  });

  describe('a report', () => {
    function keyed(): DiscoverLookup {
      const lookup = lookupOf([british]);
      lookup.sourceContext = 'What colour is the sky?';
      lookup.senses = lookup.senses.map(sense => ({...sense, key: `key-${sense.index}`}));
      return lookup;
    }

    it('flags the selected sense with its key, the sentence and the book', async () => {
      const element = await render(keyed(), 'en-GB', {text: 'colour', book: 'little-prince-en'});
      element.querySelectorAll<HTMLElement>('.sense')[1].click();
      fixture.detectChanges();
      const flags = element.querySelectorAll<HTMLButtonElement>('.sense button.flag');
      expect(flags.length).toBe(1);
      flags[0].click();
      fixture.detectChanges();
      const panel = element.querySelector<HTMLElement>('.sense app-entry-report')!;
      expect(panel.querySelector('legend')?.textContent).toContain('sense 2 of “colour”');
      const reasons = Array.from(panel.querySelectorAll<HTMLInputElement>('input[type=radio]'));
      expect(reasons.length).toBe(5);
      reasons[3].click();
      fixture.detectChanges();
      panel.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      expect(reportSpy).toHaveBeenCalledWith({
        language: LanguageCode.EN, headword: 'colour', senseKey: 'key-2', reason: 'WRONG_SOUND', comment: null,
        context: 'What colour is the sky?', book: 'little-prince-en',
      });
      fixture.detectChanges();
      expect(panel.textContent).toContain('Thanks');
    });

    it('flags the whole word from the header, without “doesn’t fit” when there is no sentence', async () => {
      const lookup = keyed();
      lookup.sourceContext = null;
      const element = await render(lookup, 'en-GB');
      element.querySelector<HTMLButtonElement>('.entry-header button.word-flag')!.click();
      fixture.detectChanges();
      const panel = element.querySelector<HTMLElement>('.entry-header app-entry-report')!;
      expect(panel.querySelectorAll('input[type=radio]').length).toBe(4);
      expect(panel.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeTrue();
      expect(panel.querySelector('.report__hint')?.textContent).toContain('Pick what is wrong');
    });

    it('is not offered to a guest, nor on an entry the lexicon did not write', async () => {
      let element = await render(keyed(), null);
      expect(element.querySelector('button.flag')).toBeNull();
      TestBed.resetTestingModule();
      const old = keyed();
      old.provider = null;
      element = await render(old, 'en-GB');
      expect(element.querySelector('button.flag')).toBeNull();
    });
  });

  describe('a sense kept by its key', () => {
    afterEach(() => savedCards = []);

    it('stays kept after its entry is rewritten, and a new keep stores the key', async () => {
      const lookup = lookupOf([british]);
      lookup.senses = lookup.senses.map(sense => ({...sense, key: `key-${sense.index}`}));
      savedCards = [{id: 'card-1', entry: 'colour', language: 'EN', translations: [], selectedSense: '1: wording before the rewrite', senseKey: 'key-1'}];
      const element = await render(lookup, 'en-GB');
      expect(element.querySelectorAll('button.kept').length).toBe(1);
      element.querySelectorAll<HTMLElement>('.sense')[1].click();
      fixture.detectChanges();
      element.querySelector<HTMLButtonElement>('button.keep')?.click();
      expect(createCardSpy).toHaveBeenCalledWith(jasmine.objectContaining({senseKey: 'key-2'}));
    });
  });

  it('tints the runs the server marks as differing, and shows a transcription without segments as it is', async () => {
    const element = await render(lookupOf([british, australian]), null);
    const rows = pronunciationRows(element);
    expect(rows[0].querySelector('.transcription')?.textContent).toBe('ˈkʌlə');
    expect(Array.from(rows[0].querySelectorAll('.differs')).map(span => span.textContent)).toEqual(['ə']);
    expect(rows[1].querySelector('.transcription')?.textContent).toBe('ˈkalə');
    expect(rows[1].querySelector('.differs')).toBeNull();
  });

  it('shows the spelling in syllables next to the appropriate reading without changing IPA', async () => {
    const syllables = [{text: 'col', stress: 'primary' as const}, {text: 'our'}];
    const element = await render(lookupOf([{...british, syllables}, australian]), null);
    const rows = pronunciationRows(element);
    expect(rows[0].querySelector('app-syllables')?.textContent).toBe('col·our');
    expect(rows[0].querySelector('app-syllables .primary')?.textContent).toBe('col');
    expect(rows[0].querySelector('.transcription')?.textContent).toBe('ˈkʌlə');
    expect(rows[1].querySelector('app-syllables')).toBeNull();
  });

  describe('what a language leads with, and plain letters', () => {
    beforeEach(() => localStorage.removeItem(PLAIN_LETTERS_KEY));
    afterEach(() => localStorage.removeItem(PLAIN_LETTERS_KEY));
    const hand: DiscoverPronunciation = {variety: 'uk-UA', ipa: '/ru.ˈkɑ/', reading: 'рука́', respelling: 'roo-KAH', clipUrl: null, clipStatus: null, segments: null, senses: [1, 2]};
    const choice = (element: HTMLElement, label: string) =>
      Array.from(element.querySelectorAll<HTMLButtonElement>('.said-as__choice')).find(button => button.textContent?.includes(label));

    it('keeps the transcription folded where the stressed spelling is enough, until the reader asks for it', async () => {
      const element = await render({...lookupOf([hand]), pronunciationGuide: 'stress'}, null);
      expect(element.querySelector('.native-reading')?.textContent).toBe('рука́');
      expect(element.querySelector('.pronunciations .transcription')).toBeNull();
      choice(element, 'Show transcription')?.click();
      fixture.detectChanges();
      expect(element.querySelector('.pronunciations .transcription')?.textContent).toBe('/ru.ˈkɑ/');
      expect(choice(element, 'Hide transcription')).toBeDefined();
    });

    it('writes the transcription out in plain letters on request, and remembers the choice', async () => {
      const element = await render({...lookupOf([{...british, respelling: 'КА-ле'}, australian]), pronunciationGuide: 'transcription'}, null);
      expect(choice(element, 'Show transcription')).toBeUndefined();
      expect(pronunciationRows(element)[0].querySelector('.transcription')?.textContent).toBe('ˈkʌlə');
      choice(element, 'Plain letters')?.click();
      fixture.detectChanges();
      const rows = pronunciationRows(element);
      expect(rows[0].querySelector('.transcription')?.textContent).toBe('КА-ле');
      // a reading the backend could not respell keeps its transcription
      expect(rows[1].querySelector('.transcription')?.textContent).toBe('ˈkalə');
      expect(localStorage.getItem(PLAIN_LETTERS_KEY)).toBe('true');
      choice(element, 'Phonetic symbols')?.click();
      fixture.detectChanges();
      expect(pronunciationRows(element)[0].querySelector('.transcription')?.textContent).toBe('ˈkʌlə');
      expect(localStorage.getItem(PLAIN_LETTERS_KEY)).toBe('false');
    });

    it('offers neither choice on a sheet that has nothing to respell and leads with its transcription', async () => {
      const element = await render(lookupOf([british, australian]), null);
      expect(element.querySelector('.said-as')).toBeNull();
    });
  });

  it('shows each variety with its IPA and a speaker for every one', async () => {
    const element = await render(lookupOf([british, american]), null);
    const rows = pronunciationRows(element);
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('British');
    expect(rows[0].textContent).toContain('ˈkʌlə');
    expect(rows[0].querySelector('.differs')?.textContent).toBe('ə');
    expect(rows[1].querySelector('.differs')?.textContent).toBe('ɚ');
    expect(rows[0].querySelector('button.speaker')?.getAttribute('aria-label')).toBe('Play the British pronunciation');
    expect(rows[0].querySelector('.unverified')).toBeNull();
    expect(rows[1].textContent).toContain('American');
    expect(rows[1].querySelector('button.speaker')).not.toBeNull();
  });

  it('shares identical IPA and keeps a speaker and verification status for every variety', async () => {
    const alike = [{text: 'ˈkʌlə', differs: false}];
    const element = await render(lookupOf([{...british, segments: alike}, {...australian, ipa: 'ˈkʌlə', segments: alike}]), null);
    const rows = pronunciationRows(element);
    expect(rows.length).toBe(2);
    expect(rows.map(row => row.querySelector('.variety')?.textContent?.trim())).toEqual(['British', 'Australian']);
    expect(rows.map(row => row.querySelectorAll('button.speaker').length)).toEqual([1, 1]);
    expect(element.querySelector('.shared-pronunciation .transcription')?.textContent).toBe('ˈkʌlə');
    expect(element.querySelector('.pronunciations .transcription')).toBeNull();
    expect(rows[1].querySelector('.unverified')).not.toBeNull();
    expect(element.querySelector('.differs')).toBeNull();
  });

  it('shares the complete guide above different sounds and keeps both accent labels', async () => {
    const syllables = [{text: 'col', stress: 'primary' as const}, {text: 'our'}];
    const element = await render(lookupOf([{...british, syllables}, {...american, syllables}]), null);
    expect(element.querySelectorAll('app-syllables').length).toBe(1);
    expect(element.querySelector('.shared-pronunciation app-syllables')?.textContent).toBe('col·our');
    expect(element.querySelectorAll('.pronunciations .transcription').length).toBe(2);
    expect(element.querySelectorAll('.pronunciations button.speaker').length).toBe(2);
  });

  it('shares the guide and sound while playing each accent from its own clip', async () => {
    const play = spyOn(HTMLMediaElement.prototype, 'play').and.resolveTo();
    const syllables = [{text: 'hap', stress: 'primary' as const}, {text: 'py'}];
    const same = {...british, ipa: '/ˈhæ.pi/', segments: null, syllables};
    const element = await render(lookupOf([same, {...same, variety: 'en-US', clipUrl: '/us'}]), 'en-US');
    expect(element.querySelectorAll('app-syllables').length).toBe(1);
    expect(element.querySelector('.shared-pronunciation .transcription')?.textContent).toBe('/ˈhæ.pi/');
    const speakers = element.querySelectorAll<HTMLButtonElement>('.pronunciations button.speaker');
    expect(speakers.length).toBe(2);
    speakers[0].click();
    expect((play.calls.mostRecent().object as HTMLAudioElement).src).toBe(AppConstants.API_URL + '/us');
    speakers[1].click();
    expect((play.calls.mostRecent().object as HTMLAudioElement).src).toBe(AppConstants.API_URL + british.clipUrl);
  });

  describe('a variety recording alternatives (niche)', () => {
    const niche = (variety: string, ipa: string, clipUrl: string | null = null, senses = [1, 2]): DiscoverPronunciation =>
      ({variety, ipa, clipUrl, clipStatus: clipUrl ? 'verified' : null, segments: [{text: ipa, differs: true}], senses});

    it('groups identical alternatives in the preferred order and enables every speaker', async () => {
      const element = await render(lookupOf([niche('en-GB', '/ˈniːʃ/'), niche('en-GB', '/ˈnɪtʃ/'),
        niche('en-US', '/ˈnɪtʃ/'), niche('en-US', '/ˈniːʃ/')]), 'en-US');
      const voices = Array.from(element.querySelectorAll('.pronunciations .voice'));
      expect(voices.map(row => row.querySelector('.transcription')?.textContent)).toEqual(['/ˈnɪtʃ/', '/ˈniːʃ/']);
      expect(voices.map(row => Array.from(row.querySelectorAll('.variety'), label => label.textContent))).toEqual([
        ['American', 'British'], ['American', 'British'],
      ]);
      expect(voices.map(row => Array.from(row.querySelectorAll<HTMLButtonElement>('button.speaker'), button => button.disabled)))
        .toEqual([[false, false], [false, false]]);
    });

    it('shows a shared conditional reading once with its own meaning range and keeps a third accent distinct', async () => {
      const strong = niche('en-GB', '/ˈde/');
      const weak = {...niche('en-GB', '/de/', null, [1]), context: 'weak form'};
      const element = await render(lookupOf([strong, weak, {...strong, variety: 'en-US'}, {...weak, variety: 'en-US'},
        niche('en-AU', '/dɛ/')]), null);
      expect(Array.from(element.querySelectorAll('.pronunciations .transcription'), el => el.textContent)).toEqual(['/ˈde/', '/de/', '/dɛ/']);
      expect(element.querySelectorAll('.reading-context').length).toBe(1);
      expect(element.querySelector('.reading-context')?.parentElement?.textContent).toContain('meaning 1');
      expect(element.querySelectorAll('.pronunciations .speaker').length).toBe(5);
    });

    it('speaks a second reading with the device voice when its clip is missing', async () => {
      const element = await render(lookupOf([niche('en-GB', '/ˈniːʃ/'), niche('en-GB', '/ˈnɪtʃ/')]), null);
      const speakers = Array.from(element.querySelectorAll<HTMLButtonElement>('.pronunciations button.speaker'));
      expect(speakers.map(speaker => speaker.disabled)).toEqual([false, false]);
      const speak = spyOn(window.speechSynthesis, 'speak');
      speakers[1].click();
      expect(speak.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({text: 'colour', lang: 'en-GB'}));
    });

    it('plays each alternative from its own clip', async () => {
      const play = spyOn(HTMLMediaElement.prototype, 'play').and.resolveTo();
      const element = await render(lookupOf([niche('en-GB', '/ˈniːʃ/', '/public/lexicon/clips/neesh'),
        niche('en-GB', '/ˈnɪtʃ/', '/public/lexicon/clips/nitch')]), null);
      const speakers = Array.from(element.querySelectorAll<HTMLButtonElement>('.pronunciations button.speaker'));
      expect(speakers.map(speaker => speaker.disabled)).toEqual([false, false]);
      speakers[1].click();
      fixture.detectChanges();
      expect((play.calls.mostRecent().object as HTMLAudioElement).src).toBe(`${AppConstants.API_URL}/public/lexicon/clips/nitch`);
      expect(speakers[1].classList).toContain('on');
      expect(speakers[0].classList).not.toContain('on');
    });

    it('moves a third alternative to a line under the first two', async () => {
      const element = await render(lookupOf([niche('en-GB', '/a/'), niche('en-GB', '/b/'), niche('en-GB', '/c/')]), null);
      const lines = Array.from(element.querySelectorAll<HTMLElement>('.pronunciations .voice-line'));
      expect(lines.map(line => line.querySelectorAll('.transcription').length)).toEqual([2, 1]);
      expect(lines[1].querySelector('.or')).not.toBeNull();
    });

    it('sets readings that follow the meaning in columns headed by part of speech, and lights the selected sense\'s', async () => {
      const element = await render(lookupOf([niche('en-GB', '/ˈkʌlə/', null, [1]), niche('en-GB', '/ˈkʌlɜː/', null, [2])]), null);
      const heads = Array.from(element.querySelectorAll<HTMLElement>('.head .column-head')).map(head => head.textContent?.replace(/\s+/g, ' ').trim());
      expect(heads).toEqual(['noun 1', 'verb 2']);
      const row = pronunciationRows(element)[0];
      expect(row.querySelectorAll('.cell').length).toBe(2);
      expect(row.querySelector('.or')).toBeNull();
      expect(element.querySelector('.band')?.getAttribute('style')).toContain('grid-area: 1 / 2 / 3 / 3');
      (element.querySelectorAll<HTMLElement>('.sense')[1]).dispatchEvent(new MouseEvent('mouseenter'));
      fixture.detectChanges();
      expect(element.querySelector('.band')?.getAttribute('style')).toContain('grid-area: 1 / 3 / 3 / 4');
    });

    it('lights the senses taking the reading under the pointer', async () => {
      const element = await render(lookupOf([niche('en-GB', '/ˈkʌlə/', null, [1]), niche('en-GB', '/ˈkʌlɜː/', null, [2])]), null);
      element.querySelectorAll<HTMLElement>('.pronunciations .voice')[1].dispatchEvent(new MouseEvent('mouseenter'));
      fixture.detectChanges();
      expect(Array.from(element.querySelectorAll('.sense')).map(sense => sense.classList.contains('lit'))).toEqual([false, true]);
    });
  });

  it('keeps the server order when the learner has not chosen a variety', async () => {
    const element = await render(lookupOf([british, american, australian]), null);
    expect(pronunciationRows(element).map(row => row.querySelector('.variety')?.textContent?.trim())).toEqual(['British', 'American', 'Australian']);
  });

  it('puts the variety the learner chose for the language first', async () => {
    const element = await render(lookupOf([british, american, australian]), 'en-AU');
    expect(pronunciationRows(element).map(row => row.querySelector('.variety')?.textContent?.trim())).toEqual(['Australian', 'British', 'American']);
  });

  it('silences a browser line that starts late after a newer click, so it never speaks over the clip', async () => {
    spyOn(HTMLMediaElement.prototype, 'play').and.resolveTo();
    const speak = spyOn(window.speechSynthesis, 'speak');
    const cancel = spyOn(window.speechSynthesis, 'cancel');
    const element = await render(lookupOf([british]), null);
    element.querySelector<HTMLButtonElement>('.sense button.speaker.small')!.click();
    const utterance = speak.calls.mostRecent().args[0];
    cancel.calls.reset();
    utterance.onstart!.call(utterance, new SpeechSynthesisEvent('start', {utterance}));
    expect(cancel).not.toHaveBeenCalled();
    pronunciationRows(element)[0].querySelector<HTMLButtonElement>('button.speaker')!.click();
    cancel.calls.reset();
    utterance.onstart!.call(utterance, new SpeechSynthesisEvent('start', {utterance}));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('keeps to the clip when its play is aborted by someone else, and speaks only when the clip cannot play', async () => {
    const play = spyOn(HTMLMediaElement.prototype, 'play').and.rejectWith(new DOMException('interrupted', 'AbortError'));
    const speak = spyOn(window.speechSynthesis, 'speak');
    const element = await render(lookupOf([british]), null);
    const speaker = pronunciationRows(element)[0].querySelector<HTMLButtonElement>('button.speaker')!;
    speaker.click();
    await fixture.whenStable();
    expect(speak).not.toHaveBeenCalled();
    play.and.rejectWith(new DOMException('no source', 'NotSupportedError'));
    speaker.click();
    await fixture.whenStable();
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('stops the clip and the browser voice when the page closes', async () => {
    spyOn(HTMLMediaElement.prototype, 'play').and.resolveTo();
    const pause = spyOn(HTMLMediaElement.prototype, 'pause');
    const cancel = spyOn(window.speechSynthesis, 'cancel');
    const element = await render(lookupOf([british]), null);
    pronunciationRows(element)[0].querySelector<HTMLButtonElement>('button.speaker')!.click();
    pause.calls.reset();
    cancel.calls.reset();
    fixture.destroy();
    expect(pause).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('stops the slow replay on a third click, and the next click plays at full speed', async () => {
    const play = spyOn(HTMLMediaElement.prototype, 'play').and.resolveTo();
    const pause = spyOn(HTMLMediaElement.prototype, 'pause');
    const element = await render(lookupOf([british]), null);
    const row = pronunciationRows(element)[0];
    const speaker = row.querySelector<HTMLButtonElement>('button.speaker')!;
    speaker.click();
    speaker.click();
    pause.calls.reset();
    speaker.click();
    fixture.detectChanges();
    expect(play).toHaveBeenCalledTimes(2);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(speaker.classList).not.toContain('on');
    expect(row.querySelector('.slow')).toBeNull();
    speaker.click();
    expect(play).toHaveBeenCalledTimes(3);
    expect((play.calls.mostRecent().object as HTMLAudioElement).playbackRate).toBe(1);
  });

  it('marks an unverified clip, plays it from the API base, and replays it slow on a second click', async () => {
    const play = spyOn(HTMLMediaElement.prototype, 'play').and.resolveTo();
    const element = await render(lookupOf([australian]), null);
    const row = pronunciationRows(element)[0];
    const mark = row.querySelector<HTMLElement>('.unverified');
    expect(mark?.textContent).toContain('unverified');
    expect(mark?.title).toContain('did not confirm');
    const speaker = row.querySelector<HTMLButtonElement>('button.speaker')!;
    speaker.click();
    expect(play).toHaveBeenCalledTimes(1);
    const audio = play.calls.mostRecent().object as HTMLAudioElement;
    expect(audio.src).toBe(`${AppConstants.API_URL}/public/lexicon/clips/clip-au`);
    expect(audio.playbackRate).toBe(1);
    fixture.detectChanges();
    expect(speaker.classList).toContain('on');
    speaker.click();
    fixture.detectChanges();
    expect((play.calls.mostRecent().object as HTMLAudioElement).playbackRate).toBe(0.6);
    expect(row.querySelector('.slow')?.textContent).toContain('slow');
  });

  it('groups the senses by part of speech, each with its level and one example, the word set apart', async () => {
    const element = await render(lookupOf([british]), null);
    const groups = Array.from(element.querySelectorAll<HTMLElement>('.group'));
    expect(groups.map(group => group.querySelector('.part-of-speech')?.textContent?.trim())).toEqual(['noun', 'verb']);
    const senses = Array.from(element.querySelectorAll<HTMLElement>('.sense'));
    expect(senses.map(sense => sense.querySelector('.number')?.textContent?.trim())).toEqual(['1', '2']);
    expect(senses[0].querySelector('.cefr')?.textContent?.trim()).toBe('A1');
    expect(senses[0].querySelector('.example-text .word')?.textContent).toBe('colour');
    expect(senses[1].querySelector('.cefr')).toBeNull();
    expect(senses[1].querySelector('.example')).toBeNull();
    expect(element.querySelector('.examples')).toBeNull();
  });

  it('leads with the translation for a guest and with the definition for a learner from B1', async () => {
    let element = await render(lookupOf([]), null);
    let first = element.querySelector<HTMLElement>('.sense')!;
    expect(first.querySelector('.lead')?.textContent).toBe('колір');
    expect(first.querySelector('.sub')?.textContent).toContain('The property of an object');
    TestBed.resetTestingModule();
    element = await render(lookupOf([]), 'en-GB');
    first = element.querySelector<HTMLElement>('.sense')!;
    expect(first.querySelector('.lead')?.textContent).toContain('The property of an object');
    expect(first.querySelector('.sub')?.textContent).toBe('колір');
  });

  it('groups across the fold and opens the exact sense for Keep', async () => {
    const lookup = lookupOf([]);
    lookup.senses = [1, 2, 3, 4].map(index => ({
      ...lookup.senses[0], index, key: `key-${index}`, definition: `meaning ${index}`,
      translations: index === 1 ? ['colour', 'hue'] : ['colour'],
    }));
    const element = await render(lookup, 'en-GB');
    const modes = element.querySelectorAll<HTMLButtonElement>('.modes button');
    expect(modes[1].getAttribute('aria-pressed')).toBe('true');
    modes[0].click();
    fixture.detectChanges();
    expect(Array.from(element.querySelectorAll('.translation'), node => node.textContent)).toEqual(['colour', 'hue']);
    expect(element.querySelector('.more')).toBeNull();
    expect(element.querySelector('.dictionary-credit')).not.toBeNull();
    element.querySelector('summary')!.click();
    const translate = element.querySelectorAll<HTMLButtonElement>('details app-inline-translation button')[3];
    translate.click();
    const request = TestBed.inject(HttpTestingController).expectOne(AppConstants.API_URL + '/discover/translate/EN/UK');
    expect(request.request.body).toEqual(['meaning 4']);
    request.flush({lines: ['значення 4']});
    fixture.detectChanges();
    expect(element.querySelector('details')?.textContent).toContain('значення 4');
    element.querySelectorAll<HTMLButtonElement>('details button.detail')[3].click();
    fixture.detectChanges();
    expect(element.querySelector('.sense.selected .lead')?.textContent).toBe('meaning 4');
    element.querySelector<HTMLButtonElement>('.sense.selected .keep')!.click();
    expect(createCardSpy).toHaveBeenCalledWith(jasmine.objectContaining({senseKey: 'key-4'}));
    expect(lookupSpy).toHaveBeenCalledTimes(1);
  });

  it('shows three senses, then the rest on request with the hidden count per part of speech', async () => {
    const lookup = lookupOf([]);
    lookup.senses = [
      ...[1, 2, 3, 4].map(index => ({index, key: null, headword: 'colour', partOfSpeech: 'NOUN', transcription: null, translations: [`n${index}`], definition: null, cefr: null, examples: [], ...NO_ENTRY})),
      {index: 5, key: null, headword: 'colour', partOfSpeech: 'VERB', transcription: null, translations: ['v'], definition: null, cefr: null, examples: [], ...NO_ENTRY},
    ];
    const element = await render(lookup, null);
    expect(element.querySelectorAll('.sense').length).toBe(3);
    const more = element.querySelector<HTMLElement>('.more')!;
    expect(more.querySelector('button')?.textContent).toContain('Show 2 more');
    expect(more.querySelector('span')?.textContent).toBe('1 noun · 1 verb');
    more.querySelector('button')!.click();
    fixture.detectChanges();
    expect(element.querySelectorAll('.sense').length).toBe(5);
    expect(element.querySelector('.more button')?.textContent).toContain('Fewer senses');
  });

  it('puts Keep on the selected row only, and moves it with a click', async () => {
    const element = await render(lookupOf([]), null);
    let senses = Array.from(element.querySelectorAll<HTMLElement>('.sense'));
    expect(senses[0].querySelector('.keep')).not.toBeNull();
    expect(senses[1].querySelector('.keep')).toBeNull();
    senses[1].click();
    fixture.detectChanges();
    senses = Array.from(element.querySelectorAll<HTMLElement>('.sense'));
    expect(senses[0].querySelector('.keep')).toBeNull();
    expect(senses[1].classList).toContain('selected');
    expect(senses[1].querySelector('.keep')).not.toBeNull();
  });

  it('renders a lookup from a backend without lexicon fields', async () => {
    const lookup = lookupOf([]);
    lookup.senses = [{index: 1, key: null, headword: 'colour', partOfSpeech: 'noun', transcription: 'ˈkʌlə', translations: ['колір'], definition: null, cefr: null, examples: [], ...NO_ENTRY}];
    const element = await render(lookup, 'en-GB');
    expect(element.querySelector('.pronunciations')).toBeNull();
    expect(element.querySelector('.entry-header .transcription')?.textContent).toContain('ˈkʌlə');
    expect(element.querySelector('.sense .lead')?.textContent).toBe('колір');
    expect(element.querySelector('.sense .sub')).toBeNull();
  });

  describe('the line', () => {
    beforeEach(() => localStorage.clear());

    function field(element: HTMLElement): HTMLTextAreaElement {
      return element.querySelector<HTMLTextAreaElement>('textarea')!;
    }

    function type(element: HTMLElement, value: string): void {
      const textarea = field(element);
      textarea.value = value;
      textarea.setSelectionRange(value.length, value.length);
      textarea.dispatchEvent(new Event('input'));
    }

    function press(element: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
      const event = new KeyboardEvent('keydown', {key, cancelable: true, ...init});
      field(element).dispatchEvent(event);
      return event;
    }

    async function renderEmpty(query: Record<string, string> = {}): Promise<{element: HTMLElement; detect: () => void}> {
      const element = await render(lookupOf([]), null, query);
      return {element, detect: () => fixture.detectChanges()};
    }

    it('rests as one line with no button until there is something to run', async () => {
      const {element} = await renderEmpty({language: 'de'});
      expect(element.querySelector('h1')).toBeNull();
      expect(element.querySelector('.placeholder')?.textContent).toContain('Type a word, or paste a sentence');
      expect(element.querySelector('button.run')).toBeNull();
    });

    it('names what Enter will do from the length and shape of the text', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      type(element, 'Ausgabe');
      detect();
      expect(element.querySelector('button.run')?.textContent).toContain('Look up');
      type(element, 'Die neueste Ausgabe lag ungelesen dort.');
      detect();
      expect(element.querySelector('button.run')?.textContent).toContain('Break down');
      type(element, 'x'.repeat(401));
      detect();
      expect(element.querySelector('button.run')?.textContent).toContain('Sign in for longer text');
      expect(element.querySelector('.count')?.textContent).toContain('401');
    });

    it('offers the letter ring after a letter and cycles it back to the plain letter with ↑', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      type(element, 'Br');
      type(element, 'Bru');
      detect();
      expect(element.querySelector('.chip')?.textContent).toContain('ü');
      expect(press(element, 'ArrowUp').defaultPrevented).toBeTrue();
      detect();
      expect(field(element).value).toBe('Brü');
      press(element, 'ArrowUp');
      detect();
      expect(field(element).value).toBe('Bru');
      press(element, 'c');
      detect();
      expect(element.querySelector('.chip')).toBeNull();
    });

    it('clears on Escape and keeps Shift+Enter for a new line', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      type(element, 'Ausgabe');
      detect();
      expect(press(element, 'Enter', {shiftKey: true}).defaultPrevented).toBeFalse();
      press(element, 'Escape');
      detect();
      expect(field(element).value).toBe('');
    });

    it('gives a guest the language of the link, with its letters in the menu', async () => {
      const {element, detect} = await renderEmpty({language: 'fr'});
      const token = element.querySelector<HTMLButtonElement>('.token')!;
      expect(token.textContent).toContain('French');
      token.click();
      detect();
      const german = Array.from(element.querySelectorAll<HTMLElement>('.language-menu button')).find(row => row.textContent?.includes('German'));
      expect(german?.querySelector('.letters')?.textContent).toBe('ä ö ü ß');
    });

    it('sends only the query in the commanded language and restores the field default when removed', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      type(element, '/EN shoe');
      await settle();
      detect();
      expect(suggestSpy).toHaveBeenCalledWith('shoe', LanguageCode.EN, LanguageCode.UK);
      press(element, 'Enter');
      expect(lookupSpy).toHaveBeenCalledWith('shoe', LanguageCode.EN, LanguageCode.UK, undefined);
      type(element, 'Schuh');
      press(element, 'Enter');
      expect(lookupSpy).toHaveBeenCalledWith('Schuh', LanguageCode.DE, LanguageCode.EN, undefined);
    });

    it('keeps a three-letter language override when opening a suggestion', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      type(element, '/fil  sal');
      suggestSpy.and.returnValue(of([{headword: 'salamat', availability: 'INDEX_NOT_APPROVED'}]));
      await settle();
      detect();
      press(element, 'ArrowDown');
      press(element, 'Enter');
      expect(lookupSpy).toHaveBeenCalledWith('salamat', LanguageCode.FIL, LanguageCode.EN, undefined);
      expect(field(element).value).toBe('/fil  salamat');
    });

    it('keeps empty commands and unsupported codes out of lookup and suggestions', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      type(element, '/en ');
      press(element, 'Enter');
      type(element, '/eh shoe');
      await settle();
      detect();
      press(element, 'Enter');
      expect(element.textContent).toContain('Unknown language code /eh');
      expect(suggestSpy).not.toHaveBeenCalled();
      expect(lookupSpy).not.toHaveBeenCalled();
    });

    it('suggests after one Japanese character on a guest language link', async () => {
      const {element, detect} = await renderEmpty({language: 'ja'});
      type(element, '日');
      await settle();
      detect();
      expect(suggestSpy).toHaveBeenCalledWith('日', LanguageCode.JA, LanguageCode.EN);
    });

    it('clears the recent lookups of the field language', async () => {
      localStorage.setItem('discover.recents.DE', JSON.stringify(['der Anschlag', 'vorläufig']));
      localStorage.setItem('discover.recents.FR', JSON.stringify(['la pluie']));
      const {element, detect} = await renderEmpty({language: 'de'});
      expect(Array.from(element.querySelectorAll('.recents button')).map(button => button.textContent?.trim())).toEqual(['der Anschlag', 'vorläufig']);
      element.querySelector<HTMLButtonElement>('.clear-recents')!.click();
      detect();
      expect(element.querySelector('.recents')).toBeNull();
      expect(element.querySelector('.clear-recents')).toBeNull();
      expect(localStorage.getItem('discover.recents.DE')).toBe('[]');
      expect(localStorage.getItem('discover.recents.FR')).toBe('["la pluie"]');
    });

    function settle(): Promise<void> {
      return new Promise(resolve => setTimeout(resolve, 200));
    }

    it('offers headwords from the lexicon while a word is typed, with the German article', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      type(element, 'Ausg');
      await settle();
      detect();
      expect(suggestSpy).toHaveBeenCalledOnceWith('Ausg', LanguageCode.DE, LanguageCode.EN);
      const rows = Array.from(element.querySelectorAll<HTMLElement>('.suggestions li'));
      expect(rows.map(row => row.querySelector('.headword')?.textContent?.trim())).toEqual(['die Ausgabe', 'ausgehen', 'der Ausgang']);
      expect(rows[0].querySelector('.gloss')?.textContent).toContain('edition');
      expect(rows[2].querySelector('.gloss')).toBeNull();
      expect(element.querySelector('.as-typed')?.textContent).toContain('“Ausg”');
    });

    it('shows what each suggestion can open even without a gloss', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      suggestSpy.and.returnValue(of([
        SUGGESTIONS[0],
        {...SUGGESTIONS[1], availability: 'APPROVED_UNWRITTEN', gloss: null},
        {...SUGGESTIONS[2], availability: 'INDEX_NOT_APPROVED'},
      ]));
      type(element, 'Ausg');
      await settle();
      detect();
      expect(Array.from(element.querySelectorAll('.suggestions .availability'), row => row.textContent?.trim()))
        .toEqual(['Entry available', 'Written on lookup', 'Spelling only']);
    });

    it('walks the rows with ↓ and opens the chosen one with Enter', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      type(element, 'Ausg');
      await settle();
      detect();
      press(element, 'ArrowDown');
      press(element, 'ArrowDown');
      detect();
      expect(element.querySelector('.suggestions li.active .headword')?.textContent).toContain('ausgehen');
      press(element, 'ArrowUp');
      press(element, 'Enter');
      detect();
      expect(lookupSpy).toHaveBeenCalledWith('Ausgabe', LanguageCode.DE, LanguageCode.EN, undefined);
      expect(field(element).value).toBe('Ausgabe');
      expect(element.querySelector('.suggestions')).toBeNull();
    });

    it('keeps the typed infinitive and highlights the matching usage under its noun', async () => {
      const {element, detect} = await renderEmpty({language: 'en'});
      const lookup = lookupOf([]);
      lookup.entry = 'to marry into the royal family';
      lookup.matchedText = 'marry into the royal family';
      lookup.senses = [{...lookup.senses[0], headword: 'royal family', collocations: ['the royal family', lookup.matchedText]}];
      recognizesSpy.and.returnValue(of(true));
      lookupSpy.and.returnValue(of(lookup));
      type(element, lookup.entry);
      press(element, 'Enter');
      detect();
      expect(field(element).value).toBe(lookup.entry);
      expect(element.querySelector('#entry-title')?.textContent).toContain('royal family');
      expect(Array.from(element.querySelectorAll('.usage-match'), el => el.textContent)).toEqual([lookup.matchedText]);
    });

    it('opens a saved sentence for a guest even if the expression check fails', async () => {
      const text = 'She turned the job down';
      const {element, detect} = await renderEmpty({language: 'en'});
      recognizesSpy.and.returnValue(throwError(() => new Error('index offline')));
      spyOn(DiscoverBreakdownService.prototype, 'translatePassage').and.returnValue(of([]));
      type(element, text);
      detect();
      element.querySelector<HTMLButtonElement>('button.run')!.click();
      const http = TestBed.inject(HttpTestingController);
      const request = http.expectOne(AppConstants.PUBLIC_URL + '/discover/resolve/EN');
      expect(request.request.body).toEqual({text});
      request.flush({status: 'completed', sentences: [{text, units: []}]});
      detect();
      expect(element.querySelector('.breakdown-toggle')?.getAttribute('aria-expanded')).toBe('true');
      expect(element.querySelector('.error')).toBeNull();
      expect(lookupSpy).not.toHaveBeenCalled();
      http.verify();
    });

    it('keeps the words tappable and retries a failed public read without offering Premium', async () => {
      const text = 'She turned the job down';
      const {element, detect} = await renderEmpty({language: 'en'});
      spyOn(DiscoverBreakdownService.prototype, 'translatePassage').and.returnValue(of([]));
      const http = TestBed.inject(HttpTestingController);
      const url = AppConstants.PUBLIC_URL + '/discover/resolve/EN';
      type(element, text);
      press(element, 'Enter');
      http.expectOne(url).error(new ProgressEvent('error'));
      detect();
      expect(element.querySelectorAll('.sentence-copy button').length).toBe(5);
      expect(element.querySelector('.breakdown-offer')).toBeNull();
      element.querySelector<HTMLButtonElement>('.breakdown-retry button')!.click();
      http.expectOne(url).flush({status: 'completed', sentences: [{text, units: []}]});
      detect();
      expect(element.querySelector('.breakdown-retry')).toBeNull();
      expect(element.querySelector('.breakdown-toggle')?.getAttribute('aria-expanded')).toBe('true');
      http.verify();
    });

    it('looks up a typed four-word indexed expression before trying passage resolution', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      recognizesSpy.and.returnValue(of(true));
      type(element, 'unter Dach und Fach');
      press(element, 'Enter');
      detect();
      expect(recognizesSpy).toHaveBeenCalledWith('unter Dach und Fach', LanguageCode.DE);
      expect(lookupSpy).toHaveBeenCalledWith('unter Dach und Fach', LanguageCode.DE, LanguageCode.EN, undefined);
    });

    it('selects a long indexed expression without asking for a writer', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      suggestSpy.and.returnValue(of([{headword: 'unter Dach und Fach', availability: 'INDEX_NOT_APPROVED',
        partOfSpeech: null, gender: null, gloss: null}]));
      type(element, 'unter Dach und F');
      await settle();
      detect();
      press(element, 'ArrowDown');
      press(element, 'Enter');
      expect(lookupSpy).toHaveBeenCalledWith('unter Dach und Fach', LanguageCode.DE, LanguageCode.EN, undefined);
    });

    it('asks for nothing once the line holds a sentence', async () => {
      const {element, detect} = await renderEmpty({language: 'de'});
      type(element, 'Die Ausgabe lag dort.');
      await settle();
      detect();
      expect(suggestSpy).not.toHaveBeenCalled();
      expect(element.querySelector('.suggestions')).toBeNull();
    });
  });

  describe('two words set against each other', () => {
    const keyed = (): DiscoverLookup => {
      const lookup = lookupOf([british]);
      lookup.senses = lookup.senses.map((sense, at) => ({...sense, key: `key-${at}`}));
      return lookup;
    };

    it('looks both up and shows them as one sheet, with only the rows they differ in', async () => {
      const element = await render(lookupOf([british]), null, {text: 'colour vs paint'});
      expect(lookupSpy.calls.allArgs().map(args => args[0] as string)).toEqual(['colour', 'paint']);
      expect(element.querySelector('.word-sheet')).toBeNull();
      expect(element.querySelector('.run')?.textContent).toContain('Compare');
      const sheet = element.querySelector<HTMLElement>('app-word-comparison')!;
      expect(Array.from(sheet.querySelectorAll('.headword')).map(word => word.textContent)).toEqual(['colour', 'colour']);
      expect(sheet.querySelector('.sound.merged')?.textContent).toContain('Said the same');
      expect(Array.from(sheet.querySelectorAll('.row .label')).map(label => label.textContent?.trim())).toEqual(['Example']);
      expect(sheet.querySelector('.same')?.textContent).toContain('noun');
      expect(sheet.querySelector('.sense-of')?.textContent).toContain('Sense 1 of 2');
    });

    it('opens a word’s sense list in place and compares by the meaning picked', async () => {
      const element = await render(lookupOf([british]), null, {text: 'colour vs paint'});
      element.querySelector<HTMLButtonElement>('.sense-of')!.click();
      fixture.detectChanges();
      const choices = Array.from(element.querySelectorAll<HTMLButtonElement>('.sense-list button'));
      expect(choices.length).toBe(2);
      choices[1].click();
      fixture.detectChanges();
      expect(element.querySelector('.sense-of')?.textContent).toContain('Sense 2 of 2');
      expect(element.querySelector('.sense-list')).toBeNull();
      expect(Array.from(element.querySelectorAll('.meaning .part')).map(part => part.textContent?.trim())).toEqual(['verb', 'noun']);
    });

    it('keeps the meaning compared, as a sense on the sheet is kept', async () => {
      const element = await render(keyed(), 'en-GB', {text: 'colour vs paint'});
      element.querySelector<HTMLButtonElement>('app-word-comparison .keep')!.click();
      fixture.detectChanges();
      expect(createCardSpy.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({entry: 'colour', senseKey: 'key-0', partOfSpeech: 'noun'}));
      expect(element.querySelector('app-word-comparison .kept')).not.toBeNull();
    });

    it('starts from the sense whose own link opened the comparison', async () => {
      const element = await render(lookupOf([british]), null, {text: 'colour vs paint', sense: '2'});
      expect(element.querySelector('.sense-of')?.textContent).toContain('Sense 2 of 2');
    });

    it('asks a signed-in reader before writing the difference, and looks for one already written without being asked', async () => {
      const element = await render(keyed(), 'en-GB', {text: 'colour vs paint'});
      expect(explainSpy.calls.allArgs()).toEqual([['key-0', 'key-0', LanguageCode.UK, false]]);
      expect(element.querySelector('.summary')).toBeNull();
      element.querySelector<HTMLButtonElement>('.explain')!.click();
      fixture.detectChanges();
      expect(explainSpy.calls.mostRecent().args[3]).toBeTrue();
      expect(element.querySelector('.summary')?.textContent).toContain('Colour is the noun');
      expect(element.querySelector('.summary .word')?.textContent).toBe('Colour');
      expect(element.querySelector('.explain')).toBeNull();
    });

    it('offers a guest the sign-in instead, and nothing for words no lexicon entry stands behind', async () => {
      let element = await render(keyed(), null, {text: 'colour vs paint'});
      expect(explainSpy).not.toHaveBeenCalled();
      expect(element.querySelector('.ask a')?.getAttribute('href')).toBe('/auth');
      TestBed.resetTestingModule();
      element = await render(lookupOf([british]), null, {text: 'colour vs paint'});
      expect(element.querySelector('.ask')).toBeNull();
    });

    it('says which word has no entry instead of drawing half a sheet', async () => {
      const element = await render({...lookupOf([]), senses: []}, null, {text: 'colour vs paint'});
      expect(element.querySelector('app-word-comparison .words')).toBeNull();
      expect(element.querySelector('app-word-comparison .missing')?.textContent).toContain('No entry for');
    });

    it('compares "colour or paint" when the lexicon holds both words and not the three as one expression', async () => {
      const element = await render({...lookupOf([british]), senses: []}, null, {text: 'colour or paint'});
      expect(lookupSpy.calls.allArgs().map(args => args[0] as string)).toEqual(['colour or paint', 'colour', 'paint']);
      // Neither word resolved here, so the text is shown as it was looked up.
      expect(element.querySelector('app-word-comparison')).toBeNull();
      TestBed.resetTestingModule();
      const sheet = await render(lookupOf([british]), null, {text: 'colour or paint'});
      expect(lookupSpy.calls.allArgs().map(args => args[0] as string)).toEqual(['colour or paint']);
      expect(sheet.querySelector('.word-sheet')).not.toBeNull();
    });

    it('shows "more or less" as the expression it is while it has no entry yet, and compares nothing', async () => {
      const unwritten: DiscoverLookup = {...lookupOf([british]), senses: [], miss: {kind: 'NOT_WRITTEN', word: 'more or less', suggestions: []}};
      const element = await render(unwritten, null, {text: 'more or less'});
      expect(lookupSpy.calls.allArgs().map(args => args[0] as string)).toEqual(['more or less']);
      expect(element.querySelector('app-word-comparison')).toBeNull();
      expect(element.textContent).toContain('has no entry yet');
    });

    it('offers the comparison beside a word the sheet says is mixed up with this one, on the word and on its sense', async () => {
      const lookup = lookupOf([british]);
      const relation = {type: 'confusable', lemma: 'collar', partOfSpeech: 'NOUN', senses: [1], features: null};
      lookup.lexemes = [{index: 1, lemma: 'colour', partOfSpeech: 'NOUN', kind: 'word', grammar: {}, spellings: [], forms: [],
        relations: [relation, {...relation, partOfSpeech: 'VERB'}]}];
      lookup.senses = [{...lookup.senses[0], lexeme: 1}];
      const element = await render(lookup, null);
      const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('.word-facts a.compare'));
      expect(links.length).toBe(1);
      expect(links[0].getAttribute('href')).toContain('text=colour%20vs%20collar');
      const onSense = element.querySelector<HTMLAnchorElement>('.sense a.compare')!;
      expect(onSense.getAttribute('href')).toContain('text=colour%20vs%20collar');
      expect(onSense.getAttribute('href')).toContain('sense=1');
    });
  });

  describe('wrong language profile', () => {
    it('shows the redirected sheet with a notice and switches the active language on click', async () => {
      const redirected = lookupOf([british]);
      redirected.entry = 'word';
      redirected.requestedLanguage = LanguageCode.FR;
      redirected.availableLanguages = [LanguageCode.DE];
      const setCurrentLanguage = jasmine.createSpy('setCurrentLanguage');
      TestBed.configureTestingModule({
        imports: [DiscoverComponent],
        providers: [
          provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
          {provide: ActivatedRoute, useValue: {paramMap: of(convertToParamMap({})), queryParamMap: of(convertToParamMap({text: 'word'}))}},
          {provide: DiscoverService, useValue: {affixes: () => of([]), formations: () => of([]), lookup: jasmine.createSpy('lookup').and.returnValue(of(redirected)), suggest: () => of([])}},
          {provide: EntryReportService, useValue: {report: () => of({id: 'r1'})}},
          {provide: CardService, useValue: {createCard: () => of({id: 'c1'}), deleteCard: () => of(void 0), getCardsInLanguage: () => of([])}},
          {provide: TargetLanguageDropdownService, useValue: {currentLanguage$: of(LanguageCode.FR), setCurrentLanguage}},
          {provide: UserInfoService, useValue: {currentUserInfo: {
            learners: [new Learner('l1', LanguageCode.FR, CEFRLevel.A2, true, null), new Learner('l2', LanguageCode.EN, CEFRLevel.B2, true, 'en-GB')],
            fluentLangs: [LanguageCode.UK], activeTargetLangs: [LanguageCode.FR, LanguageCode.EN, LanguageCode.DE], uiPreferences: DEFAULT_UI_PREFERENCES,
          } as unknown as UserInfo}},
        ],
      });
      const localFixture = TestBed.createComponent(DiscoverComponent);
      localFixture.detectChanges();
      await localFixture.whenStable();
      localFixture.detectChanges();
      const element = localFixture.nativeElement as HTMLElement;

      const notice = element.querySelector<HTMLElement>('.correction')!;
      expect(notice.textContent).toContain('Not in French — showing English instead.');
      const buttons = Array.from(notice.querySelectorAll<HTMLButtonElement>('button.correction-action'));
      expect(buttons.map(button => button.textContent?.trim())).toEqual(['Switch to English', 'Read as German']);
      buttons[0].click();
      localFixture.detectChanges();
      expect(setCurrentLanguage).toHaveBeenCalledWith(LanguageCode.EN);
    });

    it('explains when a missed word belongs to the reader’s fluent language or another script', async () => {
      const fluentMiss = lookupOf([]);
      fluentMiss.entry = 'word';
      fluentMiss.language = LanguageCode.FR;
      fluentMiss.senses = [];
      fluentMiss.availableLanguages = [LanguageCode.EN];
      let element = await render(fluentMiss, 'en-GB', {text: 'word'});
      expect(element.querySelector('.empty-sense')?.textContent).toContain('exists in the English dictionary');

      TestBed.resetTestingModule();
      const scriptMiss = lookupOf([]);
      scriptMiss.entry = 'їжак';
      scriptMiss.language = LanguageCode.FR;
      scriptMiss.senses = [];
      scriptMiss.scriptMismatch = true;
      element = await render(scriptMiss, 'en-GB', {text: 'їжак'});
      expect(element.querySelector('.empty-sense')?.textContent).toContain('isn’t written in French');
    });

    it('says what a word with no entry is, and names the word it is a form of', async () => {
      const unwritten = lookupOf([]);
      unwritten.entry = 'flâneries';
      unwritten.language = LanguageCode.FR;
      unwritten.senses = [];
      unwritten.miss = {kind: 'NOT_WRITTEN', word: 'flânerie', suggestions: []};
      let element = await render(unwritten, 'en-GB', {text: 'flâneries'});
      expect(element.querySelector('.empty-sense')?.textContent).toContain('has no entry yet');
      expect(element.querySelector('.empty-sense')?.textContent).toContain('a form of “flânerie”, a French word');

      TestBed.resetTestingModule();
      const name = lookupOf([]);
      name.entry = 'Hamburg';
      name.senses = [];
      name.miss = {kind: 'NAME', word: null, suggestions: []};
      element = await render(name, 'en-GB', {text: 'Hamburg'});
      expect(element.querySelector('.empty-sense')?.textContent).toContain('is a name');
      expect(element.querySelector('.did-you-mean')).toBeNull();
    });

    it('offers the entries spelled nearly like a word it does not know, and looks one up when it is chosen', async () => {
      const misspelled = lookupOf([]);
      misspelled.entry = 'recieve';
      misspelled.senses = [];
      misspelled.miss = {kind: 'SHORTENED_OR_MISSPELLED', word: null, suggestions: ['receive', 'relieve']};
      const element = await render(misspelled, 'en-GB', {text: 'recieve'});
      expect(element.querySelector('.empty-sense')?.textContent).toContain('an abbreviation or a misspelling');
      const offered = Array.from(element.querySelectorAll<HTMLButtonElement>('.did-you-mean button'));
      expect(offered.map(button => button.textContent?.trim())).toEqual(['receive', 'relieve']);
      offered[0].click();
      fixture.detectChanges();
      expect(lookupSpy.calls.mostRecent().args[0]).toBe('receive');
    });
  });

  describe('an entry being written', () => {
    function unwritten(state: DiscoverWantedState, suggestions: string[] = []): DiscoverLookup {
      return {...lookupOf([]), entry: 'flâneries', language: LanguageCode.FR, senses: [],
        miss: {kind: 'NOT_WRITTEN', word: 'flânerie', suggestions}, wanted: {word: 'flânerie', state}};
    }

    function written(): DiscoverLookup {
      return {...lookupOf([british]), entry: 'flânerie', language: LanguageCode.FR};
    }

    /** `render` inside fakeAsync: the sheet is up and no time has passed. */
    function renderNow(lookup: DiscoverLookup, then = lookup): HTMLElement {
      void render(lookup, 'en-GB', {text: 'flâneries'}, then);
      flushMicrotasks();
      return fixture.nativeElement as HTMLElement;
    }

    /** The server answers the question it is holding. */
    function answer(state: DiscoverWantedNews['state']): void {
      const ask = wantedAsks[wantedAsks.length - 1];
      ask.next({word: state === 'NOT_WANTED' ? null : 'flânerie', state});
      ask.complete();
      fixture.detectChanges();
    }

    const HOLD_MS = ENTRY_HOLD_SECONDS * 1000;
    const WAITING = 'We’re writing the entry for “flânerie” now.';
    const headline = (element: HTMLElement) => element.querySelector('.empty-sense strong')?.textContent;
    const panelText = (element: HTMLElement) => element.querySelector('.empty-sense')?.textContent;
    const inFlight = () => wantedAsks.filter(ask => ask.observed).length;

    it('says so in place of “no entry yet”, asks again the moment a held question comes back, and shows the entry once it is published', fakeAsync(() => {
      const element = renderNow(unwritten('QUEUED'));
      const navigate = spyOn(TestBed.inject(Router), 'navigate');
      const recents = readRecents(LanguageCode.FR);
      const panel = element.querySelector<HTMLElement>('.empty-sense')!;
      expect(panel.getAttribute('role')).toBe('status');
      expect(headline(element)).toBe(WAITING);
      expect(panelText(element)).toContain('It usually takes a minute or two. It will appear here by itself.');
      expect(panelText(element)).not.toContain('has no entry yet');
      expect(panel.querySelector('app-emblem')).not.toBeNull();
      // The light question is asked at once for the same word and language, to be held; never the lookup again.
      expect(wantedSpy.calls.allArgs()).toEqual([[lookupSpy.calls.argsFor(0)[0], lookupSpy.calls.argsFor(0)[1], ENTRY_HOLD_SECONDS]]);

      // The server held it to the end and the entry is still being written: the next question follows with no pause.
      tick(HOLD_MS);
      expect(wantedSpy).toHaveBeenCalledTimes(1);
      answer('WRITING');
      expect(wantedSpy).toHaveBeenCalledTimes(2);
      expect(inFlight()).toBe(1);
      expect(lookupSpy).toHaveBeenCalledTimes(1);
      expect(headline(element)).toBe(WAITING);

      // Published: the word is looked up once more as it first was, with no loading line while the answer is awaited.
      const sheet = new Subject<DiscoverLookup>();
      lookupSpy.and.returnValue(sheet);
      tick(5_000);
      answer('WRITTEN');
      expect(wantedSpy).toHaveBeenCalledTimes(2);
      expect(lookupSpy.calls.allArgs()).toEqual([lookupSpy.calls.argsFor(0), lookupSpy.calls.argsFor(0)]);
      expect(element.querySelector('.loading-card')).toBeNull();
      expect(headline(element)).toBe(WAITING);
      sheet.next(written());
      sheet.complete();
      fixture.detectChanges();
      expect(element.querySelector('.empty-sense')).toBeNull();
      expect(element.querySelectorAll('.word-sheet .sense').length).toBe(2);
      expect(navigate).not.toHaveBeenCalled();
      expect(readRecents(LanguageCode.FR)).toEqual(recents);

      // With the entry shown, nothing is asked again.
      tick(ENTRY_WAIT_MS);
      expect(wantedSpy).toHaveBeenCalledTimes(2);
      expect(lookupSpy).toHaveBeenCalledTimes(2);
      fixture.destroy();
    }));

    it('shows a live generation phase while retaining the lookup', fakeAsync(() => {
      const element = renderNow(unwritten('QUEUED'));
      wantedAsks[0].next({word: 'flânerie', state: 'WRITING', phase: 'GENERATING'});
      fixture.detectChanges();
      expect(headline(element)).toContain('Generating entry');
      expect(lookupSpy).toHaveBeenCalledTimes(1);
      fixture.destroy();
    }));

    it('streams the definition and example into the draft before replacing it with the published entry', fakeAsync(() => {
      const element = renderNow(unwritten('QUEUED'), written());
      wantedAsks[0].next({word: 'flânerie', state: 'WRITING', phase: 'GENERATING',
        draft: {revision: 'claim.1', senses: [{definition: 'Une pro', example: ''}]}});
      fixture.detectChanges();
      expect(wantedSpy).toHaveBeenCalledWith('flâneries', lookupSpy.calls.argsFor(0)[1], ENTRY_HOLD_SECONDS, 'GENERATING/claim.1');
      expect(element.querySelector('app-entry-draft')?.textContent).toContain('Une pro');
      expect(element.querySelector('app-entry-draft em')).toBeNull();

      wantedAsks[1].next({word: 'flânerie', state: 'WRITING', phase: 'GENERATING',
        draft: {revision: 'claim.2', senses: [{definition: 'Une promenade.', example: 'Une flânerie en ville.'}]}});
      fixture.detectChanges();
      expect(element.querySelector('app-entry-draft')?.textContent).toContain('Une promenade.');
      expect(element.querySelector('app-entry-draft')?.textContent).toContain('Une flânerie en ville.');

      answer('WRITTEN');
      expect(element.querySelector('app-entry-draft .draft')).toBeNull();
      fixture.destroy();
    }));

    it('pauses before the next question when the server did not hold this one', fakeAsync(() => {
      const element = renderNow(unwritten('QUEUED'));
      answer('QUEUED');
      expect(headline(element)).toBe(WAITING);
      tick(ENTRY_UNHELD_PAUSE_MS - 1);
      expect(wantedSpy).toHaveBeenCalledTimes(1);
      tick(1);
      expect(wantedSpy).toHaveBeenCalledTimes(2);

      // One answered just short of the pause was not held either.
      tick(ENTRY_UNHELD_PAUSE_MS - 1);
      answer('WRITING');
      expect(wantedSpy).toHaveBeenCalledTimes(2);
      tick(ENTRY_UNHELD_PAUSE_MS);
      expect(wantedSpy).toHaveBeenCalledTimes(3);
      expect(inFlight()).toBe(1);
      fixture.destroy();
    }));

    it('pauses after a question that failed, and after five minutes drops the one in flight and says to look again later', fakeAsync(() => {
      const element = renderNow(unwritten('QUEUED'));
      wantedAsks[0].error(new Error('offline'));
      fixture.detectChanges();
      expect(element.querySelector('.message.error')).toBeNull();
      expect(headline(element)).toBe(WAITING);
      tick(ENTRY_FAILED_PAUSE_MS - 1);
      expect(wantedSpy).toHaveBeenCalledTimes(1);
      tick(1);
      expect(wantedSpy).toHaveBeenCalledTimes(2);
      expect(inFlight()).toBe(1);

      tick(ENTRY_WAIT_MS);
      fixture.detectChanges();
      expect(inFlight()).toBe(0);
      expect(headline(element)).toBe('“flâneries” has no entry yet.');
      expect(panelText(element)).toContain('It is in line to be written; look it up again later.');
      expect(element.querySelector('.empty-sense app-emblem')).toBeNull();
      tick(ENTRY_WAIT_MS);
      expect(wantedSpy).toHaveBeenCalledTimes(2);
      expect(lookupSpy).toHaveBeenCalledTimes(1);
      fixture.destroy();
    }));

    it('stops waiting when the entry is put off to a later day, and when it could not be written or nothing is known of it', fakeAsync(() => {
      let element = renderNow(unwritten('WRITING'));
      tick(HOLD_MS / 2);
      answer('LATER');
      expect(headline(element)).toBe('“flâneries” has no entry yet.');
      expect(panelText(element)).toContain('It is in line to be written; look it up again later.');
      tick(ENTRY_WAIT_MS);
      expect(wantedSpy).toHaveBeenCalledTimes(1);
      fixture.destroy();

      for (const state of ['FAILED', 'NOT_WANTED'] as const) {
        TestBed.resetTestingModule();
        element = renderNow(unwritten('QUEUED'));
        answer(state);
        expect(panelText(element)).withContext(state).toContain('a form of “flânerie”, a French word the dictionary hasn’t written yet');
        expect(panelText(element)).withContext(state).not.toContain('in line');
        tick(ENTRY_WAIT_MS);
        expect(wantedSpy).withContext(state).toHaveBeenCalledTimes(1);
        expect(lookupSpy).withContext(state).toHaveBeenCalledTimes(1);
        fixture.destroy();
      }
    }));

    it('looks up at once, and only once, an entry published a moment ago', fakeAsync(() => {
      let element = renderNow(unwritten('WRITTEN'), written());
      expect(lookupSpy).toHaveBeenCalledTimes(2);
      expect(element.querySelectorAll('.word-sheet .sense').length).toBe(2);
      tick(ENTRY_WAIT_MS);
      expect(wantedSpy).not.toHaveBeenCalled();
      fixture.destroy();

      // The second answer still has no entry: it is not asked a third time, and the sheet does not promise one.
      TestBed.resetTestingModule();
      element = renderNow(unwritten('WRITTEN'));
      expect(lookupSpy).toHaveBeenCalledTimes(2);
      expect(headline(element)).toBe('“flâneries” has no entry yet.');
      expect(panelText(element)).toContain('It is in line to be written; look it up again later.');
      tick(ENTRY_WAIT_MS);
      expect(lookupSpy).toHaveBeenCalledTimes(2);
      expect(wantedSpy).not.toHaveBeenCalled();
      fixture.destroy();
    }));

    it('drops the question in flight when another word is looked up, and when the page is left', fakeAsync(() => {
      let element = renderNow(unwritten('QUEUED', ['flâner']));
      expect(inFlight()).toBe(1);
      // The other word is still loading: the old one's question is gone already, and none follows it.
      const other = new Subject<DiscoverLookup>();
      lookupSpy.and.returnValue(other);
      element.querySelector<HTMLButtonElement>('.did-you-mean button')!.click();
      expect(lookupSpy.calls.mostRecent().args[0]).toBe('flâner');
      expect(inFlight()).toBe(0);
      tick(HOLD_MS);
      other.next(lookupOf([british]));
      other.complete();
      tick(ENTRY_WAIT_MS);
      expect(wantedSpy).toHaveBeenCalledTimes(1);
      fixture.destroy();

      // Left during the pause after an answer that was not held: the next question is never asked.
      TestBed.resetTestingModule();
      element = renderNow(unwritten('WRITING'));
      answer('WRITING');
      fixture.destroy();
      tick(ENTRY_WAIT_MS);
      expect(wantedSpy).toHaveBeenCalledTimes(1);

      TestBed.resetTestingModule();
      element = renderNow(unwritten('WRITING'));
      expect(inFlight()).toBe(1);
      fixture.destroy();
      expect(inFlight()).toBe(0);
      tick(ENTRY_WAIT_MS);
      expect(wantedSpy).toHaveBeenCalledTimes(1);
      expect(lookupSpy).toHaveBeenCalledTimes(1);
    }));

    it('says an entry put off to a later day is in line, one that could not be written is as before, and waits for neither', fakeAsync(() => {
      let element = renderNow(unwritten('LATER'));
      expect(headline(element)).toBe('“flâneries” has no entry yet.');
      expect(panelText(element)).toContain('It is in line to be written; look it up again later.');
      tick(ENTRY_WAIT_MS);
      expect(wantedSpy).not.toHaveBeenCalled();
      fixture.destroy();

      TestBed.resetTestingModule();
      element = renderNow(unwritten('FAILED'));
      expect(panelText(element)).toContain('a form of “flânerie”, a French word the dictionary hasn’t written yet');
      expect(panelText(element)).not.toContain('in line');
      tick(ENTRY_WAIT_MS);
      expect(wantedSpy).not.toHaveBeenCalled();
      expect(lookupSpy).toHaveBeenCalledTimes(1);
      fixture.destroy();
    }));

    it('says it above a quick translation too', fakeAsync(() => {
      const quick: DiscoverLookup = {...lookupOf([british]), provider: 'dictionary', miss: {kind: 'NOT_WRITTEN', word: 'colour', suggestions: []},
        wanted: {word: 'colour', state: 'WRITING'}};
      let note = renderNow(quick).querySelector<HTMLElement>('.quick-translation')!;
      expect(note.getAttribute('role')).toBe('status');
      expect(note.textContent).toContain('A quick translation for now: we’re writing the entry for “colour”.');
      expect(note.textContent).toContain('It usually takes a minute or two. It will appear here by itself.');
      expect(note.querySelector('app-emblem')).not.toBeNull();
      fixture.destroy();

      TestBed.resetTestingModule();
      note = renderNow({...quick, wanted: {word: 'colour', state: 'LATER'}}).querySelector<HTMLElement>('.quick-translation')!;
      expect(note.textContent).toContain('A quick translation: the dictionary has no entry for this word yet.');
      expect(note.textContent).toContain('It is in line to be written; look it up again later.');
      fixture.destroy();
    }));
  });

  describe('language URL sync', () => {
    it('syncs the navbar on arrival and updates the URL and lookup language when a member switches language', async () => {
      const germanLookup: DiscoverLookup = {...lookupOf([]), entry: 'Vogel', language: LanguageCode.DE};
      const englishLookup: DiscoverLookup = {...lookupOf([]), entry: 'bird', language: LanguageCode.EN};
      const localLookupSpy = jasmine.createSpy('lookup').and.callFake((word: string) => of(word === 'Vogel' ? germanLookup : englishLookup));
      const language$ = new BehaviorSubject<LanguageCode>(LanguageCode.EN);
      const setCurrentLanguage = jasmine.createSpy('setCurrentLanguage').and.callFake((lang: LanguageCode) => language$.next(lang));

      await TestBed.configureTestingModule({
        imports: [DiscoverComponent],
        providers: [
          provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
          {provide: ActivatedRoute, useValue: {paramMap: of(convertToParamMap({language: 'de'})), queryParamMap: of(convertToParamMap({text: 'Vogel'}))}},
          {provide: DiscoverService, useValue: {affixes: () => of([]), formations: () => of([]), lookup: localLookupSpy, suggest: () => of([])}},
          {provide: EntryReportService, useValue: {report: () => of({id: 'r1'})}},
          {provide: CardService, useValue: {createCard: () => of({id: 'c1'}), deleteCard: () => of(void 0), getCardsInLanguage: () => of([])}},
          {provide: TargetLanguageDropdownService, useValue: {currentLanguage$: language$.asObservable(), setCurrentLanguage}},
          {provide: UserInfoService, useValue: {currentUserInfo: {
            learners: [new Learner('l1', LanguageCode.DE, CEFRLevel.B1, true, null), new Learner('l2', LanguageCode.EN, CEFRLevel.B2, true, 'en-GB')],
            fluentLangs: [LanguageCode.UK], activeTargetLangs: [LanguageCode.DE, LanguageCode.EN], uiPreferences: DEFAULT_UI_PREFERENCES,
          } as unknown as UserInfo}},
        ],
      }).compileComponents();

      const router = TestBed.inject(Router);
      const navigateSpy = spyOn(router, 'navigate').and.resolveTo(true);

      const localFixture = TestBed.createComponent(DiscoverComponent);
      localFixture.detectChanges();
      await localFixture.whenStable();

      expect(setCurrentLanguage).toHaveBeenCalledWith(LanguageCode.DE);
      expect(localLookupSpy).toHaveBeenCalledWith('Vogel', LanguageCode.DE, LanguageCode.UK, undefined);
      expect(navigateSpy).not.toHaveBeenCalled();

      // Member changes language in navbar dropdown from DE to EN
      language$.next(LanguageCode.EN);
      localFixture.detectChanges();

      expect(navigateSpy).toHaveBeenCalledWith(['/discover', 'en'], {
        queryParams: {language: null, text: null, context: null, sense: null, lexeme: null, senseId: null, selectedSense: null, passage: null},
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });

      // Next lookup uses EN rather than staying pinned to DE
      const textarea = (localFixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>('textarea')!;
      textarea.value = 'bird';
      textarea.dispatchEvent(new Event('input'));
      textarea.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', cancelable: true}));
      localFixture.detectChanges();

      expect(localLookupSpy.calls.mostRecent().args).toEqual(['bird', LanguageCode.EN, LanguageCode.UK, undefined]);
    });

    it('updates the URL when a guest switches language from /discover/de', async () => {
      const germanLookup: DiscoverLookup = {...lookupOf([]), entry: 'Vogel', language: LanguageCode.DE};
      const localLookupSpy = jasmine.createSpy('lookup').and.returnValue(of(germanLookup));

      await TestBed.configureTestingModule({
        imports: [DiscoverComponent],
        providers: [
          provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
          {provide: ActivatedRoute, useValue: {paramMap: of(convertToParamMap({language: 'de'})), queryParamMap: of(convertToParamMap({text: 'Vogel'}))}},
          {provide: DiscoverService, useValue: {affixes: () => of([]), formations: () => of([]), lookup: localLookupSpy, suggest: () => of([])}},
          {provide: EntryReportService, useValue: {report: () => of({id: 'r1'})}},
          {provide: CardService, useValue: {createCard: () => of({id: 'c1'}), deleteCard: () => of(void 0), getCardsInLanguage: () => of([])}},
          {provide: TargetLanguageDropdownService, useValue: {currentLanguage$: of(LanguageCode.EN), setCurrentLanguage: () => undefined}},
          {provide: UserInfoService, useValue: {currentUserInfo: null}},
        ],
      }).compileComponents();

      const router = TestBed.inject(Router);
      const navigateSpy = spyOn(router, 'navigate').and.resolveTo(true);

      const localFixture = TestBed.createComponent(DiscoverComponent);
      localFixture.detectChanges();
      await localFixture.whenStable();
      localFixture.detectChanges();

      const element = localFixture.nativeElement as HTMLElement;
      element.querySelector<HTMLButtonElement>('.token')!.click();
      localFixture.detectChanges();
      const englishButton = Array.from(element.querySelectorAll<HTMLButtonElement>('.language-menu button'))
        .find(button => button.textContent?.includes('English'))!;
      englishButton.click();
      localFixture.detectChanges();

      expect(navigateSpy).toHaveBeenCalledWith(['/discover', 'en'], {
        queryParams: {language: null, text: null, context: null, sense: null, lexeme: null, senseId: null, selectedSense: null, passage: null},
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    });

    it('keeps the query text when switching to the redirected lookup language', async () => {
      const redirected: DiscoverLookup = {...lookupOf([]), entry: 'bird', language: LanguageCode.EN, requestedLanguage: LanguageCode.DE};
      const language$ = new BehaviorSubject<LanguageCode>(LanguageCode.DE);
      const setCurrentLanguage = jasmine.createSpy('setCurrentLanguage').and.callFake((lang: LanguageCode) => language$.next(lang));

      await TestBed.configureTestingModule({
        imports: [DiscoverComponent],
        providers: [
          provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
          {provide: ActivatedRoute, useValue: {paramMap: of(convertToParamMap({language: 'de'})), queryParamMap: of(convertToParamMap({text: 'bird'}))}},
          {provide: DiscoverService, useValue: {affixes: () => of([]), formations: () => of([]), lookup: jasmine.createSpy('lookup').and.returnValue(of(redirected)), suggest: () => of([])}},
          {provide: EntryReportService, useValue: {report: () => of({id: 'r1'})}},
          {provide: CardService, useValue: {createCard: () => of({id: 'c1'}), deleteCard: () => of(void 0), getCardsInLanguage: () => of([])}},
          {provide: TargetLanguageDropdownService, useValue: {currentLanguage$: language$.asObservable(), setCurrentLanguage}},
          {provide: UserInfoService, useValue: {currentUserInfo: {
            learners: [new Learner('l1', LanguageCode.DE, CEFRLevel.B1, true, null), new Learner('l2', LanguageCode.EN, CEFRLevel.B2, true, 'en-GB')],
            fluentLangs: [LanguageCode.UK], activeTargetLangs: [LanguageCode.DE, LanguageCode.EN], uiPreferences: DEFAULT_UI_PREFERENCES,
          } as unknown as UserInfo}},
        ],
      }).compileComponents();

      const router = TestBed.inject(Router);
      const navigateSpy = spyOn(router, 'navigate').and.resolveTo(true);

      const localFixture = TestBed.createComponent(DiscoverComponent);
      localFixture.detectChanges();
      await localFixture.whenStable();
      localFixture.detectChanges();

      const switchButton = (localFixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.correction-action')!;
      switchButton.click();
      localFixture.detectChanges();

      expect(navigateSpy).toHaveBeenCalledWith(['/discover', 'en'], {
        queryParams: {language: null},
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    });
  });
  it('lets guests reveal a saved definition and offers sign-in on a cache miss', async () => {
    const lookup = lookupOf([]);
    lookup.senses[1].definition = 'to add colour';
    const view = await render(lookup, null);
    const http = TestBed.inject(HttpTestingController);
    const url = AppConstants.PUBLIC_URL + '/discover/translate/EN/UK';
    const buttons = view.querySelectorAll<HTMLButtonElement>('.definition-translation button');
    expect(buttons[0].textContent).toContain('Українською');
    buttons[0].click();
    http.expectOne(url).flush({lines: ['Властивість предмета']});
    buttons[1].click();
    http.expectOne(url).flush({lines: []});
    fixture.detectChanges();
    expect(view.textContent).toContain('Властивість предмета');
    expect(view.textContent).toContain('Sign in to translate with Google');
    http.expectNone(AppConstants.API_URL + '/discover/translate/EN/UK');
  });
  it('keeps the definition readable at the translation limit and retries only on demand', async () => {
    const translate = spyOn(PassageTranslationService.prototype, 'translate').and.returnValues(
      throwError(() => new AppHttpError(new HttpErrorResponse({status: 429}))), of(['Властивість предмета']));
    const view = await render(lookupOf([]), 'en-GB');
    const button = view.querySelector<HTMLButtonElement>('app-inline-translation button')!;
    button.click();
    fixture.detectChanges();
    expect(view.textContent).toContain('Translation limit reached');
    expect(view.textContent).toContain('The property of an object');
    button.click();
    expect(translate).toHaveBeenCalledTimes(1);
    button.click();
    fixture.detectChanges();
    expect(view.textContent).toContain('Властивість предмета');
  });

});
