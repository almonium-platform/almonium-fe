import {HttpClient} from '@angular/common/http';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {catchError, map, of, Subject, switchMap, take} from 'rxjs';
import {Component, OnDestroy, OnInit, computed, inject, signal, ChangeDetectionStrategy} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import {AppConstants} from '../../app.constants';
import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {LanguageCode} from '../../models/language.enum';
import {parseBooks} from '../../sections/read/book.model';
import {PublicFooterComponent} from '../../shared/public-footer/public-footer.component';
import {PageSeoService} from '../../shared/seo/page-seo.service';
import {LanguageNameService} from '../../services/language-name.service';
import {Artifacts, Dictionary, IndexCounts, StudioLanguage, studioLanguages, dictionaryCounts, libraryCounts, levels, translations} from './coverage';

type SortKey = 'topics' | 'glosses' | 'name' | 'books' | 'entries';
type View = 'grammar' | 'overview' | 'dictionary' | 'translations' | 'library' | 'analysis' | 'speech';
const studioUrl = 'https://studio.almonium.com/api/v1/public/languages/';
const dictionaryUrl = 'https://lexicon.almonium.com/v1/public/lexicon/languages';

interface Row extends Partial<StudioLanguage> {
  topics: [string, string][];
  name: string;
  code: LanguageCode;
  library: ReturnType<typeof libraryCounts>;
  dict: ReturnType<typeof dictionaryCounts>;
  glosses: number;
  entries: number;
}

interface Recognition {
  available?(options: {langs: string[]; processLocally: boolean}): Promise<string>;
}

@Component({
  selector: 'app-languages',
  imports: [EmblemComponent, RouterLink, DecimalPipe, PublicFooterComponent],
  templateUrl: './languages.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './languages.component.less',
})
export class LanguagesComponent implements OnInit, OnDestroy {
  private readonly seo = inject(PageSeoService);
  private readonly route = inject(ActivatedRoute);
  private readonly languageNames = inject(LanguageNameService);
  private readonly http = inject(HttpClient);
  private read<T>(url: string) {
    return toSignal(this.http.get<T>(url, {withCredentials: false, timeout: 45000})
      .pipe(catchError(() => of(null))));
  }

  // Read the public shelf directly to avoid the reader's retained last successful shelf.
  protected readonly books = toSignal(this.http.get<unknown>(AppConstants.PUBLIC_BOOKS_URL,
    {withCredentials: true, timeout: 30000}).pipe(map(parseBooks), catchError(() => of(null))));
  protected readonly studio = this.read<Record<string, StudioLanguage>>(studioLanguages);
  protected readonly artifacts = this.read<Artifacts>(studioUrl + 'library/');
  protected readonly dictionary = this.read<Dictionary>(dictionaryUrl);
  // The smaller headword count completes first. Bypass the API's HTTP freshness window on each visit.
  protected readonly entries = this.read<{language: LanguageCode; entries: number}[]>(
    AppConstants.PUBLIC_URL + '/lexicon/coverage?at=' + Date.now());
  private readonly firstExpansion = new Subject<void>();
  private onExpand<T>(url: string) {
    return toSignal(this.firstExpansion.pipe(
      take(1), switchMap(() => this.http.get<T>(url, {timeout: 45000})),
      catchError(() => of(null)),
    ));
  }
  protected readonly indexes = this.onExpand<IndexCounts[]>(dictionaryUrl + '/indexes');
  protected readonly examples = this.onExpand<Record<string, number>>(studioUrl + 'examples/');
  protected readonly loading = computed(() =>
    [this.books(), this.dictionary(), this.studio(), this.artifacts()].includes(undefined)
      || (!!this.expanded() && (this.indexes() === undefined || this.examples() === undefined)));

  protected readonly query = signal('');
  protected readonly expanded = signal<string | null>(null);
  protected readonly view = signal<View>('overview');
  protected readonly views: {key: View; label: string}[] = [
    {key: 'overview', label: $localize`Overview`},
    {key: 'dictionary', label: $localize`Dictionary`},
    {key: 'grammar', label: $localize`Grammar`},
    {key: 'translations', label: $localize`Translations`},
    {key: 'library', label: $localize`Library`},
    {key: 'analysis', label: $localize`Book analysis`},
    {key: 'speech', label: $localize`Speech`},
  ];
  protected readonly filters = signal<ReadonlySet<string>>(new Set());
  protected readonly gap = signal('');
  protected readonly sortKey = signal<SortKey>('books');
  protected readonly levels = ['A1–B1', ...levels];
  protected readonly level = signal('');
  protected readonly matrix = signal(false);
  protected readonly selectedPair = signal('');
  protected readonly pairView = computed(() => this.view() === 'translations' && this.matrix());
  protected readonly translations = computed(() => translations(this.dictionary()?.meanings ?? [],
    this.view() === 'translations' ? this.level() : ''));
  protected readonly total = Object.values(LanguageCode).length;
  protected readonly unknown = $localize`Unknown`;

