import {layOutSyncRows, syncRows} from './sync-rows';

describe('sync rows (L9)', () => {
  // Every sentence is one line of twenty characters, so a row of four closes after four sentences.
  const perLine = {primary: 20, companion: 20};
  const nodes = (keys: number[], end = '.'): Node[] => keys.map(key => {
    const span = document.createElement('span');
    span.dataset['alignment'] = `1-1-${key}`;
    span.textContent = `${key}`.padEnd(19, 'x') + end;
    return span;
  });
  const range = (length: number): number[] => Array.from({length}, (_, index) => index);
  const keys = (rows: ReturnType<typeof syncRows>, side: 0 | 1): string[][] =>
    rows.map(row => row[side].map(node => (node as HTMLElement).dataset['alignment']!.slice(4)));

  it('closes a row after about four lines on both sides', () => {
    const rows = syncRows(nodes(range(11)), nodes(range(11)), perLine);
    expect(keys(rows, 0)).toEqual([['0', '1', '2', '3'], ['4', '5', '6', '7'], ['8', '9', '10']]);
    expect(keys(rows, 1)).toEqual(keys(rows, 0));
  });

  it('leaves a pair of up to ten lines whole, at whatever width that is', () => {
    expect(syncRows(nodes(range(10)), nodes(range(10)), perLine).length).toBe(1);
    expect(syncRows(nodes(range(11)), nodes(range(11)), {primary: 40, companion: 40}).length).toBe(1);
  });

  it('never cuts inside a sentence on either side', () => {
    expect(syncRows(nodes(range(11), ' –'), nodes(range(11)), perLine).length).toBe(1);
    expect(syncRows(nodes(range(11)), nodes(range(11), ','), perLine).length).toBe(1);
    const closing = nodes(range(11));
    closing[3].textContent = 'Er sagte: „Nein.“   ';
    const rows = syncRows(closing, nodes(range(11)), {primary: 16, companion: 20});
    expect(keys(rows, 0)[0]).toEqual(['0', '1', '2', '3']);
  });

  it('stretches a row to the next clean boundary where groups cross', () => {
    const rows = syncRows(nodes(range(11)), nodes([0, 1, 2, 4, 3, 5, 6, 7, 8, 9, 10]), perLine);
    expect(keys(rows, 0)[0]).toEqual(['0', '1', '2', '3', '4']);
    expect(keys(rows, 1)[0]).toEqual(['0', '1', '2', '4', '3']);
  });

  it('lays a rendered pair out again for a new width, moving the same sentence nodes', () => {
    const side = (name: string): string => `<p class="sbs-cell sbs-cell--${name}"><span class="sbs-segment" data-pair="0">`
      + range(12).map(key => `<span data-alignment="1-1-${key}">Sentence number ${key} is here.</span>`).join(' ') + '</span></p>';
    const root = document.createElement('div');
    root.style.font = '16px monospace';
    root.innerHTML = `<div class="sbs-pair sbs-pair--paragraph">${side('primary')}${side('companion')}</div>`;
    root.querySelectorAll<HTMLElement>('p').forEach(cell => cell.style.width = '200px');
    document.body.appendChild(root);
    const sentence = root.querySelector('[data-alignment]')!;

    layOutSyncRows(root);
    expect(root.querySelectorAll('.sbs-cell--primary > .sbs-row').length).toBeGreaterThan(1);

    root.querySelectorAll<HTMLElement>('p').forEach(cell => cell.style.width = '2000px');
    layOutSyncRows(root);
    expect(root.querySelectorAll('.sbs-row').length).toBe(0);
    expect(root.querySelectorAll('.sbs-segment').length).toBe(2);
    expect(root.querySelector('[data-alignment]')).toBe(sentence);
    root.remove();
  });
});
