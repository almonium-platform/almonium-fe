import {expect, test} from '@playwright/test';

for (const width of [390, 1360]) {
  test(`the public first screen works before the session resolves at ${width}px`, async ({page, request}) => {
    test.skip(!process.env['E2E_DIST'], 'Only a built deployment has a prerendered homepage.');
    await page.setViewportSize({width, height: 844});
    let release!: () => void;
    const session = new Promise<void>(resolve => release = resolve);
    const paths: string[] = [];
    await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
      const path = new URL(route.request().url()).pathname;
      paths.push(path);
      if (path.endsWith('/users/me')) await session;
      await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
    });

    await page.goto('/');
    const preview = page.locator('#landing-preview');
    const heading = preview.getByRole('heading', {level: 1});
    try {
      await expect(heading).toBeVisible();
      await expect(preview.getByRole('link', {name: /Start reading/})).toHaveAttribute('href', '/read');
      await expect(preview.locator('app-public-footer')).toHaveCount(0);
      await expect(preview.locator('.nav-actions')).toBeHidden();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await (await request.get('/home')).text()).not.toContain('id="landing-preview"');
    } finally {
      release();
    }
    await expect(preview).toHaveCount(0);
    await expect(page.locator('app-root .hero h1')).toBeVisible();
    await expect(page.locator('app-public-navbar .auth-btn')).toBeVisible();
    expect(paths).not.toContain('/v1/public/books');
    expect(paths).not.toContain('/v1/public/plans');
    await expect(page.locator('link[href="/chat.css"]')).toHaveCount(0);
    await page.locator('#books').scrollIntoViewIfNeeded();
    await expect(page.getByRole('searchbox')).toBeVisible();
    await expect.poll(() => paths.includes('/v1/public/books')).toBe(true);
  });
}

test('the deployment installs bootstrap scripts and leaves other routes on demand', async ({request}) => {
  test.skip(!process.env['E2E_DIST'], 'Requires the production service worker manifest.');
  const manifest = await (await request.get('/ngsw.json')).json();
  const [app, assets] = manifest.assetGroups;
  expect(app.installMode).toBe('prefetch');
  expect(app.urls.some((url: string) => url.startsWith('/chunk-'))).toBe(true);
  expect(assets.installMode).toBe('lazy');
  expect(assets.urls).toContain('/chat.css');
  expect(assets.urls.some((url: string) => url.startsWith('/chunk-'))).toBe(true);
});

test('the first screen loads its modules once and keeps homepage hints off other routes', async ({page, request}) => {
  test.skip(!process.env['E2E_DIST'], 'Resource hints are generated during prerendering.');
  const session = page.waitForRequest(req => req.url().endsWith('/v1/users/me'));
  await page.route('**/v1/**', route => route.fulfill({status: 401, json: {message: 'Guest'}}));
  await page.goto('/');
  await expect(page.locator('app-root .hero h1')).toBeVisible();
  const api = new URL((await session).url()).origin;
  await expect(page.locator('link[rel="preconnect"]')).toHaveAttribute('href', api);
  await expect(page.locator('link[as="font"][crossorigin]')).toHaveCount(2);

  const modules = await page.evaluate(() => {
    const requests = performance.getEntriesByType('resource').map(entry => entry.name);
    return Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]'), link => ({
      path: new URL(link.href).pathname,
      count: requests.filter(url => url === link.href).length,
    }));
  });
  expect(modules.length).toBeGreaterThan(0);
  for (const {path, count} of modules) expect(count, path).toBe(1);

  const shell = await (await request.get('/home')).text();
  expect(shell).not.toContain('as="font"');
  expect(shell).toContain('rel="modulepreload"');
  expect(modules.some(({path}) => !shell.includes(path))).toBe(true);
});
