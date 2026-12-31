import {DirectoryService} from '../directory/directory.service';
import {HttpErrorResponse} from '@angular/common/http';
import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, provideRouter} from '@angular/router';
import {TuiNotificationService} from '@taiga-ui/core/components';
import {BehaviorSubject, Observable, of, Subject, throwError} from 'rxjs';
import {CEFRLevel} from '../../../models/userinfo.model';
import {LanguageCode} from '../../../models/language.enum';
import {SupportedLanguagesService} from '../../../services/supported-langs.service';
import {UserInfoService} from '../../../services/user-info.service';
import {AppHttpError} from '../../../shared/app-http-error';
import {PopupTemplateStateService} from '../../../shared/modals/popup-template/popup-template-state.service';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {BookChapter} from '../book-chapter.model';
import {EditionPrice, EditionPriceService} from '../edition-price.service';
import {TranslationOrder, TranslationOrderStatus} from '../translation-order.model';
import {WantedService} from '../wanted/wanted.service';
import {Book} from '../book.model';
import {ReadService} from '../read.service';
import {ReaderPositionStorage} from '../reader/reader-position-storage.service';
import {BookComponent} from './book.component';

describe('BookComponent', () => {
  const book: Book = {
    id: '01989f47-4c2a-7a10-9e5b-751983624a25', editionSlug: 'dracula-original-en', workSlug: 'dracula', title: 'Dracula',
    author: 'Bram Stoker', description: '', hook: null, whyRead: null, publicationYear: 1897, coverUrl: null, wordCount: 160000, language: LanguageCode.EN,
    cefrLevel: CEFRLevel.C1, progressPercentage: null, currentChapter: null, place: null, chapterCount: null, isTranslation: false,
    hasParallelTranslation: false, hasTranslation: false, languageVariants: [], favorite: false,
  };

  /** A signed-in reader who reads French, on a book that is not in French, where an edition costs $5. */
  function setupReader(options: {shown?: Book; price?: EditionPrice | null; orders?: TranslationOrder[]; made?: string; premium?: boolean; gift?: boolean; sold?: boolean} = {}) {
    const open = jasmine.createSpy('open').and.returnValue(of(undefined));
    const popupOpen = jasmine.createSpy('popupOpen');
    const purchaseEdition = jasmine.createSpy('purchaseEdition').and.returnValue(of('https://almonium.com/payment/checkout?_ptxn=txn_1'));
    const shown = options.shown ?? {...book, wordCount: 98000};
    TestBed.configureTestingModule({
      imports: [BookComponent],
      providers: [
        provideRouter([]),
        {provide: DirectoryService, useValue: {index: of({authors: [], series: []})}},
        {provide: ActivatedRoute, useValue: {
          paramMap: of(convertToParamMap({slug: shown.editionSlug})),
          snapshot: {queryParamMap: convertToParamMap(options.made ? {made: options.made} : {})},
        }},
        {provide: ReadService, useValue: {
          getBooks: () => of([]),
          getPublicBook: () => of(shown),
          getChapters: () => of([]),
          getTranslationOrders: () => of(options.orders ?? []),
          getTranslationRequestQuota: () => of({limit: options.premium ? 3 : 1, used: 0, periodStartsAt: '2026-12-01T00:00:00Z', periodEndsAt: '2027-01-01T00:00:00Z'}),
          getEditionOffer: () => of({sold: options.sold ?? true, premiumGift: options.gift ?? false}),
          purchaseEdition,
        }},
        {provide: EditionPriceService, useValue: {price$: of(options.price === undefined ? {price: '$5', reviewedOverWords: 120000} : options.price)}},
        {provide: WantedService, useValue: {editionWants: () => of(null)}},
        {provide: UserInfoService, useValue: {currentUserInfo: {premium: options.premium ?? false, fluentLangs: [LanguageCode.FR]}}},
        {provide: SupportedLanguagesService, useValue: {supportedLanguages$: new BehaviorSubject(null)}},
        {provide: PageSeoService, useValue: {describe: () => undefined, clear: () => undefined}},
        {provide: PopupTemplateStateService, useValue: {open: popupOpen, close: () => undefined}},
        {provide: TuiNotificationService, useValue: {open}},
      ],
    });
    const fixture = TestBed.createComponent(BookComponent);
    fixture.detectChanges();
    return {fixture, host: fixture.nativeElement as HTMLElement, open, popupOpen, purchaseEdition};
  }

  it('labels machine translations without showing the translator metadata', () => {
    const {host} = setup(() => of({...book, isTranslation: true, editionType: 'machine_translation', translator: 'AI (neutral)'}));
    const pills = host.querySelector('.book-pills')!.textContent;
    expect(pills).toContain('Machine translation');
    expect(pills).not.toContain('Translated by');
    expect(pills).not.toContain('AI');
  });

  const original = {id: 'original', editionSlug: 'dracula-de', language: LanguageCode.DE, editionType: 'original'};
  const translation = {...book, isTranslation: true, editionType: 'machine_translation', originalTitle: 'Drakula'};

  it('links the original title to the book page even when an adaptation comes first', () => {
    const adapted = {...original, id: 'adapted', editionSlug: 'dracula-de-b1', editionType: 'adaptation'};
    const {host} = setup(() => of({...translation, languageVariants: [adapted, original]}));
    const link = host.querySelector('.book-original-title a')!;
    expect(link.textContent?.trim()).toBe('Drakula');
    expect(link.getAttribute('href')).toBe('/books/dracula-de');
  });

  it('links a same-title human translation by language and edition', () => {
    const {host} = setup(() => of({...book, isTranslation: true, editionType: 'human_translation', languageVariants: [original]}));
    const link = host.querySelector('.book-original-title a')!;
    expect(link.textContent).toContain('Original');
    expect(link.getAttribute('href')).toBe('/books/dracula-de');
  });

  it('keeps the original title as text when the original is unavailable', () => {
    const {host} = setup(() => of(translation));
    expect(host.querySelector('.book-original-title')?.textContent).toContain('Drakula');
    expect(host.querySelector('.book-original-title a')).toBeNull();
  });

  it('lists translated titles as book links independently of parallel alignment', () => {
    const german = {...translation, language: LanguageCode.DE, title: 'Drakula', editionSlug: 'dracula-de'};
    const french = {...translation, language: LanguageCode.FR, title: 'Dracula', editionSlug: 'dracula-fr', editionType: 'human_translation'};
    const {host} = setup(() => of(book), [], [
      german, french, {...german, workSlug: 'other'}, {...german, isTranslation: false}, translation,
    ]);
    const links = Array.from(host.querySelectorAll('.translation'));
    expect(links.map(link => link.getAttribute('href'))).toEqual(['/books/dracula-de', '/books/dracula-fr']);
    expect(links[0].textContent).toContain('Drakula');
    expect(links[1].textContent).toContain('Dracula');
    expect(host.querySelector('.lang-chip')).toBeNull();
  });

  it('shows each translation’s own level in CEFR order and hides provisional ratings', () => {
    const german = {...translation, language: LanguageCode.DE, editionSlug: 'dracula-de', cefrLevel: CEFRLevel.C2};
    const french = {...translation, language: LanguageCode.FR, editionSlug: 'dracula-fr', cefrLevel: CEFRLevel.A2};
    const unrated = {...translation, language: LanguageCode.ES, editionSlug: 'dracula-es', cefrLevel: CEFRLevel.A1, levelProvisional: true};
    const {host} = setup(() => of(book), [], [unrated, german, french]);
    expect(Array.from(host.querySelectorAll('.translation'), link => [
      link.getAttribute('href'), link.querySelector('.edition__level')?.textContent,
    ])).toEqual([['/books/dracula-fr', 'A2'], ['/books/dracula-de', 'C2'], ['/books/dracula-es', '—']]);
  });

  it('omits the translations section without translations in other languages', () => {
    expect(setup(() => of(book), [], [book]).host.querySelector('#translations-heading')).toBeNull();
  });

  it('credits a human translator by name', () => {
    const {host} = setup(() => of({...book, isTranslation: true, editionType: 'human_translation', translator: 'Jane Doe'}));
    expect(host.querySelector('.book-pills')!.textContent).toContain('Translated by Jane Doe');
  });

  function paidOrder(): TranslationOrder {
    return {
      id: '01989f47-4c2a-7a10-9e5b-7519836240aa', bookId: book.id, bookTitle: book.title, bookAuthor: book.author,
      bookEditionSlug: book.editionSlug, language: LanguageCode.FR, status: TranslationOrderStatus.ASKED,
      fulfilledBookId: null, fulfilledEditionSlug: null, createdAt: '2026-12-26T10:00:00Z', seenAt: null, paid: true,
    };
  }

  function setup(getPublicBook: (slug: string) => Observable<Book>, chapters: BookChapter[] = [], shelf: Book[] = []) {
    const open = jasmine.createSpy('open').and.returnValue(of(undefined));
    const popupOpen = jasmine.createSpy('popupOpen');
    const paramMap = new BehaviorSubject(convertToParamMap({slug: book.editionSlug}));
    const described = jasmine.createSpy<(page: {description: string}) => void>('describe');
    TestBed.configureTestingModule({
      imports: [BookComponent],
      providers: [
        provideRouter([]),
        {provide: DirectoryService, useValue: {index: of({authors: [], series: []})}},
        {provide: ActivatedRoute, useValue: {paramMap, snapshot: {queryParamMap: convertToParamMap({})}}},
        {provide: ReadService, useValue: {getBooks: () => of(shelf), getPublicBook, getChapters: () => of(chapters)}},
        {provide: UserInfoService, useValue: {currentUserInfo: null}},
        {provide: SupportedLanguagesService, useValue: {supportedLanguages$: new BehaviorSubject(null)}},
        {provide: PageSeoService, useValue: {describe: described, clear: () => undefined}},
        {provide: PopupTemplateStateService, useValue: {open: popupOpen, close: () => undefined}},
        {provide: TuiNotificationService, useValue: {open}},
      ],
    });
    const fixture = TestBed.createComponent(BookComponent);
    fixture.detectChanges();
    return {fixture, host: fixture.nativeElement as HTMLElement, open, popupOpen, described, paramMap};
  }

  it('keeps the page in place between editions and scrolls up for another work', () => {
    const scroll = spyOn(window, 'scrollTo');
    const pending = new Subject<Book>();
    const adapted = {...book, id: 'adapted', editionSlug: 'dracula-en-b1'};
    const other = {...book, workSlug: 'other', editionSlug: 'other-en'};
    const {fixture, host, paramMap} = setup(slug => slug === adapted.editionSlug ? pending : of(slug === other.editionSlug ? other : book));
    const header = host.querySelector('.book-head')!;
    paramMap.next(convertToParamMap({slug: adapted.editionSlug}));
    fixture.detectChanges();
    expect(host.querySelector('.book-head')).toBe(header);
    expect(header.querySelector('.book-thumb')?.getAttribute('href')).toBe('/reader/' + book.editionSlug);
    pending.next(adapted);
    expect(host.querySelector('.book-head')).toBe(header);
    expect(header.querySelector('.book-thumb')?.getAttribute('href')).toBe('/reader/' + adapted.editionSlug);
    expect(scroll).not.toHaveBeenCalled();
    paramMap.next(convertToParamMap({slug: other.editionSlug}));
    expect(scroll).toHaveBeenCalledOnceWith(0, 0);
  });

  it('offers a reader the edition the book lacks for the price Paddle states, and asks before taking them to pay', () => {
    const {host, popupOpen} = setupReader();
    const buy = host.querySelector<HTMLButtonElement>('.not-made__button--buy')!;
    expect(buy.textContent).toContain('Have it made · $5');
    expect(host.textContent).toContain('Or pay once for the one you want, with no subscription.');
    buy.click();
    expect(popupOpen).toHaveBeenCalledOnceWith(jasmine.anything(), 'edition-purchase');
  });

  it('sells nothing without a price, where this reader may not pay, or to a member with a request left; a long book is sold like any other', () => {
    expect(setupReader({price: null}).host.querySelector('.not-made__button--buy')).toBeNull();
    TestBed.resetTestingModule();
    expect(setupReader({sold: false}).host.querySelector('.not-made__button--buy')).toBeNull();
    TestBed.resetTestingModule();
    expect(setupReader({shown: {...book, wordCount: 560000}}).host.querySelector('.not-made__button--buy')?.textContent).toContain('$5');
    TestBed.resetTestingModule();
    const member = setupReader({premium: true}).host;
    expect(member.querySelector('.not-made__button--buy')).toBeNull();
    expect(member.querySelector('.not-made__button')?.textContent).toContain('Request');
  });

  it('puts the reader’s own language under the main action: the pair opened, or the missing edition made', () => {
    const french = {id: '01989f47-4c2a-7a10-9e5b-751983624a26', editionSlug: 'dracula-fr', language: LanguageCode.FR, aligned: true, editionType: 'translation'};
    const made = setupReader({shown: {...book, wordCount: 98000, languageVariants: [french] as unknown as Book['languageVariants']}}).host;
    const open = made.querySelector<HTMLAnchorElement>('a.own-language')!;
    expect(open.textContent).toContain('Read with');
    expect(open.getAttribute('href')).toBe('/reader/dracula-original-en?parallel=dracula-fr');
    TestBed.resetTestingModule();

    const {host, popupOpen} = setupReader();
    const buy = host.querySelector<HTMLButtonElement>('button.own-language')!;
    expect(buy.textContent).toContain('· $5');
    buy.click();
    expect(popupOpen).toHaveBeenCalledOnceWith(jasmine.anything(), 'edition-purchase');
    TestBed.resetTestingModule();

    const member = setupReader({premium: true});
    member.host.querySelector<HTMLButtonElement>('button.own-language')!.click();
    expect(member.popupOpen).toHaveBeenCalledOnceWith(jasmine.anything(), 'translation-request');
  });

  it('shows no such button where nothing can be done but wait or want, or to a guest', () => {
    expect(setupReader({price: null}).host.querySelector('.own-language')).toBeNull();
    TestBed.resetTestingModule();
    expect(setupReader({orders: [paidOrder()]}).host.querySelector('.own-language')).toBeNull();
    TestBed.resetTestingModule();
    expect(setup(() => of(book)).host.querySelector('.own-language')).toBeNull();
  });

  it('tells the reader before the payment that a long book is looked at first', () => {
    const reviewed = (reader: ReturnType<typeof setupReader>) => (reader.fixture.componentInstance as unknown as {buyIsReviewed: boolean}).buyIsReviewed;
    expect(reviewed(setupReader())).toBeFalse();
    TestBed.resetTestingModule();
    expect(reviewed(setupReader({shown: {...book, wordCount: 211819}}))).toBeTrue();
  });

  it('shows an edition the reader paid for as being made, with nothing left to buy or withdraw', () => {
    const {host} = setupReader({orders: [paidOrder()]});
    const chip = host.querySelector('.lang-chip--asked')!;
    expect(chip.tagName).toBe('SPAN');
    expect(chip.textContent).toContain('paid, being made');
    expect(host.querySelector('.not-made__button--buy')).toBeNull();
  });

  it('says the payment arrived on the way back from checkout, before our own records do', () => {
    const {host, open} = setupReader({made: 'FR'});
    expect(open.calls.mostRecent().args[0]).toContain('Payment received.');
    expect(host.querySelector('.lang-chip--asked')?.textContent).toContain('paid, being made');
    expect(host.querySelector('.not-made__button--buy')).toBeNull();
  });

  it('shows a book its country may not open as a plain page, not an error toast', () => {
    const blocked = new AppHttpError(new HttpErrorResponse({status: 451, error: {success: false, message: 'This book isn’t available in your country.'}}));
    const {host, open} = setup(() => throwError(() => blocked));
    expect(host.querySelector('app-unavailable-in-country')?.textContent).toContain('This book isn’t available in your country');
    expect(host.textContent).toContain('Copyright lasts longer in some countries than others');
    expect(host.querySelector('.book-card')).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it('still says when the book failed to load for any other reason', () => {
    const {host, open} = setup(() => throwError(() => new AppHttpError(new HttpErrorResponse({status: 500}))));
    expect(host.querySelector('app-unavailable-in-country')).toBeNull();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('offers the report button quietly at the foot of the book, to guests too', () => {
    const {host, popupOpen} = setup(() => of(book));
    const link = host.querySelector<HTMLButtonElement>('.rights-line__link')!;
    expect(link.textContent).toContain('Report a problem with this book’s rights');
    link.click();
    expect(popupOpen).toHaveBeenCalledOnceWith(jasmine.anything(), 'rights-report');
  });

  it('says why to read the book in place of its description, under the line that sells it', () => {
    const texts = (shown: Book) => {
      const {host, described} = setup(() => of(shown));
      TestBed.resetTestingModule();
      return {
        hook: host.querySelector('.book-hook')?.textContent?.trim(),
        about: Array.from(host.querySelectorAll('.book-description'), paragraph => paragraph.textContent?.trim()),
        meta: described.calls.mostRecent().args[0].description,
      };
    };
    const description = 'Ein Roman in Briefen und Tagebüchern.';
    const whyRead = 'A solicitor travels to a castle and does not come back the same. Every vampire since is a reply to this one.';
    const hook = 'The count who taught every vampire after him.';

    expect(texts({...book, description, hook, whyRead})).toEqual({hook, about: [whyRead], meta: whyRead});
    expect(texts({...book, description, whyRead})).toEqual({hook: undefined, about: [whyRead], meta: whyRead});
    expect(texts({...book, description, hook})).toEqual({hook, about: [description], meta: description});
    expect(texts({...book, description})).toEqual({hook: undefined, about: [description], meta: description});

    const bare = texts(book);
    expect(bare.about).toEqual([]);
    expect(bare.meta).toContain('Dracula');
  });

  it('says under the chips that the spelling of an original was updated, and only then', () => {
    const note = (shown: Book) => setup(() => of(shown)).host.querySelector('.book-note')?.textContent?.trim();
    expect(note({...book, spelling: 'en-US', spellingUpdated: true})).toBe('Spelling updated to modern American. No words were changed.');
    TestBed.resetTestingModule();
    expect(note({...book, spelling: 'en-GB', spellingUpdated: true})).toBe('Spelling updated to modern British. No words were changed.');
    TestBed.resetTestingModule();
    expect(note({...book, spelling: 'de-1996', spellingUpdated: true})).toBe('Spelling updated to today\'s German. No words were changed.');
    TestBed.resetTestingModule();
    expect(note({...book, spelling: 'en-US'})).toBeUndefined();
    TestBed.resetTestingModule();
    // a book that says nothing of its spelling has nothing to say of a change to it
    expect(note({...book, spellingUpdated: true})).toBeUndefined();
  });

  it('says how an English book is spelled, and nothing where it cannot be said', () => {
    const pills = (shown: Book) => Array.from(setup(() => of(shown)).host.querySelectorAll('.book-pills .pill'), pill => pill.textContent?.trim());
    expect(pills({...book, spelling: 'en-GB'})).toContain('British spelling');
    TestBed.resetTestingModule();
    expect(pills({...book, spelling: 'mixed'})).toContain('British and American spelling');
    TestBed.resetTestingModule();
    expect(pills(book).some(pill => pill?.includes('spelling'))).toBeFalse();
    TestBed.resetTestingModule();
    // German has one spelling today: there is nothing to choose between, so no chip
    expect(pills({...book, spelling: 'de-1996'}).some(pill => pill?.includes('spelling'))).toBeFalse();
    TestBed.resetTestingModule();
    // Portuguese is two varieties, and a reader who learns one wants to know which this is
    expect(pills({...book, spelling: 'pt-BR'})).toContain('Brazilian Portuguese');
    TestBed.resetTestingModule();
    expect(pills({...book, spelling: 'pt-PT'})).toContain('European Portuguese');
  });

  it('shows device progress as a whole percentage only on the edition started', () => {
    spyOn(ReaderPositionStorage.prototype, 'get').and.callFake(key => key === 'public:dracula-b1' ? {
      version: 2, chapter: 4, presentation: 'scroll', scrollTop: 100, scrollHeight: 500, clientWidth: 320,
      percentage: 64.65527144106777, anchor: null,
    } : null);
    const {host} = setup(() => of({
      ...book,
      languageVariants: [
        {id: book.id, editionSlug: book.editionSlug, language: LanguageCode.EN, editionType: 'original'},
        {id: 'b1', editionSlug: 'dracula-b1', language: LanguageCode.EN, editionType: 'adaptation', cefrLevel: 'B1'},
      ],
    }));
    expect(host.querySelector('.edition--current .edition__progress')).toBeNull();
    expect(host.querySelector('.edition__progress')?.textContent).toBe('65% read');
  });

  it('compares the words each edition in this language needs, and no other language', () => {
    const counted = (wordsFor95: number, sentenceWords: number) => ({words: 161106, names: 4912, headwords: 6532, sentenceWords, wordsFor95, wordsFor98: null, coverage: []});
    const {host} = setup(() => of({
      ...book, vocabulary: counted(41000, 17.8),
      languageVariants: [
        {id: 'b1', editionSlug: 'dracula-b1', language: LanguageCode.EN, editionType: 'adaptation', cefrLevel: 'B1', vocabulary: counted(3097, 10)},
        {id: book.id, editionSlug: book.editionSlug, language: LanguageCode.EN, editionType: 'original', cefrLevel: 'C1', vocabulary: counted(41000, 17.8)},
        {id: 'de', editionSlug: 'dracula-de', language: LanguageCode.DE, editionType: 'machine_translation', cefrLevel: 'C1', vocabulary: counted(29000, 14)},
      ],
    }));
    const rows = Array.from(host.querySelectorAll('.edition'), row => Array.from(row.querySelectorAll('span'), cell => cell.textContent?.trim()).filter(Boolean));
    expect(rows).toEqual([['Adapted', 'B1', '3,100'], ['Original', 'C1', '30,000+']]);
    expect(host.querySelector('.edition--current')?.textContent).toContain('Original');
    expect(host.textContent).toContain('you know 95% of the text, not counting names');
    expect(host.textContent).toContain('161,100 words · 6,500 different ones · about 18 words a sentence');
  });

  it('leaves the section out until the words are counted', () => {
    const {host} = setup(() => of(book));
    expect(host.querySelector('.editions')).toBeNull();
  });

  it('says once that the parallel text follows the original, and names a language only where the others do not', () => {
    const variant = (id: string, language: LanguageCode, sourceEditionSlug: string | null, editionType = 'machine_translation') => ({id, editionSlug: `dracula-${id}`, language, editionType, cefrLevel: 'B1', aligned: true, sourceEditionSlug});
    const adapted = {...book, editionType: 'adaptation' as Book['editionType']};
    const own = [
      {...variant(book.id, LanguageCode.EN, 'dracula-original', 'adaptation'), editionSlug: book.editionSlug},
      variant('original', LanguageCode.EN, null, 'original'),
    ];
    const note = (others: object[]) => {
      TestBed.resetTestingModule();
      const {host} = setup(() => of({...adapted, languageVariants: [...own, ...others]} as Book));
      return Array.from(host.querySelectorAll('[aria-labelledby="parallel-heading"] .block__note'), line => line.textContent?.trim());
    };
    expect(note([variant('de', LanguageCode.DE, 'dracula-original'), variant('es', LanguageCode.ES, 'dracula-original')]))
      .toEqual(['Parallel text follows the original, not this adaptation.']);
    expect(note([variant('de', LanguageCode.DE, 'dracula-original'), variant('es', LanguageCode.ES, book.editionSlug)]))
      .toEqual(['German follows the original text, not this adaptation.']);
    expect(note([variant('de', LanguageCode.DE, book.editionSlug), variant('es', LanguageCode.ES, 'dracula-original')])).toEqual([]);
  });

  it('labels untitled chapters by reading order and keeps supplied titles', () => {
    const {host} = setup(() => of(book), [
      {id: 'named', sequence: 3, title: 'A Change of Plans', analysisStatus: 'complete', cefrEstimate: 'C1', descriptions: ['A second description.']},
      {id: 'untitled', sequence: 0, title: '', analysisStatus: 'complete', cefrEstimate: 'C1', descriptions: ['The opening description.']},
    ]);
    const titles = Array.from(host.querySelectorAll('.contents__title'), title => title.textContent?.trim());
    expect(titles).toEqual(['Chapter 1', 'A Change of Plans']);
    expect(host.querySelector('.contents__description')?.textContent).toContain('The opening description.');
  });

  const part = (sequence: number, number: number, count: number, title = '') => ({
    id: `part-${sequence}`, sequence, title, analysisStatus: 'complete', cefrEstimate: 'C1', descriptions: [`What happens in ${sequence}.`],
    part: {first: sequence - number + 1, number, count},
  });

  it('lists a chapter cut by size once, and shows its parts when it is opened', () => {
    const {host, fixture} = setup(() => of(book), [
      {id: 'whole', sequence: 0, title: 'Amok', analysisStatus: 'complete', cefrEstimate: 'C1', descriptions: ['A dedication.']},
      part(1, 1, 3, 'Der Amokläufer'), part(2, 2, 3), part(3, 3, 3),
      {id: 'last', sequence: 4, title: 'Die Mondscheingasse', analysisStatus: 'complete', cefrEstimate: 'C1', descriptions: ['A harbour.']},
    ]);
    const texts = (selector: string) => Array.from(host.querySelectorAll(selector), node => node.textContent?.trim());
    expect(host.querySelector('.contents__range')?.textContent).toContain('3 sections');
    expect(texts('.contents__title')).toEqual(['Amok', 'Der Amokläufer', 'Die Mondscheingasse']);
    expect(texts('.contents__number')).toEqual(['1', '2', '3']);
    expect(texts('.contents__part')).toEqual([]);

    const chapter = host.querySelector<HTMLButtonElement>('.contents__row--parts')!;
    expect(chapter.getAttribute('aria-expanded')).toBe('false');
    expect(chapter.textContent).toContain('3 parts');
    chapter.click();
    fixture.detectChanges();
    expect(texts('.contents__part-name')).toEqual(['Part 1', 'Part 2', 'Part 3']);
    expect(host.querySelectorAll('.contents__part')[1].getAttribute('href')).toMatch(/\/2$/);
    host.querySelector<HTMLButtonElement>('.contents__row--parts')!.click();
    fixture.detectChanges();
    expect(texts('.contents__part')).toEqual([]);
  });

  it('opens a book of one long chapter on its parts', () => {
    const {host} = setup(() => of(book), [part(0, 1, 2, 'Fräulein Else'), part(1, 2, 2)]);
    expect(host.querySelectorAll('.contents__part').length).toBe(2);
    expect(host.querySelector('.contents__range')?.textContent).toContain('1 section');
  });
});
