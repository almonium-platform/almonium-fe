import {AppHttpError} from '../../../shared/app-http-error';
import {expectEnum, expectNullableString, expectRecord, expectString} from '../../../shared/runtime-validation';

export const LIVE_STATES = ['ARRIVING', 'READY', 'FAILED', 'BEING_PREPARED'] as const;
export type LiveState = typeof LIVE_STATES[number];

/** The four things done to a book that is arriving, in order. */
export const LIVE_STEPS = ['FETCHING', 'CHAPTERS', 'SENTENCES', 'SHELVING'] as const;
export type LiveStep = typeof LIVE_STEPS[number];

/** A book fetched while its reader waits (W18): where it stands, asked about once a second. */
export interface LiveBook {
  /** What the reader asks about again; null for a book that was on the shelf already. */
  preparationId: string | null;
  catalogWorkId: string;
  state: LiveState;
  /** What is being done to it while it is ARRIVING. */
  step: LiveStep | null;
  /** The book to open once it is READY. */
  editionSlug: string | null;
  /** Why it FAILED: one sentence from the server, shown verbatim. */
  error: string | null;
  /** The library the text is from; after a fallback not the one first asked for. */
  sourceKind: string | null;
  sourcePageUrl: string | null;
}

export function parseLiveBook(value: unknown): LiveBook {
  const data = expectRecord(value, 'liveBook');
  return {
    preparationId: expectNullableString(data['preparationId'], 'liveBook.preparationId'),
    catalogWorkId: expectString(data['catalogWorkId'], 'liveBook.catalogWorkId'),
    state: expectEnum(data['state'], LIVE_STATES, 'liveBook.state'),
    step: data['step'] === null || data['step'] === undefined ? null : expectEnum(data['step'], LIVE_STEPS, 'liveBook.step'),
    editionSlug: expectNullableString(data['editionSlug'], 'liveBook.editionSlug'),
    error: expectNullableString(data['error'], 'liveBook.error'),
    sourceKind: expectNullableString(data['sourceKind'], 'liveBook.sourceKind'),
    sourcePageUrl: expectNullableString(data['sourcePageUrl'], 'liveBook.sourcePageUrl'),
  };
}

/** Why "Read the original" was refused before any wait (W23), as the server codes it. */
export const REFUSAL_CODES = ['NOT_IN_COUNTRY', 'UNDER_COPYRIGHT', 'NO_FREE_TEXT', 'YEAR_UNKNOWN', 'ONE_AT_A_TIME', 'BUSY', 'DAILY_LIMIT'] as const;
export type RefusalCode = typeof REFUSAL_CODES[number];

/** What sits under a refusal's sentence: nothing, the want, or the same button to try again. */
export type RefusalOffer = 'nothing' | 'want' | 'retry';

/**
 * A refusal: the server's sentence, shown verbatim, and what the page offers under it. The sentence is the
 * server's and may change; the offer is decided by its code, never by reading the wording.
 */
export interface LiveRefusal {
  sentence: string;
  offer: RefusalOffer;
}

const OFFERS: Record<RefusalCode, RefusalOffer> = {
  NOT_IN_COUNTRY: 'nothing',
  UNDER_COPYRIGHT: 'nothing',
  NO_FREE_TEXT: 'want',
  YEAR_UNKNOWN: 'want',
  ONE_AT_A_TIME: 'nothing',
  BUSY: 'retry',
  DAILY_LIMIT: 'want',
};

/** The refusal a failed "Read the original" carries, or null when it failed for another reason. */
export function liveRefusal(error: unknown): LiveRefusal | null {
  if (!(error instanceof AppHttpError) || (error.status !== 409 && error.status !== 429) || !error.hasUserMessage) return null;
  const body = error.body;
  const code = body !== null && typeof body === 'object' ? (body as Record<string, unknown>)['code'] : null;
  const known = REFUSAL_CODES.find(candidate => candidate === code);
  // A refusal the client does not know by code still says its sentence, and offers nothing it cannot be sure of.
  return {sentence: error.message, offer: known ? OFFERS[known] : 'nothing'};
}

/** How a finished or current step reads in the wait's four rows (W19). */
export interface LiveRow {
  label: string;
  state: 'done' | 'current' | 'todo';
}

/**
 * The four rows of the wait: done steps, the one under way, the ones to come. The first row names the library on
 * every poll, so a fallback to another library changes the name in place and the first is never mentioned.
 */
export function liveRows(book: Pick<LiveBook, 'state' | 'step'>, library: string | null): LiveRow[] {
  const at = book.state === 'READY' ? LIVE_STEPS.length : Math.max(0, LIVE_STEPS.indexOf(book.step ?? 'FETCHING'));
  const labels: Record<LiveStep, [string, string]> = {
    FETCHING: [
      library ? $localize`Fetching the text from ${library}:library:` : $localize`Fetching the text`,
      library ? $localize`Text fetched from ${library}:library:` : $localize`Text fetched`,
    ],
    CHAPTERS: [$localize`Finding the chapters`, $localize`Chapters found`],
    SENTENCES: [$localize`Splitting into sentences`, $localize`Sentences split`],
    SHELVING: [$localize`Putting it on the shelf`, $localize`On the shelf`],
  };
  return LIVE_STEPS.map((step, index) => ({
    label: labels[step][index < at ? 1 : 0],
    state: index < at ? 'done' : index === at ? 'current' : 'todo',
  }));
}
