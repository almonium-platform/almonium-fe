import {expect, Page, test} from '@playwright/test';

const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: true, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'PREMIUM', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};

// Stub both Stream transports. A successful send can reach the composer before the socket echo.
async function openChat(page: Page, history: 'empty' | 'unanswered' | number = 'unanswered',
                        options: {free?: boolean; nextReplyAt?: string; afterSend?: string; refused?: boolean} = {}) {
  const allowance = {dailyLimit: options.free ? 10 : 60, nextReplyAt: options.nextReplyAt ?? null};
  const me = {id: user.id, name: user.username, role: 'user', mutes: [], channel_mutes: [], total_unread_count: 0};
  user.streamChatToken = 'header.' + Buffer.from(JSON.stringify({user_id: me.id})).toString('base64url') + '.signature';
  const almo = {id: 'almo', name: 'Almo', role: 'user'};
  const id = 'almo_' + me.id + '_en';
  const cid = 'private:' + id;
  const empty = history === 'empty';
  const lastReply = typeof history === 'number';
  const date = new Date(Date.now() - (lastReply ? history * 60_000 : 0)).toISOString();
  const members = [me, almo].map(user => ({user_id: user.id, user, role: 'member', pinned_at: date}));
  const channel = {
    id, cid, type: 'private', name: 'Almo · English', created_at: date, updated_at: date,
    last_message_at: empty ? null : date, member_count: 2, own_capabilities: ['send-message', 'read-events', 'typing-events'],
    config: {name: 'private', max_message_length: 5000, commands: [], read_events: true, typing_events: true},
  };
  const message = {id: 'delivered', cid, text: 'Hello', user: lastReply ? almo : me, type: 'regular', created_at: date, updated_at: date};
  const state = {channel, members, membership: members[0], messages: empty ? [] : [message], read: [], watcher_count: 1, pinned_messages: []};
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
      return route.fulfill({json: {channels: [state]}});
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
    if (path.endsWith('/users/me')) return route.fulfill({json: options.free
      ? {...user, premium: false, subscription: {...user.subscription, name: 'FREE'}} : user});
    if (path.endsWith('/almo/chats/allowance')) return route.fulfill({json: allowance});
    if (path.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
    if (path.endsWith('/almo/chats')) return route.fulfill({json: [
      {cid, allowance, language: 'EN', name: channel.name, placeholder: 'Write in English', openers: [{text: 'Tell me about your day'}]},
    ]});
    if (path.endsWith('/almo/chats/EN/replies')) {
      expect(request.postDataJSON().bridge).toBe('UK');
      replies.push(request.postDataJSON().userMessageId);
      if (history === 'unanswered' && replies.length === 1) return route.fulfill({status: 503, json: {}});
      return route.fulfill({json: {
        replyMessageId: options.refused ? null : 'answer', ceilingReached: !!options.refused,
        allowance: {...allowance, nextReplyAt: options.afterSend ?? null},
      }});
    }
    return route.fulfill({json: []});
  });
  // Social replaces its initial channel query with the inbox after the search debounce.
  const inbox = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/channels') &&
    response.request().postDataJSON()?.filter_conditions?.hidden === false);
  await page.goto('/social');
  await inbox;
  await page.locator('.almo-row').first().click();
  if (!options.nextReplyAt) await expect(page.getByPlaceholder('Write in English')).toBeVisible();
  return {emit: emit!, cid, me, almo, message, replies, sends};
}

test('Almo can answer a delivered message without resending it', async ({page}) => {
  const {replies, sends} = await openChat(page);
  await expect(page.getByRole('group', {name: 'Ways to start'})).toBeHidden();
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
});

