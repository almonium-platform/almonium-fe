import {expect, Page, test} from '@playwright/test';

// The start page of Review: how many are due and the button. It never sorts the words by what each is being learned for.
const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: false, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'FREE', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};
const leeches = ['wretched', 'to abandon'].map((entry, index) => ({itemId: `01989f47-4c2a-7a10-9e5b-75198362510${index}`, entry, failedPromptType: 'MEANING_RECALL', failureCount: 4}));

async function routeReview(page: Page, summary: object) {
  await page.addInitScript(() => localStorage.setItem('current_language', JSON.stringify('EN')));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/users/me')) await route.fulfill({json: user});
    else if (path.endsWith('/public/csrf/token')) await route.fulfill({body: 'token'});
    else if (path.endsWith('/review/books/EN')) await route.fulfill({json: []});
    else if (path.endsWith('/summary/EN')) await route.fulfill({json: {sessionSize: 20, understandCount: 10, produceCount: 8, disambiguateCount: 5, ...summary}});
    else await route.fulfill({status: 404, json: {message: `Unexpected ${path}`}});
  });
}

for (const width of [1360, 390]) {
  test(`the start page asks for one thing at ${width}px`, async ({page}, testInfo) => {
    await page.setViewportSize({width, height: 800});
    await routeReview(page, {dueCount: 23, leechCount: 2, leeches});
    await page.goto('/review');

    await expect(page.getByRole('button', {name: 'Start', exact: true})).toBeVisible();
    await expect(page.locator('.leech-list strong')).toHaveText(['wretched', 'to abandon']);
    for (const name of ['Understand', 'Produce', 'Tell apart']) {
      await expect(page.getByRole('heading', {name})).toHaveCount(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({path: testInfo.outputPath('review.png')});
  });
}

test('with nothing stuck, the start page is the count and the button', async ({page}, testInfo) => {
  await routeReview(page, {dueCount: 23, leechCount: 0, leeches: []});
  await page.goto('/review');

  await expect(page.getByRole('button', {name: 'Start', exact: true})).toBeVisible();
  await expect(page.locator('.leeches')).toHaveCount(0);
  await page.screenshot({path: testInfo.outputPath('review.png')});
});

test('a book groups saved sentences, offers ungraded practice and starts its own queue', async ({page}) => {
  await routeReview(page, {dueCount: 1, leechCount: 0, leeches: []});
  const bookId = user.id;
  const word = {itemId: leeches[0].itemId, entry: 'lantern', meaning: 'ліхтар', chapter: 1, sequence: 0, context: 'A lantern glowed.'};
  let starts = 0;
  await page.route('**/review/books/EN', route => route.fulfill({json: [
    {bookId, title: 'Dracula', author: 'Bram Stoker', workSlug: 'dracula', editionSlug: 'dracula-en', saved: 2, due: 1},
  ]}));
  await page.route(`**/review/books/EN/${bookId}`, route => route.fulfill({json: [
    word, {...word, itemId: leeches[1].itemId, entry: 'light', sequence: 1},
  ]}));
  await page.route(`**/review/books/EN/${bookId}/sessions`, route => {
    expect(route.request().method()).toBe('POST');
    starts++;
    return route.fulfill({json: {sessionId: bookId, backlogCount: 1, items: [{
      itemId: word.itemId, promptId: bookId, intent: 'UNDERSTAND', promptType: 'MEANING_RECALL', prompt: 'lantern',
      sourceContext: word.context, language: 'EN', savedAt: '2026-12-30T00:00:00Z', seenCount: 1, hints: [],
    }]}});
  });
  await page.goto('/review');
  const books = page.locator('app-book-words');
  await books.getByText('2 saved · 1 due').click();
  await books.locator('summary').click();
  await expect(books.locator('summary')).toHaveCount(1);
  await expect(books.getByText('Open in book').first()).toHaveAttribute('href', /books\/dracula-en\/0\?passage=A%20lantern%20glowed/);
  await books.getByText('Practise these words').click();
  await expect(books.getByText('ліхтар')).toHaveCount(0);
  await books.getByText('Show meaning').click();
  await expect(books.getByText('ліхтар')).toBeVisible();
  await books.getByText('Next word').click();
  await expect(books.getByText('light', {exact: true})).toBeVisible();
  await books.getByText('Done').click();
  expect(starts).toBe(0);
  await books.getByText('Review due words').click();
  await expect(page.locator('app-book-words')).toHaveCount(0);
  expect(starts).toBe(1);
});
