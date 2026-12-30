import {expect, test} from '@playwright/test';

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`Frankenstein compares the three editions with motion set to ${reducedMotion}`, async ({page}) => {
    const width = reducedMotion === 'reduce' ? 320 : 1280;
    await page.setViewportSize({width, height: 768});
    await page.emulateMedia({reducedMotion});
    await page.route('**/v1/**', route => route.fulfill({status: 401, json: {message: 'Guest'}}));
    await page.goto('/');
    const chart = page.locator('#levels figure');
    await expect(chart).toContainText('95%');
    await chart.evaluate(element => {
      element.addEventListener('animationstart', () => {
        element.dataset['starts'] = String(Number(element.dataset['starts'] ?? 0) + 1);
      });
    });
    await chart.scrollIntoViewIfNeeded();
    const rows = chart.getByRole('link');
    const counts = [3700, 6900, 11700];
    for (const [index, suffix] of ['-b1', '-b2', ''].entries()) {
      const row = rows.nth(index);
      await expect(row).toHaveAttribute('href', '/books/shelley-frankenstein-en-orig' + suffix);
      await expect(row).toContainText(counts[index].toLocaleString('en-US'));
      const ratio = await row.locator('.track').evaluate(track =>
        (track.firstElementChild as HTMLElement).offsetWidth / track.clientWidth);
      expect(ratio).toBeCloseTo(counts[index] / counts[2], 2);
    }
    if (reducedMotion === 'no-preference') await expect(chart).toHaveAttribute('data-starts', '3');
    else await expect(chart).not.toHaveAttribute('data-starts');
    expect(await chart.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
