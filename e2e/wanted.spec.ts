import {expect, Page, Route, test} from '@playwright/test';

// Wanted books (W1, W3, W4): a search the shelf cannot answer lists the catalogue's rows under it; a member wants
// one, the toast says its place in line, and the Wanted page shows the queue.
const book = {id: '01989f47-4c2a-7a10-9e5b-751983624a25', editionSlug: 'dorian-gray-en', workSlug: 'the-picture-of-dorian-gray', title: 'The Picture of Dorian Gray', author: 'Oscar Wilde', language: 'EN', cefrLevel: 'C1', editionType: 'original', description: '', publicationYear: 1890, coverUrl: null, wordCount: 78000, progressPercentage: null, isTranslation: false, hasTranslation: false, hasParallelTranslation: false, languageVariants: []};
const dracula = {id: '01989f47-4c2a-7a10-9e5b-751983624a50', title: 'Dracula', originalTitle: null, originalLanguage: 'en', author: 'Bram Stoker', year: 1897, state: 'WANTABLE', workSlug: null, freeFrom: 1983, readers: 4, wantedByMe: false};
const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: true, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'Premium', limits: {MAX_FLUENT_LANGS: 3, MAX_BOOK_IMPORTS_ON_SHELF: 10}, type: 'MONTHLY', autoRenewal: true, startDate: '2026-01-01T00:00:00Z', endDate: '2027-01-01T00:00:00Z'},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};
const wanted = {
  beingPrepared: [{catalogWorkId: '01989f47-4c2a-7a10-9e5b-751983624a51', title: 'Emma', author: 'Jane Austen', language: 'EN', workSlug: null, rank: 1, readers: 9, wantedByMe: false, status: 'IN_PROGRESS'}],
  queue: [
    {catalogWorkId: dracula.id, title: 'Dracula', author: 'Bram Stoker', language: 'EN', workSlug: null, rank: 2, readers: 5, wantedByMe: true, status: 'OPEN'},
    {catalogWorkId: '01989f47-4c2a-7a10-9e5b-751983624a52', title: 'Pan Tadeusz', author: 'Adam Mickiewicz', language: 'EN', workSlug: 'pan-tadeusz', rank: 3, readers: null, wantedByMe: false, status: 'OPEN'},
  ],
  recentlyArrived: [{catalogWorkId: '01989f47-4c2a-7a10-9e5b-751983624a53', title: 'Persuasion', author: 'Jane Austen', language: 'EN', editionSlug: 'persuasion-en-b2', cefrLevel: 'B2', coverUrl: null, arrivedAt: '2026-10-01T00:00:00Z'}],
  mineCount: 1,
};

// What frees up next 1 January: five works by one author, two by another, one alone.
const dated = (id: string, title: string, author: string, year: number, readers: number | null = null) => ({id: `01989f47-4c2a-7a10-9e5b-7519836250${id}`, title, originalTitle: null, originalLanguage: 'de', author, year, state: 'UNDER_COPYRIGHT', workSlug: null, freeFrom: 2027, readers, wantedByMe: false, readerCountry: 'DE', readerFreeFrom: 2027, freeIn: [], series: null});
const comingFree = [
  dated('01', 'Mother Courage and Her Children', 'Bertolt Brecht', 1939, 6), dated('02', 'Life of Galileo', 'Bertolt Brecht', 1943, 4), dated('03', 'The Caucasian Chalk Circle', 'Bertolt Brecht', 1948),
  dated('04', 'Baal', 'Bertolt Brecht', 1923), dated('05', 'The Threepenny Novel', 'Bertolt Brecht', 1934),
  dated('06', 'Winnie-the-Pooh', 'A. A. Milne', 1926), dated('07', 'The House at Pooh Corner', 'A. A. Milne', 1928),
  dated('08', 'Annihilation of Caste', 'B. R. Ambedkar', 1936),
];

