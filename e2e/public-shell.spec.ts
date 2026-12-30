import {expect, test} from '@playwright/test';

test('serves the legal pages with a rail that switches between them', async ({page}) => {
  const response = await page.goto('/terms-of-use');

  expect(response?.ok()).toBeTruthy();
  await expect(page).toHaveTitle(/Almonium/);
  await expect(page.getByRole('heading', {level: 1, name: 'Terms of Use'})).toBeVisible();
  await expect(page.getByText(/Last updated December 26, 2026/)).toBeVisible();

  // The rail is read off the body's headings, so every section is reachable from it.
  const rail = page.getByRole('navigation', {name: 'Legal pages'});
  await expect(rail.getByRole('link', {name: 'Terms of Use'})).toHaveAttribute('aria-current', 'page');
  await expect(rail.getByRole('link', {name: '12. Changes and contact'})).toHaveAttribute('href', '#changes');
  await expect(page.getByRole('contentinfo').getByText('© 2026 Almonium LLC')).toBeVisible();
  await page.screenshot({path: 'test-results/legal-terms.png', fullPage: true, animations: 'disabled'});

  await rail.getByRole('link', {name: 'Privacy Policy'}).click();
  await expect(page).toHaveURL(/\/privacy-policy$/);
  await expect(page.getByRole('heading', {level: 1, name: 'Privacy Policy'})).toBeVisible();
  await expect(rail.getByRole('link', {name: 'Privacy Policy'})).toHaveAttribute('aria-current', 'page');
  await expect(rail.getByRole('link', {name: '4. Who else touches it'})).toBeVisible();
  await expect(page.getByRole('definition').filter({hasText: 'merchant of record'})).toBeVisible();
  await page.screenshot({path: 'test-results/legal-privacy.png', fullPage: true, animations: 'disabled'});

  await page.setViewportSize({width: 390, height: 844});
  await page.screenshot({path: 'test-results/legal-privacy-mobile.png', fullPage: true, animations: 'disabled'});
});

// Google Play's data-deletion link is opened by a signed-out reviewer, so this page has to answer
// without a session: reachable, complete, and linked from the rail and the footer like the others.
test('serves the account deletion page to a signed-out visitor', async ({page}) => {
  const response = await page.goto('/delete-account');

  expect(response?.ok()).toBeTruthy();
  await expect(page.getByRole('heading', {level: 1, name: 'Delete your account'})).toBeVisible();

  const rail = page.getByRole('navigation', {name: 'Legal pages'});
  await expect(rail.getByRole('link', {name: 'Delete account'})).toHaveAttribute('aria-current', 'page');
  await expect(rail.getByRole('link', {name: '3. What is kept'})).toHaveAttribute('href', '#kept');

  await expect(page.getByText('Settings → Account → Delete account and all data')).toBeVisible();
  await expect(page.getByRole('link', {name: 'Sign in and delete'})).toHaveAttribute('href', '/settings/auth');
  await expect(page.getByText(/merchant of record/)).toBeVisible();
  await page.screenshot({path: 'test-results/legal-delete-account.png', fullPage: true, animations: 'disabled'});

  await expect(page.getByRole('contentinfo').getByRole('link', {name: 'Delete account'})).toBeVisible();

  await page.setViewportSize({width: 390, height: 844});
  await page.screenshot({path: 'test-results/legal-delete-account-mobile.png', fullPage: true, animations: 'disabled'});
});

// /about (C3): one column and no sell; the bar and the footer both lead to it.
test('serves the about page to a signed-out visitor, from the bar and the footer', async ({page}, testInfo) => {
  await page.goto('/pricing');
  await page.getByRole('navigation').getByRole('link', {name: 'About'}).first().click();
  await expect(page).toHaveURL(/\/about$/);

  await expect(page.getByRole('heading', {level: 1}).getByAltText('Almonium').first()).toBeVisible();
  await expect(page.getByRole('heading', {level: 2})).toHaveText(['What it is', 'Who built it', 'What it costs', 'Getting in touch']);
  await expect(page.getByRole('main').getByRole('link', {name: 'pricing page'})).toHaveAttribute('href', '/pricing');
  await expect(page.getByRole('main').getByRole('link', {name: 'hello@almonium.com'})).toHaveAttribute('href', 'mailto:hello@almonium.com');
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('contentinfo').getByRole('link', {name: 'About'})).toHaveAttribute('href', '/about');
  await page.screenshot({path: testInfo.outputPath('about.png'), fullPage: true, animations: 'disabled'});

  await page.setViewportSize({width: 390, height: 844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path: testInfo.outputPath('about-mobile.png'), fullPage: true, animations: 'disabled'});
});

test('shows six dictionary example languages on the landing page', async ({page}) => {
  await page.goto('/');

  const picker = page.getByRole('group', {name: 'Language of the example'});
  await expect(picker.getByRole('button')).toHaveText(['English', 'German', 'French', 'Spanish', 'Italian', 'Portuguese']);
  await picker.getByRole('button', {name: 'Portuguese'}).click();
  await expect(page.getByRole('group', {name: 'Example word'}).getByRole('button', {name: 'rapariga'})).toBeVisible();

  const bookLanguages = page.locator('#languages .language-notes article').first();
  await expect(bookLanguages).toContainText('Ukrainian');
  await expect(bookLanguages).not.toContainText('Russian');
});

test('both landing page links point to the Almonium Chrome Web Store listing', async ({page}) => {
  await page.goto('/');
  const links = page.locator('app-root app-landing').getByRole('link', {name: 'Add to Chrome'});
  await expect(links).toHaveCount(2);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('href', 'https://chromewebstore.google.com/detail/peapdeiljhemkeifmblpbnegnbfbhhgm');
  }
});

test.describe('touch screens', () => {
  test.use({hasTouch: true});

  test('hides both Chrome extension offers on the landing page', async ({page}) => {
    await page.goto('/');
    const offers = page.locator('app-root app-landing .extension');
    await expect(offers).toHaveCount(2);
    for (const offer of await offers.all()) {
      await expect(offer).toBeHidden();
    }
  });
});
