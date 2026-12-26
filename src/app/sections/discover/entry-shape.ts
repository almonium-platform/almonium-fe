import {scriptName, writtenForm} from './entry-details';
import {isoLanguageName} from '../../services/language-name.service';
import {DiscoverPronunciation, DiscoverForm, DiscoverGrammar, DiscoverLabels, DiscoverLexeme, DiscoverRegion, DiscoverRelation, DiscoverSense} from './discover.service';

/**
 * The lexicon's keys in the words the sheet prints. An entry says what a word is with closed sets of keys (a label
 * "informal", a grammar value "Mass", a form's feature "Plur"); this file is the one place they become text. A key
 * this build does not know is shown as it came, so a new label reads plainly before it is named here.
 */

/** How a variety tag is named on the sheet: "British" for en-GB. The component passes its own catalogue lookup. */
export type VarietyNamer = (tag: string) => string;

const LABELS: Record<string, string> = {
  formal: $localize`formal`, informal: $localize`informal`, slang: $localize`slang`,
  derogatory: $localize`derogatory`, offensive: $localize`offensive`, vulgar: $localize`vulgar`, humorous: $localize`humorous`,
  ironic: $localize`ironic`, euphemistic: $localize`euphemistic`, endearing: $localize`endearing`, disapproving: $localize`disapproving`,
  dated: $localize`dated`, archaic: $localize`archaic`, historical: $localize`historical`,
  literary: $localize`literary`, poetic: $localize`poetic`, elevated: $localize`elevated`, official: $localize`official`,
  nonstandard: $localize`nonstandard`, proscribed: $localize`often considered wrong`,
  familiar: $localize`familiar`, polite: $localize`polite`, honorific: $localize`honorific`, humble: $localize`humble`,
};

const DOMAINS: Record<string, string> = {
  agriculture: $localize`agriculture`, anatomy: $localize`anatomy`, architecture: $localize`architecture`, art: $localize`art`,
  astronomy: $localize`astronomy`, aviation: $localize`aviation`, biology: $localize`biology`, botany: $localize`botany`,
  chemistry: $localize`chemistry`, computing: $localize`computing`, cooking: $localize`cooking`, economics: $localize`economics`,
  education: $localize`education`, electricity: $localize`electricity`, finance: $localize`finance`, fishing: $localize`fishing`,
  geography: $localize`geography`, geology: $localize`geology`, grammar: $localize`grammar`, history: $localize`history`,
  hunting: $localize`hunting`, law: $localize`law`, linguistics: $localize`linguistics`, literature: $localize`literature`,
  mathematics: $localize`mathematics`, medicine: $localize`medicine`, military: $localize`military`, music: $localize`music`,
  mythology: $localize`mythology`, nautical: $localize`nautical`, philosophy: $localize`philosophy`, photography: $localize`photography`,
  physics: $localize`physics`, politics: $localize`politics`, psychology: $localize`psychology`, religion: $localize`religion`,
  sport: $localize`sport`, technology: $localize`technology`, theatre: $localize`theatre`, transport: $localize`transport`,
  zoology: $localize`zoology`,
};

/**
 * A grammar value in words, by key; a value under `mainly` is said with "usually" in front, one under `often` with
 * "often", one under `sometimes` with "sometimes".
 */
const GRAMMAR: Record<string, Record<string, string>> = {
  countability: {Count: $localize`countable`, Mass: $localize`uncountable`, Both: $localize`countable or uncountable`},
  valency: {
    Tr: $localize`transitive`, Intr: $localize`intransitive`, Both: $localize`transitive or intransitive`,
    Refl: $localize`reflexive`, Impers: $localize`impersonal`,
  },
  number: {Sing: $localize`singular only`, Plur: $localize`plural only`},
  position: {Attr: $localize`only before a noun`, Pred: $localize`not before a noun`},
  aspect: {Imp: $localize`imperfective`, Perf: $localize`perfective`, Both: $localize`imperfective and perfective`},
  // Hum is the Polish masculine noun for a man: the dictionaries' mos (męskoosobowy)
  animacy: {Hum: $localize`personal`, Anim: $localize`animate`, Inan: $localize`inanimate`},
  gender: {Masc: $localize`masculine`, Fem: $localize`feminine`, Neut: $localize`neuter`, Com: $localize`common gender`},
};

/**
 * `Com` on a word that is not a noun: "inteligente", "feliz" agree with either gender in the one form. On a noun
 * it is "el/la estudiante", which is what "common gender" names.
 */
const ONE_FORM_FOR_BOTH_GENDERS = $localize`one form for both genders`;
const NOUNS = new Set(['NOUN', 'PROPN']);
/** The values of `gender_also`. */
const ALSO_GENDERS = ['Masc', 'Fem', 'Neut'];

/** The same values where they hold for most uses, not all. */
const MAINLY: Record<string, Record<string, string>> = {
  countability: {Count: $localize`usually countable`, Mass: $localize`usually uncountable`},
  valency: {Tr: $localize`usually transitive`, Intr: $localize`usually intransitive`},
  number: {Sing: $localize`usually singular`, Plur: $localize`usually plural`},
  position: {Attr: $localize`usually before a noun`, Pred: $localize`usually not before a noun`},
};

/** The same values where they hold for many uses, but not for most. */
const OFTEN: Record<string, Record<string, string>> = {
  countability: {Count: $localize`often countable`, Mass: $localize`often uncountable`},
  valency: {Tr: $localize`often transitive`, Intr: $localize`often intransitive`},
  number: {Sing: $localize`often singular`, Plur: $localize`often plural`},
  position: {Attr: $localize`often before a noun`, Pred: $localize`often not before a noun`},
};

/** The same values where they hold for some uses, fewer than under `often`. */
const SOMETIMES: Record<string, Record<string, string>> = {
  countability: {Count: $localize`sometimes countable`, Mass: $localize`sometimes uncountable`},
  valency: {Tr: $localize`sometimes transitive`, Intr: $localize`sometimes intransitive`},
  number: {Sing: $localize`sometimes singular`, Plur: $localize`sometimes plural`},
  position: {Attr: $localize`sometimes before a noun`, Pred: $localize`sometimes not before a noun`},
};

/** A value said four ways: where it holds without exception, under `mainly`, under `often`, under `sometimes`. */
type Levelled = [string, string, string, string];

/** `Attr` on a noun: "barroom" stands before another noun ("a barroom brawl"). An adjective keeps the words above. */
const BEFORE_ANOTHER_NOUN: Levelled = [
  $localize`used before another noun`, $localize`usually before another noun`, $localize`often before another noun`,
  $localize`sometimes before another noun`,
];

/**
 * How a noun stands with an article (the Hague, a must, Malta), the number of the verb it takes (the news is, the
 * police are, the team is or are), and the side of its noun a modifier stands on (French "petit" before, "à
 * retardement" after); then where in its sentence a word stands (`Both` is the start or the end), and the verb "to
 * be" a Spanish or Portuguese adjective takes, in the language's own word.
 */
