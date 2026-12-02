import {ChangeDetectionStrategy, Component, computed, input} from '@angular/core';
import {CardDef} from './cardgame.models';

export type CardSize = 'hand' | 'table' | 'mini';

/** The monsters that have a drawing at `assets/img/cardgame/<id>.webp`. A static list, so no card asks for a missing file. */
export const CARDS_WITH_ART: ReadonlySet<string> = new Set([
  'paper_cut', 'redshirt', 'silverfish', 'insta_love', 'secret_admirer', 'map_on_page_one', 'endless_prologue',
  'wedding_crasher', 'doomed_mentor', 'technobabble', 'seven_part_trilogy', 'the_butler', 'red_herring', 'cliffhanger',
]);

function capitalised(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, ' ');
}

export function genreName(genre: string | null | undefined): string {
  switch (genre) {
    case 'fantasy':
      return $localize`Fantasy`;
    case 'romance':
      return $localize`Romance`;
    case 'thriller':
      return $localize`Thriller`;
    case 'scifi':
      return $localize`Sci-fi`;
    default:
      return genre ? capitalised(genre) : '';
  }
}

/** The small line over a card's name: what kind of card it is. A bonus is printed beside it as the card's figure. */
export function cardEyebrow(card: CardDef): string {
  switch (card.type) {
    case 'monster':
      return card.genre ? $localize`Monster · ${genreName(card.genre)}:genre:` : $localize`Monster`;
    case 'curse':
      if (card.kind === 'lingering') return $localize`Lingering curse`;
      return card.kind === 'junk' ? $localize`Junk curse` : $localize`Curse`;
    case 'gear':
      return card.slot === 'trinket' ? $localize`Trinket` : $localize`Gear`;
    case 'boost':
      return $localize`Boost`;
    case 'special':
      if (card.subtype === 'one_shot') return $localize`One-shot`;
      if (card.subtype === 'enhancer') return $localize`Enhancer`;
      return card.subtype === 'attached' ? $localize`Stays on the table` : $localize`Special`;
    case 'role':
      return $localize`Role`;
    case 'event':
      return $localize`Event`;
    case 'objective':
      return $localize`Objective`;
    default:
      return capitalised(String(card.type));
  }
}

/** The facts at the foot of a card, joined on one line. */
export function cardFoot(card: CardDef): string {
  const facts: string[] = [];
  switch (card.type) {
    case 'gear':
      if (card.slot === 'gear' && (card.slots_used ?? 1) > 1) facts.push($localize`${card.slots_used}:slots: slots`);
      if (card.slot === 'none') facts.push($localize`No slot`);
      if (card.genre) facts.push(genreName(card.genre));
      if (card.only_for) facts.push($localize`Only for ${capitalised(card.only_for)}:role:`);
      if (card.gold) facts.push($localize`${card.gold}:gold: gold`);
      break;
    case 'boost':
      if (card.gold) facts.push($localize`${card.gold}:gold: gold`);
      break;
    case 'special':
      if (card.timing_text) facts.push(card.timing_text);
      break;
    case 'curse':
      if (card.opened_text) facts.push($localize`Opened from a book: ${card.opened_text}:text:`);
      break;
  }
  return facts.join(' · ');
}

/**
 * One card, set in type. A monster sits on the dark aubergine ground with its level in mono; every other card is a
 * light card with an eyebrow naming its kind. Without a definition, or with `faceDown`, it shows its back.
 */
@Component({
  selector: 'app-cardgame-card',
  templateUrl: './cardgame-card.component.html',
  styleUrl: './cardgame-card.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.size-hand]': "size() === 'hand'",
    '[class.size-table]': "size() === 'table'",
    '[class.size-mini]': "size() === 'mini'",
    '[class.dimmed]': 'dimmed()',
    // The card data is English whatever the interface language, and the browser hyphenates by this.
    lang: 'en',
  },
})
export class CardgameCardComponent {
  readonly card = input<CardDef | null>(null);
  readonly size = input<CardSize>('hand');
  readonly faceDown = input(false);
  readonly dimmed = input(false);
  /** A monster's level in the fight, where enhancers and level rules have moved it off the printed one. */
  readonly level = input<number | null | undefined>(undefined);
  /** A monster's treasure in the fight. */
  readonly treasure = input<number | undefined>(undefined);
  /** The bonus a piece of gear gives where it lies, boost included. */
  readonly bonus = input<number | undefined>(undefined);
  /** A short extra line, for what is attached to the card on the table. */
  readonly note = input('');

  protected readonly back = computed(() => this.faceDown() || this.card() === null);
  protected readonly monster = computed(() => this.card()?.type === 'monster');
  protected readonly art = computed(() => {
    const card = this.card();
    return card && this.monster() && CARDS_WITH_ART.has(card.id) ? `assets/img/cardgame/${card.id}.webp` : null;
  });
  protected readonly eyebrow = computed(() => {
    const card = this.card();
    return card ? cardEyebrow(card) : '';
  });
  protected readonly foot = computed(() => {
    const card = this.card();
    return card ? cardFoot(card) : '';
  });

  /** The monster's level as shown: the fight's when given, else the printed one, else a question mark. */
  protected readonly shownLevel = computed(() => {
    const level = this.level() !== undefined ? this.level() : this.card()?.level;
    return level === null || level === undefined ? '?' : String(level);
  });
  protected readonly shownBonus = computed(() => {
    const bonus = this.bonus() ?? this.card()?.bonus;
    return bonus ? `+${bonus}` : '';
  });
  protected readonly reward = computed(() => {
    const card = this.card();
    if (!card) return '';
    const treasure = this.treasure() ?? card.treasure ?? 0;
    const levels = card.levels_won ?? 1;
    const treasureText = treasure === 1 ? $localize`1 treasure` : $localize`${treasure}:count: treasures`;
    const levelText = levels === 1 ? $localize`1 level` : $localize`${levels}:count: levels`;
    return `${treasureText} · ${levelText}`;
  });
  /** The figure a mini chip carries beside the name. */
  protected readonly miniFigure = computed(() => (this.monster() ? this.shownLevel() : this.shownBonus()));
  protected readonly body = computed(() => {
    const card = this.card();
    if (!card) return [];
    const lines = card.type === 'role' ? [card.passive_text, card.paid_text] : [card.type === 'objective' ? null : card.rules_text];
    return lines.filter((line): line is string => !!line);
  });
}
