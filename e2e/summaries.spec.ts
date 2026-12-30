import {expect, test} from '@playwright/test';

const book = {
  workSlug: 'a-carol', editionSlug: 'a-carol-en-original', title: 'A Christmas Carol',
  author: 'Charles Dickens', year: 1843, coverUrl: null,
};

test('a guest goes from the summaries list to an exact chapter past the front matter', async ({page}) => {
  await page.route('**/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/summaries')) return route.fulfill({json: [book]});
    if (path.endsWith('/public/summaries/a-carol')) return route.fulfill({json: {
      book, nutshell: 'Scrooge changes his mind.', chapters: [
        {sequence: 3, heading: 'Stave 1', recap: 'Marley visits.'},
        {sequence: 4, heading: 'Stave 2', recap: 'Scrooge sees his school.'},
      ],
    }});
    return route.fulfill({status: 401, json: {}});
  });
  await page.goto('/summaries');
  await page.getByRole('link', {name: /A Christmas Carol/}).click();
  await expect(page).toHaveTitle('A Christmas Carol summary by chapter | Almonium');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/summaries\/a-carol$/);
  await expect(page.getByText('Scrooge changes his mind.')).toBeVisible();
  await page.getByRole('combobox').selectOption('4');
  await expect(page.getByRole('heading', {name: 'Stave 2'})).toBeFocused();
  await expect(page.getByRole('link', {name: 'Read Stave 2'})).toHaveAttribute('href', '/books/a-carol-en-original/4');
  await page.getByRole('link', {name: /View book/}).click();
  await expect(page).toHaveURL(/\/books\/a-carol-en-original$/);
});

test('the shelf of summaries is searched, narrowed to a language and kept on the way back', async ({page}) => {
  const other = {...book, workSlug: 'amok', editionSlug: 'amok-de-original', title: 'Amok', author: 'Stefan Zweig', year: 1922, language: 'de'};
  let directoryRequests = 0;
  await page.route('**/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/summaries')) return route.fulfill({json: [{...book, language: 'en', translations: ['de', 'uk']}, other]});
    if (path.endsWith('/public/library')) {
      directoryRequests++;
      return route.fulfill({json: {authors: [{name: 'Charles Dickens', aliases: ['Boz'], works: ['a-carol']}], series: []}});
    }
    return route.fulfill({status: 401, json: {}});
  });
  await page.goto('/summaries');
  await expect(page.getByRole('status')).toHaveText('2 summaries');
  await expect(page.locator('.tile').first()).toContainText('also in German, Ukrainian');
  await expect(page.locator('.tile').last()).not.toContainText('also in');
  expect(directoryRequests).toBe(0);
  await page.getByRole('searchbox').fill('Boz');
  await expect(page.locator('.tile')).toContainText('A Christmas Carol');
  await page.getByRole('searchbox').fill('zweig');
  await expect(page.locator('.tile')).toHaveCount(1);
  await page.getByRole('searchbox').fill('nobody');
  await page.getByRole('button', {name: 'Clear filters'}).click();
  await expect(page.locator('.tile')).toHaveCount(2);
  await page.getByRole('button', {name: /Українська/}).click();
  await expect(page.locator('.tile')).toHaveCount(1);
  await expect(page.locator('.tile')).toHaveAttribute('href', '/summaries/a-carol/uk');
  await expect(page).toHaveURL(/lang=uk/);
  await page.locator('.tile').click();
  await expect(page).toHaveURL(/summaries\/a-carol\/uk/);
  await page.goBack();
  await expect(page.locator('.tile')).toHaveCount(1);
});

test('a long shelf renders covers near the viewport while keeping every title linked', async ({page}) => {
  const books = Array.from({length: 80}, (_, i) => ({...book, workSlug: 'book-' + i, title: 'Book ' + i}));
  await page.route('**/v1/**', route => new URL(route.request().url()).pathname.endsWith('/public/summaries')
    ? route.fulfill({json: books}) : route.fulfill({status: 401, json: {}}));
  await page.goto('/summaries');
  const tiles = page.locator('a.tile');
  await expect(tiles).toHaveCount(books.length);
  await expect(tiles.first().locator('app-book-cover')).toBeVisible();
  await expect(tiles.last().locator('app-book-cover')).toHaveCount(0);
  await tiles.last().scrollIntoViewIfNeeded();
  await expect(tiles.last().locator('app-book-cover')).toBeVisible();
});