  protected readonly liveLabel = $localize`Live`;
  protected readonly trialLabel = $localize`Trial`;
  protected readonly activeLabel = $localize`Active`;
  protected readonly publishedLabel = $localize`Published only`;
  protected readonly rulesLabel = $localize`Rules`;
  protected readonly modelLabel = $localize`Model`;
  protected readonly emptyLabel = $localize`No languages match these filters.`;

  private readonly all = computed<Row[]>(() => Object.values(LanguageCode).map(code => ({
    code, name: this.languageNames.getLanguageName(code),
    ...this.studio()?.[code],
    topics: Object.entries(this.studio()?.[code]?.grammar ?? {}),
    library: libraryCounts(this.books()?.filter(book => book.language === code) ?? [], this.artifacts(), this.examples()),
    dict: dictionaryCounts(code, this.dictionary(), this.indexes()),
    entries: this.dictionary()
      ? this.dictionary()?.entries.find(row => row.language === code.toLowerCase())?.entries ?? 0
      : this.entries()?.find(row => row.language === code)?.entries ?? 0,
    glosses: this.translations().incoming.get(code)?.glosses ?? 0,
  })));

  protected readonly targets = computed(() => this.all().filter(row =>
    !!row.translationTarget || this.translations().incoming.has(row.code)).sort((a, b) => a.code.localeCompare(b.code)));
  protected readonly active = computed(() => this.targets().filter(row => row.translationTarget).length);
  // Only a successful read can establish zero coverage. Search and filters should
  // never change the column layout, even if every matching language has a gap.
  protected readonly visible = computed(() => {
    const rows = this.all();
    const library = (key: keyof Row['library']) => !this.books() || rows.some(row => row.library[key]);
    const dictionary = (key: keyof Row['dict']) => !this.dictionary() || rows.some(row => row.dict[key]);
    return {
      books: library('books'), originals: library('originals'), adaptations: library('adaptations'),
      translations: library('translations'), parallel: library('parallel'), words: library('words'),
      summaries: !this.artifacts() || library('summaries'), profiles: !this.artifacts() || library('profiles'),
      levels: library('levels'),
      entries: (!this.dictionary() && !this.entries()) || rows.some(row => row.entries),
      glosses: !this.dictionary() || rows.some(row => row.glosses),
      notes: !this.dictionary() || [...this.translations().incoming.values()].some(item => item.notes),
      lexemes: dictionary('lexemes'), senses: dictionary('senses'), examples: dictionary('examples'),
      ipa: dictionary('ipa'),
      forms: dictionary('forms'), affixes: dictionary('prefixes') || dictionary('suffixes'),
    };
  });

  protected readonly facets = computed(() => {
    const option = (key: string, label: string, source: unknown, matches: (row: Row) => boolean) =>
      ({key, label, matches, available: !!source, count: this.all().filter(matches).length});
    return [
      option('grammar', $localize`Grammar guides`, this.studio(), r => !!r.topics.length),
      option('books', $localize`Books`, this.books(), r => !!r.library.books),
      option('writers', $localize`Live writer`, this.studio(), r => r.writer === 'live'),
      option('trials', $localize`Trial writer`, this.studio(), r => r.writer === 'trial'),
      option('imports', $localize`Book imports`, this.studio(), r => !!r.bookLanguage),
      option('model', 'spaCy', this.studio(), r => !!r.model),
      option('simplemma', 'simplemma', this.studio(), r => !!r.simplemmaCode),
      option('frequency', 'wordfreq', this.studio(), r => !!r.frequencyCode),
      option('glosses', $localize`Glosses`, this.dictionary(), r => !!r.glosses),
    ].filter(item => !item.available || item.count > 0);
  });
  protected readonly gaps = computed(() => {
    const gap = (key: string, label: string, source: unknown, matches: (row: Row) => boolean) =>
      ({key, label, matches, available: !!source, count: this.all().filter(matches).length});
    return [
      gap('books', $localize`Books without a live writer`, this.books() && this.studio(), r => !!r.library.books && r.writer !== 'live'),
      gap('models', $localize`Live writer without spaCy`, this.studio(), r => r.writer === 'live' && !r.model),
      gap('entries', $localize`Glosses without entries`, this.dictionary(), r => !!r.glosses && !r.dict.entries),
      gap('lemma', $localize`Frequency without a lemmatizer`, this.studio(),
        r => !!r.frequencyCode && !r.simplemmaCode && (!r.model || r.headwordSource === 'surface')),
    ].filter(item => !item.available || item.count > 0);
  });

