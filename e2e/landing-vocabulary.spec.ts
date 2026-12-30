import {expect, test} from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.route('**/v1/**', route => route.fulfill({status: 401, json: {message: 'Guest'}}));
  await page.clock.install();
});

test('five classics share one vocabulary scale and link to their own editions on mobile', async ({page}) => {
  await page.setViewportSize({width: 320, height: 768});
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto('/');
  const chart = page.locator('#levels figure');
  await chart.scrollIntoViewIfNeeded();
  await expect(chart).toContainText('95%');
  await expect(chart.getByRole('button')).toHaveCount(2);
  await page.clock.fastForward(8000);
  const examples = [
    ['Frankenstein', 'shelley-frankenstein-en-orig', 68, [3700, 6900, 11700]],
    ['The Legend of Sleepy Hollow', 'the-legend-of-sleepy-hollow-en-original', 72, [5700, 12000, 20700]],
    ['White Fang', 'white-fang-en-original', 67, [4200, 7800, 12600]],
    ['The Prince and the Pauper', 'the-prince-and-the-pauper-en-original', 72, [4200, 7300, 15100]],
    ['The Island of Doctor Moreau', 'the-island-of-doctor-moreau-en-original', 66, [4400, 8600, 13000]],
  ] as const;
  for (const [title, slug, reduction, counts] of examples) {
    await expect(chart.getByRole('heading')).toHaveText(title);
    await expect(chart.locator('app-book-cover')).toContainText(title);
    await expect(chart).toContainText(reduction + '% fewer');
    const rows = chart.getByRole('link');
    for (const [index, suffix] of ['-b1', '-b2', ''].entries()) {
      const row = rows.nth(index);
      await expect(row).toHaveAttribute('href', '/books/' + slug + suffix);
      await expect(row.locator('strong')).toHaveText(counts[index].toLocaleString('en-US'));
      const ratio = await row.locator('.track').evaluate(track =>
        track.firstElementChild!.getBoundingClientRect().width / track.getBoundingClientRect().width);
      expect(ratio).toBeCloseTo(counts[index] / 20700, 2);
    }
    expect(await chart.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(320);
    await chart.getByRole('button', {name: 'Next book'}).click();
  }
  await expect(chart.getByRole('heading')).toHaveText('Frankenstein');
  await chart.getByRole('button', {name: 'Previous book'}).click();
  await expect(chart.getByRole('heading')).toHaveText('The Island of Doctor Moreau');
});

test('the chart rotates in view and respects hover, pause and manual navigation', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await page.goto('/');
  const chart = page.locator('#levels figure');
  const title = chart.getByRole('heading');
  await expect(title).toHaveText('Frankenstein');
  await page.clock.fastForward(8000);
  await expect(title).toHaveText('Frankenstein');
  await chart.scrollIntoViewIfNeeded();
  await expect(chart.locator('strong').first()).toHaveText('3,700');
  const timer = chart.locator('.toggle.running');
  await expect(timer).toHaveCSS('--interval', '5000ms');
  await expect(timer).toBeVisible();
  await chart.locator('.comparison').hover();
  await expect(timer).toHaveCount(0);
  await page.clock.runFor(50);
  await page.clock.fastForward(8000);
  await expect(title).toHaveText('Frankenstein');
  await page.mouse.move(0, 0);
  await page.clock.runFor(50);
  await page.clock.fastForward(8000);
  await expect(title).toHaveText('The Legend of Sleepy Hollow');
  await expect(chart.locator('strong').last()).toHaveText('20,700');
  await chart.getByRole('button', {name: 'Pause'}).click();
  await expect(timer).toHaveCount(0);
  await page.mouse.move(0, 0);
  await page.clock.runFor(50);
  await page.clock.fastForward(8000);
  await expect(title).toHaveText('The Legend of Sleepy Hollow');
  await chart.getByRole('button', {name: 'Play'}).click();
  await expect(chart.getByRole('button', {name: 'Pause'})).toBeVisible();
  await expect(title).toHaveText('White Fang', {timeout: 1500});
  await expect(timer).toBeVisible();
  // Leave the pointer on Play. The next book still arrives on schedule.
  await page.clock.fastForward(5200);
  await expect(title).toHaveText('The Prince and the Pauper');
  await chart.getByRole('button', {name: 'Pause'}).click();
  await expect(chart.locator('strong').last()).toHaveText('15,100');
  await chart.getByRole('button', {name: 'Next book'}).click();
  await page.mouse.move(0, 0);
  await page.clock.runFor(50);
  await page.clock.fastForward(8000);
  await expect(title).toHaveText('The Island of Doctor Moreau');
});
