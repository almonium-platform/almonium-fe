import type {BookLanguageVariant as Edition} from '../book.model';
import {levelRank} from '../work-tile';

export interface LevelPlace {
  group?: string;
  within: number;
  fraction: number;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Follow the text a third of the way down the page. A long paragraph may span several screens. */
export function levelPlace(wrapper: HTMLElement, content: HTMLElement): LevelPlace {
  const fraction = clamp(wrapper.scrollTop / Math.max(1, wrapper.scrollHeight - wrapper.clientHeight));
  if (wrapper.scrollTop < 2) return {fraction: 0, within: 0};
  const line = wrapper.getBoundingClientRect().top + wrapper.clientHeight / 3;
  for (const node of content.querySelectorAll<HTMLElement>('[data-group]:not(.sbs-cell--companion)')) {
    const rect = node.getBoundingClientRect();
    if (rect.height && rect.bottom >= line) {
      return {group: node.dataset['group'], within: clamp((line - rect.top) / rect.height), fraction};
    }
  }
  return {fraction, within: 0};
}

export function levelScrollTop(wrapper: HTMLElement, content: HTMLElement, place: LevelPlace): number {
  const node = place.group && Array.from(content.querySelectorAll<HTMLElement>('[data-group]:not(.sbs-cell--companion)'))
    .find(el => el.dataset['group'] === place.group);
  if (node) {
    const rect = node.getBoundingClientRect();
    return wrapper.scrollTop + rect.top - wrapper.getBoundingClientRect().top
      + rect.height * place.within - wrapper.clientHeight / 3;
  }
  return place.fraction * Math.max(0, wrapper.scrollHeight - wrapper.clientHeight);
}

/** A translation starts its own family even when it names the edition it translates. */
export function readingLevels(variants: Edition[], primaryId: string): Edition[] {
  const primary = variants.find(item => item.id === primaryId);
  const base = (item: Edition) => item.editionType === 'adaptation' ? item.sourceEditionSlug : item.editionSlug;
  if (!primary || !base(primary)) return [];
  return variants.filter(item => item.editionSlug && item.language === primary.language
    && base(item) === base(primary) && (item.id === primaryId || item.aligned))
    .sort((a, b) => levelRank(a.cefrLevel) - levelRank(b.cefrLevel));
}
