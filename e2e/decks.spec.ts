import {expect, test} from '@playwright/test';
const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: false, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'FREE', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};

const catalogue = {
  starters: [{title: 'First verbs', rules: {level: ['A1']}}],
  facets: [
    {id: 'level', name: 'Level', options: [{id: 'A1', name: 'A1'}, {id: 'A2', name: 'A2'}]},
    {id: 'topic', name: 'Topic', options: [{id: 'drinks', name: 'Drinks'}]},
  ],
};
const item = {key: 'a-key', word: 'drink', definition: 'to take liquid into your mouth', translation: 'пити',
  pos: 'VERB', level: 'A1', example: 'I drink tea.'};

for (const width of [390, 1280]) {
  test(`build a deck and keep just one meaning at ${width}px`, async ({page}, testInfo) => {
    let saved: object[] = [];
    let failCount = false;
    await page.setViewportSize({width, height: 820});
    await page.addInitScript(() => localStorage.setItem('current_language', JSON.stringify('EN')));
    await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path.endsWith('/users/me')) return route.fulfill({json: user});
      if (path.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
      if (path.endsWith('/study-decks/EN/count')) {
        if (failCount) return route.fulfill({status: 503, json: {}});
        const {rules} = request.postDataJSON();
        if (rules.topic) return route.fulfill({json: {words: 1, meanings: 1}});
        if (rules.level.length === 2) return route.fulfill({json: {words: 1250, meanings: 1650}});
        if (rules.level[0] === 'A2') return route.fulfill({json: {words: 0, meanings: 0}});
        return route.fulfill({json: {words: 1, meanings: 2}});
      }
      if (path.endsWith('/study-decks/EN/search')) {
        expect(request.postDataJSON().fluent).toBe('UK');
        return route.fulfill({json: {items: [item], total: 1, kept: []}});
      }
      if (path.endsWith('/study-decks/EN') && request.method() === 'GET') {
        return route.fulfill({json: {catalogue, active: true, saved}});
      }
      if (path.endsWith('/study-decks/EN')) {
        const body = request.postDataJSON();
        expect(body).toEqual({title: 'Tea time', rules: {level: ['A1', 'A2'], topic: ['drinks']}});
        saved = [{...body, id: 'one'}];
        return route.fulfill({json: saved[0]});
      }
      if (path.endsWith('/cards')) {
        expect(request.postDataJSON().senseKey).toBe(item.key);
        return route.fulfill({json: {entry: 'drink', language: 'EN', translations: [{id: 'tr', translation: 'пити'}]}});
      }
      return route.fulfill({status: 404, json: {}});
    });
    await page.goto('/decks');
    const button = (name: string) => page.getByRole('button', {name, exact: true});
    await page.getByText('First verbs').click();
    await button('Edit filters').click();
    const count = page.getByRole('dialog').getByRole('status');
    await expect(count).toHaveText('1 word · 2 meanings');
    await button('Clear all').click();
    await expect(count).toHaveCount(0);
    await button('A2').click();
    await expect(count).toHaveText('0 words · 0 meanings');
    failCount = true;
    await button('A1').click();
    await expect(count).toHaveText('Count unavailable');
    await expect(button('See matches')).toBeEnabled();
    failCount = false;
    await button('A2').click();
    await page.getByLabel('Deck name').fill('Tea time');
    await button('A2').click();
    await expect(count).toHaveText('1,250 words · 1,650 meanings');
    await page.getByLabel('Search filters').fill('Drinks');
    await button('Drinks').click();
    await expect(count).toHaveText('1 word · 1 meaning');
    await page.screenshot({path: testInfo.outputPath('builder.png')});
    await button('See matches').click();
    await button('Save deck').click();
    await expect(page.getByText('Saved', {exact: true})).toBeVisible();
    await button('Practise').click();
    await expect(page.getByText(item.definition)).toHaveCount(0);
    await button('Show meaning').click();
    await expect(page.getByText(item.definition)).toBeVisible();
    await button('Keep for review').click();
    await expect(page.locator('.kept')).toBeVisible();
    await page.screenshot({path: testInfo.outputPath('practice.png')});
    await button('Finish').click();
    await page.reload();
    await expect(page.getByText('Tea time')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