const LEVELLED: Record<string, Record<string, Levelled>> = {
  article: {
    Def: [
      $localize`with the definite article`, $localize`usually with the definite article`, $localize`often with the definite article`,
      $localize`sometimes with the definite article`,
    ],
    Ind: [
      $localize`with the indefinite article`, $localize`usually with the indefinite article`, $localize`often with the indefinite article`,
      $localize`sometimes with the indefinite article`,
    ],
    No: [
      $localize`without an article`, $localize`usually without an article`, $localize`often without an article`,
      $localize`sometimes without an article`,
    ],
  },
  agreement: {
    Sing: [
      $localize`takes a singular verb`, $localize`usually takes a singular verb`, $localize`often takes a singular verb`,
      $localize`sometimes takes a singular verb`,
    ],
    Plur: [
      $localize`takes a plural verb`, $localize`usually takes a plural verb`, $localize`often takes a plural verb`,
      $localize`sometimes takes a plural verb`,
    ],
    Both: [
      $localize`takes a singular or plural verb`, $localize`usually takes a singular or plural verb`,
      $localize`often takes a singular or plural verb`, $localize`sometimes takes a singular or plural verb`,
    ],
  },
  placement: {
    Pre: [$localize`before the noun`, $localize`usually before the noun`, $localize`often before the noun`, $localize`sometimes before the noun`],
    Post: [$localize`after the noun`, $localize`usually after the noun`, $localize`often after the noun`, $localize`sometimes after the noun`],
  },
  sentence_place: {
    Start: [
      $localize`at the start of a sentence`, $localize`usually at the start of a sentence`, $localize`often at the start of a sentence`,
      $localize`sometimes at the start of a sentence`,
    ],
    End: [
      $localize`at the end of a sentence`, $localize`usually at the end of a sentence`, $localize`often at the end of a sentence`,
      $localize`sometimes at the end of a sentence`,
    ],
    Both: [
      $localize`at the start or the end of a sentence`, $localize`usually at the start or the end of a sentence`,
      $localize`often at the start or the end of a sentence`, $localize`sometimes at the start or the end of a sentence`,
    ],
  },
  copula: {
    ser: [$localize`with ser`, $localize`usually with ser`, $localize`often with ser`, $localize`sometimes with ser`],
    estar: [$localize`with estar`, $localize`usually with estar`, $localize`often with estar`, $localize`sometimes with estar`],
  },
};

/** What holds of a word when the key is true: it is printed in italics (lexeme only), it stands between commas. */
const LEVELLED_FLAGS: Record<string, Levelled> = {
  italics: [
    $localize`written in italics`, $localize`usually written in italics`, $localize`often written in italics`,
    $localize`sometimes written in italics`,
  ],
  parenthetical: [
    $localize`set off by commas`, $localize`usually set off by commas`, $localize`often set off by commas`,
    $localize`sometimes set off by commas`,
  ],
  gender_fixed: [
    $localize`same gender for a man or a woman`, $localize`usually the same gender for a man or a woman`,
    $localize`often the same gender for a man or a woman`, $localize`sometimes the same gender for a man or a woman`,
  ],
  address: [
    $localize`used to address someone`, $localize`usually used to address someone`, $localize`often used to address someone`,
    $localize`sometimes used to address someone`,
  ],
  title: [
    $localize`used as a title before a name`, $localize`usually used as a title before a name`,
    $localize`often used as a title before a name`, $localize`sometimes used as a title before a name`,
  ],
  stands_alone: [
    $localize`used alone as a sentence`, $localize`usually used alone as a sentence`, $localize`often used alone as a sentence`,
    $localize`sometimes used alone as a sentence`,
  ],
};

/**
 * What the reflexive pronoun of a verb means, the case of an object, the mood of the clause that follows: each said
 * the four ways of a `Levelled`.
 */
const SAID_OF_THE_WORD: Record<string, Record<string, Levelled>> = {
  reflexive_meaning: {
    Self: [
      $localize`the pronoun means oneself`, $localize`the pronoun usually means oneself`, $localize`the pronoun often means oneself`,
      $localize`the pronoun sometimes means oneself`,
    ],
    Each: [
      $localize`the pronoun means each other`, $localize`the pronoun usually means each other`,
      $localize`the pronoun often means each other`, $localize`the pronoun sometimes means each other`,
    ],
    Change: [
      $localize`the pronoun marks a change of state`, $localize`the pronoun usually marks a change of state`,
      $localize`the pronoun often marks a change of state`, $localize`the pronoun sometimes marks a change of state`,
    ],
    Fixed: [
      $localize`the pronoun has no meaning of its own`, $localize`the pronoun usually has no meaning of its own`,
      $localize`the pronoun often has no meaning of its own`, $localize`the pronoun sometimes has no meaning of its own`,
    ],
    Passive: [
      $localize`the pronoun makes a passive`, $localize`the pronoun usually makes a passive`, $localize`the pronoun often makes a passive`,
      $localize`the pronoun sometimes makes a passive`,
    ],
    NotSelf: [
      $localize`the pronoun does not mean oneself`, $localize`the pronoun usually does not mean oneself`,
      $localize`the pronoun often does not mean oneself`, $localize`the pronoun sometimes does not mean oneself`,
    ],
  },
  object_case: {
    Acc: [
      $localize`takes an accusative object`, $localize`usually takes an accusative object`, $localize`often takes an accusative object`,
      $localize`sometimes takes an accusative object`,
    ],
    Dat: [
      $localize`takes a dative object`, $localize`usually takes a dative object`, $localize`often takes a dative object`,
      $localize`sometimes takes a dative object`,
    ],
    Gen: [
      $localize`takes a genitive object`, $localize`usually takes a genitive object`, $localize`often takes a genitive object`,
      $localize`sometimes takes a genitive object`,
    ],
    // Turkish: korkmak takes the ablative, evlenmek what stands with ile, ısrar etmek the locative
    Abl: [
      $localize`takes an ablative object`, $localize`usually takes an ablative object`, $localize`often takes an ablative object`,
      $localize`sometimes takes an ablative object`,
    ],
    Ins: [
      $localize`takes an instrumental object`, $localize`usually takes an instrumental object`, $localize`often takes an instrumental object`,
      $localize`sometimes takes an instrumental object`,
    ],
    Loc: [
      $localize`takes a locative object`, $localize`usually takes a locative object`, $localize`often takes a locative object`,
      $localize`sometimes takes a locative object`,
    ],
  },
  mood_after: {
    Sub: [
      $localize`followed by the subjunctive`, $localize`usually followed by the subjunctive`, $localize`often followed by the subjunctive`,
      $localize`sometimes followed by the subjunctive`,
    ],
    Ind: [
      $localize`followed by the indicative`, $localize`usually followed by the indicative`, $localize`often followed by the indicative`,
      $localize`sometimes followed by the indicative`,
    ],
  },
};

/** What kind of number word it is, and the case of a German verb's reflexive pronoun: said one way only. */
const KINDS: Record<string, Record<string, string>> = {
  num_type: {
    Card: $localize`cardinal number`, Ord: $localize`ordinal number`, Frac: $localize`fraction`, Mult: $localize`multiplicative number`,
  },
  reflexive_case: {Acc: $localize`reflexive pronoun in the accusative`, Dat: $localize`reflexive pronoun in the dative`},
};

