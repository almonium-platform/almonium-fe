import {environment} from '../../../environments/environment';
import {DiscoverSense} from './discover.service';

/** The public page names the exact headword; a word whose spelling cannot sit in one path segment has none. */
export function dictionaryPath(language: string, headword: string | null | undefined): string | null {
  if (!headword || headword === '.' || headword === '..' || /[/%;\\]/.test(headword)) return null;
  return `/dictionary/${language.toLowerCase()}/${encodeURIComponent(headword)}`;
}

/**
 * The address to send: the word's public page, or that page opened at one meaning (the start of its key names it). The
 * page counts how often shared links are opened; only a shared link names a meaning, and a word's says `via=share`.
 */
export function shareUrl(language: string, sense: Pick<DiscoverSense, 'key' | 'headword'>, oneMeaning: boolean): string | null {
  const path = sense.key ? dictionaryPath(language, sense.headword) : null;
  return path && `${environment.feUrl}${path}${oneMeaning ? `?sense=${sense.key!.slice(0, 8)}` : '?via=share'}`;
}

export type ShareOutcome = 'copied' | 'sent' | 'cancelled' | 'failed';

/** A phone opens its own share sheet, where the chats are. Elsewhere the link goes to the clipboard, ready to paste. */
export async function shareLink(url: string, title: string, text: string): Promise<ShareOutcome> {
  if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({title, text, url});
      return 'sent';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}
