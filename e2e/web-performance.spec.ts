import {expect, Page, test} from '@playwright/test';

test.use({serviceWorkers: 'block'});

/** Playwright marks its browser as automated, and those send no reports. */
function browseAsVisitor(page: Page): Promise<unknown> {
  return page.addInitScript(() => Object.defineProperty(navigator, 'webdriver', {value: false}));
}

test('reports only grouped timings from a document, without a referrer or cookies', async ({page, context, baseURL}) => {
  const reports: URLSearchParams[] = [];
  const headers: Record<string, string>[] = [];
  await browseAsVisitor(page);
  await context.addCookies([{name: 'private-cookie', value: 'test', url: baseURL!}]);
  await page.route('**/_rum?*', async route => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(request.postData()).toBeNull();
    headers.push(await request.allHeaders());
    reports.push(new URL(request.url()).searchParams);
    await route.fulfill({status: 204});
  });
  await page.route(/google(tagmanager|-analytics)\.com|posthog\.com/, route => route.abort());
  await page.goto('/?text=privateWord&context=privateSentence#privateFragment');
  const metrics = () => reports.map(r => r.get('metric'));
  if (process.env['E2E_DIST']) await expect.poll(metrics).toContain('BOOT_OK');
  await expect.poll(metrics).toContain('TTFB');
  await expect.poll(metrics).toContain('FCP');
  await page.locator('body').click({position: {x: 2, y: 2}});
  await expect.poll(metrics).toContain('LCP');
  expect(new Set(metrics()).size).toBe(reports.length);
  for (const report of reports) {
    expect(report.get('page')).toBe('landing');
    expect(report.get('screen')).toBe('wide');
    const keys = ['page', 'screen', 'metric', 'value'];
    if (report.get('metric') === 'TTFB') keys.push('dns', 'connect', 'tls', 'wait');
    expect([...report.keys()]).toEqual(keys);
    for (const key of keys.slice(3)) expect(report.get(key)).toMatch(/^\d+([.]\d{4})?$/);
  }
  for (const header of headers) {
    expect(header['cookie']).toBeUndefined();
    expect(header['referer']).toBeUndefined();
  }
});

for (const [signal, value] of [['doNotTrack', '1'], ['globalPrivacyControl', true], ['webdriver', true]] as const) {
  test(`respects ${signal} for browser performance reports`, async ({page}) => {
    if (signal !== 'webdriver') await browseAsVisitor(page);
    await page.addInitScript(([key, setting]) => {
      Object.defineProperty(navigator, key, {value: setting});
    }, [signal, value] as const);
    const reports: string[] = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname === '/_rum') reports.push(request.url());
    });
    await page.route(/google(tagmanager|-analytics)\.com|posthog\.com/, route => route.abort());
    await page.goto('/');
    await page.locator('app-root app-landing .hero').waitFor();
    await page.locator('a[href="/pricing"]:visible').first().click();
    await page.waitForURL('**/pricing');
    expect(reports).toEqual([]);
  });
}

