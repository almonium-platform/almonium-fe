import {languageName, parseSummary, summaryPageTitle, summaryPath} from './summary.model';

describe('summary model', () => {
  const book = {workSlug: 'great-expectations', editionSlug: 'great-expectations-fr-parallel', title: 'Les Grandes Espérances', author: 'Charles Dickens', year: 1861, coverUrl: null};
  const page = {book, nutshell: 'Pip…', chapters: [{sequence: 0, heading: 'Le cimetière', recap: 'Pip rencontre un forçat.'}]};

  it('reads a translated guide with the languages it can be read in', () => {
    const summary = parseSummary({...page, book: {...book, translations: ['de', 'fr']}, language: 'fr', original: 'en'});
    expect(summary.language).toBe('fr');
    expect(summary.original).toBe('en');
    expect(summary.book.translations).toEqual(['de', 'fr']);
  });

  it('takes a guide without those fields as the original with no translations', () => {
    const summary = parseSummary({...page, language: 'en'});
    expect(summary.original).toBe('en');
    expect(summary.book.translations).toEqual([]);
  });

  it('addresses the original by the book alone and a translation by its language', () => {
    expect(summaryPath('great-expectations', 'en', 'en')).toBe('/summaries/great-expectations');
    expect(summaryPath('great-expectations', 'FR', 'en')).toBe('/summaries/great-expectations/fr');
  });

  it('titles the page in the language of the guide', () => {
    expect(summaryPageTitle('Les Grandes Espérances', 'fr')).toBe('Les Grandes Espérances : résumé par chapitre | Almonium');
    expect(summaryPageTitle('Great Expectations', 'en')).toBe('Great Expectations summary by chapter | Almonium');
    expect(languageName('fr')).toBe('Français');
  });
});
