import {expect, test} from '@playwright/test';

const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: true, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'PREMIUM', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};

// Stub both Stream transports. A successful send can reach the composer before the socket echo.
test('Almo can answer a delivered message without resending it', async ({page}) => {
  const me = {id: user.id, name: user.username, role: 'user', mutes: [], channel_mutes: [], total_unread_count: 0};
  user.streamChatToken = 'header.' + Buffer.from(JSON.stringify({user_id: me.id})).toString('base64url') + '.signature';
  const almo = {id: 'almo', name: 'Almo', role: 'user'};
  const id = 'almo_' + me.id + '_en';
  const cid = 'private:' + id;
  const date = new Date().toISOString();
  const members = [me, almo].map(user => ({user_id: user.id, user, role: 'member', pinned_at: date}));
  const channel = {
    id, cid, type: 'private', name: 'Almo · English', created_at: date, updated_at: date,
    last_message_at: date, member_count: 2, own_capabilities: ['send-message', 'read-events', 'typing-events'],
    config: {name: 'private', max_message_length: 5000, commands: [], read_events: true, typing_events: true},
  };
  const message = {id: 'delivered', cid, text: 'Hello', user: me, type: 'regular', created_at: date, updated_at: date};
  const state = {channel, members, membership: members[0], messages: [message], read: [], watcher_count: 1, pinned_messages: []};
  const replies: string[] = [];
  const sends: string[] = [];
  let emit: (event: object) => void;
  await page.routeWebSocket(/.*/, ws => {
    if (!ws.url().includes('stream')) return;
    emit = event => ws.send(JSON.stringify({created_at: new Date().toISOString(), ...event}));
    emit({type: 'health.check', connection_id: 'connection', me});
  });
  await page.route(/getstream|stream-io/, route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/channels')) {
      // Show the row once Social has switched from the initial query to its inbox.
      const filter = route.request().postDataJSON().filter_conditions;
      return route.fulfill({json: {channels: filter.hidden === false || filter.cid ? [state] : []}});
    }
    if (path.endsWith('/query')) return route.fulfill({json: state});
    if (path.endsWith('/message')) {
      const sent = route.request().postDataJSON().message;
      sends.push(sent.id);
      const delivered = {...message, ...sent, user: me, created_at: new Date().toISOString()};
      if (sends.length === 2) emit({type: 'message.new', cid, user: me, message: delivered});
      return route.fulfill({json: {message: delivered}});
    }
    return route.fulfill({json: {app: {}}});
  });
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/users/me')) return route.fulfill({json: user});
    if (path.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
    if (path.endsWith('/almo/chats')) return route.fulfill({json: [
      {cid, language: 'EN', name: channel.name, placeholder: 'Write in English', openers: [{text: 'Tell me about your day'}]},
    ]});
    if (path.endsWith('/almo/chats/EN/replies')) {
      replies.push(request.postDataJSON().userMessageId);
      if (replies.length === 1) return route.fulfill({status: 503, json: {}});
      return route.fulfill({json: {replyMessageId: 'answer', ceilingReached: false}});
    }
    return route.fulfill({json: []});
  });
  await page.goto('/social');
  await page.locator('.almo-row').first().click();
  const ask = page.getByRole('button', {name: 'Ask Almo to reply'});
  await expect(ask).toBeVisible();
  await expect(page.getByText('Nothing said yet')).toBeHidden();
  expect(replies).toEqual([]);
  await ask.click();
  await expect(page.getByText('Almo couldn’t reply.')).toBeVisible();
  await ask.click();
  await expect(page.locator('.almo-reply')).toBeHidden();
  expect(replies).toEqual(['delivered', 'delivered']);
  expect(sends).toEqual([]);
  await page.getByRole('button', {name: 'Tell me about your day'}).click();
  await expect.poll(() => replies.length).toBe(3);
  expect(sends).toHaveLength(1);
  expect(replies[2]).toEqual(sends[0]);
  const composer = page.getByPlaceholder('Write in English');
  await composer.fill('What are your plans?');
  await composer.press('Enter');
  await expect.poll(() => sends.length).toBe(2);
  await expect.poll(() => replies.slice(2)).toEqual(sends);
  emit!({
    type: 'message.new', cid, user: almo,
    message: {...message, id: 'answer', text: 'I plan to travel.', user: almo, created_at: new Date().toISOString()},
  });
  await expect(page.getByText('I plan to travel.').last()).toBeVisible();
  await expect(page.locator('.almo-reply')).toBeHidden();
  expect(replies.slice(2)).toEqual(sends);

  // A second tab receives the learner's own message too, without a local send.
  emit!({
    type: 'message.new', cid, user: me,
    message: {...message, id: 'other-tab', text: 'Another question', created_at: new Date().toISOString()},
  });
  await expect(ask).toBeVisible();
  expect(replies.slice(2)).toEqual(sends);
});