/** What a word is when the key is true, with no "usually": a collective noun, a proverb, a verb that lacks forms. */
const KIND_FLAGS: Record<string, string> = {
  collective: $localize`collective noun`, proverb: $localize`proverb`, defective: $localize`lacks some forms`,
};

/** A part of speech as the word is "also used as" one, and as what stands beside a word. */
const A_PART_OF_SPEECH: Record<string, string> = {
  NOUN: $localize`a noun`, ADJ: $localize`an adjective`, ADV: $localize`an adverb`, VERB: $localize`a verb`,
  INTJ: $localize`an interjection`, PRON: $localize`a pronoun`, DET: $localize`a determiner`, ADP: $localize`a preposition`,
  CONJ: $localize`a conjunction`, NUM: $localize`a number`, PROPN: $localize`a name`,
};

/** What stands beside a word, where it is not a part of speech: an item of `beside` names these under `kinds`. */
const BESIDE_KINDS: Record<string, string> = {
  ...A_PART_OF_SPEECH,
  Inf: $localize`an infinitive`, Part: $localize`a past participle`, Ger: $localize`a gerund`, Comp: $localize`a comparative`,
  Sup: $localize`a superlative`, Poss: $localize`a possessive`, Neg: $localize`a negative word`, Clause: $localize`a clause`,
  Bare: $localize`a noun without an article`, Plur: $localize`a plural noun`, Sing: $localize`a singular noun`,
};

/** Who or what a word is said of: an item of `said_of` names these under `kinds`. */
const SAID_OF_KINDS: Record<string, string> = {
  Person: $localize`a person`, Man: $localize`a man`, Woman: $localize`a woman`, Child: $localize`a child`,
  Animal: $localize`an animal`, Plant: $localize`a plant`, Thing: $localize`a thing`, Place: $localize`a place`,
  Group: $localize`a group`,
};

/** Where an item's `level` stands in a `Levelled`. */
const ITEM_LEVELS: Record<string, 1 | 2 | 3> = {mainly: 1, often: 2, sometimes: 3};

/** A name that began as a trademark: one that still is one, and one that no longer is. */
const TRADEMARK: Record<string, string> = {Yes: $localize`a trademark`, Orig: $localize`originally a trademark`};

/**
 * The languages of `loan` the browser has no name for, or names otherwise than the mobile app's own list does
 * ("Māori", and "Filipino" for tl).
 */
const LOAN_LANGUAGES: Record<string, string> = {
  nah: $localize`Nahuatl`, tup: $localize`Tupi`, mi: $localize`Maori`, tl: $localize`Tagalog`,
};

/**
 * The form or the kind of sentence a word is met in, by the features an item of `used_in` carries, written the way
 * Universal Dependencies writes them: names in order, joined with "|".
 */
const USED_IN: Record<string, string> = {
  'Voice=Pass': $localize`in the passive`,
  'Polarity=Neg': $localize`in negative sentences`,
  'Mood=Int': $localize`in questions`,
  'Mood=Imp': $localize`as an order`,
  'Person=3': $localize`in the third person`,
  'Number=Sing|Person=3': $localize`in the third person singular`,
  'Number=Plur|Person=3': $localize`in the third person plural`,
  'VerbForm=Part': $localize`as a participle`,
  'VerbForm=Inf': $localize`in the infinitive`,
  'Aspect=Prog': $localize`in the progressive`,
};

/** A grammar key that is true or false, in words; a pair is [when true, when false], an empty word says nothing. */
const FLAGS: Record<string, [string, string]> = {
  irregular: [$localize`irregular`, ''],
  reflexive: [$localize`reflexive`, ''],
  separable: [$localize`separable`, $localize`inseparable`],
  invariable: [$localize`never changes its form`, ''],
  comparable: ['', $localize`not comparable`],
  suru: [$localize`makes a verb with する`, ''],
};

/** The flags that have words of their own under `mainly`, `often` and `sometimes`. */
const MAINLY_FLAGS: Record<string, [string, string]> = {
  reflexive: [$localize`usually reflexive`, ''],
  invariable: [$localize`usually does not change its form`, ''],
};

const OFTEN_FLAGS: Record<string, [string, string]> = {
  reflexive: [$localize`often reflexive`, ''],
  invariable: [$localize`often does not change its form`, ''],
  comparable: ['', $localize`often not comparable`],
};

const SOMETIMES_FLAGS: Record<string, [string, string]> = {
  reflexive: [$localize`sometimes reflexive`, ''],
  invariable: [$localize`sometimes does not change its form`, ''],
  comparable: ['', $localize`sometimes not comparable`],
};

/**
 * How the word before treats the start of this one, where its first sound does not say: le ouistiti beside l'oiseau,
 * le héros, le onze.
 */
const INITIAL: Record<string, string> = {
  Vowel: $localize`elision and liaison allowed`,
  Cons: $localize`no elision or liaison before it`,
  Both: $localize`elision and liaison optional`,
};

/**
 * Italian shows the same fact in the article: l'hotel and la hostess both begin with a silent h, l'uomo and il whisky
 * with the sound of w, il suono and lo swing with that of sw. First the masculine article, then the feminine.
 */
const ITALIAN_INITIAL: Record<string, [string, string]> = {
  Vowel: [$localize`takes l’`, $localize`takes l’`],
  Cons: [$localize`takes il`, $localize`takes la`],
  Impure: [$localize`takes lo`, $localize`takes la, not l’`],
  Both: [$localize`takes l’ or lo`, $localize`takes l’ or la`],
};

/** A Spanish feminine noun whose first syllable is a stressed a: el agua fría, las aguas; la hache. */
const SPANISH_INITIAL: Record<string, string> = {
  Vowel: $localize`takes el and un in the singular`,
  Cons: $localize`takes la, not el`,
};

/** How an abbreviation is said aloud: usw. as "und so weiter", USA letter by letter, NATO as a word. */
const READ: Record<string, string> = {
  Full: $localize`read as the full words`,
  Letters: $localize`said letter by letter`,
  Word: $localize`said as a word`,
};

/** The perfect auxiliary in the language's own word: a German verb takes "sein", a French one "être". */
const AUXILIARIES: Record<string, {have: string; be: string}> = {
  DE: {have: 'haben', be: 'sein'}, FR: {have: 'avoir', be: 'être'}, IT: {have: 'avere', be: 'essere'},
  PT: {have: 'ter', be: 'ser'}, ES: {have: 'haber', be: 'ser'}, NL: {have: 'hebben', be: 'zijn'},
};

const GERMAN_ARTICLES: Record<string, string> = {Masc: 'der', Fem: 'die', Neut: 'das'};
// Swedish has two genders and names them by the article: an en word (utrum, Com in the entry) and an ett word.
const SWEDISH_ARTICLES: Record<string, string> = {Com: 'en', Neut: 'ett'};
// Dutch learners know a noun as a de word or a het word; masculine and feminine are both de words.
const DUTCH_ARTICLES: Record<string, string> = {Masc: 'de', Fem: 'de', Com: 'de', Neut: 'het'};