test('Almo previews one complete reply until the chat message arrives', async ({page}) => {
  await page.addInitScript(() => {
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method: string, url: string | URL, ...args: unknown[]) {
      if (String(url).endsWith('/replies?stream=true')) {
        Object.assign(window, {preview: (data: string) => {
          Object.defineProperty(this, 'responseText', {configurable: true, value: data});
          this.dispatchEvent(new ProgressEvent('progress', {loaded: data.length}));
          Reflect.deleteProperty(this, 'responseText');
        }});
      }
      return Reflect.apply(open, this, [method, url, ...args]);
    };
  });
  const {emit, cid, almo, message, sends} = await openChat(page, 'empty');
  const text = 'I like walking by the river.';
  const line = JSON.stringify({preview: text}) + '\n';
  let finish!: () => void;
  const pending = new Promise<void>(resolve => finish = resolve);
  await page.route('**/almo/chats/EN/replies?stream=true', async route => {
    await pending;
    await route.fulfill({contentType: 'application/x-ndjson', body: line + '{"replyMessageId":"answer","ceilingReached":false}\n'});
  });
  const composer = page.getByPlaceholder('Write in English');
  await composer.fill('Where do you like to walk?');
  await composer.press('Enter');
  await expect(page.getByText('Almo is replying…')).toBeVisible();
  const progress = (part: string) => page.evaluate(data => (window as Window & {preview(data: string): void}).preview(data), part);
  await progress(line.slice(0, -4));
  await expect(page.locator('.almo-preview')).toHaveCount(0);
  await progress(line);
  await expect(page.locator('.almo-preview')).toHaveText(text);
  emit({type: 'message.new', cid, user: almo, message: {...message, id: 'answer', text, user: almo, created_at: new Date().toISOString()}});
  await expect(page.locator('.almo-text').last()).toHaveText(text);
  await expect(page.locator('.almo-preview')).toHaveCount(0);
  const receipt = page.waitForResponse('**/almo/chats/EN/replies?stream=true');
  finish();
  await receipt;
  // The inbox also shows the latest text. Count only the conversation.
  await expect(page.locator('.almo-text, .almo-preview').filter({hasText: text})).toHaveCount(1);
  expect(sends).toHaveLength(1);
});

test('an interrupted Almo preview leaves the original message retryable', async ({page}) => {
  const {sends} = await openChat(page);
  await page.route('**/almo/chats/EN/replies?stream=true', route => route.fulfill({
    contentType: 'application/x-ndjson', body: '{"preview":"Hello!"}\n{"error":"unavailable"}\n',
  }));
  const ask = page.getByRole('button', {name: 'Ask Almo to reply'});
  await ask.click();
  await expect(page.getByText('Almo couldn’t reply.')).toBeVisible();
  await expect(ask).toBeVisible();
  expect(sends).toEqual([]);
});

test('the first send hides starters and new messages request one reply', async ({page}) => {
  const {emit, cid, me, almo, message, replies, sends} = await openChat(page, 'empty');
  const ask = page.getByRole('button', {name: 'Ask Almo to reply'});
  const starters = page.getByRole('group', {name: 'Ways to start'});
  await expect(starters).toBeVisible();
  await page.getByRole('button', {name: 'Tell me about your day'}).click();
  await expect(starters).toBeHidden();
  await expect.poll(() => replies.length).toBe(1);
  expect(sends).toHaveLength(1);
  expect(replies[0]).toEqual(sends[0]);
  const composer = page.getByPlaceholder('Write in English');
  await composer.fill('What are your plans?');
  await composer.press('Enter');
  await expect.poll(() => sends.length).toBe(2);
  await expect.poll(() => replies).toEqual(sends);
  emit({
    type: 'message.new', cid, user: almo,
    message: {...message, id: 'answer', text: 'I plan to travel.', user: almo, created_at: new Date().toISOString()},
  });
  await expect(page.locator('.almo-text').last()).toHaveText('I plan to travel.');
  await expect(starters).toBeHidden();
  await expect(page.locator('.almo-reply')).toBeHidden();
  expect(replies).toEqual(sends);

  // A second tab receives the learner's own message too, without a local send.
  emit({
    type: 'message.new', cid, user: me,
    message: {...message, id: 'other-tab', text: 'Another question', created_at: new Date().toISOString()},
  });
  await expect(ask).toBeVisible();
  expect(replies).toEqual(sends);
});

