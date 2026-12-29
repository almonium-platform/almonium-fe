import {expect, test} from '@playwright/test';

// A tapped word that is one piece of a separated expression lights every piece, in the page and in the card.
const id = '01989f47-4c2a-7a10-9e5b-751983624a25';
const book = {id, editionSlug: 'original-en', workSlug: 'book', title: 'A Story', author: 'An Author', language: 'EN', cefrLevel: 'B1', description: '', publicationYear: 1900, coverUrl: null, wordCount: 400, progressPercentage: null, isTranslation: false, hasTranslation: false, hasParallelTranslation: false, languageVariants: []};
const chapters = [{id, sequence: 1, title: 'CHAPTER I.', analysisStatus: 'complete', cefrEstimate: 'B1', descriptions: []}];
const turnDown = '3fcc1567-7c82-55e6-a26b-29ca4f8d9418';
const the = 'da6a667a-bf9c-519a-89fe-fa90939e87d0';
const piece = (word: string, unit: number) => `<span data-sense-id="${turnDown}" data-sense-unit="${unit}">${word}</span>`;
const text = '<section class="chapter"><h2 class="chapter-title" id="chapter-1">CHAPTER I.</h2>'
  + `<p>It rained all week. She ${piece('turned', 1)} <span data-sense-id="${the}">the</span> job ${piece('down', 1)}. `
  + `Then she ${piece('turned', 2)} him ${piece('down', 2)} too.</p>`
  + '<p>Nobody in the town was surprised by it.</p></section>';
const sense = {index: 1, key: turnDown, headword: 'turn down', partOfSpeech: 'VERB', transcription: null, translations: [],
  definition: 'to refuse an offer or request, or the person who makes it', cefr: 'B1', examples: [], lexeme: 1, labels: {}, regions: [],
  grammar: {}, frames: [], collocations: [], antonyms: [], antonymPartsOfSpeech: [], standardAlternative: null, spellings: [],
  patterns: [], cues: [], glosses: [], noWord: null};
const lookup = {entry: 'turn down', sourceContext: null, language: 'EN', translationLanguage: 'EN', provider: 'lexicon', frequency: null,
  senses: [sense], pronunciations: [], homophones: [], lexemes: [], requestedLanguage: null, availableLanguages: [],
  scriptMismatch: false, miss: null, wanted: null, pronunciationGuide: null};

test('tapping one piece of a separated expression lights every piece', async ({page}, testInfo) => {
  await page.setViewportSize({width: 1280, height: 900});
  let asked: URLSearchParams | null = null;
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/public/books/original-en/chapters')) await route.fulfill({json: chapters});
    else if (url.pathname.endsWith('/public/books/original-en/text')) await route.fulfill({contentType: 'text/html', body: text});
    else if (url.pathname.endsWith('/public/books/original-en')) await route.fulfill({json: book});
    else if (url.pathname.includes('/public/discover/lookup/')) {
      asked = url.searchParams;
      await route.fulfill({json: lookup});
    } else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });
  await page.goto('/books/original-en/1');
  const content = page.locator('.reader-content');
  await expect(content).toContainText('Nobody in the town');

  const pieces = content.locator('[data-sense-unit]');
  await expect(pieces).toHaveCount(4);
  await pieces.nth(1).click();
  const lit = content.locator('.is-expression-piece');
  await expect(lit).toHaveText(['turned', 'down']);
  // Only the pieces of the tapped expression: the second "turned … down" of the paragraph stays as it was.
  await expect(pieces.nth(2)).not.toHaveClass(/is-expression-piece/);
  expect(await pieces.nth(0).evaluate(element => getComputedStyle(element).backgroundImage)).toContain('gradient');

  const card = page.locator('app-word-card');
  await expect(card.locator('.plate__word')).toHaveText('turn down');
  await expect(card.locator('.plate__context mark')).toHaveText(['turned', 'down']);
  await expect(card.locator('.plate__context q')).toHaveText('She turned the job down.');
  expect(asked!.get('senseId')).toBe(turnDown);
  await page.screenshot({path: testInfo.outputPath('expression.png'), animations: 'disabled'});

  // A word that stands by itself lights nothing; closing the card puts the pieces out.
  await pieces.nth(3).click();
  await expect(lit).toHaveText(['turned', 'down']);
  await expect(pieces.nth(0)).not.toHaveClass(/is-expression-piece/);
  await content.locator(`[data-sense-id="${the}"]`).click();
  await expect(lit).toHaveCount(0);
  await pieces.nth(0).click();
  await expect(lit).toHaveCount(2);
  await card.getByRole('button', {name: 'Close the word card'}).click();
  await expect(lit).toHaveCount(0);
});
