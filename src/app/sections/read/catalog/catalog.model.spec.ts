import {CatalogEntry, CatalogHit, addable, authorBatches, catalogMeta, groupUnlocksByYear, isCatalogQuery, parseCatalogHits, parseWorkUnlocks, planCatalogResults, seriesPlace} from './catalog.model';

const titles = (entries: CatalogEntry[]): string[] => entries.map(entry => entry.kind === 'work' ? entry.hit.title : `${entry.title}: ${entry.hits.map(hit => hit.title).join(', ')}`);

describe('catalog model', () => {
  const hit = (title: string, state: CatalogHit['state'], extra: Partial<CatalogHit> = {}): CatalogHit => ({
    id: title, title, originalTitle: null, originalLanguage: null, author: 'Someone', year: 1900, state, workSlug: null, freeFrom: null, readers: null, wantedByMe: false, readerCountry: null, readerFreeFrom: null, freeIn: [], series: null, ...extra,
  });

  it('reads the search answer, with every optional field allowed to be missing', () => {
    const [first, second] = parseCatalogHits([
      {id: 'a', title: 'Dracula', originalTitle: null, originalLanguage: 'en', author: 'Bram Stoker', year: 1897, state: 'WANTABLE', workSlug: null, freeFrom: 1983, readers: 4, wantedByMe: true},
      {id: 'b', title: 'Untitled', state: 'UNDER_COPYRIGHT'},
    ]);
    expect(first).toEqual({id: 'a', title: 'Dracula', originalTitle: null, originalLanguage: 'en', author: 'Bram Stoker', year: 1897, state: 'WANTABLE', workSlug: null, freeFrom: 1983, readers: 4, wantedByMe: true, readerCountry: null, readerFreeFrom: null, freeIn: [], series: null});
    expect(second.author).toBeNull();
    expect(second.year).toBeNull();
    expect(second.readers).toBeNull();
    expect(second.wantedByMe).toBeFalse();
    expect(() => parseCatalogHits([{id: 'c', title: 'X', state: 'LOCKED'}])).toThrowError(/hits\[0\]\.state/);
  });

  it('keeps every hit off the shelf as a row and leaves what the shelf shows to the shelf', () => {
    const plan = planCatalogResults([
      hit('On shelf', 'ON_SHELF'),
      hit('Wanted', 'WANTABLE'),
      hit('Elsewhere', 'NOT_IN_YOUR_COUNTRY'),
      hit('Protected', 'UNDER_COPYRIGHT'),
    ]);
    expect(plan.copyright).toBeNull();
    expect(titles(plan.entries)).toEqual(['Wanted', 'Elsewhere', 'Protected']);
  });

  it('gives the card to a book under copyright only when it is the best hit, and keeps the others as rows', () => {
    const plan = planCatalogResults([hit('Lolita', 'UNDER_COPYRIGHT'), hit('Pnin', 'UNDER_COPYRIGHT'), hit('Old', 'WANTABLE')]);
    expect(plan.copyright?.title).toBe('Lolita');
    expect(titles(plan.entries)).toEqual(['Pnin', 'Old']);
    expect(planCatalogResults([])).toEqual({copyright: null, entries: []});
  });

  it('folds a run of hits sharing a series into one entry, its works on the shelf included, and gives no card', () => {
    const series = (position: string | null) => ({series: {id: 'Q8337', title: 'Harry Potter', position, size: 3}});
    const plan = planCatalogResults([
      hit('Prequel', 'UNDER_COPYRIGHT', series('0.5')),
      hit('Stone', 'ON_SHELF', series('1')),
      hit('Chamber', 'UNDER_COPYRIGHT', series('2')),
      hit('Rise of Harry Potter', 'WANTABLE', {author: 'Other'}),
    ]);
    expect(plan.copyright).toBeNull();
    expect(titles(plan.entries)).toEqual(['Harry Potter: Prequel, Stone, Chamber', 'Rise of Harry Potter']);
    expect(plan.entries[0].kind === 'series' && plan.entries[0].author).toBe('Someone');
  });

  it('numbers a series place only when it is a whole number', () => {
    const at = (position: string | null) => ({series: {id: 'q', title: 'S', position, size: 2}});
    expect(seriesPlace(at('3'))).toBe('3');
    expect(seriesPlace(at('0.5'))).toBeNull();
    expect(seriesPlace(at(null))).toBeNull();
    expect(seriesPlace({series: null})).toBeNull();
  });

  it('writes author · year from whichever is known', () => {
    expect(catalogMeta({author: 'Bram Stoker', year: 1897})).toBe('Bram Stoker · 1897');
    expect(catalogMeta({author: null, year: 1897})).toBe('1897');
    expect(catalogMeta({author: 'Anon', year: null})).toBe('Anon');
    expect(catalogMeta({author: null, year: null})).toBe('');
  });

  it('asks the catalogue only once two letters or digits survive folding', () => {
    expect(isCatalogQuery('é')).toBeFalse();
    expect(isCatalogQuery(" '. ")).toBeFalse();
    expect(isCatalogQuery('Él')).toBeTrue();
    expect(isCatalogQuery('11')).toBeTrue();
  });
});

