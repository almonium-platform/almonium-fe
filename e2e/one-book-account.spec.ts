import {expect, Page, test} from '@playwright/test';

// The one-book account (G21): what the shelf shows before there is a shelf.
const book = {id: '01989f47-4c2a-7a10-9e5b-751983624a25', editionSlug: 'frankenstein-en-b2', workSlug: 'frankenstein', title: 'Frankenstein; or, the Modern Prometheus', author: 'Mary Shelley', language: 'EN', cefrLevel: 'B2', editionType: 'adaptation', description: '', publicationYear: 1818, coverUrl: null, wordCount: 76295, chapterCount: 24, progressPercentage: 26, currentChapter: 7, isTranslation: false, hasTranslation: false, hasParallelTranslation: false, languageVariants: []};
const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: true, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'Premium', limits: {MAX_FLUENT_LANGS: 3, MAX_BOOK_IMPORTS_ON_SHELF: 10}, type: 'MONTHLY', autoRenewal: true, startDate: '2026-01-01T00:00:00Z', endDate: '2027-01-01T00:00:00Z'},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};
const readyOrder = {id: '01989f47-4c2a-7a10-9e5b-751983624a40', bookId: book.id, bookTitle: book.title, bookEditionSlug: book.editionSlug, language: 'UK', status: 'READY', createdAt: '2026-08-12T10:00:00Z', seenAt: '2026-09-01T10:00:00Z'};

async function routeSignedIn(page: Page, shelf: {continueReading: object[]; available: object[]}, orders: object[] = []) {
  await page.addInitScript(() => {
    localStorage.setItem('current_language', JSON.stringify('EN'));
    localStorage.setItem('read_library_view', JSON.stringify('covers'));
  });
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/users/me')) await route.fulfill({json: user});
    else if (path.endsWith('/public/csrf/token')) await route.fulfill({body: 'token'});
    else if (path.endsWith('/books/language/EN')) await route.fulfill({json: {...shelf, favorites: []}});
    else if (path.endsWith('/book-imports')) await route.fulfill({json: []});
    else if (path.endsWith('/book-imports/quota')) await route.fulfill({json: {limit: 10, used: 0}});
    else if (path.endsWith('/books/orders')) await route.fulfill({json: orders});
    else if (path.endsWith('/books/orders/quota')) await route.fulfill({json: {limit: 3, used: 1, periodStartsAt: '2026-09-01T00:00:00Z', periodEndsAt: '2026-10-01T00:00:00Z'}});
    else if (path.endsWith('/public/plans')) await route.fulfill({json: []});
    else await route.fulfill({status: 404, json: {message: `Unexpected ${path}`}});
  });
}

test('one open book stands in Reading and on the Library shelf, and nothing else renders', async ({page}, testInfo) => {
  await routeSignedIn(page, {continueReading: [book], available: []}, [readyOrder]);
  await page.goto('/read');

  // Reading is a shortcut into the shelf, not a partition of it: the book appears twice.
  await expect(page.locator('.continue-card')).toHaveCount(1);
  const library = page.locator('.book-shelf--library');
  await expect(library.locator('.cover-book')).toHaveCount(1);
  await expect(library.locator('.kicker')).toHaveText('Library · 1');
  // The foot line waits for the reader to reach the end of the shelf, which here is below the fold.
  await library.locator('.shelf-end').scrollIntoViewIfNeeded();
  await expect(library.locator('.ask-line')).toHaveText('Missing a classic? Search for it and want it. Wanted');

  // Gone against the old build: the header counter, the Yours shelf, the Clear filters button, the requests card.
  await expect(page.locator('.read-header .quota')).toHaveCount(0);
  await expect(page.locator('.book-shelf--yours')).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Clear filters'})).toHaveCount(0);
  await expect(page.locator('.requests-card')).toHaveCount(0);
  await expect(page.locator('.notice-card')).toHaveCount(0);

  await expect(page.locator('app-personal-shelf .tabs button')).toHaveText(['Reading', 'Favourites', 'Finished', 'Recent']);
  await page.screenshot({path: testInfo.outputPath('g21-one-book.png'), animations: 'disabled', fullPage: true});
});