/** `first` answers the routes a test adds; it returns false to leave a request to the shared answers below. */
async function routeSignedIn(page: Page, wants: string[], first: (route: Route, path: string) => Promise<boolean> = async () => false) {
  await page.addInitScript(() => {
    localStorage.setItem('current_language', JSON.stringify('EN'));
    localStorage.setItem('read_library_view', JSON.stringify('covers'));
  });
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (await first(route, path)) return;
    if (path.endsWith('/users/me')) await route.fulfill({json: user});
    else if (path.endsWith('/public/csrf/token')) await route.fulfill({body: 'token'});
    else if (path.endsWith('/books/language/EN')) await route.fulfill({json: {continueReading: [], available: [book], favorites: []}});
    else if (path.endsWith('/book-imports')) await route.fulfill({json: []});
    else if (path.endsWith('/book-imports/quota')) await route.fulfill({json: {limit: 10, used: 0}});
    else if (path.endsWith('/books/orders')) await route.fulfill({json: []});
    else if (path.endsWith('/books/orders/quota')) await route.fulfill({json: {limit: 3, used: 0, periodStartsAt: '2026-10-01T00:00:00Z', periodEndsAt: '2026-11-01T00:00:00Z'}});
    else if (path.endsWith('/public/plans')) await route.fulfill({json: []});
    else if (path.endsWith('/public/catalog/search')) await route.fulfill({json: [dracula]});
    else if (path.endsWith('/books/wants') && request.method() === 'POST') {
      wants.push(request.postData() ?? '');
      await route.fulfill({status: 201, json: {catalogWorkId: dracula.id, language: 'EN', rank: 2, readers: 5}});
    } else if (path.endsWith('/books/wanted')) await route.fulfill({json: wanted});
    else if (path.endsWith('/public/catalog/coming-free')) await route.fulfill({json: comingFree});
    else await route.fulfill({status: 404, json: {message: `Unexpected ${path}`}});
  });
}

test('a guest searching for a book the shelf lacks sees the catalogue row, and is asked to sign in to want it', async ({page}, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('read_library_view', JSON.stringify('covers')));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/books')) await route.fulfill({json: [book]});
    else if (path.endsWith('/public/catalog/search')) await route.fulfill({json: [dracula]});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });

  await page.goto('/read');
  const shelf = page.locator('.book-shelf--library');
  await expect(shelf.locator('.cover-book')).toHaveCount(1);
  // The Wanted page is for members: a guest's shelf has no foot line.
  await expect(shelf.locator('.ask-line')).toHaveCount(0);

  await page.getByPlaceholder('Title or author').fill('Dracula');
  await expect(shelf.locator('.ask-line--empty')).toHaveText('Nothing on the shelf for ‘Dracula’.');
  const row = page.locator('.catalog-row');
  await expect(row).toContainText('Dracula');
  await expect(row.locator('.catalog-readers')).toHaveText('4 readers');
  await row.getByRole('button', {name: 'I want this'}).click();
  await expect(row.getByRole('link', {name: 'Sign in to want this book.'})).toBeVisible();
  await page.screenshot({path: testInfo.outputPath('w1-guest.png'), animations: 'disabled'});
});

