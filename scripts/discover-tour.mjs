// Run from the backend tour runner against the local Angular app. Replay only the
// HTTP boundary, including validation by DiscoverService and normal route handling.
import {chromium} from '@playwright/test';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const dir = process.argv[2];
const sheets = JSON.parse(await readFile(join(dir, 'sheets.json'), 'utf8'));
const browser = await chromium.launch();
const results = [];
try {
  const page = await browser.newPage({viewport: {width: 1400, height: 950}});
  page.setDefaultTimeout(30000);
  // Prevent the local dev server from reloading the page during a lookup.
  await page.routeWebSocket('**/*', () => {});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/public/lexicon/*/recognized?*', route => {
    const url = new URL(route.request().url());
    const found = sheets.find(({sheet}) => sheet.entry === url.searchParams.get('text')
      && url.pathname.includes('/lexicon/' + sheet.language.toLowerCase() + '/'));
    return found ? route.fulfill({json: found.recognized}) : route.abort();
  });
  await page.route('**/public/discover/lookup/**', route => {
    const url = new URL(route.request().url());
    const sheet = sheets.find(({sheet: s}) => s.entry === url.searchParams.get('entry')
      && url.pathname.toUpperCase().includes('/LOOKUP/' + s.language + '/'));
    return sheet ? route.fulfill({json: sheet.sheet}) : route.abort();
  });
  for (const {sheet: response} of sheets) {
    const entry = response.entry;
    console.log(response.language, entry);
    await page.goto('http://localhost:9999/discover/' + response.language.toLowerCase() + '?text=' + encodeURIComponent(entry));
    const sheet = page.locator('article.word-sheet');
    await sheet.waitFor();
    const title = await sheet.locator('#entry-title').innerText();
    const accents = sheet.locator('.other-accents');
    if (await accents.isVisible()) await accents.click();
    const readings = await sheet.locator('.pronunciations.grouped .voice:visible').allInnerTexts();
    for (const accent of await sheet.locator('.pronunciations:not(.grouped) .accent').all()) {
      const label = await accent.locator('.variety').innerText();
      for (const voice of await accent.locator('.voice:visible').allInnerTexts()) readings.push(label + ' ' + voice);
    }
    // The tour inspects every numbered sense, even where several share one translation.
    if (await sheet.locator('app-meaning-view details').count()) {
      await sheet.getByRole('button', {name: 'Definitions', exact: true}).click();
      await sheet.locator('.sense').first().waitFor();
    }
    const more = sheet.locator('.more button');
    if (await more.isVisible()) await more.click();
    if (response.senses.length) await sheet.locator('.sense').nth(response.senses.length - 1).waitFor();
    const words = [];
    for (const group of await sheet.locator('.group:visible').all()) {
      words.push((await group.locator(':scope > .part-of-speech, :scope > .word-facts').allInnerTexts()).join(' '));
    }
    const senses = [];
    for (const sense of await sheet.locator('.sense:visible').all()) {
      await sense.locator('.number').click();
      await sense.and(page.locator('.selected')).waitFor();
      senses.push(await sense.innerText());
    }
    assert.equal(senses.length, response.senses.length, entry);
    results.push({entry, title, readings, words, senses, sheet: await sheet.innerText()});
  }
  assert.deepEqual(errors, []);
  await writeFile(join(dir, 'web.json'), JSON.stringify(results));
} finally {
  await browser.close();
}
