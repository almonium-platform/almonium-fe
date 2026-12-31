import {expect, test} from '@playwright/test';

const id = '01989f47-4c2a-7a10-9e5b-751983624a25';
const book = {id, editionSlug: 'original-en', workSlug: 'book', title: 'Book', author: 'Author', language: 'EN', cefrLevel: 'B2', description: '', publicationYear: 1818, coverUrl: null, wordCount: 4000, progressPercentage: null, isTranslation: false, hasTranslation: false, hasParallelTranslation: false, languageVariants: []};
const original = {...book, editionType: 'original'};
const easier = {...book, id: id.slice(0, -1) + '6', editionSlug: 'easier-en', cefrLevel: 'B1',
  editionType: 'adaptation', sourceEditionSlug: original.editionSlug};
const partial = {...easier, id: id.slice(0, -1) + '7', editionSlug: 'partial-en', cefrLevel: 'A2'};

test('switching level follows the paragraph in both directions and refuses missing chapters', async ({page}) => {
  let release!: () => void;
  const delayed = new Promise<void>(resolve => release = resolve);
  let sourceLoads = 0;
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    const editions = [original, easier, partial];
    const current = editions.find(item => path.includes('/public/books/' + item.editionSlug));
    if (current && path.endsWith('/chapters')) {
      await route.fulfill({json: [{id, sequence: current === partial ? 1 : 11, title: 'Chapter V', analysisStatus: 'complete', descriptions: []}]});
    } else if (current && path.endsWith('/text')) {
      if (current === easier) await delayed;
      if (current === original) sourceLoads++;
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
  const wrapper = await page.locator('.reader-content-wrapper').elementHandle();
  for (const edition of [easier, original]) {
    await picker.selectOption(edition.editionSlug);
    if (edition === easier) {
      await expect(picker).toHaveAttribute('aria-busy', 'true');
      await expect(paragraph).toContainText('B2');
      release();
    }
    await expect(page).toHaveURL(new RegExp('/books/' + edition.editionSlug + '/11$'));
    await expect(paragraph).toContainText(edition.cefrLevel);
    expect(await wrapper!.evaluate(w => w.isConnected)).toBe(true);
    await expect.poll(() => paragraph.evaluate(p => {
      const wrapper = p.closest('.reader-content-wrapper')!;
      return Math.abs(p.getBoundingClientRect().top - wrapper.getBoundingClientRect().top - wrapper.clientHeight / 3 + 5);
    })).toBeLessThan(5);
    if (edition === easier) {
      await paragraph.getByRole('button', {name: 'Show original paragraph'}).click();
      await expect(paragraph).toContainText('B2');
      await expect(page.locator('[data-group="group-43"]')).toContainText('B1');
      await expect(picker).toHaveValue(easier.editionSlug);
      await paragraph.getByRole('button', {name: 'Show adapted paragraph'}).click();
      await expect(paragraph).toContainText('B1');
    }
  }
  expect(sourceLoads).toBe(1);
  await picker.selectOption('partial-en');
  await expect(page.getByText('This chapter isn’t available at that level yet.')).toBeVisible();
  await expect(picker).toHaveValue(original.editionSlug);
  await expect(page).toHaveURL(/\/books\/original-en\/11$/);
});

test('opening an adaptation directly lets a reader peek, retry and keep reading after a failed level change', async ({page}) => {
  let unavailable = true;
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    const current = [original, easier].find(item => path.includes('/public/books/' + item.editionSlug));
    if (!current || path.includes('/vocabulary')) return route.fulfill({status: 401, json: {}});
    if (path.endsWith('/chapters')) return route.fulfill({json: [{id, sequence: 11, title: 'Chapter V', analysisStatus: 'complete', descriptions: []}]});
    if (path.endsWith('/text')) {
      if (current === original && unavailable) return route.fulfill({status: 503, json: {}});
      return route.fulfill({contentType: 'text/html', body: '<section class="chapter"><h2 class="chapter-title" id="chapter-11">Chapter V</h2>'
        + '<p data-group="paragraph">' + current.cefrLevel + ' text</p><p data-group="other">Second paragraph</p></section>'});
    }
    return route.fulfill({json: {...current, languageVariants: [{...original, aligned: true}, easier]}});
  });
  await page.goto('/books/easier-en/11');
  const block = page.locator('[data-group="paragraph"]');
  await block.getByRole('button').click();
  await expect(page.getByText('The original paragraph isn’t available.')).toBeVisible();
  await page.getByLabel('Reading level', {exact: true}).selectOption(original.editionSlug);
  await expect(page.getByText('Could not open this level. Try again.')).toBeVisible();
  await expect(block).toContainText('B1 text');
  await expect(page).toHaveURL(/easier-en\/11$/);
  unavailable = false;
  await block.click({position: {x: 250, y: 10}});
  await expect(block).toContainText('B2 text');
  await block.getByRole('button').press('Enter');
  await expect(block).toContainText('B1 text');
});
