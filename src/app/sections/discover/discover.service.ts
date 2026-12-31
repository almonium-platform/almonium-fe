import {parseAffixes, parseFormations} from './affixes';
import {senseDetails, soundDetails, wordStructure, writtenSyllables, type SoundDetails, type SenseDetails} from './entry-details';
import {Injectable, inject} from '@angular/core';
import {HttpClient, HttpParams, type HttpParameterCodec} from '@angular/common/http';
import {EMPTY, Observable, expand, filter, switchMap, take, timer} from 'rxjs';
import {map, tap} from 'rxjs/operators';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {expectArray, expectBoolean, expectEnum, expectNullableString, expectNumber, expectRecord, expectString} from '../../shared/runtime-validation';
import {type ContextGrammar, resolveContext} from './discover-breakdown.service';
import {AnalyticsService} from '../../services/analytics/analytics.service';
import {BookExample, parseBookExamples} from './book-examples';

export interface DiscoverFrequency {
  score: number;
  band: string;
  provenance: string;
}

export interface DiscoverExample {
  text: string;
  translation: string | null;
}

export interface DiscoverSense extends SenseDetails {
  index: number;
  /** The lexicon sense's identity across rewrites of its entry, kept on a card saved from it; null from other providers. */
  key: string | null;
  headword: string;
  partOfSpeech: string | null;
  transcription: string | null;
  translations: string[];
  /** Lexicon fields; null or empty when the entry came from another provider. */
  definition: string | null;
  cefr: string | null;
  examples: DiscoverExample[];
  /** `DiscoverLexeme.index` of the word the sense belongs to; null from other providers. */
  lexeme: number | null;
  labels: DiscoverLabels;
  /** Where the sense is used, when not everywhere the language is spoken. */
  regions: DiscoverRegion[];
  /** What differs from the word's own grammar in this sense, by the lexicon's keys (countability, valency, note). */
  grammar: DiscoverGrammar;
  /** How the word is built into a sentence, every open place marked: "decide on sth". */
  frames: string[];
  /** The words the sense is commonly said with, the less guessable first. */
  collocations: string[];
  antonyms: string[];
  antonymPartsOfSpeech?: string[];
  /** The standard word for a nonstandard one. */
  standardAlternative: string | null;
}

/** What kind of word a sense is, each axis by itself; the lexicon's own keys, absent ones null, empty or false. */
export interface DiscoverLabels {
  formality: string | null;
  attitude: string[];
  time: string | null;
  style: string[];
  normativity: string | null;
  domain: string | null;
  politeness: string | null;
  figurative: boolean;
  rare: boolean;
}

/** What a sense has of the lexicon's fields when no lexicon entry stands behind it: nothing. */
export const NO_ENTRY: Pick<DiscoverSense, 'lexeme' | 'labels' | 'regions' | 'grammar' | 'frames' | 'collocations' | 'antonyms' | 'antonymPartsOfSpeech' | 'standardAlternative'> = {
  lexeme: null,
  labels: {formality: null, attitude: [], time: null, style: [], normativity: null, domain: null, politeness: null, figurative: false, rare: false},
  regions: [],
  grammar: {},
  frames: [],
  collocations: [],
  antonyms: [],
  antonymPartsOfSpeech: [],
  standardAlternative: null,
};

/** The language with a country (en-GB) or a UN area (es-419), and whether the sense is used only or mainly there. */
export interface DiscoverRegion {
  variety: string;
  extent: string;
}

/** Grammar as the lexicon writes it: gender "Fem", countability "Mass", irregular true, mainly ["position"]. */
export type DiscoverGrammar = Record<string, unknown>;

export interface DiscoverSpelling {
  script?: string;
  text: string;
  /** The varieties that write it so; empty for all of them. */
  varieties: string[];
  preReform: boolean;
  /** Set on the spelling the word is mostly (`mainly`) or often written in beside another: Sphynx, Vaseline. */
  frequency?: 'mainly' | 'often';
  /** Set on a spelling a reform introduced that stands beside the traditional one, both in use: French ognon beside oignon. */
  reformed?: true;
}

export interface DiscoverForm {
  notation?: string;
  ipa?: Record<string, string>;
  form: string;
  /** Universal Dependencies features: {Number: "Plur"}, {Tense: "Past", VerbForm: "Part"}. */
  features: Record<string, string>;
  varieties: string[];
  /** `DiscoverSense.index` of the senses the form belongs to; empty for all. */
  senses: number[];
  reading: string | null;
  note: string | null;
  /** For a form used beside another of the same features: the plural a word mostly, often or sometimes takes. */
  frequency?: 'mainly' | 'often' | 'sometimes' | 'rarely';
}