test('a member wants a book from search, hears its place in line, and finds it on the Wanted page', async ({page}, testInfo) => {
  const wants: string[] = [];
  await routeSignedIn(page, wants);
  await page.goto('/read');
  const library = page.locator('.book-shelf--library');
  await library.locator('.shelf-end').scrollIntoViewIfNeeded();
  await expect(library.locator('.ask-line')).toHaveText('Missing a classic? Search for it and want it. Wanted');

  await page.getByPlaceholder('Title or author').fill('Dracula');
  const row = page.locator('.catalog-row');
  await row.getByRole('button', {name: 'I want this'}).click();
  expect(JSON.parse(wants[0])).toEqual({catalogWorkId: dracula.id, language: 'EN'});
  await expect(row.getByRole('button', {name: '✓ Wanted'})).toBeVisible();
  await expect(row.locator('.catalog-readers')).toHaveText('5 readers');
  const toast = page.locator('.wanted-toast');
  await expect(toast).toContainText('Added to Wanted. It’s 2nd in line.');
  await page.screenshot({path: testInfo.outputPath('w4-toast.png'), animations: 'disabled'});

  await toast.getByRole('link', {name: 'See the queue'}).click();
  await expect(page).toHaveURL(/\/read\/wanted$/);
  await expect(page.locator('h1')).toHaveText('Wanted');
  // One white card; what is being prepared is a grey block inside it, not a card of its own.
  await expect(page.locator('.wanted-card .prepared')).toContainText('Being prepared');
  await expect(page.locator('#queue-heading')).toHaveText('In line');
  const rows = page.locator('.wanted-row');
  await expect(rows.nth(0)).toContainText('Dracula');
  await expect(rows.nth(0).locator('.wanted-row__rank')).toHaveText('2');
  await expect(rows.nth(1).locator('.wanted-meta')).toHaveText('Adam Mickiewicz · English edition');
  await expect(page.getByRole('button', {name: 'Yours · 1'})).toBeVisible();
  // Every row leads somewhere: a wanted work to its page, an arrival to its book, with its own cover in miniature.
  await expect(rows.nth(0).locator('.wanted-row__link')).toHaveAttribute('href', `/works/${dracula.id}`);
  await expect(rows.nth(0).locator('.wanted-readers')).toHaveText('5 readers');
  await expect(rows.nth(0).getByRole('button', {name: '✓ Wanted'})).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(rows.nth(2).getByRole('link', {name: 'Read'})).toHaveAttribute('href', '/books/persuasion-en-b2');
  await expect(rows.nth(2).locator('.arrived-cover app-book-cover')).toHaveCount(1);
  // at this size the cover is its picture or initial alone: a title block would be cut off
  await expect(rows.nth(2).locator('.arrived-cover .cover-block')).toBeHidden();
  // Free on a date, by author: a group for five works, one row for two, a plain row for one; no spines.
  const free = page.locator('.coming-free');
  await expect(free.locator('.batch').first()).toContainText('Bertolt Brecht');
  await expect(free.locator('.batch').first().getByRole('button', {name: 'Tell me about all 5'})).toBeVisible();
  await expect(free.locator('.batch').first().locator('.batch__work')).toHaveCount(3);
  await expect(free.getByRole('button', {name: 'Show 2 more by Brecht'})).toBeVisible();
  await expect(free.getByRole('button', {name: 'Tell me about both'})).toBeVisible();
  await expect(free.locator('.outline-cover')).toHaveCount(0);
  await page.screenshot({path: testInfo.outputPath('w3-wanted.png'), animations: 'disabled', fullPage: true});
});

// The work pages (W15–W17, W19): every catalogue row opens one, and one status block sits where Start reading would.
const twilight = {id: '01989f47-4c2a-7a10-9e5b-751983624a60', title: 'Twilight', originalTitle: null, originalLanguage: 'en', author: 'Stephenie Meyer', year: 2005, state: 'UNDER_COPYRIGHT', workSlug: null, freeFrom: null, readers: null, wantedByMe: false, readerCountry: 'DE', readerFreeFrom: null, freeIn: [], series: {id: 'Q44523', title: 'Twilight', position: '1', size: 4}};
const pageOf = (work: object, more: object = {}) => ({work, editionSlug: null, rank: null, stagesDone: null, beingPrepared: false, openable: false, yearUnknown: false, meanwhile: [], ...more});
const holmes = {editionSlug: 'sherlock-holmes-en', workSlug: 'sherlock-holmes', title: 'The Adventures of Sherlock Holmes', author: 'Arthur Conan Doyle', cefrLevel: 'B2', levelProvisional: false, coverUrl: null};