test('a recent reply keeps starters hidden until returning after a break', async ({page}) => {
  const {sends, replies, message} = await openChat(page, 29);
  const starters = page.getByRole('group', {name: 'Ways to start'});
  await expect(page.locator('.almo-text')).toHaveText('Hello');
  await expect(starters).toBeHidden();
  await page.clock.setFixedTime(new Date(Date.parse(message.created_at) + 30 * 60_000));
  await expect(starters).toBeHidden();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(starters).toBeVisible();
  const composer = page.getByPlaceholder('Write in English');
  await composer.fill('Hello again');
  await expect(starters).toBeHidden();
  await composer.press('Enter');
  await expect.poll(() => sends.length).toBe(1);
  await expect.poll(() => replies).toEqual(sends);
  await expect(starters).toBeHidden();
});

test('an older thread offers starters on opening without sending anything', async ({page}) => {
  const {sends, replies} = await openChat(page, 31);
  await expect(page.getByRole('group', {name: 'Ways to start'})).toBeVisible();
  expect(sends).toEqual([]);
  expect(replies).toEqual([]);
});

test('a Free learner sees when to come back immediately after the tenth reply', async ({page}, testInfo) => {
  const next = new Date(Date.now() + 3_600_000).toISOString();
  const {sends, replies, emit, almo, message, cid} = await openChat(page, 'empty', {free: true, afterSend: next});
  await page.getByRole('button', {name: 'Tell me about your day'}).click();
  await expect(page.locator('.almo-limit time')).toHaveAttribute('datetime', next);
  emit({type: 'message.new', cid, user: almo, message: {...message, id: 'answer', text: 'A fine day.', user: almo, created_at: new Date().toISOString()}});
  await expect(page.locator('.almo-limit')).toContainText('10 Almo replies');
  await expect(page.getByPlaceholder('Write in English')).toBeHidden();
  await expect(page.locator('.almo-text').last()).toHaveText('A fine day.');
  await page.screenshot({path: testInfo.outputPath('free-limit.png')});
  expect(sends).toHaveLength(1);
  expect(replies).toEqual(sends);
});

test('a full Premium account can read history and the composer returns automatically', async ({page}) => {
  await page.clock.install();
  const next = new Date(Date.now() + 15_000).toISOString();
  const {sends, replies} = await openChat(page, 31, {nextReplyAt: next});
  await expect(page.locator('.almo-limit')).toContainText('60 Almo replies');
  await expect(page.locator('.almo-limit time')).toHaveAttribute('datetime', next);
  await expect(page.getByPlaceholder('Write in English')).toBeHidden();
  await expect(page.getByRole('group', {name: 'Ways to start'})).toBeHidden();
  await expect(page.locator('.almo-text')).toHaveText('Hello');
  await page.clock.fastForward(16_000);
  await expect(page.getByPlaceholder('Write in English')).toBeVisible();
  await expect(page.locator('.almo-limit')).toBeHidden();
  expect(sends).toEqual([]);
  expect(replies).toEqual([]);
});

test('a send refused after another device used the final reply can be retried when the limit lifts', async ({page}) => {
  await page.clock.install();
  const next = new Date(Date.now() + 15_000).toISOString();
  const {sends, replies} = await openChat(page, 'empty', {free: true, refused: true, afterSend: next});
  await page.getByRole('button', {name: 'Tell me about your day'}).click();
  await expect(page.locator('.almo-limit')).toBeVisible();
  const retry = page.getByRole('button', {name: 'Ask Almo to reply'});
  await expect(retry).toBeHidden();
  await page.clock.fastForward(16_000);
  await expect(retry).toBeVisible();
  expect(replies).toEqual(sends);
  expect(sends).toHaveLength(1);
});