describe('the unlock map data (W7)', () => {
  it('reads the answer and groups countries by the year they free the work, unknown last', () => {
    const unlocks = parseWorkUnlocks({
      id: 'w', title: 'Winnie-the-Pooh', author: 'A. A. Milne', year: 1926, readerCountry: 'DE', readerFreeFrom: 2027,
      countries: [
        {country: 'CA', status: 'FREE', year: 2007, rule: 'Life + 50 for authors who died by 1971, life + 70 after'},
        {country: 'DE', status: 'PROTECTED', year: 2027, rule: "Author's life + 70 years"},
        {country: 'MX', status: 'PROTECTED', year: 2057, rule: "Author's life + 100 years"},
        {country: 'US', status: 'FREE', year: 2022, rule: '95 years after publication for works published before 1978, life + 70 after'},
        {country: 'XK', status: 'UNKNOWN', year: null, rule: "Author's life + 70 years"},
      ],
    });
    expect(unlocks.readerFreeFrom).toBe(2027);
    expect(groupUnlocksByYear(unlocks.countries).map(group => [group.year, group.countries.map(c => c.country)])).toEqual([
      [2007, ['CA']], [2022, ['US']], [2027, ['DE']], [2057, ['MX']], [null, ['XK']],
    ]);
    expect(() => parseWorkUnlocks({id: 'w', title: 'X', readerCountry: 'DE', countries: [{country: 'DE', status: 'LOCKED', year: null, rule: ''}]}))
      .toThrowError(/unlocks\.countries\[0\]\.status/);
  });
});

describe('a batch by author, and what a row may offer', () => {
  const hit = (title: string, state: CatalogHit['state'], extra: Partial<CatalogHit> = {}): CatalogHit => ({
    id: title, title, originalTitle: null, originalLanguage: null, author: 'Someone', year: 1900, state, workSlug: null, freeFrom: null,
    readers: null, wantedByMe: false, readerCountry: null, readerFreeFrom: null, freeIn: [], series: null, ...extra,
  });

  it('groups a batch by author, the most wanted author and title first, a work with no author standing alone', () => {
    const batches = authorBatches([
      hit('Zeta', 'UNDER_COPYRIGHT', {author: 'Ann Young'}),
      hit('Baal', 'UNDER_COPYRIGHT', {author: 'Bertolt Brecht'}),
      hit('Galileo', 'UNDER_COPYRIGHT', {author: 'Bertolt Brecht', readers: 7}),
      hit('Orphan', 'UNDER_COPYRIGHT', {author: null}),
      hit('Alpha', 'UNDER_COPYRIGHT', {author: 'Carl Adams'}),
    ]);

    expect(batches.map(batch => batch.author)).toEqual(['Bertolt Brecht', null, 'Carl Adams', 'Ann Young']);
    expect(batches[0].surname).toBe('Brecht');
    expect(batches[0].works.map(work => work.title)).toEqual(['Galileo', 'Baal']);
    expect(batches[1].works.map(work => work.title)).toEqual(['Orphan']);
  });

  it('offers Add to the shelf only for a wantable work with a year and a free original we can fetch', () => {
    const source = (kind: string, more: object = {}) => ({kind, language: 'en', label: null, translation: false, pageUrl: '', downloadUrl: '', status: 'FREE' as const, shape: null, preferred: true, ...more});
    const wantable = hit('Kim', 'WANTABLE');
    expect(addable(wantable, [source('GUTENBERG')])).toBeTrue();
    expect(addable(wantable, [source('ELTEC')])).toBeTrue();
    expect(addable(wantable, [source('UKRLIB')])).toBeTrue();
    expect(addable(wantable, [source('ILIBRARY')])).toBeTrue();
    expect(addable(wantable, [source('BEQ')])).toBeFalse();
    expect(addable(wantable, [source('GUTENBERG', {translation: true})])).toBeFalse();
    expect(addable({...wantable, year: null}, [source('GUTENBERG')])).toBeFalse();
    expect(addable(hit('Lolita', 'UNDER_COPYRIGHT'), [source('GUTENBERG')])).toBeFalse();
  });
});
