import {expect, test} from '@playwright/test';

test('an operator confirms the selected account before adding English reviews', async ({page}) => {
  const target = {id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com'};
  const operator = {
    id: '01989f47-4c2a-7a10-9e5b-751983624a31', username: 'admin', email: 'admin@example.com',
    hidden: false, avatarUrl: null, background: null, premium: false, streamChatToken: 'token',
    notifications: {socialEmails: true, bookEmails: true}, admin: true, emailVerified: true, setupStep: 'COMPLETED', uiLang: 'en', fluentLangs: ['UK'],
    learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a32', language: 'EN', selfReportedLevel: 'B1', active: true}], interests: [], tags: [],
    subscription: {name: 'FREE', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
  };
  const writes: string[] = [];
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/users/me')) await route.fulfill({json: operator});
    else if (path.endsWith('/public/csrf/token')) await route.fulfill({body: 'token'});
    else if (path.endsWith('/ops/users')) await route.fulfill({json: target});
    else if (path.endsWith('/auth/session/recent')) {
      await route.fulfill({json: {success: true, message: new Date(Date.now() + 60000).toISOString()}});
    } else if (path.endsWith('/review/seed-english')) {
      writes.push(request.method() + ' ' + path);
      await route.fulfill({json: {added: 63, skipped: 1, reviews: 159}});
    } else await route.fulfill({status: 404, json: {message: 'Unavailable in test'}});
  });
  await page.goto('/ops');
  await page.getByRole('region', {name: 'Find a user'}).getByPlaceholder('user@example.com').fill(target.email);
  await page.getByRole('button', {name: 'Look up user'}).click();
  const add = page.getByRole('button', {name: 'Add sample English reviews'});
  await add.click();
  const confirm = page.locator('.ops-confirm').filter({hasText: target.email});
  await confirm.getByRole('button', {name: 'Cancel'}).click();
  await add.click();
  expect(writes).toEqual([]);
  await confirm.getByRole('button', {name: 'Yes, add reviews'}).click();
  await expect(page.getByText('Added 63 words and 159 reviews', {exact: false})).toBeVisible();
  expect(writes).toEqual(['POST /v1/ops/users/' + target.id + '/review/seed-english']);
});
