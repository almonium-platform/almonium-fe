import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {LanguageCode} from '../../models/language.enum';
import {HttpClient} from '@angular/common/http';
import {toSignal} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {map, catchError, of} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {ReadService} from '../../sections/read/read.service';
import {languageCounts} from '../../sections/read/shelf-filter';
import {Component, OnDestroy, OnInit, computed, inject, signal, ChangeDetectionStrategy} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import {PublicFooterComponent} from '../../shared/public-footer/public-footer.component';
import {PageSeoService} from '../../shared/seo/page-seo.service';
import {LanguageNameService} from '../../services/language-name.service';
import {
  CapabilityStatus,
  IpaMatch,
  LANGUAGE_CAPABILITIES,
  LanguageCapability,
} from './language-capabilities';

type SortKey = 'speakers' | 'name' | 'books' | 'entries';
type View = 'overview' | 'dictionary' | 'analysis' | 'speech';
type Filter = 'books' | 'writers' | 'model' | 'voice' | 'imports' | 'frequency' | 'simplemma' | 'trials';

// All three web environments describe the same published library and its production Studio.
const STUDIO_LANGUAGES = 'https://studio.almonium.com/api/v1/public/languages/';

interface StudioLanguage {
  bookLanguage: boolean;
  model: string | null;
  headwordSource: 'surface' | 'tokenizer' | 'model' | null;
  simplemmaCode: string | null;
  frequencyCode: string | null;
  writer: 'live' | 'trial' | null;
  audioProduction: boolean;
}

interface LanguageRow extends LanguageCapability, Partial<StudioLanguage> {
  name: string;
  speakers: string;
}

/**
 * The public capability table: one row per language the app lists, saying what works there today,
 * what has been built and tested but is not switched on, and what is only planned. It names the
 * speech engines, because a learner choosing a language is entitled to know whose voice they will
 * hear and whether it says what the transcription shows.
 */
@Component({
  selector: 'app-languages',
  imports: [EmblemComponent, RouterLink, DecimalPipe, PublicFooterComponent],
  templateUrl: './languages.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './languages.component.less',
})
export class LanguagesComponent implements OnInit, OnDestroy {
  private readonly seo = inject(PageSeoService);
  private readonly languageNames = inject(LanguageNameService);

  protected readonly query = signal('');
  protected readonly view = signal<View>('overview');
  protected readonly views: {key: View; label: string}[] = [
    {key: 'overview', label: $localize`Overview`},
    {key: 'dictionary', label: $localize`Dictionary`},
    {key: 'analysis', label: $localize`Book analysis`},
    {key: 'speech', label: $localize`Speech`},
  ];
  protected readonly filters = signal<ReadonlySet<Filter>>(new Set());
  protected readonly expanded = signal<string | null>(null);
  // Keep absence (zero), loading (undefined) and a failed request (null) distinct.
  protected readonly books = toSignal(inject(ReadService).getBooks().pipe(
    map(books => new Map(languageCounts(books).map(item => [item.language, item.works]))),
    catchError(() => of(null)),
  ));
  protected readonly entries = toSignal(inject(HttpClient).get<{language: string; entries: number}[]>(
    `${AppConstants.PUBLIC_URL}/lexicon/coverage`,
  ).pipe(
    map(counts => new Map(counts.map(item => [item.language.toUpperCase(), item.entries]))),
    catchError(() => of(null)),
  ));
  protected readonly studio = toSignal(inject(HttpClient).get<Record<string, StudioLanguage>>(
    STUDIO_LANGUAGES, {withCredentials: false, timeout: 10000},
  ).pipe(catchError(() => of(null))));
  protected readonly unknown = computed(() => this.studio() === null ? $localize`Unknown` : '');
  protected readonly sortKey = signal<SortKey>('speakers');


  private readonly all = computed<LanguageRow[]>(() => LANGUAGE_CAPABILITIES.map(row => ({
    ...this.studio()?.[row.code],
    ...row,
    name: this.languageNames.getLanguageName(row.code),
    speakers: this.speakersLabel(row.nativeSpeakersMillions),
  })));