test('tap a word in Almo’s answer for its Reader card, hold for the whole reply', async ({page}, testInfo) => {
  const {emit, cid, almo, message, sends, replies} = await openChat(page);
  const lookups: URLSearchParams[] = [];
  const observations: {source: string; kind: string; entries: string[]}[] = [];
  await page.route('**/public/discover/lookup/EN/UK?*', route => {
    const params = new URL(route.request().url()).searchParams;
    lookups.push(params);
    const entry = params.get('entry');
    return route.fulfill({json: {
      entry, language: 'EN', translationLanguage: 'UK', provider: 'lexicon', frequency: null,
      pronunciations: [], homophones: [], senses: [{
        index: 1, headword: entry, partOfSpeech: 'noun', transcription: null, translations: [entry === 'bank' ? 'берег' : 'річка'],
        definition: 'a place by water', cefr: 'A1', examples: [],
      }],
    }});
  });
  await page.route('**/v1/encounters', route => {
    observations.push(route.request().postDataJSON());
    return route.fulfill({status: 204});
  });
  const text = 'A new day. 🌊 The bank by the river is my favourite bank.';
  const translation = 'Новий день.';
  emit({
    type: 'message.new', cid, user: almo,
    message: {...message, id: 'answer', text, user: almo, almoWords: ['river'], almoTranslation: translation,
      created_at: new Date().toISOString()},
  });
  const bubble = page.locator('.almo-text').last();
  await expect(bubble).toHaveText(text);
  await expect(page.locator('.almo-text').first().getByRole('button')).toHaveCount(0);
  const bank = bubble.getByRole('button', {name: 'bank', exact: true}).last();
  await bank.hover();
  await page.mouse.down();
  await expect(bubble).toHaveText(translation);
  await page.mouse.up();
  await expect(bubble).toHaveText(text);
  expect(lookups).toHaveLength(0);
  await bank.click();
  const card = page.getByRole('dialog', {name: 'Word meaning'});
  await expect(card).toContainText('берег');
  const sentence = card.getByRole('link', {name: 'Break down in Discover'});
  const link = new URL((await sentence.getAttribute('href'))!, page.url());
  expect(link.pathname).toBe('/discover/en');
  expect(link.searchParams.get('text')).toBe('🌊 The bank by the river is my favourite bank.');
  await expect(sentence).toHaveAttribute('target', '_blank');
  expect(lookups[0].get('context')).toBe('🌊 The bank by the river is my favourite bank.');
  expect(lookups[0].get('wordStart')).toBe(String(Array.from('🌊 The bank by the river is my favourite ').length));
  await expect.poll(() => observations.length).toBe(1);
  expect(observations[0]).toMatchObject({source: 'ALMO', kind: 'INSPECTED', entries: ['bank']});
  await page.screenshot({path: testInfo.outputPath('card.png')});
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await page.setViewportSize({width: 390, height: 844});
  await bubble.locator('.almo-word').click();
  await expect(card).toContainText('річка');
  await page.screenshot({path: testInfo.outputPath('phone.png')});
  await card.getByRole('button', {name: 'Close the word card'}).click();
  await expect(card).toBeHidden();
  expect(replies).toHaveLength(0);
  expect(sends).toHaveLength(0);
});