const FEATURES: Record<string, Record<string, string>> = {
  Number: {Sing: $localize`singular`, Plur: $localize`plural`, Dual: $localize`dual`, Count: $localize`after numbers`},
  Case: {
    Nom: $localize`nominative`, Gen: $localize`genitive`, Dat: $localize`dative`, Acc: $localize`accusative`,
    Ins: $localize`instrumental`, Loc: $localize`locative`, Loc2: $localize`second locative`, Par: $localize`partitive`,
    Voc: $localize`vocative`, Abl: $localize`ablative`,
  },
  // Vir and Nvir are the two genders of the Polish plural: the dictionaries' mos and nmos
  Gender: {
    Masc: $localize`masculine`, Fem: $localize`feminine`, Neut: $localize`neuter`,
    Vir: $localize`masculine personal`, Nvir: $localize`not masculine personal`,
  },
  Animacy: {Hum: $localize`personal`, Anim: $localize`animate`, Inan: $localize`inanimate`},
  Definite: {Def: $localize`definite`, Ind: $localize`indefinite`, Cons: $localize`construct state`, Spec: $localize`specific`},
  NumType: {Card: $localize`cardinal`, Ord: $localize`ordinal`, Frac: $localize`fractional`, Mult: $localize`multiplicative`},
  Poss: {Yes: $localize`possessive`},
  PronType: {
    Prs: $localize`personal`, Dem: $localize`demonstrative`, Int: $localize`interrogative`, Rel: $localize`relative`,
    Ind: $localize`indefinite`, Tot: $localize`universal`, Neg: $localize`negative`, Art: $localize`article`,
  },
  Reflex: {Yes: $localize`reflexive`},
  Degree: {Cmp: $localize`comparative`, Sup: $localize`superlative`, Dim: $localize`diminutive`},
  // The register of a form where it is not the word's own: Polish se beside sobie
  Style: {
    Coll: $localize`colloquial`, Form: $localize`formal`, Arch: $localize`dated`, Vrnc: $localize`dialect`,
    Nstd: $localize`nonstandard`,
  },
  Mood: {Ind: $localize`indicative`, Sub: $localize`subjunctive`, Imp: $localize`imperative`, Cnd: $localize`conditional`},
  Tense: {Past: $localize`past`, Pres: $localize`present`, Fut: $localize`future`, Imp: $localize`imperfect`, Pqp: $localize`pluperfect`},
  Person: {1: $localize`1st person`, 2: $localize`2nd person`, 3: $localize`3rd person`},
  Polite: {Infm: $localize`informal`, Form: $localize`polite`, Elev: $localize`honorific`, Humb: $localize`humble`},
  Variant: {Short: $localize`short form`},
  PrepCase: {Pre: $localize`after a preposition`, Npr: $localize`without a preposition`},
  // The form a word takes only on one side of its noun: Spanish gran, buen, primer
  Placement: {Pre: $localize`before the noun`, Post: $localize`after the noun`},
  // A form a spelling reform introduced beside the traditional one: Ukrainian радости beside радості (2019)
  Reformed: {Yes: $localize`since the spelling reform`},
};

/**
 * How the next word begins when a form is the one used (a form's Before): Italian quel before a consonant, quell'
 * before a vowel, quello before s and a consonant; French bel and cet before a vowel.
 */
const NEXT_START: Record<string, string> = {
  Vowel: $localize`a vowel`, Cons: $localize`a consonant`, Impure: $localize`s + consonant, z, gn`,
};

/** "before a vowel or s + consonant, z, gn": what a form stands before, or nothing when the next word does not choose it. */
function standsBefore(stated: string | undefined): string {
  const starts = (stated ?? '').split(',').filter(start => NEXT_START[start]);
  if (!starts.length) return '';
  // Italian la and una stand before every consonant, the ordinary ones and the ones that take lo.
  const named = starts.includes('Cons') && starts.includes('Impure')
    ? [...starts.filter(start => start === 'Vowel').map(start => NEXT_START[start]), $localize`any consonant`]
    : starts.map(start => NEXT_START[start]);
  const what = named.join($localize` or `);
  return $localize`before ${what}:what:`;
}

/** The features of a form in the order a learner says them: "3rd person singular present", "genitive plural". */
const FEATURE_ORDER = ['Style', 'Variant', 'Person', 'Gender', 'Case', 'Number', 'Animacy', 'Degree', 'Mood', 'Tense', 'Polite',
  'NumType', 'Definite', 'PronType', 'Poss', 'Reflex', 'PrepCase', 'Placement', 'Reformed'];

const RELATIONS: Record<string, string> = {
  derived_from: $localize`from`,
  diminutive_of: $localize`diminutive of`,
  augmentative_of: $localize`augmentative of`,
  endearing_of: $localize`endearing form of`,
  feminine_of: $localize`feminine of`,
  agent_noun_of: $localize`the one who does it:`,
  verbal_noun_of: $localize`noun of the verb`,
  abstract_noun_of: $localize`abstract noun of`,
  adjective_of: $localize`adjective of`,
  adverb_of: $localize`adverb of`,
  aspect_partner: $localize`aspect partner`,
  confusable: $localize`not to be confused with`,
  form_of: $localize`form of`,
  only_in: $localize`only in`,
  mainly_in: $localize`mostly in`,
  inflects_like: $localize`conjugated like`,
  short_form: $localize`shortened to`,
  short_for: $localize`short for`,
  causative_of: $localize`causative of`,
  passive_of: $localize`passive of`,
  reciprocal_of: $localize`reciprocal of`,
  reflexive_of: $localize`reflexive of`,
};

/**
 * The UN M.49 areas a region may name besides a country, in the words the mobile app uses for them (its
 * `entry-shape.ts` has the same list): the browser's own names differ for two ("Northern America", "Caribbean").
 * The backend's EntrySchema.UN_REGIONS lists the same nine.
 */
const UN_AREAS: Record<string, string> = {
  '419': $localize`Latin America`, '029': $localize`the Caribbean`, '005': $localize`South America`, '013': $localize`Central America`,
  '021': $localize`North America`, '150': $localize`Europe`, '002': $localize`Africa`, '142': $localize`Asia`, '009': $localize`Oceania`,
};

/** Universal part-of-speech tags as the sheet heads its groups. */
const PARTS_OF_SPEECH: Record<string, string> = {
  ADJ: $localize`adjective`,
  ADP: $localize`preposition`,
  ADV: $localize`adverb`,
  AUX: $localize`auxiliary verb`,
  CCONJ: $localize`conjunction`,
  DET: $localize`determiner`,
  INTJ: $localize`interjection`,
  NOUN: $localize`noun`,
  NUM: $localize`numeral`,
  PART: $localize`particle`,
  PRON: $localize`pronoun`,
  PROPN: $localize`proper noun`,
  SCONJ: $localize`conjunction`,
  VERB: $localize`verb`,
};

/** "adjective" for ADJ; a tag this build does not know in lower case; nothing for none. */
export function partOfSpeechLabel(partOfSpeech: string | null): string {
  if (!partOfSpeech) return '';
  return PARTS_OF_SPEECH[partOfSpeech.toUpperCase()] ?? partOfSpeech.toLowerCase();
}

