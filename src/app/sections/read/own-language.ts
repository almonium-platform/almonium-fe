import {LanguageCode} from '../../models/language.enum';

/**
 * The language a reader would want a book beside: one they are fluent in that is not the book's own. With
 * several, the one the interface is in comes first, as the nearest thing to a mother tongue an account states.
 */
export function ownLanguage(fluent: readonly LanguageCode[], interfaceLanguage: string | null | undefined, bookLanguage: LanguageCode): LanguageCode | null {
  const candidates = fluent.filter(code => code !== bookLanguage);
  const spoken = interfaceLanguage?.split(/[-_]/)[0].toUpperCase();
  return candidates.find(code => code === spoken) ?? candidates[0] ?? null;
}
