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

test('the library shows a work once, whatever languages it is read in, and a guest tile opens the original', async ({page}, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('read_library_view', JSON.stringify('covers')));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/books')) await route.fulfill({json: [adapted, ukrainian, original, lisova]});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });

  await page.goto('/read');
  await expect(page.getByRole('heading', {level: 1})).toHaveText('Library');
  const shelf = page.locator('.book-shelf').last();
  await expect(shelf.locator('.kicker')).toHaveText('2 books');
  const tiles = shelf.locator('.cover-book');
  await expect(tiles).toHaveCount(2);

  // A guest has no level to sort by, so the default order is the alphabet and the select says so.
  await expect(page.locator('.sort-select option').first()).toHaveText('Title: A to Z');
  await expect(tiles.locator('.cover-book__text strong')).toHaveText([original.title, lisova.title]);

  // Four editions, two tiles: Frankenstein is one, it opens the original for a guest, and its Ukrainian
  // translation is named under it instead of standing beside it as a second cover.
  const english = tiles.filter({hasText: 'Mary Shelley'});
  await expect(english).toHaveCount(1);
  await expect(english).toHaveAttribute('href', '/books/frankenstein-en-c1');
  await expect(english.locator('.cover-book__author')).toHaveText('Mary Shelley');
  // One line of facts: the levels the work reaches in this language, then the edition the tile opens.
  await expect(english.locator('.level-chip')).toHaveText('B2–C1');
  await expect(english.locator('.cover-book__fact')).toHaveText(['English', 'Original', '311 pp']);
  await expect(english.locator('.cover-book__also')).toHaveText('Also in Ukrainian');
  await expect(tiles.filter({hasText: 'Лісова пісня'}).locator('.level-chip')).toHaveText('C1');
  await expect(tiles.filter({hasText: 'Лісова пісня'}).locator('.cover-book__fact')).toHaveText(['Ukrainian', 'Original', '120 pp']);
  await page.screenshot({path: testInfo.outputPath('library-works.png'), animations: 'disabled'});

  // Choosing a language stands the visitor at that shelf: the translation is titled in its own language, the
  // caption is that edition's own level and kind, and the language they picked is not repeated on every tile.
  await page.getByRole('button', {name: /^Ukrainian/}).click();
  await expect(tiles).toHaveCount(2);
  const translated = tiles.filter({hasText: 'Франкенштейн'});
  await expect(translated).toHaveAttribute('href', '/books/frankenstein-uk-b2');
  await expect(translated.locator('.level-chip')).toHaveText('B2');
  await expect(translated.locator('.cover-book__fact')).toHaveText(['Machine translation', '255 pp']);
  await expect(translated.locator('.cover-book__also')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('read_visitor_language'))).toBe('"UK"');
  // "Originals" is one tap, and leaves only what its author wrote in that language.
  await page.getByRole('button', {name: 'Originals'}).click();
  await expect(tiles.locator('.cover-book__text strong')).toHaveText([lisova.title]);
  await page.getByRole('button', {name: 'Originals'}).click();
  await page.getByRole('button', {name: 'Any language'}).click();

  // A kind of text changes which edition the same tile opens; it never adds a tile.
  await page.getByRole('button', {name: 'Adapted', exact: true}).click();
  await expect(tiles).toHaveCount(1);
  await expect(tiles.filter({hasText: 'Mary Shelley'})).toHaveAttribute('href', '/books/frankenstein-en-b2');
  await expect(tiles.filter({hasText: 'Mary Shelley'}).locator('.level-chip')).toHaveText('B2');
  await expect(tiles.filter({hasText: 'Mary Shelley'}).locator('.cover-book__fact')).toHaveText(['English', 'Adapted', '306 pp']);

  // The list (G24) is the same shelf in the same order: one row a book, and the whole row is the link.
  await page.getByRole('group', {name: 'Library view'}).getByRole('button', {name: 'List'}).click();
  const rows = shelf.locator('.book-row');
  await expect(rows).toHaveCount(1);
  const row = rows.filter({hasText: 'Mary Shelley'});
  await expect(row).toHaveAttribute('href', '/books/frankenstein-en-b2');
  await expect(row.locator('.level-chip')).toHaveText('B2');
  await expect(row.locator('.book-row__kind')).toHaveText('Adapted');
  for (const cell of ['English', '306 pp', 'Available']) await expect(row.getByText(cell, {exact: true})).toBeVisible();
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
    await expect(shelf.locator('.kicker')).toHaveText('100 books');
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