/** A language's name in the given locale, capitalised as a menu label; an ISO reference name when the browser lacks a translation. */
export function languageName(language: string, locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale, 'en'], {type: 'language', fallback: 'none'}).of(language.toLowerCase());
    if (name) return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  } catch {
    // Some browsers lack display names or reject the requested locale.
  }
  return isoLanguageName(language) ?? language;
}

function named(table: Record<string, string>, key: string): string {
  return table[key] ?? key.replace(/_/g, ' ');
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/**
 * "Ireland", "Latin America": the country or UN area of a tag the product has no variety for. The browser names the
 * country; for all 249 its English name is the one in the mobile app's own list.
 */
function areaName(tag: string, locale: string): string {
  const area = tag.split('-')[1];
  if (!area) return tag;
  if (UN_AREAS[area]) return UN_AREAS[area];
  try {
    return new Intl.DisplayNames([locale], {type: 'region'}).of(area) ?? tag;
  } catch {
    return tag;
  }
}

/** Where a sense is used: "British", "mainly Latin America". */
export function regionLabel(region: DiscoverRegion, varietyName: VarietyNamer, locale: string): string {
  const variety = varietyName(region.variety);
  const place = variety === region.variety ? areaName(region.variety, locale) : variety;
  return region.extent === 'mainly' ? $localize`mainly ${place}:place:` : place;
}

/** What kind of word a sense is, as the short marks beside it: where it is used first, then how, then its field. */
export function senseMarks(labels: DiscoverLabels, regions: DiscoverRegion[], varietyName: VarietyNamer, locale: string): string[] {
  const keys = [labels.formality, labels.politeness, ...labels.attitude, labels.time, ...labels.style, labels.normativity]
    .filter((key): key is string => !!key);
  return [
    ...regions.map(region => regionLabel(region, varietyName, locale)),
    ...keys.map(key => named(LABELS, key)),
    ...(labels.figurative ? [$localize`figurative`] : []),
    ...(labels.rare ? [$localize`rare`] : []),
    ...(labels.domain ? [named(DOMAINS, labels.domain)] : []),
  ];
}

/**
 * "in negative sentences or in questions": the items of `used_in` as alternatives. An item this build has no words
 * for is left out, and nothing is said when none is left.
 */
function usedIn(items: unknown): string {
  if (!Array.isArray(items)) return '';
  const phrases = (items as unknown[]).map(item => item && typeof item === 'object' && !Array.isArray(item)
    ? USED_IN[Object.entries(item as Record<string, unknown>).map(([name, value]) => `${name}=${String(value)}`).sort().join('|')]
    : undefined).filter((phrase): phrase is string => !!phrase);
  return [...new Set(phrases)].reduce((said, phrase) => said ? $localize`${said}:said: or ${phrase}:phrase:` : phrase, '');
}

/**
 * A word of the entry's language inside a line the app writes in the display language stands between these two, so
 * the sheet can print it apart: "the subject is usually a thing or événement" has one English word and one French
 * one side by side. They are Unicode's isolates for text set into a sentence of another language: they print
 * nothing, so a place that shows the line as plain text shows it as before.
 */
const CITED_START = '\u2068';
const CITED_END = '\u2069';

function cited(word: string): string {
  return CITED_START + word + CITED_END;
}

/** A line in the pieces the sheet prints: the app's own words, and each word of the entry's language (`cited`). */
export function citedParts(line: string): {text: string; cited: boolean}[] {
  const parts: {text: string; cited: boolean}[] = [];
  for (const [at, piece] of line.split(CITED_START).entries()) {
    const [inside, after] = at === 0 ? ['', piece] : piece.includes(CITED_END) ? piece.split(CITED_END, 2) : ['', piece];
    if (inside) parts.push({text: inside, cited: true});
    if (after) parts.push({text: after, cited: false});
  }
  return parts;
}

/** The line as plain text, for a place that prints every word alike. */
export function withoutCitations(line: string): string {
  return line.replaceAll(CITED_START, '').replaceAll(CITED_END, '');
}

/** The kinds and the words one item of `beside` or `said_of` names, as alternatives; empty when it names none the app knows. */
function namedIn(item: Record<string, unknown>, kinds: Record<string, string>): string {
  return alternatives([...strings(item['kinds']).map(each => kinds[each]).filter(Boolean), ...strings(item['words']).map(cited)]);
}

/** What stands beside the word, an item to a mark: "usually before an adjective", "before de", "with a possessive". */
function beside(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  return (items as unknown[]).flatMap(each => {
    if (!each || typeof each !== 'object' || Array.isArray(each)) return [];
    const item = each as Record<string, unknown>;
    const what = namedIn(item, BESIDE_KINDS);
    const level = ITEM_LEVELS[text(item['level']) ?? ''] ?? 0;
    const said: Record<string, Levelled> = {
      Before: [
        $localize`before ${what}:what:`, $localize`usually before ${what}:what:`, $localize`often before ${what}:what:`,
        $localize`sometimes before ${what}:what:`,
      ],
      After: [
        $localize`after ${what}:what:`, $localize`usually after ${what}:what:`, $localize`often after ${what}:what:`,
        $localize`sometimes after ${what}:what:`,
      ],
      With: [
        $localize`with ${what}:what:`, $localize`usually with ${what}:what:`, $localize`often with ${what}:what:`,
        $localize`sometimes with ${what}:what:`,
      ],
    };
    const mark = what ? said[text(item['side']) ?? '']?.[level] : undefined;
    return mark ? [mark] : [];
  });
}

/** Who or what the word is said of, an item to a mark: "the subject is usually a thing", "said of fruit". */
function saidOf(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  return (items as unknown[]).flatMap(each => {
    if (!each || typeof each !== 'object' || Array.isArray(each)) return [];
    const item = each as Record<string, unknown>;
    const what = namedIn(item, SAID_OF_KINDS);
    if (!what) return [];
    const level = ITEM_LEVELS[text(item['level']) ?? ''] ?? 0;
    const role = text(item['role']);
    if (role === 'Subject') {
      return [[
        $localize`the subject is ${what}:what:`, $localize`the subject is usually ${what}:what:`,
        $localize`the subject is often ${what}:what:`, $localize`the subject is sometimes ${what}:what:`,
      ][level]];
    }
    if (role === 'Object') {
      return [[
        $localize`the object is ${what}:what:`, $localize`the object is usually ${what}:what:`,
        $localize`the object is often ${what}:what:`, $localize`the object is sometimes ${what}:what:`,
      ][level]];
    }
    return [[
      $localize`said of ${what}:what:`, $localize`usually said of ${what}:what:`, $localize`often said of ${what}:what:`,
      $localize`sometimes said of ${what}:what:`,
    ][level]];
  });
}

/** "e", "e or i", "a, o or u": alternatives, the last joined with "or". */
function alternatives(items: string[]): string {
  return items.length < 2 ? items.join('') : $localize`${items.slice(0, -1).join(', ')}:said: or ${items[items.length - 1]}:phrase:`;
}

/** The strings of a list, each once; nothing for a value that is not a list. */
function strings(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set((value as unknown[]).filter((item): item is string => typeof item === 'string' && !!item))] : [];
}

/**
 * "French" for fr, in the display language and as that language writes it in a sentence; nothing for a code that
 * names no language the app knows.
 */