export interface DiscoverRelation {
  why?: string;
  targetLexemeId?: string;
  /** derived_from, diminutive_of, confusable and the lexicon's other kinds. */
  type: string;
  lemma: string;
  partOfSpeech: string | null;
  senses: number[];
  /** On a form_of relation, which form of the lemma this word is, in a form's own features: {Case: "Acc", Number: "Plur"}. */
  features: Record<string, string> | null;
}

/** One word behind the sheet's senses: a lemma in one part of speech, with what holds for all its senses. */
export interface DiscoverLexeme {
  structure?: string[];
  id?: string;
  index: number;
  lemma: string;
  partOfSpeech: string;
  /** word, multiword or contraction. */
  kind: string;
  grammar: DiscoverGrammar;
  /** Every way the word is written, when there is more than one. */
  spellings: DiscoverSpelling[];
  /** The forms a learner could not guess. */
  forms: DiscoverForm[];
  relations: DiscoverRelation[];
}

/** Whether a machine check confirmed the clip says the word; null when the clip was never checked. */
export type DiscoverClipStatus = 'verified' | 'unverified';

export interface DiscoverPronunciation extends SoundDetails {
  form?: string;
  matchesContext?: boolean;
  context?: string | null;
  /** BCP-47 tag of the variety spoken, matching `LanguageVariety.tag`. */
  variety: string;
  ipa: string | null;
  /** API-relative path of the audio clip, such as `/public/lexicon/clips/<uuid>`; null when there is none. */
  clipUrl: string | null;
  clipStatus: DiscoverClipStatus | null;
  /** `ipa` cut where it parts from the other varieties' transcriptions; null without a transcription. */
  segments: DiscoverIpaSegment[] | null;
  /**
   * `ipa` written out in the letters of the reader's language, for a reader who does not read the phonetic alphabet
   * (shih-BOO-kuh); absent where the backend has none.
   */
  respelling?: string;
  /**
   * `DiscoverSense.index` of every sense said this way. A variety's readings with the same senses are free
   * alternatives (niche); different senses mean the reading follows the meaning (live, bow).
   */
  senses: number[];
}

/** A run of a transcription, and whether another variety says it differently there (design 5a). */
export interface DiscoverIpaSegment {
  text: string;
  differs: boolean;
}

/** A word said exactly like the sheet's, in `varieties`, for the senses (`DiscoverSense.index`) of the lexemes it sounds like. */
export interface DiscoverHomophone {
  word: string;
  varieties: string[];
  senses: number[];
}

export interface DiscoverLookup {
  matchedText?: string | null;
  additionalEntries?: DiscoverLookup[];
  contextGrammar?: ContextGrammar;
  contextParts?: [number, number][];
  resolutionStatus?: 'matched' | 'unmatched';
  entry: string;
  sourceContext: string | null;
  language: LanguageCode;
  translationLanguage: LanguageCode;
  provider: string | null;
  frequency: DiscoverFrequency | null;
  /** Empty when the backend sends none; the lexicon provider fills it. */
  pronunciations: DiscoverPronunciation[];
  senses: DiscoverSense[];
  /** Empty when the backend sends none; only the lexicon provider fills it. */
  homophones: DiscoverHomophone[];
  /** The words the senses belong to; empty unless the lexicon answered. */
  lexemes: DiscoverLexeme[];
  /** When a standalone miss was answered in another language, the language originally asked for. */
  requestedLanguage: LanguageCode | null;
  /** Other lexicon languages that also hold the word. */
  availableLanguages: LanguageCode[];
  /** True when the word is written in an alphabet the requested language does not use. */
  scriptMismatch: boolean;
  /** Set when the dictionary has no entry for the word in the language asked for. */
  miss: DiscoverMiss | null;
  /** Set beside a miss once the dictionary has been asked to write the entry. */
  wanted: DiscoverWanted | null;
  /**
   * What tells a learner how a word of `language` is said, as the dictionary names it: the transcription, the word
   * with its stress marked (a reading's `reading`), the spelling itself, or a reading in the language's own phonetic
   * script. A sheet leads with what it names and keeps the transcription one tap away. Absent when no lexicon entry
   * stands behind the sheet, or the backend names a value this build does not know.
   */
  pronunciationGuide?: PronunciationGuide;
}

export const PRONUNCIATION_GUIDES = ['transcription', 'stress', 'spelling', 'reading'] as const;
export type PronunciationGuide = typeof PRONUNCIATION_GUIDES[number];

export const DISCOVER_MISS_KINDS = ['NOT_WRITTEN', 'NAME', 'SHORTENED_OR_MISSPELLED', 'FRAGMENT', 'UNKNOWN'] as const;
export type DiscoverMissKind = typeof DISCOVER_MISS_KINDS[number];