  protected readonly rows = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    const selected = this.facets().filter(option => this.filters().has(option.key));
    const gap = this.gaps().find(item => item.key === this.gap());
    const exact = (row: Row) => row.code.toLowerCase() === query;
    const byCode = this.view() === 'grammar' && this.all().some(exact);
    const rows = this.all().filter(row => (!byCode || exact(row)) && (!gap || gap.matches(row)) && selected.every(option => option.matches(row)) &&
      (!this.pairView() || this.translations().totals.has(row.code)) &&
      (!query || (this.view() === 'grammar' && row.topics.some(([, title]) => title.toLocaleLowerCase().includes(query))) ||
        row.name.toLocaleLowerCase().includes(query) || exact(row) ||
        (row.model ?? '').includes(query) || this.lemma(row).toLowerCase().includes(query)));
    const score = (row: Row) => {
      switch (this.sortKey()) {
        case 'topics': return row.topics.length;
        case 'books': return row.library.books;
        case 'entries': return row.entries;
        case 'glosses': return row.glosses;
        case 'name': return 0;
      }
    };
    return rows.sort((a, b) => Number(exact(b)) - Number(exact(a)) || score(b) - score(a) || a.name.localeCompare(b.name));
  });

  protected unavailable(source: unknown): string {
    return source === null ? this.unknown : '…';
  }

  protected support(enabled: unknown, source: unknown): string {
    return source ? enabled ? $localize`Yes` : '—' : this.unavailable(source);
  }

  protected count(value: number | undefined): string {
    return value ? value.toLocaleString() : '—';
  }

  protected percent(count: number, total: number): string {
    if (!count || !total) return '—';
    if (count / total < .001) return '<0.1%';
    if (count < total && count / total > .999) return '>99.9%';
    return (count * 100 / total).toLocaleString(undefined, {maximumFractionDigits: 1}) + '%';
  }

  protected lemma(row: Row): string {
    if (!this.studio()) return this.unavailable(this.studio());
    if (!row.model) return '—';
    if (row.headwordSource === 'surface') return $localize`Surface form`;
    if (row.headwordSource === 'tokenizer') return 'SudachiPy';
    if (row.code === LanguageCode.KO) return $localize`spaCy + stem rules`;
    return row.code === LanguageCode.HU ? 'HuSpaCy' : 'spaCy';
  }

  protected changeView(view: View): void {
    this.view.set(view);
    this.sortKey.set(view === 'grammar' ? 'topics' : view === 'translations' ? 'glosses' : view === 'dictionary' || view === 'speech' ? 'entries' : 'books');
    this.selectedPair.set('');
  }

  protected expand(code: string): void {
    this.expanded.set(this.expanded() === code ? null : code);
    this.firstExpansion.next();
  }

  protected toggle(key: string): void {
    const next = new Set(this.filters());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.filters.set(next);
  }

  protected reset(): void {
    this.filters.set(new Set());
    this.query.set('');
    this.gap.set('');
    this.level.set('');
  }

  private readonly synthesis = typeof window === 'undefined' ? undefined : window.speechSynthesis;
  protected readonly voices = signal<string[]>([]);
  private readonly updateVoices = () => this.voices.set([...new Set(this.synthesis?.getVoices().map(voice => voice.lang))]);
  protected speechTags(code: string): string {
    return this.voices().filter(tag => tag.split(/[-_]/)[0].toUpperCase() === code).join(', ');
  }

  private readonly browser = globalThis as typeof globalThis & {SpeechRecognition?: Recognition; webkitSpeechRecognition?: Recognition};
  // Chromium's headless shell exposes available() without a speech service and
  // terminates the renderer on use, before any rejection can be handled.
  protected readonly recognition = globalThis.navigator?.userAgent.includes('HeadlessChrome/')
    ? undefined : this.browser.SpeechRecognition ?? this.browser.webkitSpeechRecognition;
  protected readonly recognitionStatus = signal<Record<string, string>>({});

  protected async checkSpeech(code: string): Promise<void> {
    let result = this.unknown;
    try {
      const status = await this.recognition?.available?.({langs: [code.toLowerCase()], processLocally: true});
      if (status === 'available') result = $localize`Available`;
      if (status === 'downloadable') result = $localize`Downloadable`;
      if (status === 'downloading') result = $localize`Downloading`;
      if (status === 'unavailable') result = $localize`Unavailable`;
    } catch { /* Permissions policy can prevent a language check. */ }
    this.recognitionStatus.update(values => ({...values, [code]: result}));
  }

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    if (params.get('view') === 'grammar') {
      this.changeView('grammar');
      this.query.set(params.get('language') ?? '');
    }
    this.updateVoices();
    this.synthesis?.addEventListener('voiceschanged', this.updateVoices);
    this.seo.describe({
      title: $localize`Languages · Almonium`,
      description: $localize`Compare books, dictionary entries, text analysis and speech across ${this.total}:count: languages.`,
      path: '/languages',
    });
  }

  ngOnDestroy(): void {
    this.synthesis?.removeEventListener('voiceschanged', this.updateVoices);
    this.seo.clear();
  }
}