function loanLanguage(code: string, locale: string): string | undefined {
  if (!/^[a-z]{2,3}$/.test(code)) return undefined;
  if (LOAN_LANGUAGES[code]) return LOAN_LANGUAGES[code];
  try {
    const name = new Intl.DisplayNames([locale, 'en'], {type: 'language', fallback: 'none'}).of(code);
    if (name) return name;
  } catch {
    // Some browsers lack display names or reject the requested locale.
  }
  return isoLanguageName(code);
}

/**
 * How a letter of the stem is respelt in some forms, one sentence for each item of `respelling`, made from its
 * fields: "c becomes qu before e: toqué", "l doubles: excelled", "e becomes ie when stressed: pienso". An item that
 * does not say which letter becomes what is left out.
 */
function respellings(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  return (items as unknown[]).flatMap(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const {change, to, before, when, optional, examples} = item as Record<string, unknown>;
    const [letter, becomes] = [text(change), text(to)];
    if (!letter || !becomes) return [];
    let said = becomes === letter + letter
      ? optional === true ? $localize`${letter}:letter: can double` : $localize`${letter}:letter: doubles`
      : optional === true ? $localize`${letter}:letter: can become ${becomes}:to:` : $localize`${letter}:letter: becomes ${becomes}:to:`;
    const letters = alternatives(strings(before));
    if (letters) said = $localize`${said}:rule: before ${letters}:letters:`;
    if (when === 'silent') said = $localize`${said}:rule: before a silent ending`;
    else if (when === 'stressed') said = $localize`${said}:rule: when stressed`;
    const shown = strings(examples);
    return [shown.length ? `${said}: ${shown.join(', ')}` : said];
  });
}

/**
 * Grammar in words, in the order a dictionary gives it. `language` is the entry's code in capitals: it picks the
 * auxiliary's own word, and for German the article in place of the gender's name. `partOfSpeech` is the word's: it
 * tells an adjective's one form for both genders from a noun's common gender, and a noun that stands before another
 * noun from an adjective that stands before a noun. `locale` is the display language's: it names the language of a
 * loanword.
 */
export function grammarMarks(
  grammar: DiscoverGrammar, language: string, varietyName: VarietyNamer, partOfSpeech?: string | null, locale = 'en',
): string[] {
  const mainly = Array.isArray(grammar['mainly']) ? grammar['mainly'] : [];
  const often = Array.isArray(grammar['often']) ? grammar['often'] : [];
  const sometimes = Array.isArray(grammar['sometimes']) ? grammar['sometimes'] : [];
  /** Where a key's value stands in a `Levelled`: 0 without exception, 1 under `mainly`, 2 under `often`, 3 under `sometimes`. */
  const level = (key: string): 0 | 1 | 2 | 3 => mainly.includes(key) ? 1 : often.includes(key) ? 2 : sometimes.includes(key) ? 3 : 0;
  const noun = !!partOfSpeech && NOUNS.has(partOfSpeech.toUpperCase());
  const marks: string[] = [];
  const gender = text(grammar['gender']);
  if (gender) {
    const oneForm = gender === 'Com' && !!partOfSpeech && !NOUNS.has(partOfSpeech.toUpperCase());
    const article = language === 'DE' ? GERMAN_ARTICLES[gender] : language === 'SV' && !oneForm ? SWEDISH_ARTICLES[gender] : '';
    const dutch = language === 'NL' && noun ? DUTCH_ARTICLES[gender] : '';
    // de fiets, het huis; a de word that is masculine or feminine says which after the article
    if (dutch) marks.push(dutch, ...(gender === 'Masc' || gender === 'Fem' ? [named(GRAMMAR['gender'], gender)] : []));
    else marks.push(article || (oneForm ? ONE_FORM_FOR_BOTH_GENDERS : named(GRAMMAR['gender'], gender)));
  }
  // der or das Joghurt: the genders a noun is also used with. De or het matras: a Dutch noun's other article.
  const otherArticle = (each: string): string => language === 'NL' && noun && gender && DUTCH_ARTICLES[each] !== DUTCH_ARTICLES[gender]
    ? DUTCH_ARTICLES[each] : GRAMMAR['gender'][each];
  const also = alternatives(strings(grammar['gender_also']).filter(each => ALSO_GENDERS.includes(each)).map(otherArticle));
  if (also) marks.push($localize`also ${also}:genders:`);
  const plural = text(grammar['plural_class']);
  if (plural) marks.push($localize`plural ${plural}:ending:`);
  for (const key of ['countability', 'number', 'valency', 'position', 'aspect', 'animacy']) {
    const value = text(grammar[key]);
    if (key === 'valency' && value === 'Refl' && grammar['reflexive'] === true) continue;
    if (!value) continue;
    if (key === 'position' && value === 'Attr' && noun) marks.push(BEFORE_ANOTHER_NOUN[level(key)]);
    else marks.push([null, MAINLY, OFTEN, SOMETIMES][level(key)]?.[key]?.[value] ?? named(GRAMMAR[key], value));
    // обещать: imperfective, and sometimes used as a perfective too
    const second = key === 'aspect' ? GRAMMAR['aspect'][text(grammar['aspect_also']) ?? ''] : '';
    if (second && second !== named(GRAMMAR[key], value)) marks.push($localize`also ${second}:aspect:`);
  }
  // здесь пахнет дымом: a verb with a valency of its own that is also used without a subject
  if (text(grammar['valency_also']) === 'Impers' && text(grammar['valency']) !== 'Impers') {
    marks.push([$localize`also impersonal`, $localize`also impersonal`, $localize`often impersonal`,
      $localize`sometimes impersonal`][level('valency_also')]);
  }
  // twee jaar, tien euro: a noun of measure that does not take the plural after a number
  if (text(grammar['after_number']) === 'Sing') marks.push($localize`singular after a number`);
  const auxiliary = text(grammar['auxiliary']);
  if (auxiliary) {
    const words = AUXILIARIES[language];
    const verb = !words ? auxiliary : auxiliary === 'both' ? $localize`${cited(words.have)}:have: or ${cited(words.be)}:be:`
      : cited(words[auxiliary as 'have' | 'be']);
    marks.push($localize`with ${verb}:auxiliary:`);
    // ik heb gelopen, ik ben naar huis gelopen: a verb of movement takes "be" when where it goes is said
    if (text(grammar['be_with']) === 'Direction') {
      marks.push($localize`${words ? cited(words.be) : 'be'}:be: when a direction is named`);
    }
  }
  for (const [key, always] of Object.entries(FLAGS)) {
    if (typeof grammar[key] !== 'boolean') continue;
    const [yes, no] = [null, MAINLY_FLAGS, OFTEN_FLAGS, SOMETIMES_FLAGS][level(key)]?.[key] ?? always;
    const word = grammar[key] ? yes : no;
    if (word) marks.push(word);
  }
  const counter = text(grammar['classifier']);
  if (counter) marks.push($localize`counter ${counter}:counter:`);
  const root = text(grammar['root']);
  if (root) marks.push($localize`root ${root}:root:`);
  const nounClass = text(grammar['noun_class']);
  if (nounClass) marks.push($localize`noun class ${nounClass}:nounClass:`);
  const stated = text(grammar['initial']) ?? '';
  // Spanish states it on a feminine noun in stressed a: el agua and un hacha, or la hache and la a all the same.
  const initial = language === 'IT' ? ITALIAN_INITIAL[stated]?.[gender === 'Fem' ? 1 : 0]
    : language === 'ES' ? SPANISH_INITIAL[stated] : INITIAL[stated];
  if (initial) marks.push(initial);
  // Italian a, è, tre: the next word's first consonant is said double (a casa), which spelling does not show.
  if (text(grammar['next_start']) === 'Double') marks.push($localize`doubles the next consonant`);
  const read = READ[text(grammar['read']) ?? ''];
  if (read) marks.push(read);
  const prefix = text(grammar['separable_prefix']);
  if (prefix) marks.push($localize`prefix ${cited(prefix)}:prefix:`);
  for (const key of ['conjugation', 'declension']) {
    const value = text(grammar[key]);
    if (!value) continue;
    const kind = key === 'conjugation' ? $localize`conjugation` : $localize`declension`;
    marks.push(/^\d$/.test(value) ? `${kind} ${value}` : `${value} ${kind}`);
  }
  for (const key of ['article', 'agreement', 'placement']) {
    const said = LEVELLED[key][text(grammar[key]) ?? '']?.[level(key)];
    if (said) marks.push(said);
  }
  const where = usedIn(grammar['used_in']);
  if (where) {
    marks.push([
      $localize`used ${where}:where:`, $localize`usually ${where}:where:`, $localize`often ${where}:where:`, $localize`sometimes ${where}:where:`,
    ][level('used_in')]);
  }
  const loan = loanLanguage(text(grammar['loan']) ?? '', locale);
  if (loan) marks.push($localize`borrowed from ${loan}:language:`);
  const trademark = TRADEMARK[text(grammar['trademark']) ?? ''];
  if (trademark) marks.push(trademark);
  if (grammar['italics'] === true) marks.push(LEVELLED_FLAGS['italics'][level('italics')]);
  marks.push(...respellings(grammar['respelling']));
  const places = strings(grammar['sentence_place']).filter(place => place === 'Start' || place === 'End');
  const place = LEVELLED['sentence_place'][places.length > 1 ? 'Both' : places[0] ?? '']?.[level('sentence_place')];
  if (place) marks.push(place);
  if (grammar['parenthetical'] === true) marks.push(LEVELLED_FLAGS['parenthetical'][level('parenthetical')]);
  const copula = LEVELLED['copula'][text(grammar['copula']) ?? '']?.[level('copula')];
  if (copula) marks.push(copula);
  const notWhere = usedIn(grammar['not_used_in']);
  if (notWhere) {
    marks.push([
      $localize`not used ${notWhere}:where:`, $localize`not usually used ${notWhere}:where:`, $localize`often not used ${notWhere}:where:`,
      $localize`sometimes not used ${notWhere}:where:`,
    ][level('not_used_in')]);
  }
  for (const key of ['reflexive_meaning', 'object_case', 'mood_after']) {
    const said = SAID_OF_THE_WORD[key][text(grammar[key]) ?? '']?.[level(key)];
    if (said) marks.push(said);
  }
  for (const key of ['num_type', 'reflexive_case']) {
    const said = KINDS[key][text(grammar[key]) ?? ''];
    if (said) marks.push(said);
  }
  for (const [key, said] of Object.entries(KIND_FLAGS)) {
    if (grammar[key] === true) marks.push(said);
  }
  for (const key of ['gender_fixed', 'address', 'title', 'stands_alone']) {
    if (grammar[key] === true) marks.push(LEVELLED_FLAGS[key][level(key)]);
  }
  const alsoAs = alternatives(strings(grammar['also_as']).map(each => A_PART_OF_SPEECH[each]).filter(Boolean));
  if (alsoAs) {
    marks.push([
      $localize`also used as ${alsoAs}:what:`, $localize`mostly used as ${alsoAs}:what:`, $localize`often used as ${alsoAs}:what:`,
      $localize`sometimes used as ${alsoAs}:what:`,
    ][level('also_as')]);
  }
  marks.push(...beside(grammar['beside']), ...saidOf(grammar['said_of']));
  const byVariety = grammar['by_variety'];
  if (byVariety && typeof byVariety === 'object') {
    for (const [variety, own] of Object.entries(byVariety as Record<string, DiscoverGrammar>)) {
      const differing = grammarMarks(own, language, varietyName, partOfSpeech, locale);
      // A regular form is worth marking when it overrides an irregular default, as in US "spelled".
      if (grammar['irregular'] === true && own['irregular'] === false) differing.push($localize`regular`);
      if (differing.length) marks.push(`${varietyName(variety)}: ${differing.join(', ')}`);
    }
  }
  return marks;
}