test('filters that empty the shelf leave one line with Clear filters; a catalogue with nothing leaves Almo searching', async ({page}, testInfo) => {
  await routeSignedIn(page, {continueReading: [], available: [book]});
  await page.goto('/read');
  const library = page.locator('.book-shelf--library');
  await expect(library.locator('.cover-book')).toHaveCount(1);

  // No level to choose: the shelf holds B1 to C2, and the list used to offer A1 and A2.
  await expect(page.locator('.filters')).not.toContainText('Any level');
  const short = page.getByRole('button', {name: 'Under 100 pages'});
  await short.click();
  await page.getByRole('button', {name: 'Parallel text'}).click();
  const empty = library.locator('.ask-line--empty');
  await expect(empty).toHaveText('Nothing of under 100 pages with parallel text. Clear filters');
  await expect(library.locator('.kicker')).toHaveText('Library');
  await page.screenshot({path: testInfo.outputPath('g18-empty-filters.png'), animations: 'disabled'});
  await empty.getByRole('button', {name: 'Clear filters'}).click();
  await expect(library.locator('.cover-book')).toHaveCount(1);
  await expect(short).toHaveAttribute('aria-pressed', 'false');
});

test('a shelf language with no books yet shows Almo searching and one ask line, not the foot line twice', async ({page}, testInfo) => {
  await routeSignedIn(page, {continueReading: [], available: []});
  await page.goto('/read');
  const library = page.locator('.book-shelf--library');
  await expect(library.locator('.almo-empty__pose')).toBeVisible();
  await expect(library.locator('.almo-empty .ask-line')).toHaveText('Nothing in English yet. Search for a book you’d like to read. See what readers want.');
  await expect(library.locator('.ask-line')).toHaveCount(1);
  await expect(page.getByRole('button', {name: 'Clear filters'})).toHaveCount(0);
  await page.screenshot({path: testInfo.outputPath('g21-empty-catalogue.png'), animations: 'disabled'});
});

test('a reader with a level gets the Recommended order: their level, one up, one down, shortest first', async ({page}) => {
  const at = (title: string, cefrLevel: string, wordCount: number) => ({...book, id: `01989f47-4c2a-7a10-9e5b-${String(wordCount).padStart(12, '0')}`, editionSlug: title.toLowerCase(), workSlug: title.toLowerCase(), title, cefrLevel, wordCount, progressPercentage: null, currentChapter: null});
  await routeSignedIn(page, {continueReading: [], available: [at('Austen', 'C2', 1000), at('Bronte', 'A2', 2000), at('Carroll', 'B2', 3000), at('Dickens', 'B1', 9000), at('Eliot', 'B1', 4000)]});
  await page.goto('/read');

  const library = page.locator('.book-shelf--library');
  await expect(page.locator('.sort-select option').first()).toHaveText('Recommended');
  await expect(library.locator('.cover-book__text strong')).toHaveText(['Eliot', 'Dickens', 'Carroll', 'Bronte', 'Austen']);
});

test('a started translation obeys the same filters as the rest of the library', async ({page}) => {
  const started = {...book, editionType: 'machine_translation', isTranslation: true, otherTitles: ['Le roman'], hasParallelTranslation: true};
  const adaptation = {...book, id: user.id, editionSlug: 'novel-b1', progressPercentage: null, cefrLevel: 'B1'};
  await routeSignedIn(page, {continueReading: [started], available: [adaptation]});
  await page.goto('/read');
  const adapted = page.getByRole('button', {name: 'Adapted', exact: true});
  await expect(adapted).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.continue-card')).toHaveCount(1);
  await adapted.click();
  await expect(page.locator('.continue-card')).toHaveCount(0);
  await expect(page.locator('.cover-book')).toHaveAttribute('href', '/books/novel-b1');
  await adapted.click();
  await page.getByRole('button', {name: 'Machine translations'}).click();
  await page.locator('.search-field input').fill('le roman');
  await page.getByRole('button', {name: 'Parallel text'}).click();
  await expect(page.locator('.continue-card')).toHaveCount(1);
  await expect(page.locator('.cover-book')).toHaveAttribute('href', '/books/frankenstein-en-b2');
});

