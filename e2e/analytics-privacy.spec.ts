import {expect, test} from '@playwright/test';

test('Discover preserves lookup context without exposing it to Google pageviews', async ({page}) => {
  const lookups: URL[] = [];
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, route => {
    const url = new URL(route.request().url());
    if (url.pathname.includes('/discover/lookup/')) lookups.push(url);
    return route.fulfill({status: 404, json: {}});
  });
  await page.route(/google(tagmanager|-analytics)\.com|posthog\.com/, route => route.abort());
  await page.goto('/discover/en?text=privateWord&context=privateSentence#privateFragment');
  await expect.poll(() => lookups[0]?.searchParams.get('context')).toBe('privateSentence');
  const frame = page.frameLocator('iframe[title="Analytics"]');
  const events = () => frame.locator('html').evaluate(() => {
    const data = (window as Window & {dataLayer?: IArguments[]}).dataLayer ?? [];
    return {referrer: document.referrer, commands: data.map(args => Array.from(args))};
  });
  await expect.poll(async () => (await events()).commands.some(c => c[0] === 'event')).toBe(true);
  await page.evaluate(() => {
    history.pushState({}, '', '/discover/de?text=privateSecond&context=privateMore');
    dispatchEvent(new PopStateEvent('popstate', {state: history.state}));
  });
  await expect.poll(() => lookups.some(url => url.searchParams.get('entry') === 'privateSecond')).toBe(true);
  const {referrer, commands} = await events();
  expect(referrer).toBe('');
  expect(JSON.stringify(commands)).not.toContain('private');
  expect(commands.filter(c => c[0] === 'event').map(c => c[2].page_path)).toEqual(['/discover/en', '/discover/de']);
  expect(await page.evaluate(() => 'dataLayer' in window)).toBe(false);
});
