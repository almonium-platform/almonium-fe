import {expect, test} from '@playwright/test';
const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: false, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'FREE', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};

for (const width of [390, 1280]) {
  test(`solve a sample crossword and fill a saved passage at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 820});
    await page.addInitScript(() => localStorage.setItem('current_language', JSON.stringify('EN')));
    const cards = ['wind', 'rose', 'night', 'cloud'].map(entry => ({
      entry, language: 'EN', translations: [], sourceBookTitle: 'Weather',
      sourceContext: 'The wind rose in the night.',
    }));
    await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, route => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/users/me')) return route.fulfill({json: user});
      if (path.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
      if (path.endsWith('/cards/lang/EN')) return route.fulfill({json: cards});
      return route.fulfill({status: 404, json: {}});
    });
    await page.goto('/play');
    await page.getByText('Try a sample grid').click();
    const grid = page.locator('app-crossword');
    await grid.getByText(/Il fallait.*___/).click();
    await grid.getByText('Meaning', {exact: true}).click();
    await expect(grid.getByText('to wait')).toBeVisible();
    await page.keyboard.type('entendre');
    await expect(grid.getByText(/It means to hear/)).toBeVisible();
    await page.keyboard.type('attendre');
    await expect(grid.getByText('1 of 8 words')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await grid.getByText('Leave, keep progress').click();
    await page.getByText('Try a sample grid').click();
    await expect(grid.getByText('1 of 8 words')).toBeVisible();
    for (let i = 1; i < 8; i++) await grid.getByText('Reveal', {exact: true}).click();
    await expect(grid.getByText('Grid done')).toBeVisible();
    await grid.getByText('Back to Play').click();

    await page.getByText('Fill the gaps').click();
    const passage = page.locator('app-passage');
    await expect(passage.getByText('Weather')).toBeVisible();
    for (const word of ['cloud', 'wind', 'rose', 'night']) {
      await passage.getByText(word, {exact: true}).click();
      await passage.locator('.blank').first().click();
    }
    await expect(passage.getByText(/Passage complete · 1 missed/)).toBeVisible();
    await expect(passage.locator('p')).toHaveText('The wind rose in the night.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
