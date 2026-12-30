import {expect, test} from '@playwright/test';

const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com',
  emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: false, admin: false, interests: [],
  notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'FREE', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};

const pending = {
  id: '1', username: 'tech', avatarUrl: null, premium: false, learning: ['EN'],
  relationshipId: '2', relationshipStatus: 'PENDING_OUTGOING',
};
const friend = {...pending, id: '3', username: 'teacher', relationshipId: '4', relationshipStatus: 'FRIENDS'};

test('People has one search field and only groups mixed results', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('current_language', JSON.stringify('EN')));
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const {pathname, searchParams} = new URL(route.request().url());
    if (pathname.endsWith('/users/me')) return route.fulfill({json: user});
    if (pathname.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
    if (pathname.endsWith('/relationships/search/all')) {
      return route.fulfill({json: searchParams.get('username') === 'tech' ? [pending] : [pending, friend]});
    }
    return route.fulfill({json: []});
  });

  await page.goto('/social');
  await page.getByRole('button', {name: 'New chat'}).click();
  const panel = page.locator('.people-panel');
  const search = panel.getByPlaceholder('Search people');
  await expect(panel.getByText('Search by username to add a friend.')).toBeVisible();
  await expect(panel.getByRole('button', {name: 'Search people'})).toHaveCount(0);

  await search.fill('tech');
  await expect(panel.getByText('Requested')).toBeVisible();
  await expect(panel.getByRole('button', {name: 'Requested'})).toHaveCount(0);
  await expect(panel.getByText('Everyone else')).toHaveCount(0);

  await page.setViewportSize({width: 320, height: 640});
  await search.fill('te');
  await expect(panel.getByText('Your friends')).toBeVisible();
  await expect(panel.getByText('Everyone else')).toBeVisible();
  const field = await panel.locator('.username-input').boundingBox();
  const avatar = await panel.locator('app-avatar').first().boundingBox();
  expect(avatar!.x).toBeCloseTo(field!.x, 0);
  await panel.getByRole('button', {name: 'Clear search'}).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
});
