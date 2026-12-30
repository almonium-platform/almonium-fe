import {expect, Page, test} from '@playwright/test';

// A series page: the language is chosen once for the whole shelf, and a row says only what differs between its books.
const base = {author: 'Arthur Conan Doyle', language: 'EN', cefrLevel: 'C1', editionType: 'original', description: '', coverUrl: null, progressPercentage: null, isTranslation: false, hasTranslation: true, hasParallelTranslation: true};
const scarlet = {...base, id: '01989f47-4c2a-7a10-9e5b-751983624a25', editionSlug: 'scarlet-en-c1', workSlug: 'scarlet', title: 'A Study in Scarlet', publicationYear: 1887, wordCount: 43311, hook: 'A dead man waits in Brixton'};
const scarletEasy = {...scarlet, id: '01989f47-4c2a-7a10-9e5b-751983624a26', editionSlug: 'scarlet-en-b1', cefrLevel: 'B1', editionType: 'adaptation'};
const valley = {...base, id: '01989f47-4c2a-7a10-9e5b-751983624a27', editionSlug: 'valley-en-b2', workSlug: 'valley', title: 'The Valley of Fear', publicationYear: 1915, wordCount: 57517, cefrLevel: 'B2'};
const scarletUk = {...scarlet, id: '01989f47-4c2a-7a10-9e5b-751983624a28', editionSlug: 'scarlet-uk-b2', title: 'Етюд у багряних тонах', author: 'Артур Конан Дойл', language: 'UK', cefrLevel: 'B2', editionType: 'machine_translation', isTranslation: true};
const works = ['valley', 'scarlet'];
const library = {
  authors: [{slug: 'doyle', wikidataId: 'Q35610', name: 'Arthur Conan Doyle', aliases: [], description: 'British writer', guide: 'Start with the detective.', works}],
  series: [{slug: 'sherlock-holmes', name: 'Sherlock Holmes', order: 'independent', works, volumes: [
    {workSlug: 'scarlet'}, {catalogWorkId: 'missing', title: 'The Sign of Four', requestable: true}, {workSlug: 'valley'},
    {catalogWorkId: 'restricted', title: 'Restricted volume', requestable: false},
  ]}],
};

async function open(page: Page, address: string) {
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/books')) await route.fulfill({json: [valley, scarletUk, scarlet, scarletEasy]});
    else if (path.endsWith('/public/library/authors')) await route.fulfill({json: {
      authors: library.authors,
      titles: [valley, scarletUk, scarlet, scarletEasy].map(({workSlug, title, language, editionType}) => ({workSlug, title, language, editionType})),
    }});
    else if (path.endsWith('/public/library')) await route.fulfill({json: library});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });
  await page.goto(address);
}