  protected readonly total = LANGUAGE_CAPABILITIES.length;
  protected readonly options = [
    {key: 'books', label: $localize`Books`, matches: (row: LanguageRow) => !!this.books()?.get(row.code)},
    {key: 'writers', label: $localize`Live writer`, matches: (row: LanguageRow) => row.writer === 'live'},
    {key: 'trials', label: $localize`Trial writer`, matches: (row: LanguageRow) => row.writer === 'trial'},
    {key: 'imports', label: $localize`Book imports`, matches: (row: LanguageRow) => !!row.bookLanguage},
    {key: 'model', label: 'spaCy', matches: (row: LanguageRow) => !!row.model},
    {key: 'simplemma', label: 'simplemma', matches: (row: LanguageRow) => !!row.simplemmaCode},
    {key: 'frequency', label: 'wordfreq', matches: (row: LanguageRow) => !!row.frequencyCode},
    {key: 'voice', label: $localize`Tested voice`, matches: (row: LanguageRow) => !!row.voice.engine},
  ] as const;
  protected readonly facets = computed(() => this.options.map(option => ({
    ...option,
    available: option.key === 'books' ? !!this.books() : option.key === 'voice' || !!this.studio(),
    count: this.all().filter(option.matches).length,
  })));

  protected readonly rows = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    const selected = this.options.filter(option => this.filters().has(option.key));
    const exact = (row: LanguageRow) => row.code.toLowerCase() === query;
    const rows = this.all().filter(row => selected.every(option => option.matches(row)) &&
      (!query || row.name.toLocaleLowerCase().includes(query) || exact(row) ||
        (row.model ?? '').includes(query) || this.lemma(row).toLowerCase().includes(query)));
    const key = this.sortKey();
    const score = (row: LanguageRow) => {
      switch (key) {
        case 'books': return this.books()?.get(row.code) ?? 0;
        case 'entries': return this.entries()?.get(row.code) ?? 0;
        case 'speakers': return row.nativeSpeakersMillions;
        case 'name': return 0;
      }
    };
    return rows.sort((a, b) => Number(exact(b)) - Number(exact(a)) || score(b) - score(a) || a.name.localeCompare(b.name));
  });

  protected lemma(row: LanguageRow): string {
    if (!this.studio()) return this.unknown();
    if (!row.model) return '—';
    if (row.headwordSource === 'surface') return $localize`Surface form`;
    if (row.headwordSource === 'tokenizer') return 'SudachiPy';
    if (row.code === LanguageCode.KO) return $localize`spaCy + stem rules`;
    return row.code === LanguageCode.HU ? 'HuSpaCy' : 'spaCy';
  }

  protected support(enabled: boolean | undefined): string {
    if (!this.studio()) return this.unknown();
    return enabled ? this.statusLabels.live : '—';
  }

  protected toggle(key: Filter): void {
    const next = new Set(this.filters());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.filters.set(next);
  }

  protected reset(): void {
    this.filters.set(new Set());
    this.query.set('');
  }

  protected readonly statusLabels: Record<CapabilityStatus, string> = {
    live: $localize`Live`,
    ready: $localize`Tested`,
    planned: $localize`Planned`,
    none: '—',
  };

  protected readonly ipaLabels: Record<IpaMatch, string> = {
    stress: $localize`Sounds and stress`,
    sounds: $localize`Sounds`,
    'no-stress': $localize`Sounds (no word stress)`,
    'not-followed': $localize`Reads the spelling only`,
    untested: '—',
  };

  ngOnInit(): void {
    this.seo.describe({
      title: $localize`Languages · Almonium`,
      description: $localize`Compare books, dictionary entries, text analysis and speech across ${this.total}:count: languages.`,
      path: '/languages',
    });
  }

  ngOnDestroy(): void {
    this.seo.clear();
  }

  /** Millions down to one decimal, thousands below a million, and a plain word where there are none. */
  private speakersLabel(millions: number): string {
    if (millions === 0) return $localize`none`;
    if (millions >= 10) return $localize`${Math.round(millions)}:count: million`;
    if (millions >= 1) return $localize`${millions.toFixed(1).replace(/\.0$/, '')}:count: million`;
    return $localize`${Math.round(millions * 1000)}:count: thousand`;
  }
}