test('a copyrighted work opens a book-shaped page that refuses plainly and offers the private import', async ({page}, testInfo) => {
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith(`/public/catalog/works/${twilight.id}/page`)) await route.fulfill({json: pageOf(twilight)});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });

  await page.goto(`/works/${twilight.id}`);
  await expect(page.getByRole('heading', {level: 1})).toHaveText('Twilight');
  await expect(page.locator('.work-meta')).toHaveText('Stephenie Meyer · 2005 · English');
  await expect(page.locator('.work-series')).toHaveText('Book 1 of 4 in the Twilight series');
  await expect(page.locator('.work-chip')).toHaveText('Under copyright');
  await expect(page.locator('.work-block')).toHaveText('We can’t offer this bookTwilight is under copyright and will be for decades. We could only publish it with a licence from its publisher, and we don’t expect to get one.');
  // No promise and no way to want it: only the reader's own copy.
  await expect(page.getByRole('button', {name: 'I want this'})).toHaveCount(0);
  await expect(page.locator('.work-card')).not.toContainText(/yet|coming soon/i);
  await expect(page).toHaveTitle('Twilight by Stephenie Meyer | Almonium');
  await page.screenshot({path: testInfo.outputPath('w15.png'), animations: 'disabled'});
  await page.getByRole('button', {name: 'Import your copy'}).click();
  await expect(page).toHaveURL(/\/auth#sign-up$/);
});

test('a wantable row is a link to its page, where a guest sees the want, the queue place and the same author’s books', async ({page}, testInfo) => {
  const hound = {...dracula, id: '01989f47-4c2a-7a10-9e5b-751983624a61', title: 'The Hound of the Baskervilles', author: 'Arthur Conan Doyle', year: 1902, readers: 4, readerCountry: 'DE', readerFreeFrom: null, freeIn: [], series: null};
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/books')) await route.fulfill({json: []});
    else if (path.endsWith('/public/catalog/search')) await route.fulfill({json: [hound]});
    else if (path.endsWith(`/works/${hound.id}/page`)) await route.fulfill({json: pageOf(hound, {rank: 2, openable: true, meanwhile: [holmes]})});
    else if (path.endsWith(`/works/${hound.id}/sources`)) await route.fulfill({json: [{kind: 'GUTENBERG', language: 'en', label: null, translation: false, pageUrl: 'https://www.gutenberg.org/ebooks/2852', downloadUrl: 'https://www.gutenberg.org/ebooks/2852.epub', status: 'FREE', shape: 'ok', preferred: true}]});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });

  // The row is not a dead end: its title leads to the work's page, and its button still acts in place.
  await page.goto('/read?q=hound');
  const row = page.locator('.catalog-row').filter({hasText: 'The Hound of the Baskervilles'});
  await expect(row.getByRole('button', {name: 'I want this'})).toBeVisible();
  await row.locator('.catalog-row__link').click();
  await expect(page).toHaveURL(new RegExp(`/works/${hound.id}$`));

  await expect(page.getByRole('heading', {level: 1})).toHaveText('The Hound of the Baskervilles');
  await expect(page.locator('.work-chip')).toHaveText('Not on the shelf yet');
  await expect(page.locator('.work-cover')).toHaveClass(/work-cover--dashed/);
  // A guest is not offered the live fetch; the want sits where Start reading would.
  await expect(page.locator('.work-block h2')).toHaveText('We can add this book');
  await expect(page.locator('.work-block')).toContainText('4 readers');
  await expect(page.locator('.work-block')).toContainText('2nd in the queue.');
  await expect(page.locator('.work-source__line')).toContainText('From Project Gutenberg');
  await expect(page.locator('.work-shelf__book')).toHaveAttribute('href', '/books/sherlock-holmes-en');
  await expect(page.locator('.work-shelf__meta')).toHaveText('Arthur Conan Doyle · B2');
  await page.screenshot({path: testInfo.outputPath('w16.png'), animations: 'disabled', fullPage: true});
  await page.getByRole('button', {name: 'I want this'}).click();
  await expect(page.locator('.work-note')).toHaveText('Sign in to want this book.');
});

