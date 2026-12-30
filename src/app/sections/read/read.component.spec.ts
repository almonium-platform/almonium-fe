import {DirectoryService} from './directory/directory.service';
import {CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {provideRouter} from '@angular/router';
import {TuiRoot} from '@taiga-ui/core/components';
import {provideTaiga} from '@taiga-ui/core/utils';
import {NEVER, Observable, of} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {CEFRLevel} from '../../models/userinfo.model';
import {LanguageNameService} from '../../services/language-name.service';
import {LocalStorageService} from '../../services/local-storage.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';
import {PopupTemplateStateService} from '../../shared/modals/popup-template/popup-template-state.service';
import {PaywallComponent} from '../../shared/paywall/paywall.component';
import {BookCoverComponent} from './book-cover/book-cover.component';
import {CoverArtService} from './book-cover/cover-art.service';
import {Book, BookshelfView} from './book.model';
import {CatalogResultsComponent} from './catalog/catalog-results.component';
import {ComingFreeComponent} from './catalog/coming-free.component';
import {CertificateMomentComponent} from './certificate/certificate-moment.component';
import {ReadComponent} from './read.component';
import {ReadService} from './read.service';
import {ReaderPositionStorage} from './reader/reader-position-storage.service';

function edition(overrides: Partial<Book>): Book {
  return {
    id: '01989f47-4c2a-7a10-9e5b-751983624a25',
    editionSlug: 'amok-de-original',
    workSlug: 'amok',
    title: 'Amok',
    author: 'Stefan Zweig',
    description: '',
    hook: 'A doctor hires himself out for a shameful price',
    whyRead: null,
    publicationYear: 1922,
    coverUrl: null,
    wordCount: 70000,
    language: LanguageCode.DE,
    cefrLevel: CEFRLevel.C1,
    progressPercentage: null,
    currentChapter: null, place: null,
    chapterCount: null,
    isTranslation: false,
    hasParallelTranslation: false,
    hasTranslation: true,
    languageVariants: [],
    favorite: false,
    editionType: 'original',
    spelling: 'de-1996',
    ...overrides,
  };
}

const amok = edition({});
const amokAdapted = edition({editionSlug: 'amok-de-b2', editionType: 'adaptation', cefrLevel: CEFRLevel.B2});
const amokEnglish = edition({editionSlug: 'amok-en', title: 'Amok and Other Stories', language: LanguageCode.EN, editionType: 'machine_translation', isTranslation: true, spelling: 'en-GB'});
const amokFrench = edition({editionSlug: 'amok-fr', title: 'Amok : nouvelles d’une passion', language: LanguageCode.FR, editionType: 'machine_translation', isTranslation: true, spelling: undefined});
const walden = edition({id: '01989f47-4c2a-7a10-9e5b-751983624a26', editionSlug: 'walden-en', workSlug: 'walden', title: 'Walden', author: 'Henry David Thoreau', hook: 'Two years alone by a pond', language: LanguageCode.EN, spelling: 'en-US', wordCount: 20000});
const SHELF = [amok, amokAdapted, amokEnglish, amokFrench, walden];

/** The page as it stands in the app: inside the root that gives its context menus and hints somewhere to open. */
@Component({
  imports: [TuiRoot, ReadComponent],
  template: '<tui-root><app-read /></tui-root>',
  changeDetection: ChangeDetectionStrategy.Eager,
})
class ReadPageHost {}

describe('ReadComponent', () => {
  let fixture: ComponentFixture<ReadPageHost>;
  let page: ReadComponent;
  let host: HTMLElement;
  let getBooks: jasmine.Spy;
  let getBooksForLang: jasmine.Spy;
  let loadUserInfo: jasmine.Spy;
  let stored: Record<string, unknown>;

  function setup(options: {
    user?: {premium: boolean; learners: unknown[]} | null;
    knownVisitor?: boolean;
    books?: Observable<Book[]>;
    memberShelf?: Observable<BookshelfView>;
    whoIsThis?: Observable<unknown>;
  } = {}) {
    stored = {};
    getBooks = jasmine.createSpy('getBooks').and.returnValue(options.books ?? of(SHELF));
    getBooksForLang = jasmine.createSpy('getBooksForLang')
      .and.returnValue(options.memberShelf ?? of({continueReading: [], available: [walden, amokEnglish], favorites: []}));
    loadUserInfo = jasmine.createSpy('loadUserInfo').and.returnValue(options.whoIsThis ?? of(null));
    TestBed.configureTestingModule({
      imports: [ReadPageHost],
      providers: [
        provideRouter([]),
        {provide: DirectoryService, useValue: {index: of({authors: [], series: []})}},
        provideTaiga(),
        {provide: ReadService, useValue: {
          getBooks, getBooksForLang,
          getBookImports: () => of([]), getBookImportQuota: () => of(null),
          getTranslationOrders: () => of([]), getTranslationRequestQuota: () => of(null),
        }},
        {provide: UserInfoService, useValue: {userInfo$: of(options.user ? {id: 'member'} : null), currentUserInfo: options.user ?? null, knownVisitor: options.knownVisitor ?? false, loadUserInfo}},
        {provide: TargetLanguageDropdownService, useValue: {currentLanguage$: of(LanguageCode.EN)}},
        {provide: CoverArtService, useValue: {warm: jasmine.createSpy('warm'), for: () => null, imageUrl: () => ''}},
        {provide: LanguageNameService, useValue: {getLanguageName: (code: LanguageCode) => ({DE: 'German', EN: 'English', FR: 'French'} as Record<string, string>)[code] ?? code}},
        {provide: LocalStorageService, useValue: {getItem: (key: string) => stored[key] ?? null, saveItem: (key: string, value: unknown) => stored[key] = value}},
        {provide: ReaderPositionStorage, useValue: {get: () => null}},
        {provide: PopupTemplateStateService, useValue: {open: () => undefined, close: () => undefined}},
      ],
    });
    // The page is under test, not what stands on it: the covers, the paywall and the catalogue rows have their own specs.
    TestBed.overrideComponent(ReadComponent, {
      remove: {imports: [BookCoverComponent, PaywallComponent, CertificateMomentComponent, CatalogResultsComponent, ComingFreeComponent]},
      add: {schemas: [CUSTOM_ELEMENTS_SCHEMA]},
    });
    fixture = TestBed.createComponent(ReadPageHost);
    host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    page = fixture.debugElement.query(By.directive(ReadComponent)).componentInstance as ReadComponent;
  }

  const titles = () => [...host.querySelectorAll('.cover-book strong')].map(title => title.textContent);
  const chip = (label: string) => [...host.querySelectorAll<HTMLButtonElement>('.filter-chip')]
    .find(button => button.textContent?.trim().startsWith(label))!;
  const tap = (label: string) => { chip(label).click(); fixture.detectChanges(); };

  it('opens a collection, keeps it through other filters and clears it', () => {
    const gothic = ['A', 'B', 'C'].map(title => ({...walden, title, workSlug: title, subjects: ['FKC', 'FYL']}));
    setup({books: of([...gothic, walden])});
    host.querySelector<HTMLButtonElement>('.collection')!.click();
    fixture.detectChanges();
    expect(titles()).toEqual(['A', 'B', 'C']);
    tap('Horror');
    expect(titles()).toEqual(['A', 'B', 'C']);
    tap('Horror');
    tap('Gothic nights');
    expect(titles()).toEqual(['A', 'B', 'C', 'Walden']);
  });

  it('asks for the public shelf without asking who the visitor is, once the server has said nobody', () => {
    setup({knownVisitor: true});
    expect(getBooks).toHaveBeenCalledTimes(1);
    expect(loadUserInfo).not.toHaveBeenCalled();
    expect(host.querySelector('h1')?.textContent).toContain('Library');
  });

  it('shows the public shelf while the question of who this is has no answer yet', () => {
    setup({whoIsThis: NEVER});
    expect(loadUserInfo).toHaveBeenCalledTimes(1);
    expect(titles()).toEqual(['Amok', 'Walden']);
  });

  it('shows a work once to a visitor, in its original, and names the languages it is also read in', () => {
    setup({knownVisitor: true});
    expect(titles()).toEqual(['Amok', 'Walden']);
    const tile = host.querySelector('.cover-book')!;
    expect(tile.querySelector('.level-chip')?.textContent?.trim()).toBe('B2–C1');
    expect([...tile.querySelectorAll('.cover-book__fact')].map(fact => fact.textContent)).toEqual(['German', 'Original', '280 pp']);
    expect(tile.querySelector('.cover-book__also')?.textContent).toBe('Also in English, French');
  });

  it('stands a visitor at the shelf of the language they choose, and remembers it', () => {
    setup({knownVisitor: true});
    tap('English');
    expect(titles()).toEqual(['Amok and Other Stories', 'Walden']);
    expect(host.querySelector('.cover-book__also')).toBeNull();
    // the language they picked is not repeated on every tile
    expect([...host.querySelectorAll('.cover-book__fact')].map(fact => fact.textContent)).not.toContain('English');
    expect(stored['read_visitor_language']).toBe(LanguageCode.EN);
  });

  it('keeps only what the author wrote for "Originals", and leaves machine translations out with "Adapted" beside it', () => {
    setup({knownVisitor: true});
    tap('English');
    tap('Originals');
    expect(titles()).toEqual(['Walden']);
    tap('English');
    tap('Any language');
    tap('Adapted');
    expect(titles()).toEqual(['Amok', 'Walden']);
    expect(host.querySelector('.cover-book__also')).toBeNull();
  });

  it('offers a spelling only for a language that has two on the shelf', () => {
    setup({knownVisitor: true});
    expect(chip('British')).toBeUndefined();
    tap('English');
    tap('American');
    expect(titles()).toEqual(['Walden']);
  });

  it('offers no level to choose and no human translations', () => {
    setup({knownVisitor: true});
    expect(host.querySelector('.filters')?.textContent).not.toContain('Any level');
    expect(host.querySelector('.filters')?.textContent).not.toContain('Human');
  });

  it('finds a book by a word about it', () => {
    setup({knownVisitor: true});
    page.titleFormControl.setValue('pond', {emitEvent: false});
    tap('Under 100 pages');
    expect(titles()).toEqual(['Walden']);
  });

  it('offers nothing about subjects while no work has been described', () => {
    setup({knownVisitor: true});
    expect(host.querySelector('.filter-group--genres')).toBeNull();
    expect(host.querySelector('.filter-group--about')).toBeNull();
    expect(host.querySelector('.shelf-credit')).toBeNull();
  });

  it('narrows the shelf to a genre, and to where and when a story is set, offering only names with a book under them', () => {
    const told = [
      {...amok, subjects: ['FBC', 'FYC', '1FMN', '3MPBF', 'FXM']},
      {...amokEnglish, subjects: ['FBC', 'FYC', '1FMN', '3MPBF', 'FXM']},
      {...walden, subjects: ['DNL', '1KBB-US-NAM', '3MNQ', 'FXE']},
    ];
    setup({knownVisitor: true, books: of(told)});
    const genres = [...host.querySelectorAll('.filter-group--genres .filter-chip')].map(button => button.textContent?.trim());
    expect(genres).toEqual(['Literary fiction1', 'Memoirs & essays1', 'Novellas1']);
    const options = (label: string) => [...host.querySelectorAll<HTMLLabelElement>('.filter-group--about label')]
      .find(choice => choice.textContent?.includes(label))!.querySelector('select')!;
    expect([...options('Theme').options].map(option => option.textContent?.trim())).toEqual(['Any theme', 'Inner life · 1', 'Nature & animals · 1']);
    expect([...options('Where').options].map(option => option.textContent?.trim())).toEqual(['Set anywhere', 'Indonesia · 1', 'United States · 1']);
    expect([...options('When').options].map(option => option.textContent?.trim())).toEqual(['Set in any time', '19th century · 1', '20th century · 1']);
    expect(host.querySelector('.shelf-credit a')?.getAttribute('href')).toBe('https://www.editeur.org/151/Thema');

    tap('Novellas');
    expect(titles()).toEqual(['Amok']);
    tap('Novellas');
    expect(titles()).toEqual(['Amok', 'Walden']);

    const places = options('Where');
    places.value = 'US';
    places.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(titles()).toEqual(['Walden']);

    // a name the chosen language's shelf has no book under is let go with the language
    tap('German');
    expect(titles()).toEqual(['Amok']);
    expect([...options('Where').options].map(option => option.textContent?.trim())).toEqual(['Set anywhere', 'Indonesia · 1']);
  });

  it('counts a name over the books it would show: a language held back is counted once it is chosen', () => {
    const idiot = edition({editionSlug: 'idiot-ru', workSlug: 'idiot', title: 'Идиот', author: 'Фёдор Достоевский', language: LanguageCode.RU, spelling: undefined, subjects: ['FBC', '1DTA-RU-D']});
    setup({knownVisitor: true, books: of([{...amok, subjects: ['FBC', '1FMN']}, idiot])});
    const places = () => [...host.querySelectorAll('.filter-group--about option')].map(option => option.textContent?.trim()).filter(text => text?.includes('·'));
    expect(chip('Literary fiction').textContent?.trim()).toBe('Literary fiction1');
    expect(places()).toEqual(['Indonesia · 1']);
    tap('Literary fiction');
    expect(titles()).toEqual(['Amok']);
    tap('RU');
    expect(places()).toEqual(['Russia · 1']);
    expect(titles()).toEqual(['Идиот']);
  });

  it('says what was chosen when nothing is left under it, and clears it', () => {
    const told = [{...amok, subjects: ['FBC', '1FMN']}, {...walden, subjects: ['DNL', '1KBB']}];
    setup({knownVisitor: true, books: of(told)});
    tap('Literary fiction');
    tap('Under 100 pages');
    expect(titles()).toEqual([]);
    expect(host.textContent).toContain('Literary fiction');
    [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes('Clear filters'))!.click();
    fixture.detectChanges();
    expect(chip('Literary fiction').getAttribute('aria-pressed')).toBe('false');
  });

  it('defaults to the active learner and lets a member search the whole library without changing learner', () => {
    const maias = edition({id: 'pt', language: LanguageCode.PT, workSlug: 'os-maias', title: 'Os Maias'});
    setup({user: {premium: false, learners: []}, books: of([walden, maias])});
    expect(getBooks).toHaveBeenCalledTimes(1);
    expect(chip('English').getAttribute('aria-pressed')).toBe('true');
    expect(titles()).toEqual(['Amok and Other Stories', 'Walden']);
    page.titleFormControl.setValue('maias', {emitEvent: false});
    tap('English');
    expect(titles()).toEqual(['Os Maias']);
    expect(chip('Any language').getAttribute('aria-pressed')).toBe('true');
    expect(stored['read_visitor_language']).toBeUndefined();
    tap('PT');
    expect(titles()).toEqual(['Os Maias']);
    expect(getBooksForLang).toHaveBeenCalledOnceWith(LanguageCode.EN, true);
  });
});