/** What a form is: "plural", "past participle", "3rd person singular present"; empty when its features say nothing. */
export function formLabel(form: DiscoverForm, varietyName: VarietyNamer, language = '', partOfSpeech?: string | null): string {
  const {features} = form;
  // Prs also covers possessives and reflexives. Prefer the more specific label when available.
  const specific = features['Poss'] === 'Yes' || features['Reflex'] === 'Yes';
  const words = FEATURE_ORDER.filter(name => features[name] && !(name === 'PronType' && features[name] === 'Prs' && specific))
    .map(name => features[name].split(',').map(value => {
      // Russian grammar calls its locative the prepositional case; the second locative (в лесу) is Loc2 in the entry.
      if (language === 'RU' && name === 'Case' && value === 'Loc') return $localize`prepositional`;
      if (partOfSpeech === 'PRON') {
        if (name === 'PronType' && value === 'Prs') return $localize`personal pronoun`;
        if (name === 'Reflex' && value === 'Yes') return $localize`reflexive pronoun`;
        if (name === 'Poss' && value === 'Yes') return $localize`possessive pronoun`;
      }
      return named(FEATURES[name], value);
    }).join(' / '));
  const verbForms = (features['VerbForm'] ?? '').split(',');
  if (verbForms.includes('Part')) {
    const participle = features['Tense'] === 'Past' ? $localize`past participle` : features['Tense'] === 'Pres' ? $localize`present participle` : $localize`participle`;
    const tense = words.indexOf(named(FEATURES['Tense'], features['Tense'] ?? ''));
    // "Fin,Part" is one form doing both jobs: "past and past participle".
    if (tense >= 0) words.splice(tense, 1, verbForms.includes('Fin') ? $localize`${words[tense]}:tense: and ${participle}:participle:` : participle);
    else words.push(participle);
  } else if (verbForms.includes('Inf')) words.push($localize`infinitive`);
  else if (verbForms.includes('Ger')) words.push($localize`gerund`);
  // The Swedish form after har and hade (talat, skrivit), which is not the past participle
  else if (verbForms.includes('Sup')) words.push($localize`supine`);
  // The two presents of Turkish: geniş zaman (gelir) and the present in -iyor (geliyor)
  const aspects = (features['Aspect'] ?? '').split(',');
  const present = words.indexOf(named(FEATURES['Tense'], 'Pres'));
  if (present >= 0 && aspects.includes('Hab')) words.splice(present, 1, $localize`aorist`);
  else if (present >= 0 && aspects.includes('Prog')) words.splice(present, 1, $localize`present continuous`);
  const where = form.varieties.map(varietyName);
  const sounds = Object.entries(form.ipa ?? {});
  const readings = sounds.map(([tag, ipa]) => sounds.length === 1 ? ipa : varietyName(tag) + ' ' + ipa);
  // "plural, usually": the form a word mostly takes, beside another of the same features.
  const howOften = form.frequency === 'mainly' ? $localize`usually` : form.frequency === 'often' ? $localize`often`
    : form.frequency === 'sometimes' ? $localize`sometimes` : form.frequency === 'rarely' ? $localize`rarely used` : '';
  return [...readings, [...new Set(words)].join(' '), standsBefore(features['Before']), ...where, howOften, form.note].filter(Boolean).join(', ');
}