test('a member reads the original now: the wait fills in on the page and ends in Start reading', async ({page}, testInfo) => {
  const hound = {...dracula, id: '01989f47-4c2a-7a10-9e5b-751983624a61', title: 'The Hound of the Baskervilles', author: 'Arthur Conan Doyle', year: 1902, readers: null, readerCountry: 'DE', readerFreeFrom: null, freeIn: [], series: null};
  const live = (state: string, step: string | null, more: object = {}) => ({preparationId: '01989f47-4c2a-7a10-9e5b-751983624a70', catalogWorkId: hound.id, language: 'EN', state, step, editionSlug: null, error: null, sourceKind: 'GUTENBERG', sourcePageUrl: 'https://www.gutenberg.org/ebooks/2852', ...more});
  const polls = [live('ARRIVING', 'CHAPTERS'), live('ARRIVING', 'SHELVING'), live('READY', null, {editionSlug: 'the-hound-en'})];
  let refuse = true;
  await routeSignedIn(page, [], async (route, path) => {
    if (path.endsWith(`/works/${hound.id}/page`)) await route.fulfill({json: pageOf(hound, {openable: true})});
    else if (path.endsWith(`/works/${hound.id}/sources`)) await route.fulfill({json: []});
    else if (path.endsWith('/books/the-hound-en/chapters')) await route.fulfill({json: [1, 2].map(sequence => ({id: hound.id, sequence, title: sequence === 1 ? 'Mr. Sherlock Holmes' : 'The Curse of the Baskervilles', analysisStatus: 'pending', cefrEstimate: null, descriptions: []}))});
    else if (path.endsWith('/books/live') && refuse) await route.fulfill({status: 429, json: {success: false, message: 'Several books are arriving right now; try again in a minute.', code: 'BUSY'}});
    else if (path.endsWith('/books/live')) await route.fulfill({json: live('ARRIVING', 'FETCHING')});
    else if (path.includes('/books/live/')) await route.fulfill({json: polls.length > 1 ? polls.shift() : polls[0]});
    else return false;
    return true;
  });

  await page.goto(`/works/${hound.id}`);
  await expect(page.locator('.work-block h2')).toHaveText('We can get this book now');
  // A refusal shows the server's sentence as it came; its code decides what sits under it (here, the same button).
  await page.getByRole('button', {name: 'Read the original'}).click();
  await expect(page.locator('.work-block__sentence')).toHaveText('Several books are arriving right now; try again in a minute.');
  await expect(page.getByRole('button', {name: 'I want this'})).toHaveCount(0);

  refuse = false;
  await page.getByRole('button', {name: 'Read the original'}).click();
  await expect(page.locator('.work-block h2')).toHaveText('Getting the book');
  await expect(page.locator('.live-row').first()).toContainText('Project Gutenberg');
  // Contents shows grey rows from the tap, and the chapters' own titles once the book is on the shelf.
  await expect(page.locator('.work-contents__bone')).toHaveCount(5);
  await page.screenshot({path: testInfo.outputPath('w19-wait.png'), animations: 'disabled'});
  // Nothing opens by itself: the block becomes Start reading, and the address becomes the book's own.
  await expect(page.getByRole('link', {name: 'Start reading'})).toHaveAttribute('href', '/books/the-hound-en', {timeout: 10_000});
  await expect(page).toHaveURL(/\/books\/the-hound-en$/);
  await expect(page.locator('.work-chips')).toContainText('Level not rated yet');
  await expect(page.locator('a.work-contents__row')).toHaveText(['1Mr. Sherlock Holmes', '2The Curse of the Baskervilles']);
  await expect(page.locator('.work-contents__bone')).toHaveCount(0);
  await page.screenshot({path: testInfo.outputPath('w19-ready.png'), animations: 'disabled', fullPage: true});
});

