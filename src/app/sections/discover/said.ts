import type {DiscoverLookup, DiscoverPronunciation, PronunciationGuide} from './discover.service';

/**
 * How a sheet shows the way a word is said. Two things decide it. What the language needs, which the dictionary
 * names (`DiscoverLookup.pronunciationGuide`): English needs the transcription, Ukrainian only the stress mark,
 * Spanish nothing beyond its spelling, Japanese its kana. And whether this reader asked for transcriptions in plain
 * letters (shih-BOO-kuh), which is remembered on the device.
 */

/** Whether the transcription stands on the sheet unasked: where the language needs it, or nothing says what it needs. */
export function leadsWithTranscription(guide: PronunciationGuide | null | undefined): boolean {
  return guide == null || guide === 'transcription';
}

export const PLAIN_LETTERS_KEY = 'discover.plainLetters';

export function plainLettersChosen(): boolean {
  try {
    return window.localStorage.getItem(PLAIN_LETTERS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function choosePlainLetters(chosen: boolean): void {
  try {
    window.localStorage.setItem(PLAIN_LETTERS_KEY, String(chosen));
  } catch {
    // Private windows and blocked storage: the choice holds for this page only.
  }
}

const bare = (transcription: string) => transcription.replace(/^[/[]|[/\]]$/g, '');

/** Use only the reading heard for this sense, including when two meanings stress different syllables. */
export function syllablesFor(
  readings: DiscoverPronunciation[] | undefined, transcription: string | null | undefined,
) {
  if (!transcription) return undefined;
  return readings?.find(r => !r.form && r.ipa && bare(r.ipa) === bare(transcription))?.syllables;
}

/**
 * The one line a compact card has for how the word is said: the stressed spelling or the kana where the language
 * leads with that, nothing where its spelling says it, and otherwise the transcription, in plain letters when the
 * reader chose them. `transcription` is the sense's own, with or without its slashes.
 */
export function saidOnOneLine(
  lookup: Pick<DiscoverLookup, 'pronunciations' | 'pronunciationGuide'> | null | undefined,
  transcription: string | null | undefined,
  plainLetters: boolean,
): string | null {
  const own = (lookup?.pronunciations ?? []).filter(each => !each.form);
  const said: DiscoverPronunciation | undefined = (transcription ? own.find(each => each.ipa && bare(each.ipa) === bare(transcription)) : undefined) ?? own[0];
  const guide = lookup?.pronunciationGuide;
  if ((guide === 'stress' || guide === 'reading') && said?.reading) return said.reading;
  if (plainLetters && said?.respelling) return said.respelling;
  if (guide === 'spelling' || !transcription) return null;
  return `/${bare(transcription)}/`;
}
