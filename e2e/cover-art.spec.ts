import {expect, test} from '@playwright/test';

// Book Covers 1a/2a: a work with cover art is printed in one ink on paper; a work without carries its initial on that ink.
const frankenstein = {id: '01989f47-4c2a-7a10-9e5b-751983624a25', editionSlug: 'frankenstein-en-c1', workSlug: 'frankenstein', title: 'Frankenstein', author: 'Mary Shelley', language: 'EN', cefrLevel: 'C1', editionType: 'original', description: '', publicationYear: 1818, coverUrl: null, wordCount: 77706, progressPercentage: null, isTranslation: false, hasTranslation: false, hasParallelTranslation: false};
const emma = {...frankenstein, id: '01989f47-4c2a-7a10-9e5b-751983624a26', editionSlug: 'emma-en-c1', workSlug: 'emma', title: 'Emma', author: 'Jane Austen'};
// A 1x1 grey PNG: the treatment is CSS, so any image will do.
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==', 'base64');

test('a work with cover art is printed in its ink, and one without keeps the typographic cover', async ({page}, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('read_library_view', JSON.stringify('covers')));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/books')) await route.fulfill({json: [frankenstein, emma]});
    else if (path.endsWith('/public/covers')) await route.fulfill({json: [{workSlug: 'frankenstein', imageVersion: 'version-a', focusX: 45, focusY: 20}]});
    else if (path.endsWith('/public/covers/frankenstein/image')) await route.fulfill({contentType: 'image/png', body: pixel});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });

  await page.goto('/read');
  const tiles = page.locator('.book-shelf--library .cover-book');
  await expect(tiles).toHaveCount(2);

  const art = tiles.filter({hasText: 'Mary Shelley'}).locator('.art-cover');
  await expect(art).toHaveCount(1);
  const image = art.locator('.art-cover__image');
  await expect(image).toHaveCSS('object-position', '45% 20%');
  await expect(image).toHaveCSS('mix-blend-mode', 'multiply');
  await expect(image).toHaveAttribute('src', /\/public\/covers\/frankenstein\/image\?v=version-a$/);
  await expect(image).toHaveCSS('object-fit', 'cover');
  // One ink: the block's rule and the title are the colour the plate is screened with.
  const ink = await art.locator('.art-cover__ink').evaluate(element => getComputedStyle(element).backgroundColor);
  expect(await art.locator('.cover-name').evaluate(element => getComputedStyle(element).color)).toBe(ink);

  const plain = tiles.filter({hasText: 'Jane Austen'});
  await expect(plain.locator('.typographic-cover')).toHaveCount(1);
  await expect(plain.locator('.art-cover')).toHaveCount(0);
  await page.screenshot({path: testInfo.outputPath('cover-art.png'), animations: 'disabled'});
});

test('a cover far down the shelf is fetched only when the reader comes near it', async ({page}) => {
  // A phone's shelf is some 9,000 px tall; Chrome fetches lazy images up to about 3,000 px ahead.
  await page.setViewportSize({width: 390, height: 844});
  await page.addInitScript(() => localStorage.setItem('read_library_view', JSON.stringify('covers')));
  const books = Array.from({length: 42}, (_, i) => ({
    ...emma, id: `01989f47-4c2a-7a10-9e5b-${String(i).padStart(12, '0')}`, workSlug: `work-${i}`, editionSlug: `work-${i}-en-original`, title: `Book ${i}`,
  }));
  const fetched = new Set<string>();
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/books')) await route.fulfill({json: books});
    else if (path.endsWith('/public/covers')) await route.fulfill({json: books.map(book => ({workSlug: book.workSlug, imageVersion: 'v', focusX: 50, focusY: 50}))});
    else if (/\/public\/covers\/.+\/image$/.test(path)) {
      fetched.add(path);
      await route.fulfill({contentType: 'image/png', body: pixel});
    } else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });

  await page.goto('/read');
  const tiles = page.locator('.book-shelf--library .cover-book');
  await expect(tiles).toHaveCount(42);
  await expect.poll(() => fetched.size).toBeGreaterThan(0);
  const last = tiles.last();
  const slug = (await last.getAttribute('href'))!.split('/').pop()!.replace('-en-original', '');
  const path = '/v1/public/covers/' + slug + '/image';
  await expect(last.locator('app-book-cover')).toHaveCount(0);
  expect(fetched.has(path)).toBe(false);

  await last.scrollIntoViewIfNeeded();
  await expect(last.locator('.art-cover__image')).toHaveCount(1);
  await expect.poll(() => fetched.has(path)).toBe(true);
});

test('the landing showcases live illustrated works first and searches the whole public shelf', async ({page}) => {
  const bovary = {...emma, workSlug: 'madame-bovary', editionSlug: 'madame-bovary-fr-original', title: 'Madame Bovary'};
  const translated = {
    ...frankenstein, editionSlug: 'frankenstein-de-translation', title: 'Frankenstein auf Deutsch', language: 'DE',
    editionType: 'machine_translation', isTranslation: true,
  };
  const filler = Array.from({length: 14}, (_, i) => ({
    ...emma, workSlug: `work-${i}`, editionSlug: `work-${i}-en-original`, title: `Book ${i}`,
  }));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/books')) await route.fulfill({json: [bovary, ...filler, translated, frankenstein, emma]});
    else if (path.endsWith('/public/covers')) await route.fulfill({json: [{workSlug: 'frankenstein', imageVersion: 'version-a', focusX: 45, focusY: 20}]});
    else if (path.endsWith('/public/covers/frankenstein/image')) await route.fulfill({contentType: 'image/png', body: pixel});
    else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });

  await page.goto('/');
  await page.locator('#books').scrollIntoViewIfNeeded();
  const covers = page.locator('app-landing-books .roll-track .cover');
  await expect(covers).toHaveCount(28);
  await expect(covers.first()).toHaveAttribute('href', '/books/frankenstein-en-c1');
  await expect(covers.first().locator('.art-cover__image')).toHaveCSS('object-position', '45% 20%');
  await expect(covers.first().locator('.art-cover__image')).toHaveAttribute('src', /image\?v=version-a/);
  await expect(covers.nth(1).locator('.typographic-cover')).toHaveCount(1);
  await expect(covers.locator('.art-cover')).toHaveCount(2);

  const search = page.getByRole('searchbox', {name: 'Search for a book or an author'});
  await search.fill('Frankenstein auf Deutsch');
  await expect(page.getByRole('link', {name: /Frankenstein auf Deutsch/})).toHaveAttribute('href', '/books/frankenstein-de-translation');
  await search.fill('Emma');
  await expect(page.getByRole('link', {name: /Emma Jane Austen/})).toHaveAttribute('href', '/books/emma-en-c1');
});
