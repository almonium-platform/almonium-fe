import {expect, test} from '@playwright/test';

test.use({serviceWorkers: 'block'});

test('reports only grouped timings from a document, without a referrer or cookies', async ({page, context, baseURL}) => {
  const reports: URLSearchParams[] = [];
  const headers: Record<string, string>[] = [];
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

for (const [signal, value] of [['doNotTrack', '1'], ['globalPrivacyControl', true]] as const) {
  test(`respects ${signal} for browser performance reports`, async ({page}) => {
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

  for (const outcome of ['SCRIPT', 'ERROR', 'TIMEOUT', 'EXIT']) {
    test(`reports BOOT_${outcome} once with no exception or lookup content`, async ({page}) => {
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
      if (outcome === 'TIMEOUT') await page.clock.fastForward(16000);
      if (outcome === 'EXIT') await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')));
      await expect.poll(() => reports.length).toBe(1);
      // No second outcome if the page eventually starts or the visitor leaves.
      await page.evaluate(() => {
        dispatchEvent(new Event('almonium-ready'));
        dispatchEvent(new PageTransitionEvent('pagehide'));
      });
      await page.waitForLoadState('networkidle');
      expect(reports).toHaveLength(1);
      const group = path === '/' ? 'landing' : 'discover';
      expect(reports[0].search).toMatch(new RegExp(`^[?]page=${group}&screen=wide&metric=BOOT_${outcome}&value=[0-9]{1,6}$`));
    });
  }
});
