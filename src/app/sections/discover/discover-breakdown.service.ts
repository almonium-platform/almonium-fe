import {PassageTranslationService} from '../../services/passage-translation.service';
import {Injectable, inject} from '@angular/core';
import {HttpClient, HttpErrorResponse} from '@angular/common/http';
import {AppConstants} from '../../app.constants';
import {EMPTY, Observable, catchError, retry, timeout, throwError, defer, expand, filter, map, of, switchMap, take, timer} from 'rxjs';
import {httpStatus} from '../../shared/http-error';
import {delay} from 'rxjs/operators';
import {translationLine} from './translation-line';
import {LanguageCode} from '../../models/language.enum';

export type BreakdownNoteKind = 'tense' | 'case' | 'idiom' | 'order';

export interface BreakdownNote {
  kind: BreakdownNoteKind;
  /** The words of the sentence the note is about, as they appear in it. */
  span: string;
  detail: string;
}

export interface BreakdownSentence {
  analysis?: ContextGrammar;
  text: string;
  parts?: SentencePart[];
  rows?: {text: string; unit: ResolvedUnit}[];
  translation: string | null;
  notes: BreakdownNote[];
}

export interface DiscoverBreakdown {
  unresolvedText?: string;
  cacheUnavailable?: boolean;
  translationTarget?: LanguageCode;
  translationState?: 'checking' | 'available' | 'missing' | 'translating' | 'limited' | 'failed';
  /** The language the text was read in; differs from the one asked for when the text was plainly another. */
  language: LanguageCode;
  sentences: BreakdownSentence[];
}

export interface PrivateText {
  title: string;
  characters: number;
}

export interface ContextGrammar {
  groups?: {label: string; text: string}[];
  roles?: string[];
  topics?: {id: string; title: string}[];
  ref?: string;
  index?: number;
  label: string;
  explanation: string;
  verbForm?: string;
}

interface ResolvedUnit {
  grammar?: ContextGrammar;
  headword: string;
  status: 'matched' | 'missing_entry' | 'missing_sense' | 'skip' | 'uncertain';
  parts: [number, number][];
  senseId?: string;
  definition?: string;
  meaning?: string;
}

/** Query parameters can come from a guest return path or a shared Reader link. */
export function readWordStart(raw: string | null, text: string, word: string): number | undefined {
  if (!raw || !/^\d{1,7}$/.test(raw) || !word) return undefined;
  const start = Number(raw);
  return Array.from(text).slice(start).join('').slice(0, word.length).toLowerCase() === word.toLowerCase() ? start : undefined;
}

export interface SentencePart {
  text: string;
  unit?: ResolvedUnit;
}

interface Resolution {
  status: 'pending' | 'completed' | 'failed' | 'unresolved';
  sentences?: {text: string; analysis?: ContextGrammar; units: ResolvedUnit[]}[];
}

/** Studio offsets count Unicode code points; JS substring offsets count UTF-16 units. */
export function sentenceParts(text: string, units: ResolvedUnit[]): SentencePart[] {
  const points = Array.from(text);
  const spans = units.flatMap(unit => unit.parts.map(([start, end]) => ({start, end, unit})))
    .sort((a, b) => a.start - b.start);
  const result: SentencePart[] = [];
  let cursor = 0;
  for (const {start, end, unit} of spans) {
    if (start > cursor) result.push({text: points.slice(cursor, start).join('')});
    result.push({text: points.slice(start, end).join(''), unit});
    cursor = end;
  }
  if (cursor < points.length) result.push({text: points.slice(cursor).join('')});
  return result;
}

/** Keep one row per occurrence, including one row for separated parts of a phrase. */
function breakdownRows(text: string, units: ResolvedUnit[]) {
  const points = Array.from(text);
  return units.map(unit => ({
    unit,
    text: unit.parts.map(([a, b], i) => {
      const gap = i ? points.slice(unit.parts[i - 1][1], a).join('') : '';
      return (gap.trim() ? ' … ' : gap) + points.slice(a, b).join('');
    }).join(''),
  }));
}