test('a member adds an original from its search row: Adding…, then Read, and a book nobody rated reads Not rated', async ({page}) => {
  const hound = {...dracula, id: '01989f47-4c2a-7a10-9e5b-751983624a61', title: 'The Hound of the Baskervilles', author: 'Arthur Conan Doyle', year: 1902, readers: null, readerCountry: 'DE', readerFreeFrom: null, freeIn: [], series: null};
  const fresh = {...book, id: '01989f47-4c2a-7a10-9e5b-751983624a80', editionSlug: 'kim-en', workSlug: 'kim', title: 'Kim', author: 'Rudyard Kipling', levelProvisional: true};
  const live = (state: string, more: object = {}) => ({preparationId: '01989f47-4c2a-7a10-9e5b-751983624a70', catalogWorkId: hound.id, language: 'EN', state, step: state === 'ARRIVING' ? 'SENTENCES' : null, editionSlug: null, error: null, sourceKind: 'GUTENBERG', sourcePageUrl: null, ...more});
  let polled = 0;
  await routeSignedIn(page, [], async (route, path) => {
    if (path.endsWith('/books/language/EN')) await route.fulfill({json: {continueReading: [], available: [book, fresh], favorites: []}});
    else if (path.endsWith('/public/catalog/search')) await route.fulfill({json: [hound]});
    else if (path.endsWith(`/works/${hound.id}/sources`)) await route.fulfill({json: [{kind: 'GUTENBERG', language: 'en', label: null, translation: false, pageUrl: 'https://www.gutenberg.org/ebooks/2852', downloadUrl: 'https://www.gutenberg.org/ebooks/2852.epub', status: 'FREE', shape: 'ok', preferred: true}]});
    else if (path.endsWith('/books/live')) await route.fulfill({json: live('ARRIVING')});
    else if (path.includes('/books/live/')) await route.fulfill({json: ++polled < 2 ? live('ARRIVING') : live('READY', {editionSlug: 'the-hound-en'})});
    else return false;
    return true;
  });

  await page.goto('/read');
  // W21: the level slot of a book added as it arrived says so, and a chosen level leaves it out.
  const tiles = page.locator('.book-shelf--library .cover-book');
  await expect(tiles.filter({hasText: 'Kim'}).locator('small')).toContainText('Not rated');
  await expect(tiles.filter({hasText: 'Kim'}).locator('small')).not.toContainText('C1');
  await page.locator('.filter-bar select').first().selectOption('C1');
  await expect(tiles.filter({hasText: 'Kim'})).toHaveCount(0);
  await page.locator('.filter-bar select').first().selectOption('Any level');

  await page.locator('.filter-bar input').fill('hound');
  const row = page.locator('.catalog-row').filter({hasText: 'The Hound of the Baskervilles'});
  await row.getByRole('button', {name: 'Add to the shelf'}).click();
  await expect(row.locator('.want-button--adding')).toHaveText('Adding…');
  await expect(row.getByRole('link', {name: 'Read'})).toHaveAttribute('href', '/books/the-hound-en', {timeout: 10_000});
});

// W11–W13: the editions a book does not have, in the reader's own languages.
const dorianPage = {...book, favorite: false, adaptsTo: 'C1', languageVariants: [{id: book.id, editionSlug: book.editionSlug, language: 'EN', editionType: 'original', cefrLevel: 'C1', sourceEditionSlug: null}]};

