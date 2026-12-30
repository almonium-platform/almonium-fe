import {LanguageCode} from '../../../models/language.enum';
import {levelScrollTop, readingLevels} from './reading-level';

describe('reading level', () => {
  it('includes the current adaptation, siblings and source but excludes other translations and unaligned texts', () => {
    const source = {id: '1', editionSlug: 'translation', language: LanguageCode.EN, editionType: 'human_translation',
      sourceEditionSlug: 'foreign', cefrLevel: 'C1', aligned: true};
    const current = {...source, id: '2', editionSlug: 'easy', editionType: 'adaptation',
      sourceEditionSlug: 'translation', cefrLevel: 'B1', aligned: false};
    const sibling = {...current, id: '3', editionSlug: 'medium', cefrLevel: 'B2', aligned: true};
    expect(readingLevels([source, current, sibling, {...sibling, id: '4', aligned: false},
      {...source, id: '5', editionSlug: 'other'}, {...sibling, id: '6', language: LanguageCode.DE}], '2'))
      .toEqual([current, sibling, source]);
  });

  it('falls back to the same fraction of a chapter if the paragraph is missing', () => {
    expect(levelScrollTop({scrollHeight: 900, clientHeight: 300} as HTMLElement, document.createElement('section'),
      {group: 'missing', within: 0.8, fraction: 0.25})).toBe(150);
  });
});
