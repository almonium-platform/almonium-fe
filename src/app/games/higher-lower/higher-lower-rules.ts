/**
 * The rules of Higher or Lower that do not need a screen: which word comes next, how a figure and a rank are
 * written, how far apart two words are in words, and where a figure sits on the scale. Kept apart from the component
 * so they can be tested on their own; every function is pure except where it takes a random source.
 */

export interface HigherLowerWord {
  headword: string;
  gloss: string | null;
  /** Uses per million words in print. */
  perMillion: number;
  /** Rank among all the language's words by that figure, 1 the most common. */
  rank: number;
}

/** How many times apart the pair after the n-th is aimed at: wide first, then down to one and a half from pair 7. */
const GAPS = [100, 40, 16, 8, 4, 2.5];
const LATE_GAP = 1.5;
/** No pair is ever closer than this, so the answer is never a coin toss on rounding. */
export const CLOSEST_RATIO = 1.3;

export function gapForPair(pairNumber: number): number {
  return GAPS[pairNumber - 1] ?? LATE_GAP;
}

function ratio(a: HigherLowerWord, b: HigherLowerWord): number {
  return Math.max(a.perMillion, b.perMillion) / Math.min(a.perMillion, b.perMillion);
}

/** The first known word: one from which the first gap fits at least one way, when the batch has any. */
export function pickFirst(pool: readonly HigherLowerWord[], random: () => number = Math.random): HigherLowerWord | null {
  if (pool.length === 0) return null;
  const figures = pool.map(word => word.perMillion);
  const low = Math.min(...figures);
  const high = Math.max(...figures);
  const gap = gapForPair(1);
  const roomy = pool.filter(word => word.perMillion * gap <= high || word.perMillion / gap >= low);
  const from = roomy.length > 0 ? roomy : pool;
  return from[Math.floor(random() * from.length)];
}

/**
 * The word to place against {@code known} as pair {@code pairNumber}: aim the gap up or down at random, turn round if
 * that leaves the batch's range, then take the unused word nearest the aim on a log scale that is at least
 * {@link CLOSEST_RATIO} away. Null when no unused word qualifies.
 */
export function pickNext(
  known: HigherLowerWord,
  pairNumber: number,
  pool: readonly HigherLowerWord[],
  used: ReadonlySet<string>,
  random: () => number = Math.random,
): HigherLowerWord | null {
  const candidates = pool.filter(word => !used.has(word.headword) && word.headword !== known.headword
    && ratio(word, known) >= CLOSEST_RATIO);
  if (candidates.length === 0) return null;
  const figures = pool.map(word => word.perMillion);
  const low = Math.min(...figures);
  const high = Math.max(...figures);
  const gap = gapForPair(pairNumber);
  let up = random() < 0.5;
  const aim = (goingUp: boolean) => goingUp ? known.perMillion * gap : known.perMillion / gap;
  if (aim(up) > high || aim(up) < low) up = !up;
  const target = Math.log(aim(up));
  let best = candidates[0];
  let bestDistance = Infinity;
  for (const word of candidates) {
    const distance = Math.abs(Math.log(word.perMillion) - target);
    if (distance < bestDistance) {
      best = word;
      bestDistance = distance;
    }
  }
  return best;
}

const WHOLE = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});
const ONE_DECIMAL = new Intl.NumberFormat('en-US', {minimumFractionDigits: 1, maximumFractionDigits: 1});

/** Whole numbers from 1 up, one decimal below 1. */
export function formatFigure(perMillion: number): string {
  return perMillion < 0.95 ? ONE_DECIMAL.format(perMillion) : WHOLE.format(perMillion);
}

/** How many times as often the more used word turns up, in the words the reveal sentence uses. */
export function ratioPhrase(times: number): string {
  if (times < 1.75) return $localize`about one and a half times`;
  if (times < 2.25) return $localize`about twice`;
  if (times < 2.75) return $localize`about two and a half times`;
  const rounded = times < 10 ? Math.round(times) : Number(times.toPrecision(2));
  return $localize`about ${WHOLE.format(rounded)}:count: times`;
}

const ORDINAL = new Intl.PluralRules('en-US', {type: 'ordinal'});
const ORDINAL_SUFFIX: Record<string, string> = {one: 'st', two: 'nd', few: 'rd', other: 'th'};

/** A rank rounded to two significant figures from 100 up, as the reveal says it: "2,300th". */
export function formatRank(rank: number): string {
  const rounded = rank < 100 ? rank : Number(rank.toPrecision(2));
  return WHOLE.format(rounded) + ORDINAL_SUFFIX[ORDINAL.select(rounded)];
}

/** Where a figure sits on the log scale of 1 to about 3,000 per million, in percent; beyond either end pins to it. */
export function scalePosition(perMillion: number): number {
  return Math.max(0, Math.min(100, Math.log10(Math.max(perMillion, 1e-9)) / 3.5 * 100));
}

/** The figure shown while the blank counts up: log interpolation with an ease-out, so small numbers are not rushed. */
export function countingFigure(from: number, to: number, progress: number): number {
  const eased = 1 - Math.pow(1 - progress, 3);
  return Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * eased);
}
