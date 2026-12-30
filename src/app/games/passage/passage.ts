import {CardDto} from '../../models/card.model';
import {chapterPlaceLabel} from '../../models/chapter-place.model';

interface Gap {
  before: string;
  answer: string;
  filled: boolean;
}

export class Passage {
  readonly gaps: Gap[] = [];
  readonly bank: string[];
  readonly tail: string;
  selected = '';
  message = '';
  misses = 0;

  constructor(text: string, answers: RegExpExecArray[], extras: string[], readonly source: string) {
    let start = 0;
    for (const match of answers) {
      this.gaps.push({before: text.slice(start, match.index), answer: match[0], filled: false});
      start = match.index + match[0].length;
    }
    this.tail = text.slice(start);
    this.bank = [...this.gaps.map(g => g.answer), ...extras];
    for (let i = this.bank.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.bank[i], this.bank[j]] = [this.bank[j], this.bank[i]];
    }
  }

  get solved() { return this.gaps.filter(g => g.filled).length; }
  used(word: string) { return this.gaps.some(g => g.filled && g.answer === word); }

  choose(word: string) {
    if (this.used(word)) return;
    this.selected = this.selected === word ? '' : word;
    this.message = '';
  }

  fill(gap: Gap) {
    if (gap.filled) return;
    if (!this.selected) {
      this.message = $localize`Choose a word below first.`;
      return;
    }
    if (gap.answer === this.selected) {
      gap.filled = true;
      this.message = $localize`That fits.`;
    } else {
      this.misses++;
      this.message = $localize`Try another word here.`;
    }
    this.selected = '';
  }
}

/** Use a single saved context. Never stitch unrelated sentences into a quotation. */
export function findPassage(cards: CardDto[]): Passage | null {
  const key = (text: string) => text.normalize('NFC').toLowerCase();
  const entries = new Map(cards.filter(c => /^\p{L}+$/u.test(c.entry)).map(c => [key(c.entry), c]));
  for (const card of cards) {
    const text = card.sourceContext?.trim();
    if (!text || text.length > 800) continue;
    const tokens = [...text.matchAll(/[\p{L}\p{M}]+/gu)];
    const seen = new Set<string>();
    const answers = tokens.filter(match => {
      const word = key(match[0]);
      if (!entries.has(word) || seen.has(word)) return false;
      seen.add(word);
      return true;
    }).slice(0, 5);
    if (answers.length < 3) continue;
    const extras = [...entries].filter(([word]) => !seen.has(word)).slice(0, 2).map(([, c]) => c.entry);
    const source = [card.sourceBookTitle, card.sourcePlace && chapterPlaceLabel(card.sourcePlace)].filter(Boolean).join(' · ');
    return new Passage(text, answers, extras, source);
  }
  return null;
}

export function samplePassage(): Passage {
  const text = 'Il fallait attendre la nuit pour traverser la ville. La brume montait lentement de la rivière et le froid était vif. Elle posa la main sur son épaule sans rien dire, et il sentit un sanglot lui serrer la gorge.';
  return new Passage(text, [...text.matchAll(/attendre|brume|vif|épaule|sanglot/g)], ['soupçon', 'tiède'], '');
}