test('a Free learner can preview and save a personality without sending a message', async ({page}) => {
  const {sends, replies} = await openChat(page, 'empty', {free: true});
  const defaults = {personality: 'FRIENDLY', sharedPersonality: 'FRIENDLY', useSharedPersonality: true, corrections: 'AS_NEEDED', replyLength: 'REGULAR'};
  let saved = defaults;
  let failOnce = true;
  await page.route('**/almo/chats/EN/preferences', route => {
    if (route.request().method() === 'PUT') {
      if (failOnce) {
        failOnce = false;
        return route.fulfill({status: 503, json: {}});
      }
      const next = route.request().postDataJSON();
      if (next.useSharedPersonality && next.sharedPersonality !== saved.sharedPersonality) {
        return route.fulfill({status: 409, json: {}});
      }
      saved = {...next, sharedPersonality: next.useSharedPersonality ? next.personality : saved.sharedPersonality};
    }
    return route.fulfill({json: saved});
  });

  const open = page.getByRole('button', {name: 'Customize Almo'});
  const dialog = page.getByRole('dialog', {name: 'Customize Almo'});
  const radio = (name: string) => dialog.getByRole('radio', {name, exact: true});
  const save = dialog.getByRole('button', {name: 'Save changes'});
  await open.click();
  const shared = dialog.getByRole('switch', {name: 'Use shared personality'});
  await expect(shared).toBeChecked();
  await expect(radio('Friendly')).toBeChecked();
  await radio('Playful').check();
  await expect(dialog).toContainText('rematch');
  await radio('When I ask').check();
  await radio('Brief').check();
  await expect(dialog).toContainText('Did the next train wait for you?');
  await save.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(radio('Brief')).toBeChecked();
  await save.click();
  await expect(dialog).toBeHidden();
  expect(saved).toEqual({...defaults, personality: 'PLAYFUL', sharedPersonality: 'PLAYFUL', corrections: 'ON_REQUEST', replyLength: 'BRIEF'});

  await page.setViewportSize({width: 360, height: 680});
  await open.click();
  await expect(radio('Playful')).toBeChecked();
  await radio('Curious').check();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await open.click();
  await expect(radio('Playful')).toBeChecked();
  await shared.uncheck();
  await expect(dialog).toContainText('Only for English');
  await radio('Direct').check();
  await save.click();
  await expect(dialog).toBeHidden();
  expect(saved).toMatchObject({personality: 'DIRECT', sharedPersonality: 'PLAYFUL', useSharedPersonality: false});
  await open.click();
  await expect(shared).not.toBeChecked();
  await expect(radio('Direct')).toBeChecked();
  await shared.check();
  await expect(radio('Playful')).toBeChecked();
  await expect(radio('Brief')).toBeChecked();
  await expect(radio('When I ask')).toBeChecked();
  await save.click();
  await expect(dialog).toBeHidden();
  expect(saved.useSharedPersonality).toBe(true);

  await open.click();
  await expect(radio('Playful')).toBeChecked();
  saved = {...saved, personality: 'CURIOUS', sharedPersonality: 'CURIOUS'};
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('shared personality changed');
  await dialog.getByRole('button', {name: 'Reload'}).click();
  await expect(radio('Curious')).toBeChecked();
  await dialog.getByRole('button', {name: 'Reset to defaults'}).click();
  await save.click();
  await expect(dialog).toBeHidden();
  expect(saved).toEqual(defaults);
  expect(sends).toEqual([]);
  expect(replies).toEqual([]);
});

