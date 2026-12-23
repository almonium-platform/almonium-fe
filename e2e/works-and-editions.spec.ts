import {expect, test} from '@playwright/test';

// One work, three editions (G14): the original, a B2 adaptation and a Ukrainian translation of the original.
const original = {id: '01989f47-4c2a-7a10-9e5b-751983624a25', editionSlug: 'frankenstein-en-c1', workSlug: 'frankenstein', title: 'Frankenstein; or, The Modern Prometheus', author: 'Mary Shelley', language: 'EN', cefrLevel: 'C1', editionType: 'original', description: 'A scientist gives life to a creature.', publicationYear: 1818, coverUrl: null, wordCount: 77706, progressPercentage: null, isTranslation: false, hasTranslation: true, hasParallelTranslation: true};
const adapted = {...original, id: '01989f47-4c2a-7a10-9e5b-751983624a26', editionSlug: 'frankenstein-en-b2', cefrLevel: 'B2', editionType: 'adaptation', wordCount: 76295};
const ukrainian = {...original, id: '01989f47-4c2a-7a10-9e5b-751983624a27', editionSlug: 'frankenstein-uk-b2', title: 'Франкенштейн, або Сучасний Прометей', author: 'Мері Шеллі', language: 'UK', cefrLevel: 'B2', editionType: 'machine_translation', isTranslation: true, wordCount: 63656};
const lisova = {...original, id: '01989f47-4c2a-7a10-9e5b-751983624a28', editionSlug: 'lisova-pisnya-uk', workSlug: 'lisova-pisnya', title: 'Лісова пісня', author: 'Леся Українка', language: 'UK', cefrLevel: 'C1', hasTranslation: false, hasParallelTranslation: false, wordCount: 30000};

const variants = [
  {id: original.id, editionSlug: original.editionSlug, language: 'EN', editionType: 'original', cefrLevel: 'C1', sourceEditionSlug: null},
  {id: adapted.id, editionSlug: adapted.editionSlug, language: 'EN', editionType: 'adaptation', cefrLevel: 'B2', sourceEditionSlug: original.editionSlug},
  {id: lisova.id, aligned: false, editionSlug: 'fr-human', language: 'FR', editionType: 'human_translation', cefrLevel: 'C1', sourceEditionSlug: null},
  {id: ukrainian.id, aligned: true, editionSlug: ukrainian.editionSlug, language: 'UK', editionType: 'machine_translation', cefrLevel: 'B2', sourceEditionSlug: original.editionSlug},
];

test('the library shows a work once per language and a guest tile opens the original', async ({page}, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('read_library_view', JSON.stringify('covers')));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/books')) await route.fulfill({json: [adapted, ukrainian, original, lisova]});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });

  await page.goto('/read');
  const shelf = page.locator('.book-shelf').last();
  await expect(shelf.locator('.kicker__count')).toHaveText('· 3');
  const tiles = shelf.locator('.cover-book');
  await expect(tiles).toHaveCount(3);

  // A guest has no level to sort by, so the default order is the alphabet and the select says so.
  await expect(page.locator('.sort-select option').first()).toHaveText('Title: A to Z');
  await expect(tiles.locator('.cover-book__text strong')).toHaveText([original.title, lisova.title, ukrainian.title]);

  // Four editions, three tiles: the English tile is one, and it opens the original for a guest.
  const english = tiles.filter({hasText: 'Mary Shelley'});
  await expect(english).toHaveCount(1);
  await expect(english).toHaveAttribute('href', '/books/frankenstein-en-c1');
  await expect(english.locator('.cover-book__author')).toHaveText('Mary Shelley');
  await expect(english.locator('small')).toHaveText('English · Original C1 · Adapted B2 · 311 pp');

  // The translated edition is titled in its own language, and the caption names the kind and level of each edition.
  const translated = tiles.filter({hasText: 'Франкенштейн'});
  await expect(translated.locator('small')).toHaveText('Ukrainian · AI translation B2 · 255 pp');
  await expect(tiles.filter({hasText: 'Лісова пісня'}).locator('small')).toHaveText('Ukrainian · Original C1 · 120 pp');
  await page.screenshot({path: testInfo.outputPath('library-works.png'), animations: 'disabled'});

  // The level filter changes which edition the same tile opens; it never adds a tile.
  await page.locator('.filter-bar select').first().selectOption('B2');
  await expect(tiles).toHaveCount(2);
  await expect(tiles.filter({hasText: 'Mary Shelley'})).toHaveAttribute('href', '/books/frankenstein-en-b2');
  await expect(tiles.filter({hasText: 'Mary Shelley'}).locator('small')).toHaveText('English · Adapted B2 · 306 pp');

  // The list (G24) is the same shelf in the same order: one row a book, and the whole row is the link.
  await page.getByRole('group', {name: 'Library view'}).getByRole('button', {name: 'List'}).click();
  const rows = shelf.locator('.book-row');
  await expect(rows).toHaveCount(2);
  const row = rows.filter({hasText: 'Mary Shelley'});
  await expect(row).toHaveAttribute('href', '/books/frankenstein-en-b2');
  await expect(row.locator('span:not(.book-row__thumb):not(.book-row__title)')).toHaveText(['English', 'Adapted B2', '306 pp', 'Available']);
  expect(await page.evaluate(() => localStorage.getItem('read_library_view'))).toBe('"list"');
  await page.screenshot({path: testInfo.outputPath('library-list.png'), animations: 'disabled'});
});

