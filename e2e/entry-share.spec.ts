import {expect, test} from '@playwright/test';

// Sharing a word or one of its meanings from Discover: anyone may, and the link is the public dictionary page.
const lookup = {
  entry: 'niche', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: 'lexicon',
  frequency: {score: 4.1, band: 'Common', provenance: 'wordfreq'}, pronunciations: [], homophones: [],
  senses: [
    {index: 1, key: 'ceb2c5ca-7399-416f-b982-09ae31eb0819', headword: 'niche', partOfSpeech: 'adjective', transcription: null, translations: ['вузький', 'нішевий'],
      definition: 'relating to or aimed at only a small, special group of people', cefr: 'C1', examples: [{text: 'The shop sells niche products that you cannot find anywhere else.'}]},
    {index: 2, key: '7427375c-a387-4d1c-8620-9cb1237d8f42', headword: 'niche', partOfSpeech: 'noun', transcription: null, translations: ['покликання'],
      definition: 'a job or activity that suits your skills and personality perfectly', cefr: 'C1', examples: [{text: 'After years of trying different jobs, she finally found her niche.'}]},
  ],
};

for (const width of [1280, 390]) {
  test(`a visitor copies a link to one meaning, and one to the word, at ${width}px`, async ({page, context}, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({width, height: 900});
    await page.addInitScript(() => localStorage.setItem('current_language', JSON.stringify('EN')));
    await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
      const path = new URL(route.request().url()).pathname;
      if (path.includes('/public/discover/lookup/')) await route.fulfill({json: lookup});
      else if (path.endsWith('/info/languages/supported')) await route.fulfill({json: ['EN', 'UK']});
      else await route.fulfill({status: 404, json: {message: `Unexpected ${path}`}});
    });
    await page.goto('/discover/en?text=niche');
    const senses = page.locator('.sense');
    await expect(senses).toHaveCount(2);
    await senses.nth(1).click();

    await senses.nth(1).getByRole('button', {name: 'Share this meaning'}).click();
    await expect(senses.nth(1).locator('.share-note')).toHaveText('Link copied');
    await page.screenshot({path: testInfo.outputPath('meaning.png'), animations: 'disabled'});
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/dictionary\/en\/niche\?sense=7427375c$/);
    // The meaning keeps a readable measure beside its buttons.
    expect((await senses.nth(1).locator('.body').boundingBox())!.width).toBeGreaterThan(width === 390 ? 170 : 400);

    await page.getByRole('button', {name: 'Share this word'}).click();
    await expect(page.locator('.entry-header .share-note')).toHaveText('Link copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/dictionary\/en\/niche\?via=share$/);
  });
}
