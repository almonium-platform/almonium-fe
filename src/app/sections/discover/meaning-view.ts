import {UserInfo} from '../../models/userinfo.model';
import {DiscoverLookup, DiscoverSense} from './discover.service';
import {translationLine} from './translation-line';
import {leadsWithDefinition} from './word-sheet';

export interface TranslationGroup {
  glosses: string[];
  senses: DiscoverSense[];
}

/** Invert the dictionary's sense → gloss list. Alternatives share a line only when
 * they cover exactly the same senses. Keep the lookup's context-first order. */
export function translationGroups(senses: DiscoverSense[]): TranslationGroup[] {
  const byGloss = new Map<string, TranslationGroup>();
  for (const sense of senses) {
    const glosses = new Set(sense.translations.map(text => text.trim().normalize()).filter(Boolean));
    if (!glosses.size) byGloss.set(JSON.stringify([sense.index]), {glosses: [], senses: [sense]});
    for (const gloss of glosses) {
      const key = JSON.stringify([sense.lexeme, sense.headword, sense.partOfSpeech, gloss]);
      const group = byGloss.get(key);
      if (!group) byGloss.set(key, {glosses: [gloss], senses: [sense]});
      else group.senses.push(sense);
    }
  }
  const bySenses = new Map<string, TranslationGroup>();
  for (const group of byGloss.values()) {
    const key = group.senses.map(sense => sense.index).join(',');
    const existing = bySenses.get(key);
    if (existing) existing.glosses.push(...group.glosses);
    else bySenses.set(key, group);
  }
  return [...bySenses.values()];
}

/** A local override lasts for the current lookup. The learning setting remains the default. */
export class MeaningView {
  readonly groups: TranslationGroup[];
  readonly canSwitch: boolean;
  readonly hasOverlap: boolean;
  definitions: boolean;

  constructor(readonly lookup: DiscoverLookup, user: UserInfo | null, senses: DiscoverSense[]) {
    this.groups = translationGroups(senses);
    this.hasOverlap = this.groups.some(group => group.senses.length > 1);
    this.canSwitch = this.hasOverlap || senses.some(sense => sense.definition && sense.translations.length);
    const level = user?.learners?.find(learner => learner.language === lookup.language)?.selfReportedLevel ?? null;
    this.definitions = leadsWithDefinition(user?.uiPreferences?.learning?.senseLead ?? 'level', level);
  }

  lead(sense: DiscoverSense): string {
    const translation = translationLine(sense.translations);
    const definition = sense.definition ?? '';
    return (this.definitions ? definition || translation : translation || definition) || $localize`Meaning not supplied`;
  }

  sub(sense: DiscoverSense): string {
    if (!sense.definition || !sense.translations.length) return '';
    return this.definitions ? translationLine(sense.translations) : sense.definition;
  }

  canTranslateDefinition(sense: DiscoverSense): boolean {
    const {language, translationLanguage, provider} = this.lookup;
    return provider === 'lexicon' && !!translationLanguage && language !== translationLanguage && !!sense.definition?.trim();
  }

  get grouped(): boolean {
    return this.hasOverlap && !this.definitions;
  }
}
