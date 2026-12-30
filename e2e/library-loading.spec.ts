import {expect, test} from '@playwright/test';

for (const [path, label] of [
  ['/read', 'Loading library'],
  ['/authors', 'Loading authors'],
  ['/series', 'Loading series'],
  ['/summaries', 'Loading summaries'],
  ['/works/authors/doyle', 'Loading books'],
  ['/books/scarlet-en', 'Loading book'],
]) {
  test(`${path} shows the reader emblem until the library responds`, async ({page}) => {
    const pending = Promise.withResolvers<void>();
    await page.route('**/v1/**', async route => {
      const url = new URL(route.request().url()).pathname;
      if (!/\/public\/(books|library|summaries)(\/|$)/.test(url)) return route.fulfill({status: 401, json: {}});
      await pending.promise;
      if (url.endsWith('/library')) return route.fulfill({json: {authors: [], series: []}});
      if (url.endsWith('/library/authors')) return route.fulfill({json: {authors: [], titles: []}});
      if (url.endsWith('/books/scarlet-en')) return route.fulfill({status: 404, json: {}});
      return route.fulfill({json: []});
    });

    await page.goto(path);
    const status = page.getByRole('status', {name: label});
    await expect(status.locator('app-emblem svg')).toBeVisible();
    await expect(status).toHaveText('');
    pending.resolve();
    await expect(status).toHaveCount(0);
  });
}