/**
 * What a word with no entry is, as far as the backend can tell: a word (or a form of {@link word}) not written yet,
 * a name, an abbreviation or misspelling, a piece of a word, or nothing it knows. {@link suggestions} are entries
 * spelled nearly like it, the likeliest first; they are offered, never applied.
 */
export interface DiscoverMiss {
  generation?: 'APPROVED' | 'ON_DEMAND';
  kind: DiscoverMissKind;
  word: string | null;
  suggestions: string[];
}

export const DISCOVER_WANTED_STATES = ['QUEUED', 'WRITING', 'WRITTEN', 'LATER', 'FAILED'] as const;
export type DiscoverWantedState = typeof DISCOVER_WANTED_STATES[number];

/**
 * How far the entry of a word not written yet has come: waiting for the writer or being written (a minute or two),
 * published a moment ago (look it up again), put off to a later day, or tried and not managed. {@link word} is the
 * word the entry is written under, which a form of it was typed for.
 */
export interface DiscoverWanted {
  word: string;
  phase?: string;
  draft?: DiscoverDraft;
  state: DiscoverWantedState;
}

export interface DiscoverDraft {
  revision: string;
  senses: {definition: string; example: string}[];
}

/**
 * How the entry stands when asked on its own, which costs no lookup: as {@link DiscoverWanted}, or `NOT_WANTED` with
 * no word when the dictionary is not writing one.
 */
export interface DiscoverWantedNews {
  word: string | null;
  phase?: string;
  draft?: DiscoverDraft;
  state: DiscoverWantedState | 'NOT_WANTED';
}

/** The misses an entry can be written for: a word not written yet, and an abbreviation a member asked for. */
const MAY_BE_WRITTEN: readonly DiscoverMissKind[] = ['NOT_WRITTEN', 'SHORTENED_OR_MISSPELLED', 'UNKNOWN'];

/** The entry is on its way: waiting for the writer, being written, or published a moment ago. */
export function entryBeingWritten(lookup: DiscoverLookup | null): boolean {
  const kind = lookup?.miss?.kind;
  const state = kind && MAY_BE_WRITTEN.includes(kind) ? lookup?.wanted?.state : undefined;
  return state === 'QUEUED' || state === 'WRITING' || state === 'WRITTEN';
}

/** A headword offered while a word is being typed, with what the field shows beside it. */
const SUGGESTION_AVAILABILITY = ['SERVED_BY_LEXICON', 'APPROVED_UNWRITTEN', 'INDEX_NOT_APPROVED'] as const;

export interface DiscoverSuggestion {
  availability: typeof SUGGESTION_AVAILABILITY[number];
  headword: string;
  partOfSpeech: string | null;
  /** Fem, Masc or Neut where the language marks gender; null otherwise. */
  gender: string | null;
  /** The first gloss of the first sense, in the reader's language; null when the entry has none in it. */
  gloss: string | null;
}

/** How two senses differ, in a few sentences; `summary` is null when none is written yet, or when `capped`. */
export interface SenseComparison {
  summary: string | null;
  /** The member has had today's share of new explanations. */
  capped: boolean;
}

const CLIP_STATUSES: readonly DiscoverClipStatus[] = ['verified', 'unverified'];

// Angular leaves semicolons literal, so the proxy can split a passage before the tapped word.
const lookupEncoder: HttpParameterCodec = {
  encodeKey: encodeURIComponent,
  encodeValue: encodeURIComponent,
  decodeKey: decodeURIComponent,
  decodeValue: decodeURIComponent,
};

@Injectable({providedIn: 'root'})
export class DiscoverService {
  private readonly http = inject(HttpClient);
  private readonly analytics = inject(AnalyticsService);

