import {expect, test} from '@playwright/test';

const id = '01989f47-4c2a-7a10-9e5b-751983624a25';
const book = {id, editionSlug: 'original-en', workSlug: 'book', title: 'Book', author: 'Author', language: 'EN', cefrLevel: 'B2', description: '', publicationYear: 1818, coverUrl: null, wordCount: 4000, progressPercentage: null, isTranslation: false, hasTranslation: false, hasParallelTranslation: false, languageVariants: []};
const original = {...book, editionType: 'original'};
const easier = {...book, id: id.slice(0, -1) + '6', editionSlug: 'easier-en', cefrLevel: 'B1',
  editionType: 'adaptation', sourceEditionSlug: original.editionSlug};
const partial = {...easier, id: id.slice(0, -1) + '7', editionSlug: 'partial-en', cefrLevel: 'A2'};

test('switching level follows the paragraph in both directions and refuses missing chapters', async ({page}) => {
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    const editions = [original, easier, partial];
    const current = editions.find(item => path.includes('/public/books/' + item.editionSlug));
    if (current && path.endsWith('/chapters')) {
      await route.fulfill({json: [{id, sequence: current === partial ? 1 : 11, title: 'Chapter V', analysisStatus: 'complete', descriptions: []}]});
    } else if (current && path.endsWith('/text')) {
      const paragraphs = Array.from({length: 80}, (_, i) => {
        const words = current === easier && i < 40 ? 'Many more words before our paragraph. '.repeat(12) : 'A sentence.';
        return `<p data-group="group-${i}">${current.cefrLevel} ${words}</p>`;
      });
      await route.fulfill({contentType: 'text/html', body: '<section class="chapter"><h2 class="chapter-title" id="chapter-11">Chapter V</h2>'
          + paragraphs.join('') + '</section>'});
    } else if (current && path.endsWith('/' + current.editionSlug)) {
      await route.fulfill({json: {...current, languageVariants: editions.map(item => ({...item, aligned: item !== current}))}});
    } else await route.fulfill({status: 401, json: {message: 'Anonymous preview'}});
  });
  await page.goto('/books/original-en/11');
  const picker = page.getByLabel('Reading level', {exact: true});
  const paragraph = page.locator('[data-group="group-42"]');
  await expect(paragraph).toContainText('B2');
  await paragraph.evaluate(p => {
    const wrapper = p.closest('.reader-content-wrapper')!;
    wrapper.scrollTop += p.getBoundingClientRect().top - wrapper.getBoundingClientRect().top - wrapper.clientHeight / 3 + 5;
  });
  for (const edition of [easier, original]) {
    await picker.selectOption(edition.editionSlug);
    await expect(page).toHaveURL(new RegExp('/books/' + edition.editionSlug + '/11$'));
    await expect(paragraph).toContainText(edition.cefrLevel);
    await expect.poll(() => paragraph.evaluate(p => {
      const wrapper = p.closest('.reader-content-wrapper')!;
      return Math.abs(p.getBoundingClientRect().top - wrapper.getBoundingClientRect().top - wrapper.clientHeight / 3 + 5);
    })).toBeLessThan(5);
  }
  await picker.selectOption('partial-en');
  await expect(page.getByText('This chapter isn’t available at that level yet.')).toBeVisible();
  await expect(picker).toHaveValue(original.editionSlug);
  await expect(page).toHaveURL(/\/books\/original-en\/11$/);
});
