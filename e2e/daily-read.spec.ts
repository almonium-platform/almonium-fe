import {expect, test} from '@playwright/test';

const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'marta', email: 'marta@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: false, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'FREE', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};

const story = {id: 'story', day: '2026-12-30', bookmarked: false, passage: {
  title: 'The last train', interest: 'Travel', level: 'B1', words: ['scarce'], queueRequested: true,
  paragraphs: ['Seats were scarce, so Nina stood by the door.', 'A boy in a blue coat waved from the platform.'],
}};

for (const width of [390, 1360]) {
  test(`daily read at ${width}px keeps history and bookmarks separate`, async ({page}, testInfo) => {
    const encounters: {kind: string; entries: string[]}[] = [];
    const created: string[] = [];
    let bookmarked = false;
    await page.setViewportSize({width, height: 850});
    await page.addInitScript(() => localStorage.setItem('current_language', JSON.stringify('EN')));
    await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
      const request = route.request();
      const {pathname, searchParams} = new URL(request.url());
      if (pathname.endsWith('/users/me')) return route.fulfill({json: user});
      if (pathname.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
      if (pathname.endsWith('/daily-reads/EN')) {
        if (request.method() === 'POST') {
          created.push(searchParams.get('queue')!);
          return route.fulfill({json: story});
        }
        return route.fulfill({json: {today: created.length ? {...story, bookmarked} : null, day: story.day,
          level: 'B1', interests: ['Travel', 'History', 'Sports'], candidates: 8}});
      }
      if (pathname.endsWith('/story/bookmark')) {
        bookmarked = searchParams.get('saved') === 'true';
        return route.fulfill({status: 204});
      }
      if (pathname.endsWith('/history')) return route.fulfill({json: {items: bookmarked || searchParams.get('saved') === 'false'
        ? [{id: story.id, title: story.passage.title, day: story.day, bookmarked}] : [], more: false}});
      if (pathname.endsWith('/story')) return route.fulfill({json: {...story, bookmarked}});
      if (pathname.endsWith('/encounters')) {
        encounters.push(request.postDataJSON());
        return route.fulfill({status: 204});
      }
      if (pathname.includes('/public/discover/lookup/EN/')) return route.fulfill({json: {
        entry: 'door', language: 'EN', translationLanguage: 'UK', provider: 'lexicon', frequency: null, pronunciations: [], homophones: [],
        senses: [{index: 1, key: 'ceb2c5ca-7399-416f-b982-09ae31eb0819', headword: 'door', partOfSpeech: 'noun',
          transcription: null, translations: ['двері'], definition: 'an entrance', cefr: 'A1', examples: []}],
      }});
      return route.fulfill({json: {}});
    });
    await page.goto('/read/daily');
    const button = (name: string) => page.getByRole('button', {name, exact: true});
    await expect(page.getByRole('checkbox')).toBeChecked();
    await page.screenshot({path: testInfo.outputPath('start.png')});
    expect(created).toHaveLength(0);
    await button('Create today’s read').click();
    await expect(page.locator('article h1')).toHaveText(story.passage.title);
    await expect(page.locator('.prose p')).toHaveText(story.passage.paragraphs);
    await expect.poll(() => encounters.filter(e => e.kind === 'DISPLAYED').map(e => e.entries)).toEqual([['scarce']]);
    expect(created).toEqual(['true']);
    await page.getByRole('checkbox').check();
    await expect(page.locator('.marked')).toHaveText('scarce');
    await page.screenshot({path: testInfo.outputPath('read.png')});
    await button('scarce').hover();
    await expect(button('scarce')).toHaveCSS('text-decoration-style', 'dashed');
    await button('door').hover();
    await expect(button('door')).toHaveCSS('text-decoration-line', 'none');
    await button('door').click();
    await expect(page.getByRole('dialog')).toContainText('door');
    await expect.poll(() => encounters.some(e => e.kind === 'INSPECTED' && e.entries[0] === 'door')).toBe(true);
    await page.keyboard.press('Escape');
    await button('Bookmarks').click();
    await expect(page.getByText('Bookmark a story to keep it here.')).toBeVisible();
    const history = button('History');
    await history.hover();
    await expect(history).toHaveCSS('text-decoration-line', 'none');
    await history.click();
    await expect(history).toHaveAttribute('aria-pressed', 'true');
    await expect(history).not.toHaveCSS('box-shadow', 'none');
    await expect(history).toHaveCSS('text-decoration-line', 'none');
    await page.getByText(story.passage.title).click();
    await button('Bookmark').click();
    await expect(button('Remove bookmark')).toBeVisible();
    await button('Bookmarks').click();
    await expect(page.getByText(story.passage.title)).toBeVisible();
    await button('Today').click();
    await expect(button('Remove bookmark')).toBeVisible();
    expect(created).toHaveLength(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const candidates of [0, 10]) {
  test(`interest-only read with ${candidates} candidates and a retry`, async ({page}) => {
    let calls = 0;
    const queues: string[] = [];
    await page.addInitScript(() => localStorage.setItem('current_language', JSON.stringify('EN')));
    await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
      const request = route.request();
      const {pathname, searchParams} = new URL(request.url());
      if (pathname.endsWith('/users/me')) return route.fulfill({json: user});
      if (pathname.endsWith('/public/csrf/token')) return route.fulfill({body: 'token'});
      if (pathname.endsWith('/daily-reads/EN')) {
        if (request.method() === 'POST') {
          queues.push(searchParams.get('queue')!);
          if (!calls++) return route.fulfill({status: candidates ? 503 : 502, json: {}});
          return route.fulfill({json: {...story, passage: {...story.passage, queueRequested: false, words: []}}});
        }
        return route.fulfill({json: {day: story.day, level: 'A2', interests: ['Travel'], candidates}});
      }
      return route.fulfill({json: {}});
    });
    await page.goto('/read/daily');
    if (candidates) await page.getByRole('checkbox').uncheck();
    else await expect(page.getByText(/No review words yet/)).toBeVisible();
    const create = page.getByRole('button', {name: 'Create today’s read'});
    await create.click();
    await expect(page.getByText(candidates ? /This didn’t use an attempt/ : /Couldn’t write/)).toBeVisible();
    await create.click();
    await expect(page.getByText('Written without your review queue.')).toBeVisible();
    expect(queues).toEqual(['false', 'false']);
    await expect(page.getByRole('checkbox')).toHaveCount(0);
  });
}
