import {PlanDto} from './plan.model';
import {PlanLimitKeys} from './userinfo.model';
import {expectNumber, expectRecord} from '../shared/runtime-validation';

export type BillingPeriod = 'monthly' | 'yearly';

export interface FoundingMemberStatus {
  capacity: number;
  claimed: number;
}

export function parseFoundingMemberStatus(value: unknown): FoundingMemberStatus {
  const status = expectRecord(value, 'founding-member status');
  return {
    capacity: expectNumber(status['capacity'], 'founding-member status.capacity'),
    claimed: expectNumber(status['claimed'], 'founding-member status.claimed'),
  };
}

const PLAN_TYPE: Record<BillingPeriod, PlanDto['type']> = {monthly: 'MONTHLY', yearly: 'YEARLY'};

/**
 * The paid offer as a visitor sees it. The paywall and the landing page both price the same thing,
 * and the rule — the founder price while places remain, the list price once they are gone — lives
 * here so the two can never quote different numbers. It is also why neither of them holds a price
 * of its own: a hardcoded figure is how a page ends up advertising a plan that no longer exists.
 */
export class PlanOffer {
  private readonly premiumPrice: Record<BillingPeriod, number | null> = {monthly: null, yearly: null};
  private readonly founderPrice: Record<BillingPeriod, number | null> = {monthly: null, yearly: null};
  private readonly planIds: Record<BillingPeriod, string> = {monthly: '', yearly: ''};
  // Both cadences grant the same entitlement, so one map answers for the tier.
  private readonly limits: Record<string, number> = {};

  constructor(plans: PlanDto[], private readonly foundingStatus: FoundingMemberStatus | null) {
    for (const period of Object.keys(PLAN_TYPE) as BillingPeriod[]) {
      const plan = plans.find(candidate => candidate.type === PLAN_TYPE[period]);
      if (!plan) {
        continue;
      }
      this.premiumPrice[period] = plan.price;
      this.founderPrice[period] = plan.founderPrice;
      this.planIds[period] = String(plan.id);
      Object.assign(this.limits, plan.limits);
    }
  }

  get founderOfferAvailable(): boolean {
    return !!this.foundingStatus && this.foundingStatus.claimed < this.foundingStatus.capacity;
  }

  get founderSoldOut(): boolean {
    return !!this.foundingStatus && this.foundingStatus.claimed >= this.foundingStatus.capacity;
  }

  get capacity(): number {
    return this.foundingStatus?.capacity ?? 0;
  }

  get claimed(): number {
    return this.foundingStatus?.claimed ?? 0;
  }

  get tierLabel(): string {
    return this.founderOfferAvailable ? $localize`Founding member` : $localize`Premium`;
  }

  get ctaLabel(): string {
    return this.founderOfferAvailable ? $localize`Claim your place` : $localize`Go Premium`;
  }

  /**
   * What the paid tier grants, from the server that enforces it. The fallback is the figure the
   * card was drawn with: the plans request has to land before any price renders anyway, so this
   * only covers that window and the error path — the same bargain Subscription.getLimit strikes.
   */
  limitFor(key: string, fallback: number): number {
    return this.limits[key] ?? fallback;
  }

  // What a place is worth: how many there are, and the price the offer reverts to without one.
  get founderLimitNote(): string {
    const standard = this.premiumPrice.monthly;
    const capacity = this.capacity;
    return standard === null
      ? $localize`${capacity}:capacity: founding memberships.`
      : $localize`${capacity}:capacity: founding memberships, then $${standard}:standardPrice: a month.`;
  }

  planId(period: BillingPeriod): string {
    return this.planIds[period];
  }

  // The one price that applies to this visitor for this cadence — never a band, never a range.
  priceFor(period: BillingPeriod): number | null {
    const founderValue = this.founderPrice[period];
    if (this.founderOfferAvailable && founderValue !== null) {
      return founderValue;
    }
    return this.premiumPrice[period];
  }

  // The figure that no longer applies, struck through in muted ink at body size. While places
  // remain it is the standard price, so the founder rate has something to bite on; once the last
  // one is gone it is the founder rate itself, proof the offer was real. Either way it is never a
  // second price the reader could try to pick, and there is nothing to strike when no offer ran.
  struckPriceFor(period: BillingPeriod): number | null {
    const applicable = this.priceFor(period);
    let struck: number | null = null;
    if (this.founderOfferAvailable) {
      struck = this.premiumPrice[period];
    } else if (this.founderSoldOut) {
      struck = this.founderPrice[period];
    }
    return struck === null || struck === applicable ? null : struck;
  }

  alternatePeriod(period: BillingPeriod): BillingPeriod {
    return period === 'monthly' ? 'yearly' : 'monthly';
  }