export function resolveContext(http: HttpClient, language: LanguageCode, text: string, entry?: string, wordStart?: number): Observable<Resolution> {
  const payload = entry ? {text, entry, wordStart} : {text};
  return defer(() => {
    const started = Date.now();
    // A trial reservation covers three minutes. Never risk reserving again on a long wait.
    const readOnly = () => Date.now() - started >= 120_000;
    const poll = defer(() => {
      const base = readOnly() ? AppConstants.PUBLIC_URL : AppConstants.API_URL;
      return http.post<Resolution>(`${base}/discover/resolve/${language}`, payload, {withCredentials: true});
    });
    // Once accepted, a dropped status check does not mean the analysis failed.
    // Re-evaluate the trial cutoff on each retry, including across a deployment.
    const check = poll.pipe(retry({
      count: 3,
      delay: (error: unknown, attempt) => {
        const status = error instanceof HttpErrorResponse ? error.status : httpStatus(error);
        return status !== null && [0, 408, 500, 502, 503, 504].includes(status)
          ? timer(1000 * 2 ** (attempt - 1)) : throwError(() => error);
      },
    }));
    const waiting = (result: Resolution) => result.status === 'pending' || result.status === 'unresolved';
    return poll.pipe(
      expand(result => waiting(result) ? timer(readOnly() ? 5000 : 2000).pipe(switchMap(() => check)) : EMPTY),
      filter(result => !waiting(result)),
      take(1),
      timeout({first: 300_000, with: () => throwError(() => new Error(
        $localize`This is taking longer than usual. Reopen the word or text later to check for a saved result.`,
      ))}),
      map(result => {
        if (result.status !== 'completed') throw new Error($localize`Could not find the meaning in context. Try again.`);
        return result;
      }),
    );
  });
}

@Injectable({providedIn: 'root'})
export class DiscoverBreakdownService {
  private readonly http = inject(HttpClient);
  private readonly passageTranslation = inject(PassageTranslationService);

  breakdown(text: string, language: LanguageCode, generate = false): Observable<DiscoverBreakdown> {
    const read = detectLanguage(text) ?? language;
    const request: Observable<Resolution | null> = generate ? resolveContext(this.http, read, text) :
      this.http.post<Resolution>(`${AppConstants.PUBLIC_URL}/discover/resolve/${read}`, {text})
        .pipe(catchError(() => of(null)));
    return request.pipe(
      map(result => {
        if (!result || result.status === 'unresolved') {
          return {language: read, unresolvedText: text, cacheUnavailable: !result, sentences: splitSentences(text).map(sentence => ({
            text: sentence, translation: null, notes: [],
          }))};
        }
        if (result.status !== 'completed' || !result.sentences) throw new Error($localize`This text could not be broken down. Please try again.`);
        return {language: read, sentences: result.sentences.map(({text, units, analysis}) => ({
          analysis,
          notes: analysis || units.some(unit => unit.grammar) ? [] : FIXTURES[normalise(text)]?.notes ?? [], translation: null,
          text, parts: sentenceParts(text, units), rows: breakdownRows(text, units),
        }))};
      }),
    );
  }

  translatePassage(breakdown: DiscoverBreakdown, fluent: LanguageCode, generate: boolean): Observable<string[]> {
    return this.passageTranslation.translate(breakdown.language, fluent, breakdown.sentences.map(sentence => sentence.text),
      generate ? 'discover' : 'cache');
  }

  translations(breakdown: DiscoverBreakdown, fluent: LanguageCode): Observable<Map<string, string>> {
    const ids = new Set<string>();
    for (const sentence of breakdown.sentences) {
      for (const {unit} of sentence.rows ?? []) {
        if (unit.status === 'matched' && unit.senseId) ids.add(unit.senseId);
      }
    }
    if (!ids.size) return of(new Map<string, string>());
    const url = `${AppConstants.PUBLIC_URL}/discover/translations/${breakdown.language}/${fluent}`;
    return this.http.post<Record<string, string[]>>(url, [...ids]).pipe(
      map(result => new Map(Object.entries(result).map(([id, words]) => [id, translationLine(words)]))),
    );
  }

  saveToReader(text: string): Observable<PrivateText> {
    const words = text.trim().split(/\s+/);
    const title = words.slice(0, 6).join(' ') + (words.length > 6 ? '…' : '');
    return of({title, characters: text.trim().length}).pipe(delay(450));
  }
}

