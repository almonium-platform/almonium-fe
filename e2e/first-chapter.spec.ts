import {expect, Page, test} from '@playwright/test';

// A level published as its first chapter: its end asks for the rest instead of closing the book. A guest is sent to
// sign up and the ask is made on the way back; a member asks in one tap. Every request is answered here.
const bookId = '01989f47-4c2a-7a10-9e5b-751983624b25';
const original = {id: '01989f47-4c2a-7a10-9e5b-751983624b24', editionSlug: 'colomba-fr', language: 'FR', cefrLevel: 'C1', editionType: 'original', aligned: false};
const sample = {chapters: 1, of: 21, next: 2};
const adapted = {id: bookId, editionSlug: 'colomba-fr-b1', language: 'FR', cefrLevel: 'B1', editionType: 'adaptation', sourceEditionSlug: 'colomba-fr', aligned: false, sample};
const book = {
  id: bookId, editionSlug: 'colomba-fr-b1', workSlug: 'colomba', title: 'Colomba', author: 'Prosper Mérimée', language: 'FR', cefrLevel: 'B1', editionType: 'adaptation',
  description: '', publicationYear: 1840, coverUrl: null, wordCount: 1900, chapterCount: 1, progressPercentage: 40, currentChapter: 1, sample,
  isTranslation: false, hasTranslation: false, hasParallelTranslation: false, languageVariants: [adapted, original],
};
const chapters = [{id: bookId, sequence: 1, title: 'I', analysisStatus: 'complete', cefrEstimate: 'B1', descriptions: []}];
const text = `<section class="chapter"><h2 class="chapter-title" id="chapter-1">I</h2>${'<p>Le colonel et sa fille regardaient la mer sans parler.</p>'.repeat(30)}<p>Le lendemain, le bateau partit pour la Corse.</p></section>`;
const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624b30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: false, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'Free', limits: {MAX_FLUENT_LANGS: 1}, type: 'MONTHLY', autoRenewal: null, startDate: '2026-01-01T00:00:00Z', endDate: '2027-01-01T00:00:00Z'},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624b31', language: 'FR', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};

async function serve(page: Page, signedIn: boolean, sampled: object = book): Promise<string[]> {
  const calls: string[] = [];
  let asked = false;
  await page.addInitScript(() => localStorage.setItem('current_language', JSON.stringify('FR')));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/users/me')) await route.fulfill(signedIn ? {json: user} : {status: 401, json: {message: 'Anonymous'}});
    else if (path.endsWith('/public/csrf/token')) await route.fulfill({body: 'token'});
    else if (path.endsWith('/public/books/colomba-fr-b1/chapters')) await route.fulfill({json: chapters});
    else if (path.endsWith('/public/books/colomba-fr-b1/text')) await route.fulfill({contentType: 'text/html', body: text});
    else if (path.endsWith('/public/books/colomba-fr-b1')) await route.fulfill({json: sampled});
    else if (path.includes('/vocabulary')) await route.fulfill({json: {chapterId: bookId, chapterSequence: 1, language: 'fr', status: 'unavailable', words: []}});
    else if (path.endsWith(`/books/${bookId}/rest`)) {
      if (request.method() !== 'GET') { asked = request.method() === 'PUT'; calls.push(request.method()); }
      await route.fulfill({json: {asked}});
    } else if (path.endsWith('/certificate')) { calls.push('certificate'); await route.fulfill({status: 409, json: {message: 'Only the first chapter of this book is here.'}}); }
    else if (path.endsWith(`/books/${bookId}`)) await route.fulfill({json: {progressPercentage: 40, language: 'FR', languageVariants: []}});
    else if (path.endsWith('/cards/lang/FR')) await route.fulfill({json: []});
    else if (path.endsWith('/progress')) await route.fulfill({status: 204});
    else await route.fulfill({status: 404, json: {message: `Unexpected ${path}`}});
  });
  return calls;
}

const toTheEnd = (page: Page) => page.locator('.reader-content-wrapper').evaluate(element => element.scrollTo(0, element.scrollHeight));

test('a guest at the end of the first chapter is asked to sign up for the rest', async ({page}, testInfo) => {
  await serve(page, false);
  await page.goto('/books/colomba-fr-b1/1');
  const ask = page.getByRole('region', {name: 'That was chapter 1 of 21.'});
  await toTheEnd(page);
  await expect(ask).toContainText('The rest is not at B1 yet: we write it when readers ask for it. Create a free account');
  await expect(ask.getByRole('link', {name: 'Read on in the original'})).toHaveAttribute('href', '/books/colomba-fr/2');
  // the one ask: the general invitation steps aside
  await expect(page.locator('.chapter-end__account')).toHaveCount(0);
  await page.screenshot({path: testInfo.outputPath('first-chapter-guest.png'), animations: 'disabled'});
  await page.setViewportSize({width: 390, height: 844});
  await toTheEnd(page);
  await page.screenshot({path: testInfo.outputPath('first-chapter-guest-mobile.png'), animations: 'disabled'});

  await ask.getByRole('button', {name: 'Sign up free for the rest'}).click();
  await expect(page).toHaveURL(/\/auth#sign-up$/);
  expect(await page.evaluate(() => sessionStorage.getItem('almonium.returnPath'))).toBe('/books/colomba-fr-b1/1?rest=1');
});

test('back with an account, the ask is made once and can be taken back', async ({page}, testInfo) => {
  const calls = await serve(page, true);
  await page.goto('/books/colomba-fr-b1/1?rest=1');
  const ask = page.getByRole('region', {name: 'That was chapter 1 of 21.'});
  await toTheEnd(page);
  await expect(ask.getByRole('status')).toContainText('You asked for the rest.');
  await expect(page).toHaveURL(/\/books\/colomba-fr-b1\/1$/);
  await page.screenshot({path: testInfo.outputPath('first-chapter-asked.png'), animations: 'disabled'});

  await ask.getByRole('button', {name: 'I changed my mind'}).click();
  await ask.getByRole('button', {name: 'Ask for the rest'}).click();
  await expect(ask.getByRole('status')).toBeVisible();
  // the end of a first chapter is not the end of the book: no certificate is asked for
  expect(calls).toEqual(['PUT', 'DELETE', 'PUT']);
});

test('a story out of a collection is called one, wherever it stands in the book', async ({page}, testInfo) => {
  await serve(page, false, {...book, sample: {...sample, of: 8, next: 4, oneStory: true}});
  await page.goto('/books/colomba-fr-b1');
  await expect(page.getByText('One story from this book')).toBeVisible();
  await page.goto('/books/colomba-fr-b1/1');
  const ask = page.getByRole('region', {name: 'That was one story from this book.'});
  await toTheEnd(page);
  await expect(ask).toContainText('The rest of its stories is not at B1 yet: we write it when readers ask for it. Create a free account');
  await expect(ask.getByRole('link', {name: 'Read on in the original'})).toHaveAttribute('href', '/books/colomba-fr/4');
  await page.screenshot({path: testInfo.outputPath('one-story-guest.png'), animations: 'disabled'});
});