  /**
   * What sits under the headline price, one short line each. The annual discount is only ever
   * stated as arithmetic — the yearly amount and what it comes to a month — never as a percentage,
   * a saving, or a count of free months: "2 months free" is the weakest reading of the figure and
   * the phrase every product at this discount uses. With monthly selected, the annual amount is a
   * single line of cross-sell. With annual selected, the effective monthly rate comes first, then
   * what the same year costs billed monthly, so the saving is visible without being claimed.
   */
  cadenceNotes(period: BillingPeriod): string[] {
    const monthly = this.priceFor('monthly');
    const yearly = this.priceFor('yearly');
    if (period === 'monthly') {
      if (yearly === null) return [];
      const monthlyRate = effectiveMonthlyRate(yearly);
      return [$localize`or $${yearly}:yearlyPrice: a year — that’s ${monthlyRate}:monthlyRate: a month`];
    }
    const notes: string[] = [];
    if (yearly !== null) {
      const monthlyRate = effectiveMonthlyRate(yearly);
      notes.push($localize`That’s ${monthlyRate}:monthlyRate: a month`);
    }
    if (monthly !== null) {
      const yearAtMonthly = monthly * 12;
      notes.push($localize`or $${yearAtMonthly}:yearAtMonthly: a year, billed monthly at $${monthly}:monthlyPrice:`);
    }
    return notes;
  }

  /**
   * The one sentence the annual prompt says to a monthly member. It quotes the member's own tier —
   * a founder keeps the founder rate whatever the offer's state today — and, like every other
   * reading of the discount, it is arithmetic rather than a percentage.
   */
  annualPromptLine(founder: boolean): string | null {
    const yearly = this.tierPrice('yearly', founder);
    const monthly = this.tierPrice('monthly', founder);
    if (yearly === null || monthly === null) {
      return null;
    }
    const monthlyRate = effectiveMonthlyRate(yearly);
    return $localize`$${yearly}:yearlyPrice: a year comes to ${monthlyRate}:monthlyRate: a month, instead of $${monthly}:monthlyPrice:.`;
  }

  private tierPrice(period: BillingPeriod, founder: boolean): number | null {
    return (founder ? this.founderPrice[period] : null) ?? this.premiumPrice[period];
  }
}

// A yearly amount as its monthly equivalent: whole dollars where it divides, cents where it does not.
export function effectiveMonthlyRate(yearly: number): string {
  const rate = yearly / 12;
  return Number.isInteger(rate) ? `$${rate}` : `$${rate.toFixed(2)}`;
}

export function periodLabel(period: BillingPeriod): string {
  return period === 'monthly' ? $localize`/ month` : $localize`/ year`;
}

// The free tier's saved-item ceiling. The backend has no plan-limit key for it, so the number
// lives here and prints in both the static line and the signed-in usage line.
export const FREE_SAVED_ITEMS_LIMIT = 100;

/**
 * What each tier buys, in the words the pricing card uses. The paywall and the landing page draw
 * the same two cards, so the entries live beside the prices rather than once in each component,
 * where they drifted into two different lists of two different lengths.
 */
export function freeTierFeatures(savedItems: number | null): string[] {
  return [
    $localize`Every book in the library, unlimited reading`,
    $localize`Request or vote for any public-domain book`,
    $localize`Unlimited word lookups in English, German, Spanish, French, Italian and Portuguese`,
    $localize`In any other language: every entry already made, plus 20 new ones`,
    $localize`Audio in the main varieties of each language`,
    savedItemsFeature(savedItems),
    $localize`One target language, unlimited review`,
    $localize`10 replies from Almo every 24 hours`,
    $localize`Confusion feedback`,
  ];
}

// The number the card was drawn with, and what it prints until the offer lands.
const PAID_ACTIVE_LANGS_FALLBACK = 3;

export function paidTierFeatures(offer: PlanOffer | null): string[] {
  const languages = offer?.limitFor(PlanLimitKeys.MAX_ACTIVE_LANGS, PAID_ACTIVE_LANGS_FALLBACK)
    ?? PAID_ACTIVE_LANGS_FALLBACK;
  return [
    $localize`Unlimited saved words, and ${languages}:languages: languages at once`,
    $localize`Unlimited new entries in all 328 languages`,
    $localize`Audio in every variety, from Canadian to Indian English`,
    $localize`Every book at your level — B1, B2 and C1 editions*`,
    $localize`60 replies from Almo every 24 hours`,
    $localize`Narrated audiobooks, coming soon`,
    $localize`Your book requests go first, ready within a day`,
    $localize`Import 2 of your own books a month, private to you`,
    $localize`Share word packs with friends`,
    $localize`10% off printed editions`,
  ];
}

/** The small print under the paid card that holds whether or not a founder place is left. */
export function paidTierNotes(): {lead: string; rest: string[]} {
  return {
    lead: $localize`Almonium is co-created by its members. The first time anyone looks up a word or requests a book, it’s added for everyone.`,
    rest: [
      $localize`Extra imports are available as credits. An imported book takes up to a day: the first chapter is ready first, and you get an email when the rest is done.`,
      $localize`* Not every book reaches every level. Each goes as far down as it can without losing the story.`,
    ],
  };
}

// The saved entry counts only for a reader who is signed in and has saved something. A new
// account reads the plain ceiling: "0 of 100" is a scold, not information.
function savedItemsFeature(savedItems: number | null): string {
  return savedItems
    ? $localize`${savedItems}:saved: of ${FREE_SAVED_ITEMS_LIMIT}:limit: saved words and phrases`
    : $localize`${FREE_SAVED_ITEMS_LIMIT}:limit: saved words and phrases`;
}