test('the book page lists same-language editions in an Edition list and other languages as parallel text', async ({page}, testInfo) => {
  // A place kept on this device in the original: its row says how far.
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
  const rows = edition.locator('.edition');
  await expect(rows.locator('.edition__name')).toHaveText(['Adapted', 'Original 40% read']);
  await expect(rows.locator('.edition__level')).toHaveText(['B2', 'C1']);
  await expect(edition.locator('.edition--current .edition__name')).toHaveText('Adapted');
  await expect(rows.last()).toHaveAttribute('href', '/books/frankenstein-en-c1');

  // The Parallel text row holds only other languages, named without level or kind, and says what a
  // companion translated from the original follows.
  const parallel = page.getByRole('region', {name: 'Parallel text'});
  await expect(parallel.locator('.lang-chip')).toHaveText(['Ukrainian']);
  await expect(parallel.locator('.block__note')).toHaveText('Parallel text follows the original, not this adaptation.');
  await page.screenshot({path: testInfo.outputPath('book-editions.png'), animations: 'disabled'});
});

test('guests can find a translation by another title and narrow the shelf to a kind of text', async ({page}) => {
  const ai = {...ukrainian, otherTitles: [original.title, 'Frankenstein ou le Prométhée moderne']};
  const human = {...ai, id: '01989f47-4c2a-7a10-9e5b-751983624a29', editionType: 'human_translation', editionSlug: 'human-uk', hasParallelTranslation: false};
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, route => new URL(route.request().url()).pathname.endsWith('/public/books')
    ? route.fulfill({json: [original, adapted, ai, human]})
    : route.fulfill({status: 401, json: {}}));
  await page.goto('/read');
  const results = page.locator('.cover-book');
  const adaptedOnly = page.getByRole('button', {name: 'Adapted', exact: true});
  // With a translator's work on the shelf beside the AI's, the button is named for both.
  const translations = page.getByRole('button', {name: 'Translations', exact: true});
  await adaptedOnly.click();
  await expect(results).toHaveAttribute('href', '/books/frankenstein-en-b2');
  await adaptedOnly.click();
  await translations.click();
  await page.getByRole('button', {name: /^Ukrainian/}).click();
  await page.locator('.search-field input').fill('FRANKENSTEIN OU');
  await expect(results).toContainText('Machine translation B2');
  await expect(results).toContainText('Human translation B2');
  // No list offers human translations alone any more: the shelf has none of its own.
  await expect(page.locator('.filters')).not.toContainText('Human');
  await page.getByRole('button', {name: 'Parallel text'}).click();
  await expect(results).toHaveAttribute('href', '/books/frankenstein-uk-b2');
  await expect(results).not.toContainText('Human translation');
  // Clearing the filters leaves the visitor at the shelf of the language they chose.
  await page.getByRole('button', {name: 'Clear filters'}).click();
  await expect(page.getByRole('button', {name: /^Ukrainian/})).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.search-field input')).toHaveValue('');
  await expect(results).toHaveCount(1);
  // Every Ukrainian text here is a translation, so that shelf offers no choice of kind at all.
  await expect(translations).toHaveCount(0);
  await page.getByRole('button', {name: 'Any language'}).click();
  await expect(translations).toHaveAttribute('aria-pressed', 'false');
  await expect(results).toHaveAttribute('href', '/books/frankenstein-en-c1');
});