test('memory suggestions require confirmation, stay editable and can be paused or forgotten', async ({page}) => {
  const {sends} = await openChat(page, 'empty', {free: true});
  let memory = {revision: 0, enabled: true, notes: [] as string[], personalRevision: 0, personalNotes: [] as string[]};
  const hobby = 'I play the cello.';
  await page.route('**/almo/chats/EN/replies?stream=true', route => route.fulfill({
    json: {replyMessageId: 'answer', ceilingReached: false, memorySuggestion: hobby, memoryScope: 'personal'},
  }));
  await page.route('**/almo/chats/EN/memory', route => {
    if (route.request().method() === 'PUT') {
      const draft = route.request().postDataJSON();
      if (draft.revision !== memory.revision || draft.personalRevision !== memory.personalRevision) return route.fulfill({status: 409, json: {}});
      memory = {...draft, revision: memory.revision + 1, personalRevision: memory.personalRevision + 1};
    }
    return route.fulfill({json: memory});
  });
  const launch = page.getByRole('button', {name: 'Almo’s memory'});
  const editor = page.getByRole('dialog', {name: 'Almo’s memory'});
  const save = editor.getByRole('button', {name: 'Save changes'});
  const first = editor.getByRole('textbox', {name: 'Note 1'});
  const composer = page.getByPlaceholder('Write in English');
  await composer.fill(hobby);
  await composer.press('Enter');
  const offer = page.locator('.memory-offer');
  await expect(offer).toContainText(hobby);
  await offer.getByRole('button', {name: 'Review'}).click();
  await expect(first).toHaveValue(hobby);
  await expect(editor).toContainText('repeated mistakes in this chat');
  const scope = (n: number) => editor.getByRole('combobox', {name: 'Use note ' + n + ' in'});
  await expect(scope(1)).toHaveValue('personal');
  expect(memory.personalNotes).toEqual([]);
  await first.fill('I play the cello on Saturdays.');
  await save.click();
  await expect(editor).toBeHidden();
  expect(memory.personalNotes).toEqual(['I play the cello on Saturdays.']);
  await page.setViewportSize({width: 360, height: 700});
  await launch.click();
  await expect(first).toHaveValue(memory.personalNotes[0]);
  await editor.getByRole('button', {name: 'Add note'}).click();
  await expect(scope(2)).toHaveValue('personal');
  await editor.getByRole('textbox', {name: 'Note 2'}).fill('I have an English exam.');
  await scope(2).selectOption('language');
  await editor.getByRole('switch').click();
  await expect(editor).toContainText('Mistakes here won’t go to the Fluency trainer');
  await save.click();
  await expect(editor).toBeHidden();
  expect(memory.enabled).toBe(false);
  expect(memory.notes).toEqual(['I have an English exam.']);
  expect(memory.personalNotes).toEqual(['I play the cello on Saturdays.']);
  await launch.click();
  await expect(scope(2)).toHaveValue('language');
  await editor.getByRole('button', {name: 'Forget note 1'}).click();
  await expect(first).toHaveValue('I have an English exam.');
  await expect(scope(1)).toHaveValue('language');
  await scope(1).selectOption('personal');
  await save.click();
  await expect(editor).toBeHidden();
  await launch.click();
  await expect(first).toHaveValue('I have an English exam.');
  await expect(scope(1)).toHaveValue('personal');
  expect(memory.notes).toEqual([]);
  memory = {...memory, personalNotes: [], personalRevision: memory.personalRevision + 1};
  await save.click();
  await expect(editor.getByRole('alert')).toContainText('another device');
  await editor.getByRole('button', {name: 'Reload'}).click();
  await expect(first).toBeHidden();
  await expect(editor.getByRole('switch')).not.toBeChecked();
  expect(memory.notes).toEqual([]);
  expect(sends).toHaveLength(1);
});


test('an English learning goal starts in English only and can be moved before saving', async ({page}) => {
  await openChat(page, 'empty');
  const goal = 'I am preparing for my English exam.';
  let memory = {revision: 0, enabled: true, notes: [] as string[], personalRevision: 1, personalNotes: ['I play the cello.']};
  await page.route('**/almo/chats/EN/replies?stream=true', route => route.fulfill({
    json: {replyMessageId: 'answer', ceilingReached: false, memorySuggestion: goal, memoryScope: 'language'},
  }));
  await page.route('**/almo/chats/EN/memory', route => {
    if (route.request().method() === 'PUT') memory = route.request().postDataJSON();
    return route.fulfill({json: memory});
  });
  const composer = page.getByPlaceholder('Write in English');
  await composer.fill(goal);
  await composer.press('Enter');
  await page.locator('.memory-offer').getByRole('button', {name: 'Review'}).click();
  const editor = page.getByRole('dialog', {name: 'Almo’s memory'});
  await expect(editor.getByRole('textbox', {name: 'Note 1'})).toHaveValue(goal);
  const scope = editor.getByRole('combobox', {name: 'Use note 1 in'});
  await expect(scope).toHaveValue('language');
  await expect(scope.locator('option:checked')).toHaveText('English only');
  await scope.selectOption('personal');
  await editor.getByRole('button', {name: 'Save changes'}).click();
  await expect(editor).toBeHidden();
  expect(memory.personalNotes).toEqual([goal, 'I play the cello.']);
  expect(memory.notes).toEqual([]);
});