/**
 * A relation as the sheet says it, before the word it points at: "from", "diminutive of"; one that says which form
 * of that word this is says it as a form is said: "3rd person accusative plural form of".
 */
export function relationLabel(relation: DiscoverRelation, language = ''): string {
  const features = relation.type === 'form_of' && relation.features
    ? formLabel({form: relation.lemma, features: relation.features, varieties: [], senses: [], reading: null, note: null}, tag => tag, language, relation.partOfSpeech)
    : '';
  return features ? $localize`${features}:features: form of` : named(RELATIONS, relation.type);
}

/**
 * `DiscoverSense.index` of the senses that write the word so, when only some of the word's senses do; empty for all.
 * A sense with no spellings of its own carries every spelling of the word.
 */
function spelledIn(spelling: string, lexeme: number, senses: DiscoverSense[]): number[] {
  const own = senses.filter(sense => sense.lexeme === lexeme);
  const carrying = own.filter(sense => !sense.senseSpellings?.length || sense.senseSpellings.includes(spelling));
  return carrying.length < own.length ? carrying.map(sense => sense.index) : [];
}

/** What the sheet prints under a word's part of speech. */
export interface LexemeFacts {
  structure?: string[];
  /** "die · plural -¨e · countable or uncountable". */
  grammar: string[];
  note: string | null;
  /**
   * Each spelling with who writes it so: "colour" (British, Australian). One the word is mostly or often written in
   * says so ("Earth" usually), and names in `senses` the meanings it is written so in when those are not all of them.
   */
  spellings: {text: string; where: string; senses: number[]}[];
  forms: {form: string; reading: string | null; label: string; senses: number[]}[];
  /** `compare` marks the first mention of a word this one is mixed up with: the sheet offers the two side by side there. */
  relations: {why?: string; targetLexemeId?: string; label: string; lemma: string; partOfSpeech: string | null; senses: number[]; compare: boolean}[];
}

export function lexemeFacts(
  lexeme: DiscoverLexeme, language: string, varietyName: VarietyNamer, senses: DiscoverSense[] = [], locale = 'en',
): LexemeFacts {
  return {
    ...(lexeme.structure?.length && {structure: lexeme.structure}),
    grammar: grammarMarks(lexeme.grammar, language, varietyName, lexeme.partOfSpeech, locale),
    note: text(lexeme.grammar['note']),
    spellings: lexeme.spellings.map(spelling => ({
      text: spelling.text,
      where: [
        scriptName(spelling.script, spelling.text), ...spelling.varieties.map(varietyName),
        ...(spelling.preReform ? [$localize`before the spelling reform`] : []),
        ...(spelling.reformed ? [$localize`since the spelling reform`] : []),
        ...(spelling.frequency ? [spelling.frequency === 'mainly' ? $localize`usually` : $localize`often`] : []),
      ].filter(Boolean).join(', '),
      senses: spelling.frequency ? spelledIn(spelling.text, lexeme.index, senses) : [],
    })),
    forms: lexeme.forms.map(form => ({form: form.form, reading: form.reading && writtenForm(form.form, form.reading, form.notation), label: formLabel(form, varietyName, language, lexeme.partOfSpeech), senses: form.senses})),
    relations: lexeme.relations.map((relation, at) => ({
      ...(relation.why && {why: relation.why}),
      ...(relation.targetLexemeId ? {targetLexemeId: relation.targetLexemeId} : {}),
      label: relationLabel(relation, language), lemma: relation.lemma, partOfSpeech: relation.partOfSpeech, senses: relation.senses,
      compare: relation.type === 'confusable'
        && lexeme.relations.findIndex(each => each.type === 'confusable' && each.lemma === relation.lemma) === at,
    })),
  };
}

/** What the sheet prints on a sense besides its meaning and example. */
/** A label beside a sense. A hazard is one a learner could be hurt by using without knowing it. */
export interface SenseTag {
  text: string;
  hazard: boolean;
}

/** Vulgar, offensive and derogatory words, and what is not standard: shown first and in their own tone (Entry Shape 1c). */
export function senseTags(labels: DiscoverLabels, regions: DiscoverRegion[], varietyName: VarietyNamer, locale: string): SenseTag[] {
  const hazards = new Set([...labels.attitude, labels.normativity]
    .filter((key): key is string => !!key && ['vulgar', 'offensive', 'derogatory', 'nonstandard', 'proscribed'].includes(key))
    .map(key => named(LABELS, key)));
  const where = regions.map(region => regionLabel(region, varietyName, locale));
  const how = senseMarks(labels, [], varietyName, locale);
  return [...how.filter(text => hazards.has(text)), ...how.filter(text => !hazards.has(text)), ...where]
    .map(text => ({text, hazard: hazards.has(text)}));
}

export interface SenseFacts {
  /** Where and how it is used, and its field: "British", "informal", "computing". */
  marks: string[];
  /** The same marks as the sheet draws them: hazards first, then how it is used, then where. */
  tags: SenseTag[];
  /** Its grammar where it differs from the word's: "uncountable", "usually plural". */
  grammar: string[];
  note: string | null;
}

export function senseFacts(sense: DiscoverSense, language: string, varietyName: VarietyNamer, locale: string): SenseFacts {
  return {
    marks: senseMarks(sense.labels, sense.regions, varietyName, locale),
    tags: senseTags(sense.labels, sense.regions, varietyName, locale),
    grammar: grammarMarks(sense.grammar, language, varietyName, sense.partOfSpeech, locale),
    note: text(sense.grammar['note']),
  };
}

/** Only name the grammar when every matching form agrees. */
export function readingLabel(reading: DiscoverPronunciation, lexemes: DiscoverLexeme[] = []): string {
  if (!reading.form || !reading.variety) return reading.form ?? '';
  const variety = reading.variety;
  const language = variety.split('-')[0].toUpperCase();
  const labels = new Set(lexemes.flatMap(word => word.forms
    .filter(form => form.form === reading.form && form.ipa?.[variety] === reading.ipa)
    .map(form => formLabel({...form, ipa: undefined, varieties: [], note: null}, tag => tag, language, word.partOfSpeech))));
  const label = labels.size === 1 ? [...labels][0] : '';
  return label ? reading.form + ' · ' + label : reading.form;
}
