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
    const attempts: unknown[] = [];
    await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
      const {pathname, searchParams} = new URL(route.request().url());
      if (pathname.endsWith('/users/me')) return route.fulfill({json: user});
      if (pathname.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
      if (pathname.endsWith('/fluency/EN/prompts') && searchParams.get('bridge') === 'UK') {
        return route.fulfill({json: {exercises: [exercise, {...exercise, source: 'Ще одне.'}, {...exercise, source: exercise.example}]}});
      }
      if (pathname.endsWith('/fluency/EN/feedback')) {
        attempts.push(route.request().postDataJSON());
        if (attempts.length === 1) return route.fulfill({status: 502, json: {}});
        return route.fulfill({json: feedback});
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
    await click('Translate');
    await expect(page.getByText(exercise.source)).toBeVisible();
    await expect(page.getByText(exercise.example, {exact: true})).toHaveCount(0);
    await input.fill(text);
    await click('Check phrasing');
    await expect(page.getByText(exercise.example, {exact: true})).toBeVisible();
    expect(attempts[2]).toEqual({text, bridge: 'UK', source: exercise.source});
    await click('Imitate');
    await click('Hide example');
    await expect(page.getByText(exercise.example, {exact: true})).toHaveCount(0);
    await input.fill(text);
    await click('Check phrasing');
    await click('Next sentence');
    expect(attempts[3]).toEqual({text, bridge: 'UK', ...exercise});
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