test('a free reader wants a translation from the book page, and is told what Premium adds once', async ({page}, testInfo) => {
  const wants: string[] = [];
  let wanted = false;
  await routeSignedIn(page, wants, async (route, path) => {
    if (path.endsWith('/users/me')) await route.fulfill({json: {...user, premium: false, subscription: {...user.subscription, name: 'FREE'}}});
    else if (path.endsWith(`/books/${book.editionSlug}/chapters`)) await route.fulfill({json: []});
    else if (path.endsWith(`/books/${book.editionSlug}`)) await route.fulfill({json: dorianPage});
    else if (path.endsWith(`/works/${book.workSlug}/wants`)) await route.fulfill({json: {catalogWorkId: dracula.id, languages: [{language: 'UK', readers: wanted ? 6 : 5, wantedByMe: wanted}]}});
    else if (path.endsWith('/books/wants') && route.request().method() === 'POST') {
      wanted = true;
      wants.push(route.request().postData() ?? '');
      await route.fulfill({status: 201, json: {catalogWorkId: dracula.id, language: 'UK', rank: 1, readers: 6}});
    } else return false;
    return true;
  });

  await page.goto(`/books/${book.editionSlug}`);
  const row = page.locator('.not-made__row');
  await expect(row.locator('.not-made__title')).toHaveText('Ukrainian translation');
  await expect(row.locator('.not-made__count')).toHaveText('5 readers');
  // A free reader is never offered Request; the Premium line shows once, under the rows.
  await expect(page.getByRole('button', {name: 'Request'})).toHaveCount(0);
  await expect(page.locator('.parallel__note', {hasText: 'Premium members can have an edition made'})).toHaveCount(1);
  // The ladder's floor: the original is at the lowest level this book holds up at.
  await expect(page.locator('.parallel__note', {hasText: 'is as simple as this book gets'})).toContainText('C1 is as simple as this book gets.');

  await row.getByRole('button', {name: 'I want this'}).click();
  expect(JSON.parse(wants[0])).toEqual({catalogWorkId: dracula.id, language: 'UK'});
  await expect(row.getByRole('button', {name: '✓ Wanted'})).toBeVisible();
  await expect(row.locator('.not-made__count')).toHaveText('6 readers');
  await page.screenshot({path: testInfo.outputPath('w11.png'), animations: 'disabled', fullPage: true});
});

test('a member with requests left has the edition made: the sheet says what it costs and that a failure returns it', async ({page}, testInfo) => {
  const ordered: string[] = [];
  await routeSignedIn(page, [], async (route, path) => {
    if (path.endsWith(`/books/${book.editionSlug}/chapters`)) await route.fulfill({json: []});
    else if (path.endsWith(`/books/${book.editionSlug}`)) await route.fulfill({json: dorianPage});
    else if (path.endsWith(`/works/${book.workSlug}/wants`)) await route.fulfill({json: {catalogWorkId: dracula.id, languages: []}});
    else if (path.endsWith('/books/orders/quota')) await route.fulfill({json: {limit: 3, used: 1, periodStartsAt: '2026-11-01T00:00:00Z', periodEndsAt: '2026-12-01T00:00:00Z'}});
    else if (path.endsWith(`/books/${book.id}/language/UK/orders`)) {
      ordered.push(route.request().method());
      await route.fulfill({status: 201, json: {}});
    } else return false;
    return true;
  });

  await page.goto(`/books/${book.editionSlug}`);
  const row = page.locator('.not-made__row');
  await expect(row.locator('.not-made__title')).toHaveText('Ukrainian translation');
  // no Premium line for a member
  await expect(page.locator('.parallel__note', {hasText: 'Premium members'})).toHaveCount(0);
  await row.getByRole('button', {name: 'Request'}).click();
  const sheet = page.locator('.sheet');
  await expect(sheet.locator('.sheet__title')).toHaveText('Have The Picture of Dorian Gray made in Ukrainian?');
  await expect(sheet.locator('.sheet__copy')).toHaveText('This uses 1 of your 2 requests left this month. When it’s ready it goes on the shelf for everyone, and we’ll tell you. If we can’t make it, you get the request back.');
  await page.screenshot({path: testInfo.outputPath('w13.png'), animations: 'disabled'});
  await sheet.getByRole('button', {name: 'Request'}).click();
  await expect.poll(() => ordered).toEqual(['POST']);
});

