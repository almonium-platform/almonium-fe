import {expectArray, expectBoolean, expectEnum, expectNullableString, expectNumber, expectRecord, expectString} from '../../../shared/runtime-validation';

/** A chip above the composer. `word` is the queue word inside it, if any, so the chip can mark provenance. */
export interface AlmoOpener {
  text: string;
  word: string | null;
}

export interface AlmoAllowance {
  dailyLimit: number;
  nextReplyAt: string | null;
}

export function parseAllowance(value: unknown, path = 'Almo allowance'): AlmoAllowance {
  const allowance = expectRecord(value, path);
  return {
    dailyLimit: expectNumber(allowance['dailyLimit'], `${path}.dailyLimit`),
    nextReplyAt: expectNullableString(allowance['nextReplyAt'] ?? null, `${path}.nextReplyAt`),
  };
}

/** One Almo channel: a conversation is a language, so the server hands one of these per target language. */
export interface AlmoChat {
  cid: string;
  language: string;
  name: string;
  placeholder: string;
  openers: AlmoOpener[];
  allowance?: AlmoAllowance;
}

/** What became of a request for a reply. The reply itself arrives through Stream. */
export interface AlmoReply {
  replyMessageId: string | null;
  ceilingReached: boolean;
  memorySuggestion: AlmoNote | null;
  allowance?: AlmoAllowance;
}

export function parseAlmoChats(value: unknown, path = 'almo chats'): AlmoChat[] {
  return expectArray(value, path).map((item, index) => {
    const chat = expectRecord(item, `${path}[${index}]`);
    return {
      allowance: chat['allowance'] ? parseAllowance(chat['allowance']) : undefined,
      cid: expectString(chat['cid'], `${path}[${index}].cid`),
      language: expectString(chat['language'], `${path}[${index}].language`),
      name: expectString(chat['name'], `${path}[${index}].name`),
      placeholder: expectString(chat['placeholder'], `${path}[${index}].placeholder`),
      openers: expectArray(chat['openers'], `${path}[${index}].openers`).map((opener, i) => {
        const record = expectRecord(opener, `${path}[${index}].openers[${i}]`);
        return {
          text: expectString(record['text'], `${path}[${index}].openers[${i}].text`),
          word: expectNullableString(record['word'] ?? null, `${path}[${index}].openers[${i}].word`),
        };
      }),
    };
  });
}

export function parseAlmoReply(value: unknown, path = 'almo reply'): AlmoReply {
  const reply = expectRecord(value, path);
  const text = expectNullableString(reply['memorySuggestion'] ?? null, `${path}.memorySuggestion`);
  return {
    replyMessageId: expectNullableString(reply['replyMessageId'] ?? null, `${path}.replyMessageId`),
    memorySuggestion: text ? {text, scope: expectEnum(reply['memoryScope'], ['personal', 'language'] as const, `${path}.memoryScope`)} : null,
    ceilingReached: reply['ceilingReached'] === true,
    allowance: reply['allowance'] ? parseAllowance(reply['allowance']) : undefined,
  };
}

/**
 * The fields the server writes on a message in Almo's channel. They are custom Stream data, so they
 * arrive untyped; a message without them is an ordinary message and renders as one.
 */
export interface AlmoMessageMarks {
  /** Queue words the text uses, in the exact form they take in it. Dotted underline. */
  words: string[];
  /** Both members of a confusion pair the reply contrasts, as written. Plum, medium weight. */
  contrast: string[];
  /** The same line in the learner's language, swapped in while the bubble is held. */
  translation: string | null;
}

export function almoMarksOf(message: unknown): AlmoMessageMarks | null {
  if (!message || typeof message !== 'object') return null;
  const record = message as Record<string, unknown>;
  const words = stringList(record['almoWords']);
  const contrast = stringList(record['almoContrast']);
  const translation = typeof record['almoTranslation'] === 'string' && record['almoTranslation'].trim()
    ? record['almoTranslation']
    : null;
  if (!words.length && !contrast.length && !translation) return null;
  return {words, contrast, translation};
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && !!item.trim()) : [];
}

export const personalities = ['FRIENDLY', 'PLAYFUL', 'CURIOUS', 'DIRECT'] as const;
export const corrections = ['ON_REQUEST', 'AS_NEEDED', 'OFTEN'] as const;
export const replyLengths = ['BRIEF', 'REGULAR'] as const;

export interface AlmoPreferences {
  personality: typeof personalities[number];
  sharedPersonality: typeof personalities[number];
  useSharedPersonality: boolean;
  corrections: typeof corrections[number];
  replyLength: typeof replyLengths[number];
}

export const defaultPreferences: AlmoPreferences = {
  personality: 'FRIENDLY', sharedPersonality: 'FRIENDLY', useSharedPersonality: true,
  corrections: 'AS_NEEDED', replyLength: 'REGULAR',
};

export function parseAlmoPreferences(value: unknown): AlmoPreferences {
  const settings = expectRecord(value, 'Almo preferences');
  return {
    personality: expectEnum(settings['personality'], personalities, 'personality'),
    sharedPersonality: expectEnum(settings['sharedPersonality'], personalities, 'sharedPersonality'),
    useSharedPersonality: expectBoolean(settings['useSharedPersonality'], 'useSharedPersonality'),
    corrections: expectEnum(settings['corrections'], corrections, 'corrections'),
    replyLength: expectEnum(settings['replyLength'], replyLengths, 'replyLength'),
  };
}

export interface AlmoNote {
  text: string;
  scope: 'personal' | 'language';
}

export interface AlmoMemory {
  personalRevision: number;
  personalNotes: string[];
  revision: number;
  enabled: boolean;
  notes: string[];
}

export function parseAlmoMemory(value: unknown): AlmoMemory {
  const memory = expectRecord(value, 'Almo memory');
  return {
    personalRevision: expectNumber(memory['personalRevision'], 'memory.personalRevision'),
    personalNotes: expectArray(memory['personalNotes'], 'memory.personalNotes').map(note => expectString(note, 'memory.personalNote')),
    revision: expectNumber(memory['revision'], 'memory.revision'),
    enabled: expectBoolean(memory['enabled'], 'memory.enabled'),
    notes: expectArray(memory['notes'], 'memory.notes').map(note => expectString(note, 'memory.note')),
  };
}