test('a peek stays in Recent and removing, restoring and clearing history preserve the place', async ({page}) => {
  const data = {continueReading: [] as object[], available: [book] as object[], recent: [book.id]};
  await routeSignedIn(page, data);
  await page.route('**/books/*/shelf?*', async route => {
    const add = new URL(route.request().url()).searchParams.get('action') === 'ADD';
    data.continueReading = add ? [book] : [];
    data.available = add ? [] : [book];
    await route.fulfill({status: 204});
  });
  await page.route('**/books/language/EN/recent', async route => {
    expect(route.request().method()).toBe('DELETE');
    data.recent = [];
    await route.fulfill({status: 204});
  });
  await page.goto('/read');
  const shelf = page.locator('app-personal-shelf');
  const button = (name: string) => shelf.getByRole('button', {name, exact: true});
  await expect(shelf.locator('article')).toHaveCount(0);
  await button('Recent').click();
  await shelf.locator('.more').click();
  await button('Add to shelf').click();
  await button('Reading').click();
  await expect(shelf.locator('article')).toContainText('26%');
  await shelf.locator('.more').click();
  await button('Remove from shelf').click();
  await expect(shelf.locator('article')).toHaveCount(0);
  await button('Undo').click();
  await expect(shelf.locator('article')).toContainText('26%');
  await button('Recent').click();
  page.once('dialog', dialog => dialog.accept());
  await button('Clear history').click();
  await expect(shelf.locator('article')).toHaveCount(0);
  await button('Reading').click();
  await expect(shelf.locator('article')).toContainText('26%');
});

test('the bookmark stays beside the reading button when other book actions wrap', async ({page}) => {
  await routeSignedIn(page, {continueReading: [], available: [book]});
  await page.route(`**/public/books/${book.editionSlug}`, route => route.fulfill({json: book}));
  await page.route(`**/books/${book.id}/language/EN`, route => route.fulfill({json: {...book, onShelf: false, favorite: true, progressPercentage: 0}}));
  await page.goto(`/books/${book.editionSlug}`);
  const actions = page.locator('.book-head__actions');
  const shelf = actions.getByRole('button', {name: 'Add to shelf'});
  await expect(actions.getByText('Have it made in Ukrainian')).toBeVisible();
  await expect(shelf).toBeVisible();
  const bookmark = actions.getByRole('button', {name: 'Remove from favourites'});
  await expect(bookmark).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  for (const width of [1125, 720, 375, 320]) {
    await page.setViewportSize({width, height: 900});
    const read = await actions.getByText('Start reading').boundingBox();
    const icon = await bookmark.boundingBox();
    expect(icon!.y).toBeCloseTo(read!.y, 0);
    expect(icon!.x).toBeGreaterThan(read!.x + read!.width);
    if (width === 1125) expect((await shelf.boundingBox())!.y).toBeCloseTo(read!.y, 0);
  }
});

test('a member can find Os Maias without switching learner and keep the choice across library tabs', async ({page}) => {
  await routeSignedIn(page, {continueReading: [book], available: []});
  const maias = {...book, id: user.id, editionSlug: 'os-maias-pt-original', workSlug: 'os-maias', title: 'Os Maias', language: 'PT', author: 'Eça de Queirós'};
  const titles = [book, maias];
  const authors = titles.map(b => ({name: b.author, works: [b.workSlug], slug: b.workSlug, aliases: [], description: ''}));
  await page.route('**/public/books', route => route.fulfill({json: titles}));
  await page.route('**/public/library', route => route.fulfill({json: {authors, series: authors.map(a => ({...a, order: 'ordered'}))}}));
  await page.route('**/public/library/authors', route => route.fulfill({json: {authors, titles}}));
  await page.route('**/public/summaries', route => route.fulfill({json: titles.map(b => ({...b, year: b.publicationYear}))}));
  await page.goto('/read');
  const tab = (name: string) => page.getByRole('navigation', {name: 'Library'}).getByText(name, {exact: true}).click();
  const any = page.getByRole('button', {name: 'Any language', exact: true});
  await expect(page.locator('.filter-group--languages').getByRole('button', {name: /^English/})).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.search-field input').fill('Os Maias');
  await page.getByRole('button', {name: 'Search all languages'}).click();
  await expect(page.locator('.cover-book')).toHaveAttribute('href', '/books/os-maias-pt-original');
  await tab('Summaries');
  await expect(any).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', {name: /^Português/}).click();
  for (const name of ['Authors', 'Series']) {
    await tab(name);
    await expect(page.locator('.tile')).toHaveCount(1);
    await expect(page.locator('.tile')).toContainText(maias.author);
  }
  await tab('Books');
  await expect(page.locator('.cover-book')).toHaveAttribute('href', '/books/os-maias-pt-original');
  await any.click();
  await expect(page.locator('.continue-card')).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem('current_language'))).toBe('"EN"');
});