  formations(language: LanguageCode, word: string) {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/lexicon/${language.toLowerCase()}/formations`, {params: {word}})
      .pipe(map(data => parseFormations(data, language)));
  }

  affixes(language: LanguageCode) {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/lexicon/${language.toLowerCase()}/affixes?v=2`)
      .pipe(map(data => parseAffixes(data, language)));
  }

  lookup(entry: string, language: LanguageCode, translationLanguage: LanguageCode, context?: string, requestEntry = true, senseId?: string, contextResolved = false, wordStart?: number, verbForm?: string): Observable<DiscoverLookup> {
    let params = new HttpParams({encoder: lookupEncoder}).set('entry', entry);
    if (context) params = params.set('context', context);
    if (wordStart !== undefined) params = params.set('wordStart', wordStart);
    if (verbForm && contextResolved && senseId) params = params.set('verbForm', verbForm);
    if (contextResolved) params = params.set('contextResolved', 'true');
    if (senseId) params = params.set('senseId', senseId);
    if (!requestEntry) params = params.set('requestEntry', 'false');
    const request = this.http.get<unknown>(
      `${AppConstants.PUBLIC_URL}/discover/lookup/${language}/${translationLanguage}`,
      {params, observe: 'response', withCredentials: true},
    );
    return request.pipe(
      expand(response => response.status === 202 ? timer(2000).pipe(switchMap(() => request)) : EMPTY),
      filter(response => response.status !== 202),
      take(1),
      map(response => parseDiscoverLookup(response.body)),
      tap(() => this.analytics.trackFirst('first_lookup', {language})),
    );
  }

  contextAllowance(): Observable<{premium: boolean; remaining: number}> {
    return this.http.get<{premium: boolean; remaining: number}>(`${AppConstants.API_URL}/discover/context-allowance`, {withCredentials: true});
  }

  resolveWord(entry: string, language: LanguageCode, translation: LanguageCode, context: string, wordStart?: number): Observable<DiscoverLookup> {
    return resolveContext(this.http, language, context, entry, wordStart).pipe(
      switchMap(() => this.lookup(entry, language, translation, context, false, undefined, false, wordStart)),
      map(sheet => {
        if (!sheet.resolutionStatus) throw new Error($localize`Could not load the meaning. Tap the word again to reload it.`);
        return sheet;
      }),
    );
  }

  recognizes(text: string, language: LanguageCode): Observable<boolean> {
    return this.http.get<boolean>(`${AppConstants.PUBLIC_URL}/lexicon/${language.toLowerCase()}/recognized`, {params: {text}});
  }

  requestEntry(entry: string, language: LanguageCode): Observable<DiscoverWantedNews> {
    return this.http.post<unknown>(`${AppConstants.API_URL}/lexicon/${language}/requests`, {entry}, {withCredentials: true})
      .pipe(map(parseDiscoverWanted));
  }

  /**
   * How far the entry being written for a looked-up word has come. Unlike a lookup it asks for no translation and is
   * not counted as a lookup of the reader's, so it is what the sheet asks while it waits. While the entry is still
   * waiting or being written the server holds the answer for up to `holdSeconds` and gives it the moment that changes;
   * a server that does not hold answers at once.
   */
  wanted(entry: string, language: LanguageCode, holdSeconds: number, after?: string): Observable<DiscoverWantedNews> {
    let params = new HttpParams().set('entry', entry).set('wait', holdSeconds);
    if (after) params = params.set('after', after);
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/discover/wanted/${language}`, {params}).pipe(map(parseDiscoverWanted));
  }

  /**
   * How two lexicon senses differ, for a signed-in reader. With `generate` false only an explanation already written
   * comes back, which costs nothing; true has one written when there is none.
   */
  explainDifference(firstSenseKey: string, secondSenseKey: string, explanationLanguage: LanguageCode, generate: boolean): Observable<SenseComparison> {
    return this.http.post<unknown>(`${AppConstants.API_URL}/lexicon/comparisons`,
      {firstSenseKey, secondSenseKey, explanationLanguage, generate}, {withCredentials: true}).pipe(map(value => {
      const data = expectRecord(value, 'senseComparison');
      return {summary: expectNullableString(data['summary'], 'senseComparison.summary'), capped: data['capped'] === true};
    }));
  }

  /**
   * Sentences from the library's books that use the word, by the `key` of the sense each shows. Asked apart from the
   * lookup, which does not wait for it; empty while no sentence has been placed under a sense of the entry.
   */
  bookExamples(entry: string, language: LanguageCode): Observable<Map<string, BookExample[]>> {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/discover/examples/${language}`, {params: {entry}})
      .pipe(map(parseBookExamples));
  }

  /** Headwords beginning with what was typed, most frequent first; the lexicon's word for "autocomplete". */
  suggest(prefix: string, language: LanguageCode, glossLanguage: LanguageCode): Observable<DiscoverSuggestion[]> {
    const params = new HttpParams().set('prefix', prefix).set('fluent', glossLanguage.toLowerCase()).set('limit', 6);
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/lexicon/${language.toLowerCase()}/suggestions`, {params})
      .pipe(map(parseDiscoverSuggestions));
  }
}

export function parseDiscoverSuggestions(value: unknown): DiscoverSuggestion[] {
  return expectArray(value, 'suggestions').map((item, index) => {
    const row = expectRecord(item, `suggestions[${index}]`);
    return {
      availability: row['availability'] == null ? 'SERVED_BY_LEXICON'
        : expectEnum(row['availability'], SUGGESTION_AVAILABILITY, `suggestions[${index}].availability`),
      headword: expectString(row['headword'], `suggestions[${index}].headword`),
      partOfSpeech: expectNullableString(row['pos'], `suggestions[${index}].pos`),
      gender: expectNullableString(row['gender'], `suggestions[${index}].gender`),
      gloss: expectNullableString(row['gloss'], `suggestions[${index}].gloss`),
    };
  });
}

export function parseDiscoverLookup(value: unknown): DiscoverLookup {
  const data = expectRecord(value, 'discoverLookup');
  const grammar = data['contextGrammar'] == null ? null : expectRecord(data['contextGrammar'], 'discoverLookup.contextGrammar');
  const frequencyData = data['frequency'] == null ? null : expectRecord(data['frequency'], 'discoverLookup.frequency');
  return {
    entry: expectString(data['entry'], 'discoverLookup.entry'),
    ...(data['matchedText'] != null && {matchedText: expectString(data['matchedText'], 'discoverLookup.matchedText')}),
    ...(data['additionalEntries'] != null && {
      additionalEntries: expectArray(data['additionalEntries'], 'discoverLookup.additionalEntries').map(parseDiscoverLookup),
    }),
    ...(grammar && {contextGrammar: {
      topics: parseOptionalArray(grammar['topics'], 'grammar.topics').map(value => {
        const topic = expectRecord(value, 'grammar.topic');
        return {id: expectString(topic['id'], 'topic.id'), title: expectString(topic['title'], 'topic.title')};
      }),
      ...(grammar['ref'] != null && {ref: expectString(grammar['ref'], 'grammar.ref')}),
      ...(grammar['index'] != null && {index: expectNumber(grammar['index'], 'grammar.index')}),
      label: expectString(grammar['label'], 'grammar.label'),
      explanation: expectString(grammar['explanation'], 'grammar.explanation'),
      verbForm: expectString(grammar['verbForm'], 'grammar.verbForm'),
    }}),
    contextParts: parseOptionalArray(data['contextParts'], 'discoverLookup.contextParts').map(part => {
      const [start, end] = expectArray(part, 'context part');
      return [expectNumber(start, 'start'), expectNumber(end, 'end')];
    }),
    ...(data['resolutionStatus'] === 'matched' || data['resolutionStatus'] === 'unmatched' ? {resolutionStatus: data['resolutionStatus']} : {}),
    sourceContext: data['sourceContext'] == null ? null : expectString(data['sourceContext'], 'discoverLookup.sourceContext'),
    language: expectString(data['language'], 'discoverLookup.language') as LanguageCode,
    translationLanguage: expectString(data['translationLanguage'], 'discoverLookup.translationLanguage') as LanguageCode,
    provider: data['provider'] == null ? null : expectString(data['provider'], 'discoverLookup.provider'),
    frequency: frequencyData == null ? null : {
      score: expectNumber(frequencyData['score'], 'discoverLookup.frequency.score'),
      band: expectString(frequencyData['band'], 'discoverLookup.frequency.band'),
      provenance: expectString(frequencyData['provenance'], 'discoverLookup.frequency.provenance'),
    },
    homophones: parseOptionalArray(data['homophones'], 'discoverLookup.homophones').map((value, index) => {
      const homophone = expectRecord(value, `discoverLookup.homophones[${index}]`);
      return {
        word: expectString(homophone['word'], `discoverLookup.homophones[${index}].word`),
        varieties: expectArray(homophone['varieties'], `discoverLookup.homophones[${index}].varieties`)
          .map((variety, at) => expectString(variety, `discoverLookup.homophones[${index}].varieties[${at}]`)),
        senses: expectArray(homophone['senses'], `discoverLookup.homophones[${index}].senses`)
          .map((sense, at) => expectNumber(sense, `discoverLookup.homophones[${index}].senses[${at}]`)),
      };
    }),
    senses: expectArray(data['senses'], 'discoverLookup.senses').map((value, index) => {
      const sense = expectRecord(value, `discoverLookup.senses[${index}]`);
      return {
        index: expectNumber(sense['index'], `discoverLookup.senses[${index}].index`),
        key: sense['key'] === undefined ? null : expectNullableString(sense['key'], `discoverLookup.senses[${index}].key`),
        headword: expectString(sense['headword'], `discoverLookup.senses[${index}].headword`),
        partOfSpeech: sense['partOfSpeech'] == null ? null : expectString(sense['partOfSpeech'], `discoverLookup.senses[${index}].partOfSpeech`),
        transcription: sense['transcription'] == null ? null : expectString(sense['transcription'], `discoverLookup.senses[${index}].transcription`),
        translations: expectArray(sense['translations'], `discoverLookup.senses[${index}].translations`)
          .map((translation, translationIndex) => expectString(translation, `discoverLookup.senses[${index}].translations[${translationIndex}]`)),
        definition: expectNullableString(sense['definition'], `discoverLookup.senses[${index}].definition`),
        cefr: expectNullableString(sense['cefr'], `discoverLookup.senses[${index}].cefr`),
        examples: parseOptionalArray(sense['examples'], `discoverLookup.senses[${index}].examples`).map((value, exampleIndex) => {
          const example = expectRecord(value, `discoverLookup.senses[${index}].examples[${exampleIndex}]`);
          return {
            text: expectString(example['text'], `discoverLookup.senses[${index}].examples[${exampleIndex}].text`),
            translation: expectNullableString(example['translation'], `discoverLookup.senses[${index}].examples[${exampleIndex}].translation`),
          };
        }),
        lexeme: sense['lexeme'] == null ? null : expectNumber(sense['lexeme'], `discoverLookup.senses[${index}].lexeme`),
        labels: parseLabels(sense['labels'], `discoverLookup.senses[${index}].labels`),
        regions: parseOptionalArray(sense['regions'], `discoverLookup.senses[${index}].regions`).map((value, at) => {
          const region = expectRecord(value, `discoverLookup.senses[${index}].regions[${at}]`);
          return {
            variety: expectString(region['variety'], `discoverLookup.senses[${index}].regions[${at}].variety`),
            extent: expectString(region['extent'], `discoverLookup.senses[${index}].regions[${at}].extent`),
          };
        }),
        grammar: sense['grammar'] == null ? {} : expectRecord(sense['grammar'], `discoverLookup.senses[${index}].grammar`),
        ...senseDetails(sense),
        frames: parseStrings(sense['frames'], `discoverLookup.senses[${index}].frames`),
        collocations: parseStrings(sense['collocations'], `discoverLookup.senses[${index}].collocations`),
        antonymPartsOfSpeech: parseStrings(sense['antonymPartsOfSpeech'], `discoverLookup.senses[${index}].antonymPartsOfSpeech`),
        antonyms: parseStrings(sense['antonyms'], `discoverLookup.senses[${index}].antonyms`),
        standardAlternative: sense['standardAlternative'] == null
          ? null
          : expectString(sense['standardAlternative'], `discoverLookup.senses[${index}].standardAlternative`),
      };
    }),
    lexemes: parseOptionalArray(data['lexemes'], 'discoverLookup.lexemes').map((value, index) => {
      const path = `discoverLookup.lexemes[${index}]`;
      const lexeme = expectRecord(value, path);
      const structure = wordStructure(lexeme);
      return {
        ...(lexeme['id'] ? {id: expectString(lexeme['id'], path + '.id')} : {}),
        index: expectNumber(lexeme['index'], `${path}.index`),
        lemma: expectString(lexeme['lemma'], `${path}.lemma`),
        partOfSpeech: expectString(lexeme['partOfSpeech'], `${path}.partOfSpeech`),
        ...(structure.length && {structure}),
        kind: expectString(lexeme['kind'], `${path}.kind`),
        grammar: lexeme['grammar'] == null ? {} : expectRecord(lexeme['grammar'], `${path}.grammar`),
        spellings: parseOptionalArray(lexeme['spellings'], `${path}.spellings`).map((value, at) => {
          const spelling = expectRecord(value, `${path}.spellings[${at}]`);
          return {
            ...(typeof spelling['script'] === 'string' && {script: spelling['script']}),
            text: expectString(spelling['text'], `${path}.spellings[${at}].text`),
            varieties: parseStrings(spelling['varieties'], `${path}.spellings[${at}].varieties`),
            preReform: spelling['pre_reform'] === true,
            ...((spelling['frequency'] === 'mainly' || spelling['frequency'] === 'often') && {frequency: spelling['frequency']}),
            ...(spelling['reformed'] === true && {reformed: true as const}),
          };
        }),
        forms: parseOptionalArray(lexeme['forms'], `${path}.forms`).map((value, at) => {
          const form = expectRecord(value, `${path}.forms[${at}]`);
          const features = form['features'] == null ? {} : expectRecord(form['features'], `${path}.forms[${at}].features`);
          return {
            ...(typeof form['notation'] === 'string' && {notation: form['notation']}),
            ...(form['ipa'] ? {ipa: Object.fromEntries(Object.entries(expectRecord(form['ipa'], path + '.ipa'))
              .map(([tag, sound]) => [tag, expectString(sound, path + '.ipa.' + tag)]))} : {}),
            form: expectString(form['form'], `${path}.forms[${at}].form`),
            // A person may come as a number (3); every feature is read as its text.
            features: Object.fromEntries(Object.entries(features).map(([name, feature]) => [name, String(feature)])),
            varieties: parseStrings(form['varieties'], `${path}.forms[${at}].varieties`),
            senses: parseOptionalArray(form['senses'], `${path}.forms[${at}].senses`)
              .map((sense, senseAt) => expectNumber(sense, `${path}.forms[${at}].senses[${senseAt}]`)),
            reading: form['reading'] == null ? null : expectString(form['reading'], `${path}.forms[${at}].reading`),
            note: form['note'] == null ? null : expectString(form['note'], `${path}.forms[${at}].note`),
            ...((form['frequency'] === 'mainly' || form['frequency'] === 'often' || form['frequency'] === 'sometimes'
              || form['frequency'] === 'rarely') && {frequency: form['frequency']}),
          };
        }),
        relations: parseOptionalArray(lexeme['relations'], `${path}.relations`).map((value, at) => {
          const relation = expectRecord(value, `${path}.relations[${at}]`);
          return {
            ...(typeof relation['why'] === 'string' && {why: relation['why']}),
            ...(relation['targetLexemeId'] ? {targetLexemeId: expectString(relation['targetLexemeId'], path + '.targetLexemeId')} : {}),
            type: expectString(relation['type'], `${path}.relations[${at}].type`),
            lemma: expectString(relation['lemma'], `${path}.relations[${at}].lemma`),
            partOfSpeech: relation['partOfSpeech'] == null ? null : expectString(relation['partOfSpeech'], `${path}.relations[${at}].partOfSpeech`),
            senses: parseOptionalArray(relation['senses'], `${path}.relations[${at}].senses`)
              .map((sense, senseAt) => expectNumber(sense, `${path}.relations[${at}].senses[${senseAt}]`)),
            features: relation['features'] == null ? null : Object.fromEntries(
              Object.entries(expectRecord(relation['features'], `${path}.relations[${at}].features`)).map(([name, feature]) => [name, String(feature)])),
          };
        }),
      };
    }),
    pronunciations: parseOptionalArray(data['pronunciations'], 'discoverLookup.pronunciations').map((value, index) => {
      const pronunciation = expectRecord(value, `discoverLookup.pronunciations[${index}]`);
      return {
        ...writtenSyllables(pronunciation['syllables']),
        ...soundDetails(pronunciation['details'], typeof pronunciation['variety'] === 'string' ? pronunciation['variety'] : ''),
        ...(pronunciation['form'] ? {form: expectString(pronunciation['form'], 'pronunciation.form')} : {}),
        ...(pronunciation['matchesContext'] === true ? {matchesContext: true} : {}),
        variety: expectString(pronunciation['variety'], `discoverLookup.pronunciations[${index}].variety`),
        context: expectNullableString(pronunciation['context'], `discoverLookup.pronunciations[${index}].context`),
        ipa: expectNullableString(pronunciation['ipa'], `discoverLookup.pronunciations[${index}].ipa`),
        clipUrl: expectNullableString(pronunciation['clipUrl'], `discoverLookup.pronunciations[${index}].clipUrl`),
        clipStatus: pronunciation['clipStatus'] == null
          ? null
          : expectEnum(pronunciation['clipStatus'], CLIP_STATUSES, `discoverLookup.pronunciations[${index}].clipStatus`),
        segments: pronunciation['segments'] == null
          ? null
          : expectArray(pronunciation['segments'], `discoverLookup.pronunciations[${index}].segments`).map((value, segmentIndex) => {
            const segment = expectRecord(value, `discoverLookup.pronunciations[${index}].segments[${segmentIndex}]`);
            return {
              text: expectString(segment['text'], `discoverLookup.pronunciations[${index}].segments[${segmentIndex}].text`),
              differs: expectBoolean(segment['differs'], `discoverLookup.pronunciations[${index}].segments[${segmentIndex}].differs`),
            };
          }),
        senses: expectArray(pronunciation['senses'], `discoverLookup.pronunciations[${index}].senses`)
          .map((value, senseIndex) => expectNumber(value, `discoverLookup.pronunciations[${index}].senses[${senseIndex}]`)),
        ...(typeof pronunciation['respelling'] === 'string' && pronunciation['respelling'] ? {respelling: pronunciation['respelling']} : {}),
      };
    }),
    requestedLanguage: data['requestedLanguage'] == null
      ? null
      : expectString(data['requestedLanguage'], 'discoverLookup.requestedLanguage') as LanguageCode,
    availableLanguages: parseOptionalArray(data['availableLanguages'], 'discoverLookup.availableLanguages')
      .map((language, index) => expectString(language, `discoverLookup.availableLanguages[${index}]`) as LanguageCode),
    scriptMismatch: data['scriptMismatch'] === true,
    miss: parseMiss(data['miss']),
    wanted: parseWanted(data['wanted']),
    ...((PRONUNCIATION_GUIDES as readonly unknown[]).includes(data['pronunciationGuide'])
      ? {pronunciationGuide: data['pronunciationGuide'] as PronunciationGuide}
      : {}),
  };
}

/** A kind this build has no words for reads as unknown, so a newer backend never breaks the sheet. */
function parseMiss(value: unknown): DiscoverMiss | null {
  if (value == null) return null;
  const miss = expectRecord(value, 'discoverLookup.miss');
  const kind = expectString(miss['kind'], 'discoverLookup.miss.kind');
  return {
    ...(miss['generation'] === 'ON_DEMAND' || miss['generation'] === 'APPROVED' ? {generation: miss['generation']} : {}),
    kind: (DISCOVER_MISS_KINDS as readonly string[]).includes(kind) ? kind as DiscoverMissKind : 'UNKNOWN',
    word: expectNullableString(miss['word'], 'discoverLookup.miss.word'),
    suggestions: parseOptionalArray(miss['suggestions'], 'discoverLookup.miss.suggestions').map((item, index) =>
      expectString(expectRecord(item, `discoverLookup.miss.suggestions[${index}]`)['headword'], `discoverLookup.miss.suggestions[${index}].headword`)),
  };
}

/** An older backend sends none, and a state this build has no words for reads as none, so the sheet says what it did before. */
function parseWanted(value: unknown): DiscoverWanted | null {
  if (value == null) return null;
  const wanted = expectRecord(value, 'discoverLookup.wanted');
  const state = expectString(wanted['state'], 'discoverLookup.wanted.state');
  if (!(DISCOVER_WANTED_STATES as readonly string[]).includes(state)) return null;
  return {...progressOf(wanted), word: expectString(wanted['word'], 'discoverLookup.wanted.word'), state: state as DiscoverWantedState};
}

function progressOf(wanted: Record<string, unknown>): Pick<DiscoverWanted, 'phase' | 'draft'> {
  const phase = typeof wanted['phase'] === 'string' ? {phase: wanted['phase']} : {};
  if (wanted['state'] !== 'WRITING' || wanted['draft'] == null) return phase;
  const draft = expectRecord(wanted['draft'], 'discoverWanted.draft');
  return {
    ...phase,
    draft: {
      revision: expectString(draft['revision'], 'discoverWanted.draft.revision'),
      senses: parseOptionalArray(draft['senses'], 'discoverWanted.draft.senses').map(value => {
        const sense = expectRecord(value, 'discoverWanted.draft.sense');
        return {
          definition: expectString(sense['definition'], 'discoverWanted.draft.sense.definition'),
          example: expectString(sense['example'], 'discoverWanted.draft.sense.example'),
        };
      }),
    },
  };
}

/** A state this build has no words for reads as nothing being written, so the sheet stops waiting. */
export function parseDiscoverWanted(value: unknown): DiscoverWantedNews {
  const wanted = expectRecord(value, 'discoverWanted');
  const state = expectString(wanted['state'], 'discoverWanted.state');
  return {
    ...progressOf(wanted),
    word: wanted['word'] == null ? null : expectString(wanted['word'], 'discoverWanted.word'),
    state: (DISCOVER_WANTED_STATES as readonly string[]).includes(state) ? state as DiscoverWantedState : 'NOT_WANTED',
  };
}

function parseStrings(value: unknown, path: string): string[] {
  return parseOptionalArray(value, path).map((item, index) => expectString(item, `${path}[${index}]`));
}

/** The lexicon leaves out a label that does not apply, so each axis reads as null, empty or false when absent. */
function parseLabels(value: unknown, path: string): DiscoverLabels {
  const labels = value == null ? {} : expectRecord(value, path);
  const one = (key: string): string | null => labels[key] == null ? null : expectString(labels[key], `${path}.${key}`);
  return {
    formality: one('formality'),
    attitude: parseStrings(labels['attitude'], `${path}.attitude`),
    time: one('time'),
    style: parseStrings(labels['style'], `${path}.style`),
    normativity: one('normativity'),
    domain: one('domain'),
    politeness: one('politeness'),
    figurative: labels['figurative'] === true,
    rare: labels['rare'] === true,
  };
}

/** An additive list field: a backend that does not send it yet reads as empty. */
function parseOptionalArray(value: unknown, path: string): unknown[] {
  return value == null ? [] : expectArray(value, path);
}
