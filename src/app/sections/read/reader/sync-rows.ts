/**
 * Sync rows (design L9): a long side-by-side paragraph pair is laid out as several grid rows, so the
 * two columns come level again every few lines. This works on the rendered cells and moves the
 * sentence nodes rather than rebuilding them, so it can run again on a resize or a change of type
 * without losing what is selected.
 */

/** A pair is cut once its taller side passes this many lines. */
const MIN_PAIR_LINES = 10;
/** A row closes at the first clean boundary after this many lines on its taller side. */
const ROW_LINES = 4;
const SENTENCE_END = /[.!?…]["'’”“»«›‹)\]]*$/;

export interface CharsPerLine {
  primary: number;
  companion: number;
}

export type SyncRow = [primary: Node[], companion: Node[]];

/**
 * Cuts both sides' nodes into rows. A cut is made only where both sides end a sentence and the
 * sentence groups before it are the same on both, so crossed or split groups stretch their row to
 * the next clean boundary. A short pair, or one without groups, stays one row.
 */
export function syncRows(primary: Node[], companion: Node[], charsPerLine: CharsPerLine): SyncRow[] {
  const whole: SyncRow[] = [[primary, companion]];
  const length = (nodes: Node[]): number => nodes.reduce((sum, node) => sum + (node.textContent?.length ?? 0), 0);
  const lines = (first: Node[], second: Node[]): number =>
    Math.max(length(first) / charsPerLine.primary, length(second) / charsPerLine.companion);
  if (lines(primary, companion) <= MIN_PAIR_LINES) return whole;

  const keysOf = (node: Node): string[] => {
    if (!(node instanceof HTMLElement)) return [];
    const own = node.dataset['alignment'] ? [node] : [];
    return [...own, ...Array.from(node.querySelectorAll<HTMLElement>('[data-alignment]'))]
      .map(element => element.dataset['alignment']!);
  };
  const primaryKeys = primary.map(keysOf);
  const companionKeys = companion.map(keysOf);
  const inCompanion = new Set(companionKeys.flat());
  const order = Array.from(new Set(primaryKeys.flat().filter(key => inCompanion.has(key))));
  const shared = new Set(order);

  // Where a side divides into the groups in `before` and the rest, or null when they overlap.
  const cutAt = (keys: string[][], before: Set<string>): number | null => {
    const cut = keys.findIndex(own => own.some(key => shared.has(key) && !before.has(key)));
    return cut > 0 && !keys.slice(cut).some(own => own.some(key => before.has(key))) ? cut : null;
  };
  const endsSentence = (nodes: Node[]): boolean =>
    SENTENCE_END.test(nodes.map(node => node.textContent ?? '').join('').trimEnd());

  const rows: SyncRow[] = [];
  const before = new Set<string>();
  let primaryStart = 0;
  let companionStart = 0;
  for (const key of order) {
    before.add(key);
    const primaryCut = cutAt(primaryKeys, before);
    const companionCut = cutAt(companionKeys, before);
    if (primaryCut === null || companionCut === null) continue;
    const row: SyncRow = [primary.slice(primaryStart, primaryCut), companion.slice(companionStart, companionCut)];
    if (lines(...row) < ROW_LINES || !endsSentence(row[0]) || !endsSentence(row[1])) continue;
    rows.push(row);
    primaryStart = primaryCut;
    companionStart = companionCut;
  }
  if (rows.length === 0) return whole;
  rows.push([primary.slice(primaryStart), companion.slice(companionStart)]);
  return rows;
}

/**
 * Lays out every side-by-side paragraph pair under `root` for its current column widths and type.
 * A pair whose width and font have not changed is left alone, unless `force` says the font itself did.
 */
export function layOutSyncRows(root: HTMLElement, force = false): void {
  const canvas = document.createElement('canvas').getContext('2d');
  if (!canvas) return;
  root.querySelectorAll<HTMLElement>('.sbs-pair--paragraph').forEach(pair => {
    const [primary, companion] = Array.from(pair.children) as HTMLElement[];
    if (!primary || !companion) return;
    const cells = [primary, companion];
    const measures = cells.map(cell => {
      const style = getComputedStyle(cell);
      return {
        width: cell.getBoundingClientRect().width,
        font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
      };
    });
    const layout = measures.map(measure => `${Math.round(measure.width)} ${measure.font}`).join('|');
    if ((!force && pair.dataset['layout'] === layout) || measures.some(measure => measure.width === 0)) return;
    pair.dataset['layout'] = layout;

    const runs = cells.map(joinRows);
    if (!runs[0] || !runs[1]) return;
    const [primaryPerLine, companionPerLine] = runs.map((run, side) => {
      const sample = run!.textContent?.slice(0, 400) || 'n';
      canvas.font = measures[side].font;
      return measures[side].width / (canvas.measureText(sample).width / sample.length);
    });
    const rows = syncRows(Array.from(runs[0].childNodes), Array.from(runs[1].childNodes),
      {primary: primaryPerLine, companion: companionPerLine});
    if (rows.length > 1) cells.forEach((cell, side) => splitIntoRows(cell, runs[side]!, rows.map(row => row[side])));
  });
}

/** Puts a cell back to its one run and returns it; null for a cell that holds more than one pair. */
function joinRows(cell: HTMLElement): HTMLElement | null {
  const lines = Array.from(cell.querySelectorAll<HTMLElement>(':scope > .sbs-row'));
  if (lines.length > 0) {
    const [first, ...rest] = lines.map(line => line.firstElementChild as HTMLElement);
    rest.forEach(run => first.append(...Array.from(run.childNodes)));
    cell.replaceChildren(first);
    cell.classList.remove('sbs-cell--synced');
    cell.style.gridRow = '';
    return first;
  }
  const onlyRun = cell.children.length === 1 && cell.firstElementChild!.classList.contains('sbs-segment')
    && Array.from(cell.childNodes).every(node => node instanceof Element || !node.textContent?.trim());
  return onlyRun ? cell.firstElementChild as HTMLElement : null;
}

/** One block per row, each with its own copy of the run, inside a cell that stays one paragraph. */
function splitIntoRows(cell: HTMLElement, run: HTMLElement, rows: Node[][]): void {
  const lines = rows.map(nodes => {
    const part = run.cloneNode() as HTMLElement;
    part.append(...nodes);
    const line = document.createElement('span');
    line.className = 'sbs-row';
    line.appendChild(part);
    return line;
  });
  cell.replaceChildren(...lines);
  cell.classList.add('sbs-cell--synced');
  cell.style.gridRow = `1 / span ${rows.length}`;
}