test('the covers grid wraps instead of scrolling sideways, and draws 42 works at a time', async ({page}, testInfo) => {
  const many = Array.from({length: 100}, (_, index) => ({...lisova, id: `01989f47-4c2a-7a10-9e5b-${String(index).padStart(12, '0')}`, editionSlug: `book-${index}`, workSlug: `work-${index}`, title: `Book ${index}`, progressPercentage: null}));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/books')) await route.fulfill({json: many});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });
  for (const width of [1280, 390]) {
    await page.setViewportSize({width, height: 900});
    await page.goto('/read');
    const shelf = page.locator('.book-shelf--library');
    await expect(shelf.locator('.kicker__count')).toHaveText('· 100');
    await expect(shelf.locator('.cover-book')).toHaveCount(42);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 390) {
      const lefts = await shelf.locator('.cover-book').evaluateAll(tiles => [...new Set(tiles.map(tile => Math.round(tile.getBoundingClientRect().left)))]);
      expect(lefts).toHaveLength(2);
    }
    await page.screenshot({path: testInfo.outputPath(`library-grid-${width}.png`), animations: 'disabled'});
    await shelf.locator('.shelf-end').scrollIntoViewIfNeeded();
    await expect(shelf.locator('.cover-book')).toHaveCount(84);
    await shelf.locator('.shelf-end').scrollIntoViewIfNeeded();
    await expect(shelf.locator('.cover-book')).toHaveCount(100);
  }
});

test('the book page lists same-language editions in an Edition row and other languages as parallel text', async ({page}, testInfo) => {
  // A place kept on this device in the original: its chip carries a hairline.
  await page.addInitScript(() => localStorage.setItem('reader_positions', JSON.stringify({
    'guest:public:frankenstein-en-c1': {version: 2, chapter: 3, presentation: 'p', scrollTop: 0, scrollHeight: 10, clientWidth: 10, percentage: 40, anchor: null},
  })));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/books/frankenstein-en-b2/chapters')) await route.fulfill({json: []});
    else if (path.endsWith('/public/books/frankenstein-en-b2')) await route.fulfill({json: {...adapted, languageVariants: variants, favorite: false, originalId: original.id, originalLanguage: 'EN'}});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });

  await page.goto('/books/frankenstein-en-b2');
  await expect(page.getByRole('heading', {level: 1})).toHaveText('Frankenstein; or, The Modern Prometheus');

  const edition = page.getByRole('region', {name: 'Edition'});
  await expect(edition.locator('.lang-chip')).toHaveText(['Original · C1', 'Adapted · B2']);
  await expect(edition.locator('.lang-chip--solid')).toHaveText('Adapted · B2');
  await expect(edition.locator('.lang-chip--outline')).toHaveAttribute('href', '/books/frankenstein-en-c1');
  await expect(edition.locator('.lang-chip--outline .lang-chip__hairline')).toHaveCSS('width', /px/);
  await expect(edition.locator('.lang-chip--solid .lang-chip__hairline')).toHaveCount(0);

  // The Parallel text row holds only other languages, named without level or kind, and says what a
  // companion translated from the original follows.
  const parallel = page.getByRole('region', {name: 'Parallel text'});
  await expect(parallel.locator('.lang-chip')).toHaveText(['Ukrainian']);
  await expect(parallel.locator('.parallel__note')).toHaveText('Ukrainian follows the original text, not this adaptation.');
  await page.screenshot({path: testInfo.outputPath('book-editions.png'), animations: 'disabled'});
});

test('guests can find a translation by another title and select its exact edition', async ({page}) => {
  const ai = {...ukrainian, otherTitles: [original.title, 'Frankenstein ou le Prométhée moderne']};
  const human = {...ai, id: '01989f47-4c2a-7a10-9e5b-751983624a29', editionType: 'human_translation', editionSlug: 'human-uk', hasParallelTranslation: false};
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, route => new URL(route.request().url()).pathname.endsWith('/public/books')
    ? route.fulfill({json: [original, adapted, ai, human]})
    : route.fulfill({status: 401, json: {}}));
  await page.goto('/read');
  const type = page.getByRole('combobox', {name: 'Edition type'});
  const language = page.getByRole('combobox', {name: 'Reading language'});
  const results = page.locator('.cover-book');
  await type.selectOption('adaptation');
  await expect(results).toHaveAttribute('href', '/books/frankenstein-en-b2');
  await type.selectOption('translation');
  await language.selectOption('UK');
  await page.locator('.filter-bar input').fill('FRANKENSTEIN OU');
  await expect(results).toContainText('AI translation B2');
  await expect(results).toContainText('Human translation B2');
  await type.selectOption('human_translation');
  await expect(results).toHaveAttribute('href', '/books/human-uk');
  await page.getByRole('button', {name: 'Parallel text'}).click();
  await expect(results).toHaveCount(0);
  await type.selectOption('machine_translation');
  await expect(results).toHaveAttribute('href', '/books/frankenstein-uk-b2');
  await type.selectOption('original');
  await page.getByRole('button', {name: 'Clear filters'}).click();
  await expect(type).toHaveValue('all');
  await expect(language).toHaveValue('');
  await expect(results).toHaveCount(2);
});
