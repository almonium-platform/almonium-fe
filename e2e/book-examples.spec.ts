import {Page, expect, test} from '@playwright/test';

// Book examples: a sense in Discover shows sentences from the library's books, and the line under a sentence opens
// the reader on it, tinted, without moving the reader's place in that book.
const id = '01989f47-4c2a-7a10-9e5b-751983624a25';
const slug = 'dubliners-en-original-b1';
const sentence = 'We lay on the bank for some time without speaking.';
const book = {id, editionSlug: slug, workSlug: 'dubliners', title: 'Dubliners', author: 'James Joyce', language: 'EN', cefrLevel: 'B1', description: '', publicationYear: 1914, coverUrl: null, wordCount: 4000, progressPercentage: null, isTranslation: false, hasTranslation: false, hasParallelTranslation: false, languageVariants: []};
const chapters = [
  {id, sequence: 2, title: 'An Encounter', analysisStatus: 'complete', cefrEstimate: 'B1', descriptions: []},
  {id: '01989f47-4c2a-7a10-9e5b-751983624a26', sequence: 3, title: 'Araby', analysisStatus: 'complete', cefrEstimate: 'B1', descriptions: []},
];
const filler = '<p>The day had grown sultry, and in the windows of the grocers’ shops musty biscuits lay bleaching. We bought some biscuits and chocolate, which we ate sedulously as we wandered through the squalid streets where the families of the fishermen live.</p>'.repeat(40);
const text = '<section class="chapter"><h2 class="chapter-title" id="chapter-2">An Encounter</h2><p>It was Joe Dillon who introduced the Wild West to us.</p></section>'
  + `<section class="chapter"><h2 class="chapter-title" id="chapter-3">Araby</h2>${filler}<p>There was nobody but ourselves in the field. ${sentence} Then I saw a man approaching.</p>${filler}</section>`;
const lookup = {
  entry: 'bank', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: 'lexicon', frequency: null, pronunciations: [], homophones: [],
  senses: [
    {index: 1, key: 'ceb2c5ca-7399-416f-b982-09ae31eb0819', headword: 'bank', partOfSpeech: 'noun', transcription: null, translations: ['берег'],
      definition: 'the land along the side of a river', cefr: 'A2', examples: [{text: 'They walked along the bank.', translation: null}]},
    {index: 2, key: '7427375c-a387-4d1c-8620-9cb1237d8f42', headword: 'bank', partOfSpeech: 'noun', transcription: null, translations: ['банк'],
      definition: 'a business that keeps and lends money', cefr: 'A1', examples: []},
  ],
};
const source = (editionType: string) => ({editionSlug: slug, title: 'Dubliners', author: 'James Joyce', cefrLevel: 'B1', editionType});
const examples = {
  entry: 'bank', language: 'EN',
  senses: [{senseKey: lookup.senses[0].key, examples: [
    {text: sentence, wordStart: 14, wordEnd: 18, chapterSequence: 3, book: source('adaptation')},
    {text: 'The bank was steep and green.', wordStart: 4, wordEnd: 8, chapterSequence: 2, book: source('original')},
  ]}],
};

async function routeApi(page: Page, bookExamples: {status?: number; json: unknown}): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('current_language', JSON.stringify('EN')));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith(`/public/books/${slug}/chapters`)) await route.fulfill({json: chapters});
    else if (url.pathname.endsWith(`/public/books/${slug}/text`)) await route.fulfill({contentType: 'text/html', body: text});
    else if (url.pathname.endsWith(`/public/books/${slug}`)) await route.fulfill({json: book});
    else if (url.pathname.includes('/public/discover/lookup/EN/')) await route.fulfill({json: lookup});
    else if (url.pathname.endsWith('/public/discover/examples/EN') && url.searchParams.get('entry') === 'bank') await route.fulfill(bookExamples);
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });
}

/** The text the reader has tinted, and where it sits in the reading view; null while nothing is tinted. */
const tinted = (page: Page) => page.evaluate(() => {
  const range = CSS.highlights.get('reader-passage')?.values().next().value as Range | undefined;
  const view = document.querySelector('.reader-content-wrapper')?.getBoundingClientRect();
  if (!range || !view) return null;
  const box = range.getBoundingClientRect();
  return {text: range.toString(), top: box.top - view.top, viewHeight: view.height};
});
const keptPlaces = (page: Page) => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('reader_positions') ?? '{}') as object));

