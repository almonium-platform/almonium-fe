import {expect, test} from '@playwright/test';

const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: false, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'FREE', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};

const exercise = {source: 'Я зробив фото.', example: 'I took a photo.'};
const feedback = {
  natural: 'At the weekend I took a photo.', note: 'Good timing.',
  fixes: [{kind: 'Collocation', before: 'made', after: 'took', why: 'Take a photo.'}],
  casual: {text: 'I got a shot.', why: 'Everyday words.'},
  formal: {text: 'I took a photograph.', why: 'Full noun.'},
  variety: {clue: 'At the weekend', why: 'British English.'},
};

for (const width of [390, 1360]) {
  test('practice, feedback and retry at ' + width, async ({page}, info) => {
    await page.setViewportSize({width, height: 850});
    await page.addInitScript(() => localStorage.setItem('current_language', JSON.stringify('EN')));
    // Hold the HTTP response open while the browser receives a partial line and then a draft.
    await page.addInitScript(() => {
      const open = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function(method: string, url: string | URL, ...args: unknown[]) {
        if (String(url).endsWith('/feedback/stream')) {
          Object.assign(window, {preview: (data: string) => {
            Object.defineProperty(this, 'responseText', {configurable: true, value: data});
            this.dispatchEvent(new ProgressEvent('progress', {loaded: data.length}));
            Reflect.deleteProperty(this, 'responseText');
          }});
        }
        return Reflect.apply(open, this, [method, url, ...args]);
      };
    });
    const attempts: unknown[] = [];
    let promptCount = 0;
    let finishPrompts!: () => void;
    const prompts = new Promise<void>(resolve => finishPrompts = resolve);
    let finishCheck!: () => void;
    const preview = JSON.stringify({draft: {natural: feedback.natural, fixes: feedback.fixes}}) + '\n';
    const translation = new Promise<void>(resolve => finishCheck = resolve);
    await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
      const {pathname, searchParams} = new URL(route.request().url());
      if (pathname.endsWith('/users/me')) return route.fulfill({json: user});
      if (pathname.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
      if (pathname.endsWith('/fluency/EN/prompts') && searchParams.get('bridge') === 'UK') {
        promptCount++;
        await prompts;
        return route.fulfill({json: {exercises: [exercise, {...exercise, source: 'Ще одне.'}, {...exercise, source: exercise.example}]}});
      }
      if (pathname.endsWith('/fluency/EN/feedback/stream')) {
        attempts.push(route.request().postDataJSON());
        if (attempts.length === 1) return route.fulfill({status: 502, json: {}});
        if (attempts.length === 3) await translation;
        return route.fulfill({contentType: 'application/x-ndjson', body: (attempts.length === 3 ? preview : '') + JSON.stringify({feedback}) + '\n'});
      }
      return route.fulfill({json: {}});
    });
    await page.goto('/fluency');
    const click = (name: string) => page.getByRole('button', {name, exact: true}).click();
    const input = page.locator('#phrase');
    const text = 'At the weekend I made a photo.';
    await input.fill(text);
    await click('Check phrasing');
    await expect(page.locator('main [role=alert]')).toBeVisible();
    await expect(input).toHaveValue(text);
    await click('Check phrasing');
    await expect(page.locator('.marked')).toHaveText('made');
    await expect(page.locator('.natural')).toHaveText(feedback.natural);
    await expect(page.getByText('British English.')).toBeVisible();
    await expect(page.getByText('I got a shot.')).toBeVisible();
    await expect(page.getByText('I took a photograph.')).toBeVisible();
    await page.screenshot({path: info.outputPath('feedback.png'), fullPage: true, animations: 'disabled'});
    await click('Try from memory');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('');
    await expect(page.getByText(feedback.natural)).toHaveCount(0);
    await input.fill('At the weekend');
    await click('Show phrasing');
    await expect(page.getByText(feedback.natural)).toBeVisible();
    await click('Hide phrasing');
    await expect(input).toHaveValue('At the weekend');
    await input.fill(feedback.natural);
    await click('Check phrasing');
    await expect(page.getByText('That matches the phrasing you practised.')).toBeVisible();
    await expect(page.getByText(feedback.natural)).toHaveCount(1);
    await expect(page.locator('.marked')).toHaveCount(0);
    expect(attempts).toHaveLength(2);
    await click('Try from memory');
    await input.fill(text);
    await click('Check phrasing');
    await click('Edit and retry');
    await expect(input).toHaveValue(text);
    await expect(input).toBeFocused();
    await click('Check phrasing');
    await expect(page.locator('.natural')).toHaveText(feedback.natural);
    expect(attempts).toHaveLength(2);
    await click('Translate');
    await expect.poll(() => promptCount).toBe(1);
    await click('Imitate');
    await click('Translate');
    finishPrompts();
    await expect(page.getByText(exercise.source)).toBeVisible();
    expect(promptCount).toBe(1);
    await expect(page.getByText(exercise.example, {exact: true})).toHaveCount(0);
    await input.fill(text);
    await click('Check phrasing');
    await expect(page.getByText(exercise.example, {exact: true})).toBeVisible();
    await expect(page.getByText('Checking your phrasing…')).toBeVisible();
    const publish = (data: string) => page.evaluate(chunk =>
      (window as unknown as {preview: (text: string) => void}).preview(chunk), data);
    await publish(preview.slice(0, -4));
    await expect(page.locator('.natural')).toHaveCount(0);
    await publish(preview);
    await expect(page.locator('.natural')).toHaveText(feedback.natural);
    await expect(page.locator('.marked')).toHaveText('made');
    await expect(page.getByText('I got a shot.')).toHaveCount(0);
    await expect(page.getByText(exercise.example, {exact: true})).toHaveCount(1);
    await expect(page.getByText('Checking your phrasing…')).toBeVisible();
    finishCheck();
    await expect(page.getByText('I got a shot.')).toBeVisible();
    await expect(page.locator('.natural')).toHaveText(feedback.natural);
    expect(attempts[2]).toEqual({text, bridge: 'UK', source: exercise.source});
    await click('Try from memory');
    await expect(page.getByText(exercise.source)).toBeVisible();
    await expect(page.getByText(exercise.example, {exact: true})).toHaveCount(0);
    await expect(input).toHaveValue('');
    await input.fill('My translation');
    await click('Imitate');
    await click('Hide example');
    await expect(page.getByText(exercise.example, {exact: true})).toHaveCount(0);
    await input.fill(text);
    await click('Check phrasing');
    await click('Try from memory');
    await expect(page.getByText(exercise.example, {exact: true})).toHaveCount(0);
    await expect(page.getByText(feedback.natural)).toHaveCount(0);
    await expect(page.getByText(exercise.source)).toBeVisible();
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await page.screenshot({path: info.outputPath('recall.png'), fullPage: true, animations: 'disabled'});
    await click('Translate');
    await expect(input).toHaveValue('My translation');
    await click('Imitate');
    await expect(input).toHaveValue('');
    await expect(page.getByText(exercise.example, {exact: true})).toHaveCount(0);
    const alternative = 'I snapped a photo.';
    await input.fill(alternative);
    await click('Check phrasing');
    await click('Next sentence');
    expect(attempts[3]).toEqual({text, bridge: 'UK', ...exercise});
    expect(attempts[4]).toEqual({text: alternative, bridge: 'UK', ...exercise});
    await expect(page.getByText('Show phrasing')).toHaveCount(0);
    await expect(page.getByText('Ще одне.')).toBeVisible();
    await expect(input).toHaveValue('');
    await click('Skip');
    const example = page.getByText(exercise.example, {exact: true});
    await expect(example).toHaveCount(1);
    await click('Hide example');
    await expect(example).toHaveCount(0);
    await click('Show example');
    await expect(example).toHaveCount(1);
    await click('Translate');
    await expect(example).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('the landing page opens the released trainer for a member', async ({page}) => {
  await page.route('**/v1/**', route => route.fulfill({json: route.request().url().endsWith('/users/me') ? user : {}}));
  await page.goto('/');
  const section = page.locator('#fluency');
  await expect(section.getByRole('heading', {name: 'Fluency trainer'})).toBeVisible();
  await expect(section).toContainText('Free with an account');
  await section.getByRole('link', {name: 'Try the fluency trainer'}).click();
  await expect(page).toHaveURL(/\/fluency$/);
  await expect(page.locator('#phrase')).toBeVisible();
});

test('a guest can start from the trainer section on a phone', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.route('**/v1/**', route => route.fulfill({status: 401, json: {message: 'Guest'}}));
  await page.goto('/');
  const section = page.locator('#fluency');
  await expect(section).toBeVisible();
  expect(await section.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await section.getByRole('link', {name: 'Try the fluency trainer'}).click();
  await expect(page).toHaveURL(/\/auth$/);
});

test('a chosen correction opens a separate sentence and remembers the original exercise', async ({page}, info) => {
  await page.setViewportSize({width: 390, height: 844});
  const source = 'Зроби фото в музеї.';
  const answer = 'Take a photo in the museum.';
  const checks: unknown[] = [];
  await page.route('**/v1/**', route => {
    const {pathname} = new URL(route.request().url());
    if (pathname.endsWith('/users/me')) return route.fulfill({json: user});
    if (pathname.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
    if (pathname.endsWith('/fluency/EN/prompts')) return route.fulfill({json: {exercises: [exercise, {...exercise, source: 'Ще одне.'}]}});
    if (pathname.endsWith('/fluency/EN/feedback/stream')) {
      const body = route.request().postDataJSON();
      checks.push(body);
      if (checks.length === 2) return route.fulfill({status: 502, json: {}});
      const result = body.focus ? {...feedback, natural: answer, fixes: [], note: 'Good use of take.'}
        : {...feedback, fixes: [{...feedback.fixes[0], practice: source}]};
      return route.fulfill({contentType: 'application/x-ndjson', body: JSON.stringify({feedback: result}) + '\n'});
    }
    return route.fulfill({json: {}});
  });
  await page.goto('/fluency');
  const click = (name: string) => page.getByRole('button', {name, exact: true}).click();
  const field = page.locator('#phrase');
  await click('Imitate');
  await expect(page.getByText(exercise.source)).toBeVisible();
  const original = 'At the weekend I made a photo.';
  await field.fill(original);
  await click('Check phrasing');
  await click('Practise this');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await expect(page.getByText(source)).toBeVisible();
  await expect(page.getByText(exercise.example, {exact: true})).toHaveCount(0);
  await expect(page.getByText(answer)).toHaveCount(0);
  await expect(page.getByText(exercise.source)).toHaveCount(0);
  expect(checks).toHaveLength(1);
  await page.screenshot({path: info.outputPath('followup.png'), fullPage: true});
  await field.fill(answer);
  await click('Check phrasing');
  await expect(page.locator('main [role=alert]')).toBeVisible();
  await expect(field).toHaveValue(answer);
  await click('Check phrasing');
  await expect(page.getByText('Good use of take.')).toBeVisible();
  expect(checks[2]).toEqual({bridge: 'UK', text: answer, source, focus: 'Collocation: made → took. Take a photo.'});
  await expect(page.getByText('Practise this')).toHaveCount(0);
  await click('Try from memory');
  await expect(page.getByText(source)).toBeVisible();
  await click('← Back to feedback');
  await expect(page.locator('.original')).toHaveText(original);
  await expect(page.getByText(exercise.source)).toBeVisible();
  expect(checks).toHaveLength(3);
  await click('Practise this');
  await expect(page.getByText('Show phrasing')).toHaveCount(0);
  await field.fill(answer);
  await click('Check phrasing');
  await click('Next sentence');
  await expect(page.getByText('Ще одне.')).toBeVisible();
  await expect(page.getByText(source)).toHaveCount(0);
});

test('a returning learner can review, keep a draft and forget a different pattern', async ({page}, info) => {
  await page.setViewportSize({width: 390, height: 844});
  const items = [
    {id: 'one', kind: 'Collocation', pattern: 'take-a-photo', source: 'Зроби фото в музеї.'},
    {id: 'two', kind: 'Past tense', pattern: 'past-simple-go', source: 'Вона пішла додому.'},
  ];
  const checks: unknown[] = [];
  const forgotten: string[] = [];
  await page.route('**/v1/**', route => {
    const request = route.request();
    const {pathname, searchParams} = new URL(request.url());
    if (pathname.endsWith('/users/me')) return route.fulfill({json: user});
    if (pathname.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
    if (pathname.endsWith('/fluency/EN/reviews') && searchParams.get('bridge') === 'UK') return route.fulfill({json: items});
    if (request.method() === 'DELETE') {
      forgotten.push(pathname);
      return route.fulfill({status: 204});
    }
    if (pathname.endsWith('/fluency/EN/feedback/stream')) {
      const body = request.postDataJSON();
      checks.push(body);
      const result = {...feedback, natural: body.text, fixes: [], note: 'Good use of take.', applied: true};
      return route.fulfill({contentType: 'application/x-ndjson', body: JSON.stringify({feedback: result}) + '\n'});
    }
    return route.fulfill({json: {}});
  });
  await page.goto('/fluency');
  const field = page.locator('#phrase');
  const click = (name: string) => page.getByRole('button', {name, exact: true}).first().click();
  await expect(page.getByText('Patterns to revisit')).toBeVisible();
  await page.screenshot({path: info.outputPath('reviews.png'), fullPage: true});
  await field.fill('Keep this draft.');
  await click('Practise this');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await expect(page.getByText(items[0].source)).toBeVisible();
  await click('← Back to trainer');
  await expect(field).toHaveValue('Keep this draft.');
  expect(checks).toHaveLength(0);
  await click('Practise this');
  const text = 'Take a photo in the museum.';
  await field.fill(text);
  await click('Check phrasing');
  await expect(page.getByText('Good use of take.')).toBeVisible();
  expect(checks).toEqual([{text, bridge: 'UK', source: items[0].source, focus: 'take a photo', pattern: 'take-a-photo'}]);
  await click('Done');
  await expect(field).toHaveValue('Keep this draft.');
  await expect(page.getByText(items[0].source)).toHaveCount(0);
  await expect(page.getByText(items[1].source)).toBeVisible();
  await click('Forget pattern');
  await expect(page.getByText('Patterns to revisit')).toHaveCount(0);
  expect(forgotten).toEqual(['/v1/fluency/EN/reviews/two']);
});
