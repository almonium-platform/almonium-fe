import {expect, test} from '@playwright/test';

test('a failed price request clears the emblem and leaves the pricing page usable', async ({page}) => {
  const plans = Promise.withResolvers<void>();
  await page.route('**/v1/**', async route => {
    if (new URL(route.request().url()).pathname.endsWith('/public/plans')) {
      await plans.promise;
      return route.fulfill({status: 503, json: {}});
    }
    return route.fulfill({status: 401, json: {}});
  });

  await page.goto('/pricing');
  const mark = page.getByRole('img', {name: 'Loading current price'});
  await expect(mark).toBeVisible();
  plans.resolve();
  await expect(page.getByText('Price unavailable')).toBeVisible();
  await expect(mark).toHaveCount(0);
});