/** Sentences as the reader sees them: split after closing punctuation, keeping it. */
export function splitSentences(text: string): string[] {
  return text.trim().replace(/\s+/g, ' ').match(/[^.!?…]+(?:[.!?…]+["»“”’]?|$)/g)?.map(value => value.trim()).filter(Boolean) ?? [];
}

const STOP_WORDS: Partial<Record<LanguageCode, ReadonlySet<string>>> = {
  [LanguageCode.DE]: new Set('der die das und ist nicht ein eine ich sie er mit zu den dem des auf sich auch wenn noch'.split(' ')),
  [LanguageCode.FR]: new Set('le la les et est un une des du je il elle pas que qui dans pour ce sur avec'.split(' ')),
  [LanguageCode.ES]: new Set('el la los las y es un una que de no en por con se del muy pero'.split(' ')),
  [LanguageCode.IT]: new Set('il lo la gli e è un una che di non per con del della sono questo'.split(' ')),
  [LanguageCode.PL]: new Set('i w nie się na że z do to jest jak tak ale co'.split(' ')),
  [LanguageCode.PT]: new Set('o a os as e é um uma que de não em para com do da muito'.split(' ')),
  [LanguageCode.EN]: new Set('the and is a of to in that it was he she not with for this'.split(' ')),
};

/**
 * The language a text is plainly in, or null when it is not plain. Short or ambiguous text (die, also, pain)
 * stays in the language the reader chose; only a clear majority of one language's function words overrides it.
 */
export function detectLanguage(text: string): LanguageCode | null {
  const words = text.toLocaleLowerCase().match(/[\p{L}]+/gu) ?? [];
  if (words.length < 4) return null;
  const scores = Object.entries(STOP_WORDS)
    .map(([language, stops]) => ({language: language as LanguageCode, score: words.filter(word => stops.has(word)).length}))
    .sort((a, b) => b.score - a.score);
  const [top, second] = scores;
  return top.score >= 3 && top.score >= 2 * second.score ? top.language : null;
}

function normalise(sentence: string): string {
  return sentence.trim().replace(/\s+/g, ' ');
}

type AnnotatedSample = Pick<BreakdownSentence, 'text' | 'notes'>;
const FIXTURES: Record<string, AnnotatedSample> = Object.fromEntries(([
  {
    text: 'Die neueste Ausgabe lag ungelesen dort, während der Vater mit dem Rücken zum Fenster saß.',
    notes: [
      {kind: 'tense', span: 'lag … saß', detail: 'Präteritum of liegen and sitzen: the written past of a story, not the spoken one.'},
      {kind: 'order', span: 'während der Vater … saß', detail: 'während opens a subordinate clause, so the verb waits until the end.'},
      {kind: 'case', span: 'mit dem Rücken', detail: 'mit always takes the dative: der Rücken becomes dem Rücken.'},
    ],
  },
  {
    text: 'Als Gregor Samsa eines Morgens aus unruhigen Träumen erwachte, fand er sich in seinem Bett zu einem ungeheueren Ungeziefer verwandelt.',
    notes: [
      {kind: 'case', span: 'eines Morgens', detail: 'A genitive of time: "one morning", with no preposition.'},
      {kind: 'order', span: 'Als … erwachte, fand er', detail: 'The als clause fills the first position, so the main verb fand comes straight after it, before its subject.'},
      {kind: 'idiom', span: 'sich verwandelt finden', detail: 'To find oneself turned into something: the state is reported, not the change.'},
    ],
  },
  {
    text: 'Er lag auf seinem panzerartig harten Rücken.',
    notes: [{kind: 'case', span: 'auf seinem … Rücken', detail: 'auf with the dative for where something is, not where it goes.'}],
  },
  {
    text: 'Il pleut des cordes depuis ce matin.',
    notes: [
      {kind: 'idiom', span: 'pleuvoir des cordes', detail: 'Literally "to rain ropes": to pour.'},
      {kind: 'tense', span: 'pleut depuis', detail: 'French uses the present with depuis where English uses "has been".'},
    ],
  },
] satisfies AnnotatedSample[]).map(sentence => [normalise(sentence.text), sentence]));