test('the reader says once, above chapter one, where an unchecked text came from, and lets the reader report it (W22)', async ({page}, testInfo) => {
  const id = '01989f47-4c2a-7a10-9e5b-751983624a77';
  const chapters = [1, 2].map(sequence => ({id, sequence, title: sequence === 1 ? 'Mr. Sherlock Holmes' : 'The Curse of the Baskervilles', analysisStatus: 'pending', cefrEstimate: null, descriptions: []}));
  const metadata = {id, editionSlug: 'hound-en', workSlug: 'hound', title: 'The Hound of the Baskervilles', author: 'Arthur Conan Doyle', description: '', publicationYear: 1902, coverUrl: null, wordCount: 59000, progressPercentage: null, isTranslation: false, hasTranslation: false, hasParallelTranslation: false, languageVariants: [], language: 'EN', cefrLevel: 'C1', levelProvisional: true, arrivedFrom: 'GUTENBERG', arrivedAt: new Date().toISOString()};
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/hound-en/chapters')) await route.fulfill({json: chapters});
    else if (path.endsWith('/hound-en/text')) await route.fulfill({contentType: 'text/html', body: chapters.map(chapter => `<section class="chapter"><h2 id="chapter-${chapter.sequence}" class="chapter-title">${chapter.title}</h2><p>Mr. Sherlock Holmes, who was usually very late in the mornings, was seated at the breakfast table.</p></section>`).join('')});
    else if (path.endsWith('/hound-en')) await route.fulfill({json: metadata});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });

  await page.goto('/books/hound-en/1');
  const line = page.locator('.chapter-head__unchecked');
  await expect(line).toContainText('This text came from Project Gutenberg today and nobody has checked it yet.');
  await page.screenshot({path: testInfo.outputPath('w22.png'), animations: 'disabled'});
  await line.getByRole('button', {name: 'Report a problem'}).click();
  await expect(page.locator('app-rights-report')).toBeVisible();
  await page.keyboard.press('Escape');

  // nowhere else: chapter two has no such line
  await page.goto('/books/hound-en/2');
  await expect(page.locator('.chapter-head__place')).toContainText('Chapter 2 of 2');
  await expect(page.locator('.chapter-head__unchecked')).toHaveCount(0);
});

test('requesting from a translation uses the original and distinguishes same-level companions', async ({page}) => {
  const source = {...dorianPage.languageVariants[0], id: '01989f47-4c2a-7a10-9e5b-751983624a65', language: 'DE', editionSlug: 'source-de', aligned: true};
  const second = {...source, id: '01989f47-4c2a-7a10-9e5b-751983624a66', editionType: 'adaptation', editionSlug: 'adapted-de'};
  const translated = {...dorianPage, editionType: 'human_translation', isTranslation: true, originalId: book.id,
    languageVariants: [source, second, {...dorianPage.languageVariants[0], editionType: 'human_translation'}]};
  const ordered: string[] = [];
  await routeSignedIn(page, [], async (route, path) => {
    if (path.endsWith(`/books/${book.editionSlug}/chapters`)) await route.fulfill({json: []});
    else if (path.endsWith(`/books/${book.editionSlug}`)) await route.fulfill({json: translated});
    else if (path.endsWith(`/works/${book.workSlug}/wants`)) await route.fulfill({json: {catalogWorkId: dracula.id, languages: []}});
    else if (path.endsWith('/books/orders/quota')) await route.fulfill({json: {limit: 3, used: 0, periodStartsAt: '2026-11-01T00:00:00Z', periodEndsAt: '2026-12-01T00:00:00Z'}});
    else if (path.endsWith('/language/UK/orders')) {
      ordered.push(path);
      await route.fulfill({status: 201, json: {}});
    } else return false;
    return true;
  });
  await page.goto(`/books/${book.editionSlug}`);
  const parallel = page.getByRole('region', {name: 'Parallel text'});
  await expect(parallel.locator('.lang-chip')).toHaveText(['German · Original · C1', 'German · Adapted · C1']);
  await page.locator('.not-made__row').getByRole('button', {name: 'Request'}).click();
  await page.locator('.sheet').getByRole('button', {name: 'Request'}).click();
  await expect.poll(() => ordered).toEqual([`/v1/books/${source.id}/language/UK/orders`]);
});