test('a guest narrows the library by genre, and by where and when a story is set, on a phone too', async ({page}, testInfo) => {
  // What the works are about, in Thema's codes as the server sends them: every edition of a work carries the same.
  const monster = ['FKC', 'FLC', '1DFH', '1DFG', '3ML', 'FYD', 'FXN'];
  const forest = ['DD', 'FN', '1DTN', 'FXD', 'FXE'];
  const shelf = [{...original, subjects: monster}, {...adapted, subjects: monster}, {...ukrainian, subjects: monster}, {...lisova, subjects: forest}];
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, route => new URL(route.request().url()).pathname.endsWith('/public/books')
    ? route.fulfill({json: shelf})
    : route.fulfill({status: 401, json: {}}));
  await page.goto('/read');
  const titles = page.locator('.cover-book .cover-book__text strong');
  await expect(titles).toHaveCount(2);

  // Only names with a book under them are offered, each with the works it holds: three editions of Frankenstein are one work.
  const genres = page.getByRole('group', {name: 'Genre'});
  await expect(genres.getByRole('button')).toHaveText([/^Fairy tales & myths\s*1$/, /^Horror & ghost stories\s*1$/, /^Letters & diaries\s*1$/, /^Plays\s*1$/, /^Science fiction\s*1$/]);
  await genres.getByRole('button', {name: /^Plays/}).click();
  await expect(titles).toHaveText([lisova.title]);
  await genres.getByRole('button', {name: /^Plays/}).click();
  await expect(titles).toHaveCount(2);

  const places = page.getByLabel('Where the story is set');
  await expect(places.locator('option')).toHaveText(['Set anywhere', 'Germany · 1', 'Switzerland · 1', 'Ukraine · 1']);
  await places.selectOption({label: 'Switzerland · 1'});
  await expect(titles).toHaveText([original.title]);
  await expect(page.getByLabel('When the story is set').locator('option')).toHaveText(['Set in any time', '18th century · 1']);
  await page.getByLabel('Theme').selectOption({label: 'Love · 1'});
  await expect(page.locator('.ask-line--empty')).toContainText('Nothing under “Love” set in Switzerland.');
  await page.getByRole('button', {name: 'Clear filters'}).first().click();
  await expect(titles).toHaveCount(2);

  // A word the shelf files a book under finds it, as its title does.
  await page.locator('.search-field input').fill('horror');
  await expect(titles).toHaveText([original.title]);
  await page.locator('.search-field input').fill('');

  // The list the codes come from is named, as its licence asks.
  await expect(page.locator('.shelf-credit a')).toHaveAttribute('href', 'https://www.editeur.org/151/Thema');

  await page.setViewportSize({width: 390, height: 844});
  await expect(titles).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.screenshot({path: testInfo.outputPath('library-subjects-phone.png'), animations: 'disabled'});

  // On a phone the choices are a sheet behind one button, and the shelf answers them behind it (N6).
  const choices = page.locator('.filter-choices');
  await expect(choices).toBeHidden();
  await page.getByRole('button', {name: 'Filters'}).click();
  const sheet = page.getByRole('dialog', {name: 'Book filters'});
  await sheet.getByRole('button', {name: 'Under 100 pages'}).click();
  await sheet.getByRole('button', {name: 'Under 100 pages'}).click();
  await expect(sheet.getByRole('button', {name: 'Show 2 books'})).toBeVisible();
  await sheet.getByRole('button', {name: 'Originals'}).click();
  await page.screenshot({path: testInfo.outputPath('library-filters-phone.png'), animations: 'disabled'});
  await sheet.getByRole('button', {name: /^(Show|No) /}).click();
  await expect(choices).toBeHidden();
  await expect(page.getByRole('button', {name: 'Filters · 1'})).toBeFocused();
  await page.getByRole('button', {name: 'Filters · 1'}).click();
  await expect(sheet).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(choices).toBeHidden();
});
