import {ChangeDetectionStrategy, Component, computed, signal} from '@angular/core';

/** One answer of the dictionary: the word it files the answer under, and what it says. */
interface Lookup {
  headword: string;
  /** Part of speech and level, as the word sheet words them. */
  facts: string;
  /** The translation, where the sentence is not in the page's language. */
  gloss?: string;
  definition: string;
}

interface Unit extends Lookup {
  /** For an expression in pieces: what each piece answers when it is looked up without the sentence. */
  alone?: Record<string, Lookup>;
}

interface Token {
  text: string;
  /** The unit a word belongs to; spaces and punctuation have none. */
  unit?: number;
}

interface Sentence {
  label: string;
  language: 'en' | 'de';
  tokens: Token[];
  units: Unit[];
  /** The word chosen when the sentence opens. */
  start: number;
}

/** Each word of `text` in order takes the unit at the same place in `units`. */
function tokens(text: string, units: number[]): Token[] {
  let word = 0;
  return text.split(/([^\p{L}]+)/u).filter(Boolean)
    .map(part => /\p{L}/u.test(part) ? {text: part, unit: units[word++]} : {text: part});
}

const VERB = $localize`verb`, PRONOUN = $localize`pronoun`, NOUN = $localize`noun`, ADVERB = $localize`adverb`,
  PREPOSITION = $localize`preposition`, DETERMINER = $localize`determiner`;
const SHE: Unit = {headword: 'she', facts: `${PRONOUN} · A1`, definition: 'a woman, girl or female animal already mentioned or known'};

/**
 * A word that is one piece of something bigger. Three sentences were read by the resolver the reader
 * and Discover use (Studio, 30 December 2026) and its answers are copied here, with what the dictionary
 * says of each piece looked up alone. Nothing is fetched. Replace a sentence only with one it has read.
 */
const SENTENCES: Sentence[] = [
  {
    label: $localize`Idiom`,
    language: 'en',
    tokens: tokens('She took everything he did for granted.', [0, 1, 2, 3, 4, 1, 1]),
    start: 12,
    units: [
      SHE,
      {
        headword: 'take for granted', facts: `${VERB} · B2`,
        definition: 'to fail to value someone or something because they are always there',
        alone: {
          took: {headword: 'take', facts: `${VERB} · A1`, definition: 'to reach out and get hold of something with your hand'},
          for: {headword: 'for', facts: `${PREPOSITION} · A1`, definition: 'intended to be given to or used by a particular person'},
          granted: {headword: 'granted', facts: `${ADVERB} · B2`, definition: 'used to accept that something is true before saying something different'},
        },
      },
      {headword: 'everything', facts: `${PRONOUN} · A1`, definition: 'all the objects, facts, actions or ideas that exist or are involved'},
      {headword: 'he', facts: `${PRONOUN} · A1`, definition: 'used for a man, boy or male animal already mentioned'},
      {headword: 'do', facts: `${VERB} · A1`, definition: 'to carry out an action, activity or piece of work'},
    ],
  },
  {
    label: $localize`Phrasal verb`,
    language: 'en',
    tokens: tokens('She turned the job down.', [0, 1, 2, 3, 1]),
    start: 8,
    units: [
      SHE,
      {
        headword: 'turn down', facts: `${VERB} · B1`,
        definition: 'to refuse an offer or request, or the person who makes it',
        alone: {
          turned: {headword: 'turn', facts: `${VERB} · A1`, definition: 'to change the direction you are facing or moving in'},
          down: {headword: 'down', facts: `${ADVERB} · A1`, definition: 'towards or in a lower place or position'},
        },
      },
      {headword: 'the', facts: `${DETERMINER} · A1`, definition: 'used before a noun when everyone knows which one is meant'},
      {headword: 'job', facts: `${NOUN} · A1`, definition: 'the regular work that a person does to earn money'},
    ],
  },
  {
    label: $localize`German verb`,
    language: 'de',
    tokens: tokens('Der Regen hörte erst am Abend auf.', [0, 1, 2, 3, 4, 5, 2]),
    start: 12,
    units: [
      {headword: 'der', facts: `${DETERMINER} · A1`, gloss: $localize`the`, definition: 'zeigt an, dass eine bestimmte oder schon bekannte Person oder Sache gemeint ist'},
      {headword: 'Regen', facts: `${NOUN} · A1`, gloss: $localize`rain`, definition: 'Wasser, das in Tropfen aus den Wolken auf die Erde fällt'},
      {
        headword: 'aufhören', facts: `${VERB} · A2`, gloss: $localize`stop, end`,
        definition: 'nicht länger andauern, zu einem Ende kommen',
        alone: {
          hörte: {headword: 'hören', facts: `${VERB} · A1`, gloss: $localize`hear`, definition: 'Geräusche, Töne oder Stimmen mit den Ohren wahrnehmen'},
          auf: {headword: 'auf', facts: `${PREPOSITION} · A1`, gloss: $localize`on`, definition: 'gibt an, dass sich etwas oben an der Fläche von etwas befindet'},
        },
      },
      {headword: 'erst', facts: `${ADVERB} · A2`, gloss: $localize`not until, only`, definition: 'nicht früher als zu einem bestimmten, späteren Zeitpunkt'},
      {headword: 'am', facts: `${PREPOSITION} · A1`, gloss: $localize`on the, at the, in the`, definition: 'Verschmelzung aus „an“ und „dem“, vor männlichen und sächlichen Nomen im Dativ'},
      {headword: 'Abend', facts: `${NOUN} · A1`, gloss: $localize`evening`, definition: 'Tageszeit zwischen dem Ende des Nachmittags und der Nacht'},
    ],
  },
];

@Component({
  selector: 'app-landing-context',
  templateUrl: './landing-context.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './landing-context.component.less',
})
export class LandingContextComponent {
  protected readonly sentences = SENTENCES;
  protected readonly index = signal(1);
  protected readonly sentence = computed(() => SENTENCES[this.index()]);
  /** The tapped word, as a place among the sentence's tokens. */
  protected readonly picked = signal(this.sentence().start);
  protected readonly word = computed(() => this.sentence().tokens[this.picked()]);
  protected readonly unit = computed(() => this.sentence().units[this.word().unit!]);
  /** What the tapped word answers on its own, when it is one piece of an expression. */
  protected readonly alone = computed(() => this.unit().alone?.[this.word().text]);

  /** The expression as it stands in the sentence, with a gap wherever other words come between its pieces. */
  protected readonly pieces = computed(() => {
    const unit = this.word().unit;
    const words = this.sentence().tokens.filter(token => token.unit !== undefined);
    return words.reduce((text, token, at) => token.unit !== unit ? text
      : text + (!text ? '' : words[at - 1].unit === unit ? ' ' : ' … ') + token.text, '');
  });

  protected open(sentence: number): void {
    this.index.set(sentence);
    this.picked.set(SENTENCES[sentence].start);
  }
}