test('a country block shows the same explanation as the book page', async ({page}) => {
  await page.route('**/v1/**', route => route.fulfill({
    status: route.request().url().includes('/public/summaries/') ? 451 : 401, json: {},
  }));
  await page.goto('/summaries/a-carol');
  await expect(page.getByRole('heading', {name: /available in your country/})).toBeVisible();
  await expect(page.locator('article')).toHaveCount(0);
});

test('a removed summary has no stale chapter links', async ({page}) => {
  await page.route('**/v1/**', route => route.fulfill({
    status: route.request().url().includes('/public/summaries/') ? 404 : 401, json: {},
  }));
  await page.goto('/summaries/withdrawn');
  await expect(page.getByRole('heading', {name: 'Summary unavailable'})).toBeVisible();
  await expect(page.locator('.chapter')).toHaveCount(0);
});

test('a Studio guide offers different lengths, characters, themes and the ending in the original language', async ({page}) => {
  await page.route('**/v1/**', route => route.request().url().includes('/public/summaries/a-carol')
    ? route.fulfill({json: {
      book, language: 'fr', nutshell: 'Une rencontre.', quick: 'Résumé court.', detailed: 'Résumé détaillé.',
      ending: 'Le dénouement.', characters: [{label: 'Scrooge', explanation: 'Un avare.'}],
      themes: [{label: 'Le partage', explanation: 'Une fête ensemble.'}],
      chapters: [{sequence: 0, heading: 'Le début', recap: 'Marley apparaît.'}],
    }}) : route.fulfill({status: 401, json: {}}));
  await page.goto('/summaries/a-carol');
  await expect(page.locator('article')).toHaveAttribute('lang', 'fr');
  for (const [label, text] of [
    ['Quick plot summary', 'Résumé court.'], ['Detailed summary', 'Résumé détaillé.'],
    ['Main characters', 'Un avare.'], ['Themes', 'Une fête ensemble.'], ['Ending explained', 'Le dénouement.'],
  ]) {
    await expect(page.getByText(text)).toBeHidden();
    await page.getByText(label, {exact: true}).click();
    await expect(page.getByText(text)).toBeVisible();
  }
  await expect(page.getByRole('link', {name: 'Read Le début'})).toHaveAttribute('href', '/books/a-carol-en-original/0');
});

test('a chapter can be read in the original or at an easier level, and the level told to us is only pointed out', async ({page}) => {
  let level: string | null = 'A2';
  await page.route('**/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/summaries/a-carol')) return route.fulfill({json: {
      book, language: 'en', nutshell: 'Scrooge changes his mind.',
      chapters: [{sequence: 3, heading: 'Stave 1', recap: 'Marley visits.'}],
      editions: [
        {editionSlug: 'a-carol-en-original', cefrLevel: 'C1'},
        {editionSlug: 'a-carol-b2', cefrLevel: 'B2'}, {editionSlug: 'a-carol-b1', cefrLevel: 'B1'},
      ],
    }});
    if (path.endsWith('/users/me') && level) return route.fulfill({json: {
      id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
      fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: false, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
      subscription: {name: 'FREE', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
      learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: level, active: true}],
      uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
    }});
    return route.fulfill({status: 401, json: {}});
  });
  await page.goto('/summaries/a-carol');
  const choices = page.locator('.read-at a');
  await expect(choices).toHaveText(['Original (C1)', 'B2', 'B1']);
  await expect(page.locator('.read-at .level--marked')).toHaveText('B1');
  await expect(page.locator('.mark-note')).toContainText('B1 is the level closest to yours.');
  await expect(page.getByRole('link', {name: 'Read Stave 1, original, C1'})).toHaveAttribute('href', '/books/a-carol-en-original/3');
  await expect(page.getByRole('link', {name: 'Read Stave 1, B1'})).toHaveAttribute('href', '/books/a-carol-b1/3');
  level = null;
  await page.reload();
  await expect(choices).toHaveText(['Original (C1)', 'B2', 'B1']);
  await expect(page.locator('.mark-note')).toHaveCount(0);
});