test('a sense shows a sentence from a book, and its source line opens the reader on that sentence', async ({page}, testInfo) => {
  await page.setViewportSize({width: 1280, height: 900});
  await routeApi(page, {json: examples});
  await page.goto('/discover/en?text=bank');

  const senses = page.locator('.sense');
  await expect(senses).toHaveCount(2);
  const fromBooks = senses.nth(0).locator('.from-books');
  await expect(fromBooks.locator('.label')).toHaveText('From books');
  // The first sentence only, its word set apart by the server's offsets; the dictionary's own example stays above it.
  await expect(fromBooks.locator('.book-example')).toHaveCount(1);
  await expect(fromBooks.locator('.example-text')).toHaveText(sentence);
  await expect(fromBooks.locator('.example-text .word')).toHaveText('bank');
  await expect(senses.nth(0).locator('.example .example-text')).toHaveText('They walked along the bank.');
  // A level is our text, and says so; only the original names the author.
  await expect(fromBooks.locator('.source')).toHaveText('Dubliners · B1 version');
  await expect(senses.nth(1).locator('.from-books')).toHaveCount(0);
  await fromBooks.getByRole('button', {name: 'More from books'}).click();
  await expect(fromBooks.locator('.source')).toHaveText(['Dubliners · B1 version', 'Dubliners · James Joyce']);
  await page.screenshot({path: testInfo.outputPath('discover-from-books.png'), animations: 'disabled'});

  await fromBooks.locator('.source').first().click();
  // The chapter opens on the sentence, a third of the way down, and the address is the chapter's own again.
  await expect(page.locator('.chapter-head__title')).toHaveText('Araby');
  await expect.poll(async () => (await tinted(page))?.text).toBe(sentence);
  await expect(page).toHaveURL(new RegExp(`/books/${slug}/3$`));
  const shown = (await tinted(page))!;
  expect(shown.top).toBeGreaterThan(0);
  expect(shown.top).toBeLessThan(shown.viewHeight * 2 / 3);
  expect(await page.locator('.reader-content-wrapper').evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await page.screenshot({path: testInfo.outputPath('reader-at-passage.png'), animations: 'disabled'});

  // A look is not reading: the place this visit jumped to is not kept, however long the reader stays or scrolls.
  await page.mouse.move(640, 450);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(600);
  expect(await keptPlaces(page)).toEqual([]);
  expect((await tinted(page))?.text).toBe(sentence);
  // Turning the page ends the look: the tint goes, and from here the place is kept as on any visit.
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => tinted(page)).toBeNull();
  await expect.poll(() => keptPlaces(page)).toEqual([`guest:public:${slug}`]);
});

test('a chapter that does not hold the sentence opens as usual, and keeps no place until the reader reads on', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await routeApi(page, {json: examples});
  await page.goto(`/books/${slug}/3?passage=${encodeURIComponent('A sentence this chapter never had.')}`);
  await expect(page.locator('.chapter-head__title')).toHaveText('Araby');
  await expect(page).toHaveURL(new RegExp(`/books/${slug}/3$`));
  await expect(page.locator('.error-message')).toHaveCount(0);
  expect(await tinted(page)).toBeNull();
  expect(await page.locator('.reader-content-wrapper').evaluate(element => element.scrollTop)).toBe(0);
  // Still a look: opening the chapter for a sentence keeps no place, found or not.
  await page.waitForTimeout(600);
  expect(await keptPlaces(page)).toEqual([]);
  // Reading on, a whole page and more by the wheel, is turning the page: from there the place is kept.
  await page.mouse.move(640, 450);
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => keptPlaces(page)).toEqual([`guest:public:${slug}`]);
});

test('the sheet is the same as ever when the book sentences cannot be had', async ({page}) => {
  await routeApi(page, {status: 502, json: {message: 'Bad gateway'}});
  await page.goto('/discover/en?text=bank');
  await expect(page.locator('.sense')).toHaveCount(2);
  await expect(page.locator('.sense').nth(0).locator('.example .example-text')).toHaveText('They walked along the bank.');
  await expect(page.locator('.from-books')).toHaveCount(0);
  await expect(page.locator('.message.error')).toHaveCount(0);
});