for (const width of [1280, 390]) {
  test(`a series shows one language at a time, and says which books that language lacks, at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await open(page, '/works/series/sherlock-holmes');
    const books = page.locator('.book:has(.cover)');
    await expect(page.locator('.book h2')).toHaveText(['A Study in Scarlet', 'The Sign of Four', 'The Valley of Fear', 'Restricted volume']);
    await expect(page.getByRole('link', {name: /Request this book/})).toHaveAttribute('href', '/works/missing');

    await expect(page.locator('.head .facts')).toContainText('2 books on the shelf');
    await expect(page.locator('.years')).toHaveText('1887–1915');
    await expect(page.locator('.head').getByRole('link', {name: 'Arthur Conan Doyle'})).toHaveAttribute('href', '/works/authors/doyle');
    // Our own count of the books we have is not their number in the series, so no number is said.
    await expect(books.locator('h2')).toHaveText(['A Study in Scarlet', 'The Valley of Fear']);
    await expect(books.first().locator('.facts')).toHaveText(/1887.*174 pages/);
    await expect(books.first().locator('.edition')).toHaveText([/B1\s*Adapted/, /C1\s*Original/]);
    await expect(books.first().locator('h2 a')).toHaveAttribute('href', '/books/scarlet-en-c1');

    await page.getByRole('link', {name: /Українська/}).click();
    await expect(page).toHaveURL(/lang=uk/);
    await expect(books.locator('h2')).toHaveText(['Етюд у багряних тонах', 'The Valley of Fear']);
    await expect(books.first().locator('.edition')).toHaveText([/B2\s*Machine translation/]);
    await expect(books.last().locator('.absent')).toHaveText('Not in Ukrainian yet. Read it in English');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('an author page opens in the language the visitor browses in and links to the series', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('read_visitor_language', JSON.stringify('UK')));
  await open(page, '/works/authors/doyle');
  await expect(page.locator('.language--on')).toContainText('Українська');
  await expect(page.getByRole('link', {name: /Sherlock Holmes series/})).toHaveAttribute('href', '/works/series/sherlock-holmes');
  await expect(page.locator('.start')).toHaveCount(1);
  await expect(page.getByRole('link', {name: 'Follow author'})).toHaveAttribute('href', /returnUrl/);
  await expect(page.getByRole('link', {name: '← Authors'})).toHaveAttribute('href', '/authors');
  // The cover is a link, but hovering it must not underline the title printed on it.
  const cover = page.locator('a.cover').first();
  await cover.hover();
  await expect(cover).toHaveCSS('text-decoration-line', 'none');
});

for (const width of [1280, 390]) {
  test(`the series shelf shows covers, the author and how much is here, at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await open(page, '/series');
    const tile = page.locator('.tile');
    await expect(tile).toHaveCount(1);
    await expect(tile).toContainText('Sherlock Holmes');
    await expect(tile).toContainText('Arthur Conan Doyle');
    await expect(tile).toContainText('2 of 4 books here · start anywhere');
    await expect(tile.locator('.cover')).toHaveCount(2);
    await expect(page.getByRole('navigation', {name: 'Library'}).getByRole('link', {name: 'Series'})).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await tile.click();
    await expect(page.getByRole('link', {name: '← Series'})).toHaveAttribute('href', '/series');
  });
}

for (const width of [1280, 390]) {
  test(`the authors shelf is searched and narrowed to a language, and keeps that in the address, at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await open(page, '/authors');
    // The address begins like /auth, which has no header.
    await expect(page.locator('app-public-navbar')).toBeVisible();
    const tiles = page.locator('.tile');
    await expect(tiles).toHaveCount(1);
    await expect(tiles).toContainText('Arthur Conan Doyle');
    await expect(tiles).toContainText('2 books');
    await expect(page.getByRole('status')).toHaveText('1 author');

    await page.getByRole('button', {name: /Українська/}).click();
    await expect(page).toHaveURL(/lang=uk/);
    await expect(page.locator('h2.group')).toHaveText(/Translated into Ukrainian/);
    await expect(tiles).toContainText('Етюд у багряних тонах');
    await expect(tiles).toHaveAttribute('href', '/works/authors/doyle?lang=uk');

    await page.getByRole('searchbox').fill('tolstoy');
    await expect(page.getByText('No author matches.')).toBeVisible();
    await page.getByRole('button', {name: 'Clear filters'}).click();
    await expect(tiles).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('authors use one compact shelf and fetch portraits only near the viewport', async ({page}) => {
  const authors = Array.from({length: 100}, (_, i) => ({
    ...library.authors[0], slug: 'author-' + i, name: 'Author ' + i, portrait: 'Q' + i + '.jpg',
  }));
  const requests: string[] = [];
  await page.route('**/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/library/authors')) return route.fulfill({json: {authors, titles: [scarlet]}});
    if (path.endsWith('/public/books') || path.endsWith('/public/library')) requests.push(path);
    return route.fulfill({status: 404, json: {}});
  });
  await page.goto('/authors');
  const tiles = page.locator('.tile');
  await expect(tiles).toHaveCount(100);
  await expect(tiles.first().locator('img')).toHaveCount(1);
  await expect(tiles.last().locator('img')).toHaveCount(0);
  expect(requests).toEqual([]);
  await tiles.last().scrollIntoViewIfNeeded();
  await expect(tiles.last().locator('img')).toHaveCount(1);
});