test.describe('before Angular starts', () => {
  test.skip(!process.env['E2E_DIST'], 'Only the deployed HTML includes the startup monitor.');

  test('an automated browser sees the recovery dialog and reports nothing', async ({page}) => {
    const reports: string[] = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname === '/_rum') reports.push(request.url());
    });
    await page.route('**/main-*.js', route => route.abort());
    await page.goto('/discover/en');
    await expect(page.getByRole('dialog')).toHaveAccessibleName(/couldn’t open/);
    await page.waitForLoadState('networkidle');
    expect(reports).toEqual([]);
  });

  for (const outcome of ['SCRIPT', 'ERROR', 'TIMEOUT', 'EXIT']) {
    test(`reports BOOT_${outcome} once with no exception or lookup content`, async ({page}) => {
      await browseAsVisitor(page);
      const reports: URL[] = [];
      await page.route('**/_rum?*', async route => {
        reports.push(new URL(route.request().url()));
        await route.fulfill({status: 204});
      });
      if (outcome === 'SCRIPT') {
        await page.route('**/main-*.js', route => route.abort());
      } else if (outcome === 'ERROR') {
        // main.ts reads localStorage inside bootstrap(), which rejects when access is denied.
        await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
          get() { throw new Error('private-storage-error'); },
        }));
      } else {
        await page.clock.install();
        await page.route('**/main-*.js', route => route.fulfill({contentType: 'text/javascript', body: ''}));
      }

      const path = outcome === 'SCRIPT' ? '/' : '/discover/en';
      await page.goto(path + '?text=private-word#private-fragment');
      const recovery = page.getByRole('dialog');
      if (outcome === 'TIMEOUT') {
        await page.clock.fastForward(12000);
        await expect(recovery).toHaveCount(0);
        await page.clock.fastForward(4000);
      }
      if (outcome === 'EXIT') await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')));
      await expect.poll(() => reports.length).toBe(1);
      if (outcome === 'EXIT') {
        await expect(recovery).toHaveCount(0);
      } else {
        await expect(recovery).toHaveAccessibleName(outcome === 'TIMEOUT' ? /taking longer/ : /couldn’t open/);
        await expect(recovery.getByRole('button', {name: 'Try again'})).toBeFocused();
        await expect(recovery).not.toContainText('private');
      }
      // No second outcome if the page eventually starts or the visitor leaves.
      await page.evaluate(() => {
        dispatchEvent(new Event('almonium-ready'));
        dispatchEvent(new PageTransitionEvent('pagehide'));
      });
      await expect(page.locator('#startup-recovery')).toHaveCount(0);
      await page.waitForLoadState('networkidle');
      expect(reports).toHaveLength(1);
      const group = path === '/' ? 'landing' : 'discover';
      expect(reports[0].search).toMatch(new RegExp(`^[?]page=${group}&screen=wide&metric=BOOT_${outcome}&value=[0-9]{1,6}$`));
    });
  }

  test('a private visitor can retry a broken deep link without changing the address', async ({page}) => {
    const requests: string[] = [];
    const reports: string[] = [];
    await browseAsVisitor(page);
    await page.addInitScript(() => Object.defineProperty(navigator, 'globalPrivacyControl', {value: true}));
    await page.setViewportSize({width: 360, height: 640});
    await page.emulateMedia({colorScheme: 'dark'});
    page.on('request', request => {
      const url = new URL(request.url());
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) requests.push(url.pathname + url.search);
      if (url.pathname === '/_rum') reports.push(url.search);
    });
    await page.route('**/v1/**', route => route.fulfill({status: 401, json: {message: 'Guest'}}));
    await page.route('**/main-*.js', route => route.abort(), {times: 1});
    const path = '/pricing?item=a%20b&item=c%2Bd';
    await page.goto(path + '#plans');
    const initial = page.url();
    const retry = page.getByRole('button', {name: 'Try again'});
    await expect(retry).toBeInViewport();
    await retry.click();
    await expect(page.locator('app-root app-pricing h1')).toBeVisible();
    await expect(page.locator('#startup-recovery')).toHaveCount(0);
    expect(requests).toEqual([path, path + '&ngsw-bypass=almonium-retry']);
    expect(page.url()).toBe(initial);
    expect(reports).toEqual([]);
  });

  test('a late main bundle dismisses recovery without another navigation', async ({page}) => {
    await browseAsVisitor(page);
    await page.clock.install();
    let resume!: () => void;
    const delayed = new Promise<void>(resolve => resume = resolve);
    await page.route('**/main-*.js', async route => {
      await delayed;
      await route.continue();
    });
    await page.route('**/v1/**', route => route.fulfill({status: 401, json: {message: 'Guest'}}));
    const outcomes: string[] = [];
    await page.route('**/_rum?*', route => {
      const metric = new URL(route.request().url()).searchParams.get('metric');
      if (metric?.startsWith('BOOT_')) outcomes.push(metric);
      return route.fulfill({status: 204});
    });
    await page.goto('/', {waitUntil: 'commit'});
    try {
      await page.locator('#landing-preview').waitFor({state: 'attached'});
      await page.clock.fastForward(16000);
      await expect(page.getByRole('dialog', {name: /taking longer/})).toBeVisible();
    } finally {
      resume();
    }
    await expect(page.locator('app-root app-landing .hero h1')).toBeVisible();
    await expect(page.locator('#startup-recovery')).toHaveCount(0);
    expect(outcomes).toEqual(['BOOT_TIMEOUT']);
  });
});
