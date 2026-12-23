import {DiscoverForm, DiscoverLexeme, DiscoverSense, NO_ENTRY} from './discover.service';
import {GUEST_LANGUAGES} from './discover-field';
import {formLabel, languageName, grammarMarks, lexemeFacts, relationLabel, senseFacts, senseMarks} from './entry-shape';

describe('entry shape', () => {
  const varieties: Record<string, string> = {'en-GB': 'British', 'en-US': 'American', 'de-AT': 'Austrian', 'es-MX': 'Mexican'};
  const varietyName = (tag: string) => varieties[tag] ?? tag;
  const form = (features: Record<string, string>, extra: Partial<DiscoverForm> = {}): DiscoverForm =>
    ({form: 'x', features, varieties: [], senses: [], reading: null, note: null, ...extra});

  it('names the morphological features of forms and keeps alternatives together', () => {
    const label = (features: Record<string, string>) => formLabel(form(features), varietyName);
    expect(label({Case: 'Acc', Animacy: 'Anim,Inan'})).toBe('accusative animate / inanimate');
    expect(label({Definite: 'Def', PronType: 'Art'})).toBe('definite article');
    expect(label({Definite: 'Ind', PronType: 'Ind'})).toBe('indefinite');
    expect(label({Definite: 'Cons,Spec'})).toBe('construct state / specific');
    expect(label({NumType: 'Card,Ord,Frac,Mult'})).toBe('cardinal / ordinal / fractional / multiplicative');
    expect(label({PronType: 'Dem,Int,Rel,Tot,Neg'})).toBe('demonstrative / interrogative / relative / universal / negative');
    expect(label({Poss: 'Yes'})).toBe('possessive');
    expect(label({Reflex: 'Yes'})).toBe('reflexive');
  });

  it('shows regular as a regional exception for spell', () => {
    expect(grammarMarks({irregular: false}, 'EN', varietyName)).toEqual([]);
    expect(grammarMarks({irregular: true, by_variety: {'en-US': {irregular: false}}}, 'EN', varietyName))
      .toEqual(['irregular', 'American: regular']);
  });

  it('shows reflexive once whether the flag, the valency or both supply it', () => {
    expect(grammarMarks({reflexive: true}, 'EN', varietyName)).toEqual(['reflexive']);
    expect(grammarMarks({valency: 'Refl'}, 'EN', varietyName)).toEqual(['reflexive']);
    expect(grammarMarks({valency: 'Refl', reflexive: true}, 'EN', varietyName)).toEqual(['reflexive']);
  });

  it('labels tour grammar and forms without leaking dictionary codes', () => {
    expect(grammarMarks({root: 'ك ت ب'}, 'AR', varietyName)).toEqual(['root ك ت ب']);
    expect(grammarMarks({noun_class: '7/8'}, 'SW', varietyName)).toEqual(['noun class 7/8']);
    expect(grammarMarks({classifier: '台'}, 'JA', varietyName)).toEqual(['counter 台']);
    expect(formLabel(form({Number: 'Count'}), varietyName)).toBe('after numbers');
    expect(formLabel(form({Case: 'Par'}), varietyName)).toBe('partitive');
    expect(formLabel(form({Case: 'Gen,Loc'}), varietyName, 'RU', 'NUM')).toBe('genitive / prepositional');
    expect(formLabel(form({Case: 'Loc'}), varietyName, 'RU', 'NOUN')).toBe('second locative');
    expect(formLabel(form({Case: 'Loc'}), varietyName, 'RU')).toBe('second locative');
    expect(formLabel(form({Case: 'Loc'}), varietyName, 'UK')).toBe('locative');
    expect(formLabel(form({Mood: 'Ind'}), varietyName)).toBe('indicative');
  });

  it('names every Discover option even when the browser has no localized label', () => {
    spyOn(Intl.DisplayNames.prototype, 'of').and.returnValue(undefined);
    for (const code of GUEST_LANGUAGES) {
      expect(languageName(code, 'en')).withContext(code).not.toBe(code);
    }
    expect(languageName('GPE', 'en')).toBe('Ghanaian Pidgin English');
    expect(languageName('luh', 'en')).toBe('Leizhou Chinese');
    expect(languageName('rsk', 'en')).toBe('Ruthenian');
  });

  it('prefers the localized language name when available', () => {
    expect(languageName('DE', 'fr')).toBe('Allemand');
  });

  it('says where a sense is used first, then how, then its field', () => {
    const labels = {...NO_ENTRY.labels, formality: 'informal', attitude: ['humorous'], domain: 'computing', figurative: true};
    const regions = [{variety: 'en-GB', extent: 'only'}, {variety: 'en-IE', extent: 'mainly'}, {variety: 'es-419', extent: 'only'}];
    expect(senseMarks(labels, regions, varietyName, 'en'))
      .toEqual(['British', 'mainly Ireland', 'Latin America', 'informal', 'humorous', 'figurative', 'computing']);
  });

  it('names a UN area in the words the mobile app uses, whatever the browser calls it', () => {
    const regions = ['en-021', 'en-029', 'es-419', 'en-NZ'].map(variety => ({variety, extent: 'only'}));
    expect(senseMarks(NO_ENTRY.labels, regions, varietyName, 'en')).toEqual(['North America', 'the Caribbean', 'Latin America', 'New Zealand']);
  });

  it('shows a label this build does not know as it came', () => {
    expect(senseMarks({...NO_ENTRY.labels, style: ['very_new'], domain: 'beekeeping'}, [], varietyName, 'en')).toEqual(['very new', 'beekeeping']);
  });

  it('gives a German noun its article and plural, and other languages the name of the gender', () => {
    expect(grammarMarks({gender: 'Fem', plural_class: '-¨e', countability: 'Both'}, 'DE', varietyName))
      .toEqual(['die', 'plural -¨e', 'countable or uncountable']);
    expect(grammarMarks({gender: 'Fem'}, 'FR', varietyName)).toEqual(['feminine']);
    expect(grammarMarks({gender: 'Masc', by_variety: {'de-AT': {gender: 'Neut'}}}, 'DE', varietyName)).toEqual(['der', 'Austrian: das']);
  });

  it('says a word that is not a noun has one form for both genders, and leaves a noun its common gender', () => {
    // inteligente, feliz; el/la estudiante
    expect(grammarMarks({gender: 'Com'}, 'ES', varietyName, 'ADJ')).toEqual(['one form for both genders']);
    expect(grammarMarks({gender: 'Com'}, 'PT', varietyName, 'det')).toEqual(['one form for both genders']);
    expect(grammarMarks({gender: 'Com'}, 'ES', varietyName, 'NOUN')).toEqual(['common gender']);
    expect(grammarMarks({gender: 'Com'}, 'ES', varietyName, 'PROPN')).toEqual(['common gender']);
    expect(grammarMarks({gender: 'Com'}, 'ES', varietyName)).toEqual(['common gender']);
    expect(grammarMarks({gender: 'Masc', by_variety: {'es-MX': {gender: 'Com'}}}, 'ES', varietyName, 'ADJ'))
      .toEqual(['masculine', 'Mexican: one form for both genders']);
    const word = (partOfSpeech: string): DiscoverLexeme =>
      ({index: 1, lemma: 'x', partOfSpeech, kind: 'word', grammar: {gender: 'Com'}, spellings: [], forms: [], relations: []});
    expect(lexemeFacts(word('ADJ'), 'ES', varietyName).grammar).toEqual(['one form for both genders']);
    expect(lexemeFacts(word('NOUN'), 'ES', varietyName).grammar).toEqual(['common gender']);
  });

  it('names the article an Italian word takes where its first sound does not say', () => {
    // l'hotel, il whisky, lo swing, l'haiku or lo haiku; la webcam, la hall, la hostess or l'hostess
    expect(grammarMarks({gender: 'Masc', initial: 'Vowel'}, 'IT', varietyName)).toEqual(['masculine', 'takes l’']);
    expect(grammarMarks({gender: 'Masc', initial: 'Cons'}, 'IT', varietyName)).toEqual(['masculine', 'takes il']);
    expect(grammarMarks({initial: 'Impure'}, 'IT', varietyName)).toEqual(['takes lo']);
    expect(grammarMarks({gender: 'Com', initial: 'Both'}, 'IT', varietyName).slice(-1)).toEqual(['takes l’ or lo']);
    expect(grammarMarks({gender: 'Fem', initial: 'Cons'}, 'IT', varietyName)).toEqual(['feminine', 'takes la']);
    expect(grammarMarks({gender: 'Fem', initial: 'Impure'}, 'IT', varietyName)).toEqual(['feminine', 'takes la, not l’']);
    expect(grammarMarks({gender: 'Fem', initial: 'Both'}, 'IT', varietyName)).toEqual(['feminine', 'takes l’ or la']);
    expect(grammarMarks({initial: 'Impure'}, 'FR', varietyName)).toEqual([]);
  });

  it('says "usually" for a value that holds for most uses, and names the auxiliary in the language\'s own word', () => {
    expect(grammarMarks({position: 'Attr', mainly: ['position']}, 'EN', varietyName)).toEqual(['usually before a noun']);
    expect(grammarMarks({position: 'Attr'}, 'EN', varietyName)).toEqual(['only before a noun']);
    expect(grammarMarks({valency: 'Intr', auxiliary: 'be', irregular: true, separable: true, separable_prefix: 'auf'}, 'DE', varietyName))
      .toEqual(['intransitive', 'with sein', 'irregular', 'separable', 'prefix auf']);
    expect(grammarMarks({auxiliary: 'both'}, 'FR', varietyName)).toEqual(['with avoir or être']);
    // le ouistiti, le héros, le onze; l'hyène or la hyène; l'homme
    expect(grammarMarks({gender: 'Masc', initial: 'Cons'}, 'FR', varietyName)).toEqual(['masculine', 'no elision or liaison before it']);
    expect(grammarMarks({initial: 'Both'}, 'FR', varietyName)).toEqual(['elision and liaison optional']);
    expect(grammarMarks({initial: 'Vowel'}, 'FR', varietyName)).toEqual(['elision and liaison allowed']);
    expect(grammarMarks({comparable: false, conjugation: '1', declension: 'weak', note: 'said of people'}, 'FR', varietyName))
      .toEqual(['not comparable', 'conjugation 1', 'weak declension']);
  });

  it('says "often" for a value that holds for many uses but not for most', () => {
    expect(grammarMarks({number: 'Plur', often: ['number']}, 'EN', varietyName)).toEqual(['often plural']);
    expect(grammarMarks({number: 'Sing', often: ['number']}, 'EN', varietyName)).toEqual(['often singular']);
    expect(grammarMarks({number: 'Plur', mainly: ['number']}, 'EN', varietyName)).toEqual(['usually plural']);
    expect(grammarMarks({position: 'Attr', often: ['position']}, 'EN', varietyName, 'ADJ')).toEqual(['often before a noun']);
    expect(grammarMarks({position: 'Pred', often: ['position']}, 'EN', varietyName)).toEqual(['often not before a noun']);
    expect(grammarMarks({countability: 'Mass', valency: 'Tr', often: ['countability', 'valency']}, 'EN', varietyName))
      .toEqual(['often uncountable', 'often transitive']);
    expect(grammarMarks({countability: 'Count', valency: 'Intr', often: ['countability', 'valency']}, 'EN', varietyName))
      .toEqual(['often countable', 'often intransitive']);
    expect(grammarMarks({comparable: false, often: ['comparable']}, 'EN', varietyName)).toEqual(['often not comparable']);
    expect(grammarMarks({comparable: true, often: ['comparable']}, 'EN', varietyName)).toEqual([]);
    // A value with no words of its own under "often" is said as it stands, and a key under neither list is untouched.
    expect(grammarMarks({countability: 'Both', number: 'Plur', often: ['countability']}, 'EN', varietyName))
      .toEqual(['countable or uncountable', 'plural only']);
    expect(grammarMarks({number: 'Plur', often: 'number'}, 'EN', varietyName)).toEqual(['plural only']);
  });

  it('says a noun stands before another noun, and leaves an adjective before a noun', () => {
    // a barroom brawl
    expect(grammarMarks({position: 'Attr'}, 'EN', varietyName, 'NOUN')).toEqual(['used before another noun']);
    expect(grammarMarks({position: 'Attr', mainly: ['position']}, 'EN', varietyName, 'NOUN')).toEqual(['usually before another noun']);
    expect(grammarMarks({position: 'Attr', often: ['position']}, 'EN', varietyName, 'noun')).toEqual(['often before another noun']);
    expect(grammarMarks({position: 'Attr', often: ['position']}, 'EN', varietyName, 'PROPN')).toEqual(['often before another noun']);
    expect(grammarMarks({position: 'Attr'}, 'EN', varietyName, 'ADJ')).toEqual(['only before a noun']);
    expect(grammarMarks({position: 'Attr', mainly: ['position']}, 'EN', varietyName, 'ADJ')).toEqual(['usually before a noun']);
    expect(grammarMarks({position: 'Attr', often: ['position']}, 'EN', varietyName)).toEqual(['often before a noun']);
    expect(grammarMarks({position: 'Pred', often: ['position']}, 'EN', varietyName, 'NOUN')).toEqual(['often not before a noun']);
    const sense = (partOfSpeech: string): DiscoverSense => ({
      ...NO_ENTRY, index: 0, key: null, headword: 'barroom', partOfSpeech, transcription: null, translations: [], definition: null,
      cefr: null, examples: [], grammar: {position: 'Attr', often: ['position']},
    });
    expect(senseFacts(sense('NOUN'), 'EN', varietyName, 'en').grammar).toEqual(['often before another noun']);
    expect(senseFacts(sense('ADJ'), 'EN', varietyName, 'en').grammar).toEqual(['often before a noun']);
    const word: DiscoverLexeme =
      {index: 1, lemma: 'barroom', partOfSpeech: 'NOUN', kind: 'word', grammar: {position: 'Attr', often: ['position']}, spellings: [], forms: [], relations: []};
    expect(lexemeFacts(word, 'EN', varietyName).grammar).toEqual(['often before another noun']);
  });

  it('says how a noun stands with an article, plainly, usually and often', () => {
    // the Hague, a must, Malta
    expect(grammarMarks({article: 'Def'}, 'EN', varietyName)).toEqual(['with the definite article']);
    expect(grammarMarks({article: 'Def', mainly: ['article']}, 'EN', varietyName)).toEqual(['usually with the definite article']);
    expect(grammarMarks({article: 'Def', often: ['article']}, 'EN', varietyName)).toEqual(['often with the definite article']);
    expect(grammarMarks({article: 'Ind'}, 'EN', varietyName)).toEqual(['with the indefinite article']);
    expect(grammarMarks({article: 'Ind', mainly: ['article']}, 'EN', varietyName)).toEqual(['usually with the indefinite article']);
    expect(grammarMarks({article: 'Ind', often: ['article']}, 'EN', varietyName)).toEqual(['often with the indefinite article']);
    expect(grammarMarks({article: 'No'}, 'EN', varietyName)).toEqual(['without an article']);
    expect(grammarMarks({article: 'No', mainly: ['article']}, 'EN', varietyName)).toEqual(['usually without an article']);
    expect(grammarMarks({article: 'No', often: ['article']}, 'EN', varietyName)).toEqual(['often without an article']);
    expect(grammarMarks({article: 'Zero'}, 'EN', varietyName)).toEqual([]);
  });

  it('says the number of the verb a noun takes, plainly, usually and often', () => {
    // the news is, the police are, the team is or are
    expect(grammarMarks({agreement: 'Sing'}, 'EN', varietyName)).toEqual(['takes a singular verb']);
    expect(grammarMarks({agreement: 'Sing', mainly: ['agreement']}, 'EN', varietyName)).toEqual(['usually takes a singular verb']);
    expect(grammarMarks({agreement: 'Sing', often: ['agreement']}, 'EN', varietyName)).toEqual(['often takes a singular verb']);
    expect(grammarMarks({agreement: 'Plur'}, 'EN', varietyName)).toEqual(['takes a plural verb']);
    expect(grammarMarks({agreement: 'Plur', mainly: ['agreement']}, 'EN', varietyName)).toEqual(['usually takes a plural verb']);
    expect(grammarMarks({agreement: 'Plur', often: ['agreement']}, 'EN', varietyName)).toEqual(['often takes a plural verb']);
    expect(grammarMarks({agreement: 'Both'}, 'EN', varietyName)).toEqual(['takes a singular or plural verb']);
    expect(grammarMarks({agreement: 'Both', mainly: ['agreement']}, 'EN', varietyName)).toEqual(['usually takes a singular or plural verb']);
    expect(grammarMarks({agreement: 'Both', often: ['agreement']}, 'EN', varietyName)).toEqual(['often takes a singular or plural verb']);
  });

  it('says the side of its noun a modifier stands on, plainly, usually and often', () => {
    // French "petit", "à retardement"
    expect(grammarMarks({placement: 'Pre'}, 'FR', varietyName)).toEqual(['before the noun']);
    expect(grammarMarks({placement: 'Pre', mainly: ['placement']}, 'FR', varietyName)).toEqual(['usually before the noun']);
    expect(grammarMarks({placement: 'Pre', often: ['placement']}, 'FR', varietyName)).toEqual(['often before the noun']);
    expect(grammarMarks({placement: 'Post'}, 'FR', varietyName)).toEqual(['after the noun']);
    expect(grammarMarks({placement: 'Post', mainly: ['placement']}, 'FR', varietyName)).toEqual(['usually after the noun']);
    expect(grammarMarks({placement: 'Post', often: ['placement']}, 'FR', varietyName)).toEqual(['often after the noun']);
  });

  it('says the form or the kind of sentence a word is met in, the items as alternatives', () => {
    expect(grammarMarks({used_in: [{Voice: 'Pass'}]}, 'EN', varietyName)).toEqual(['used in the passive']);
    expect(grammarMarks({used_in: [{Voice: 'Pass'}], mainly: ['used_in']}, 'EN', varietyName)).toEqual(['usually in the passive']);
    expect(grammarMarks({used_in: [{Voice: 'Pass'}], often: ['used_in']}, 'EN', varietyName)).toEqual(['often in the passive']);
    expect(grammarMarks({used_in: [{Polarity: 'Neg'}, {Mood: 'Int'}]}, 'EN', varietyName)).toEqual(['used in negative sentences or in questions']);
    expect(grammarMarks({used_in: [{Polarity: 'Neg'}, {Mood: 'Int'}], mainly: ['used_in']}, 'EN', varietyName))
      .toEqual(['usually in negative sentences or in questions']);
    expect(grammarMarks({used_in: [{Polarity: 'Neg'}, {Mood: 'Int'}], often: ['used_in']}, 'EN', varietyName))
      .toEqual(['often in negative sentences or in questions']);
    expect(grammarMarks({used_in: [{Mood: 'Imp'}]}, 'EN', varietyName)).toEqual(['used as an order']);
    expect(grammarMarks({used_in: [{VerbForm: 'Part'}, {VerbForm: 'Inf'}, {Aspect: 'Prog'}]}, 'EN', varietyName))
      .toEqual(['used as a participle or in the infinitive or in the progressive']);
    // The person comes as a string or as a number.
    expect(grammarMarks({used_in: [{Person: '3'}]}, 'EN', varietyName)).toEqual(['used in the third person']);
    expect(grammarMarks({used_in: [{Person: 3}]}, 'EN', varietyName)).toEqual(['used in the third person']);
    expect(grammarMarks({used_in: [{Person: 3, Number: 'Sing'}]}, 'EN', varietyName)).toEqual(['used in the third person singular']);
    expect(grammarMarks({used_in: [{Number: 'Plur', Person: '3'}], often: ['used_in']}, 'EN', varietyName)).toEqual(['often in the third person plural']);
  });

  it('leaves out an item of used_in it has no words for, and says nothing when none is left', () => {
    expect(grammarMarks({used_in: [{Polarity: 'Neg'}, {Mood: 'Opt'}, {Mood: 'Int'}], often: ['used_in']}, 'EN', varietyName))
      .toEqual(['often in negative sentences or in questions']);
    expect(grammarMarks({used_in: [{Voice: 'Pass', Tense: 'Past'}, {Voice: 'Pass'}]}, 'EN', varietyName)).toEqual(['used in the passive']);
    expect(grammarMarks({used_in: [{Person: 3, Number: 'Dual'}, 'Pass', null, []], mainly: ['used_in']}, 'EN', varietyName)).toEqual([]);
    expect(grammarMarks({used_in: [], often: ['used_in']}, 'EN', varietyName)).toEqual([]);
    expect(grammarMarks({used_in: {Voice: 'Pass'}}, 'EN', varietyName)).toEqual([]);
  });

  it('puts the new marks after the ones a word already had, before what a variety does differently', () => {
    expect(grammarMarks({
      gender: 'Masc', countability: 'Count', irregular: true, declension: 'weak', used_in: [{Polarity: 'Neg'}], placement: 'Post',
      agreement: 'Plur', article: 'Def', mainly: ['article'], often: ['agreement'], by_variety: {'de-AT': {gender: 'Neut'}},
    }, 'DE', varietyName, 'NOUN')).toEqual([
      'der', 'countable', 'irregular', 'weak declension', 'usually with the definite article', 'often takes a plural verb',
      'after the noun', 'used in negative sentences', 'Austrian: das',
    ]);
    expect(grammarMarks({gender: 'Fem', plural_class: '-¨e', countability: 'Both'}, 'DE', varietyName, 'NOUN'))
      .toEqual(['die', 'plural -¨e', 'countable or uncountable']);
  });

  it('names a form by its features in the order a learner says them', () => {
    expect(formLabel(form({Number: 'Plur'}), varietyName)).toBe('plural');
    expect(formLabel(form({Case: 'Gen', Number: 'Sing'}), varietyName)).toBe('genitive singular');
    expect(formLabel(form({Person: '3', Number: 'Sing', Tense: 'Pres'}), varietyName)).toBe('3rd person singular present');
    expect(formLabel(form({Tense: 'Past', VerbForm: 'Fin'}), varietyName)).toBe('past');
    expect(formLabel(form({Tense: 'Past', VerbForm: 'Part'}), varietyName)).toBe('past participle');
    expect(formLabel(form({Tense: 'Past', VerbForm: 'Fin,Part'}), varietyName)).toBe('past and past participle');
    expect(formLabel(form({Tense: 'Past', VerbForm: 'Part'}, {varieties: ['en-US'], note: 'in the passive'}), varietyName))
      .toBe('past participle, American, in the passive');
    expect(formLabel(form({Number: 'Plur'}, {ipa: {'fr-FR': '/ˈø/'}}), varietyName)).toBe('/ˈø/, plural');
    expect(formLabel(form({}), varietyName)).toBe('');
  });

  it('says which form of another word a word is', () => {
    const formOf = (features: Record<string, string> | null) =>
      relationLabel({type: 'form_of', lemma: 'x', partOfSpeech: 'PRON', senses: [], features});
    expect(formOf({Case: 'Acc', Number: 'Plur', Person: '3'})).toBe('3rd person accusative plural form of');
    expect(formOf({Gender: 'Masc,Fem', Number: 'Sing', PronType: 'Prs'})).toBe('masculine / feminine singular personal pronoun form of');
    expect(formOf({PronType: 'Prs'})).toBe('personal pronoun form of');
    expect(formOf({PronType: 'Prs', Reflex: 'Yes'})).toBe('reflexive pronoun form of');
    expect(formOf({PronType: 'Prs', Poss: 'Yes'})).toBe('possessive pronoun form of');
    expect(formOf(null)).toBe('form of');
  });

  it('says the phrase a word lives in and the verb it is conjugated like', () => {
    const label = (type: string) => relationLabel({type, lemma: 'x', partOfSpeech: null, senses: [], features: null});
    expect(label('only_in')).toBe('only in');
    expect(label('mainly_in')).toBe('mostly in');
    expect(label('inflects_like')).toBe('conjugated like');
    const garaus: DiscoverLexeme = {
      index: 1, lemma: 'Garaus', partOfSpeech: 'NOUN', kind: 'word', grammar: {}, spellings: [], forms: [],
      relations: [{type: 'only_in', lemma: 'den Garaus machen', partOfSpeech: null, senses: [], features: null}],
    };
    // The phrase's entry may not be written yet: the relation has no target and is said all the same.
    expect(lexemeFacts(garaus, 'DE', varietyName).relations)
      .toEqual([{label: 'only in', lemma: 'den Garaus machen', partOfSpeech: null, senses: [], compare: false}]);
  });

  it('says how often a word is written one way, and in which meanings when not in all', () => {
    const word = (spellings: DiscoverLexeme['spellings']): DiscoverLexeme =>
      ({index: 1, lemma: 'x', partOfSpeech: 'NOUN', kind: 'word', grammar: {}, spellings, forms: [], relations: []});
    const sense = (index: number, senseSpellings?: string[], lexeme = 1): DiscoverSense => ({
      ...NO_ENTRY, index, key: null, headword: 'x', partOfSpeech: 'NOUN', transcription: null, translations: [], definition: null,
      cefr: null, examples: [], lexeme, ...(senseSpellings && {senseSpellings}),
    });
    const plain = {varieties: [], preReform: false};
    expect(lexemeFacts(word([{text: 'sphynx', ...plain}, {text: 'Sphynx', ...plain, frequency: 'mainly'}]), 'EN', varietyName, [sense(1), sense(2)]).spellings)
      .toEqual([{text: 'sphynx', where: '', senses: []}, {text: 'Sphynx', where: 'usually', senses: []}]);
    expect(lexemeFacts(word([{text: 'pinotage', ...plain}, {text: 'Pinotage', ...plain, frequency: 'often'}]), 'EN', varietyName).spellings[1])
      .toEqual({text: 'Pinotage', where: 'often', senses: []});
    expect(lexemeFacts(word([{text: 'Vaseline', varieties: ['en-GB'], preReform: true, frequency: 'mainly'}]), 'EN', varietyName).spellings[0].where)
      .toBe('British, before the spelling reform, usually');
    // "Earth" is written so in the second meaning only; the third sense is another word's and is not counted.
    const earth = word([{text: 'earth', ...plain}, {text: 'Earth', ...plain, frequency: 'mainly'}]);
    expect(lexemeFacts(earth, 'EN', varietyName, [sense(1, ['earth']), sense(2, ['earth', 'Earth']), sense(3, undefined, 2)]).spellings)
      .toEqual([{text: 'earth', where: '', senses: []}, {text: 'Earth', where: 'usually', senses: [2]}]);
    expect(lexemeFacts(earth, 'EN', varietyName, [sense(1, ['earth', 'Earth']), sense(2)]).spellings[1].senses).toEqual([]);
  });

  it('gathers what holds for the whole word', () => {
    const lexeme: DiscoverLexeme = {
      index: 1, lemma: 'program', partOfSpeech: 'VERB', kind: 'word', grammar: {note: 'also written program in computing'},
      spellings: [{text: 'program', varieties: ['en-US'], preReform: false}, {text: 'programme', varieties: ['en-GB'], preReform: false}],
      forms: [form({Tense: 'Past', VerbForm: 'Fin,Part'}, {form: 'programmed'})],
      relations: [{type: 'derived_from', lemma: 'program', partOfSpeech: 'NOUN', senses: [2], features: null}],
    };
    expect(lexemeFacts(lexeme, 'EN', varietyName)).toEqual({
      grammar: [],
      note: 'also written program in computing',
      spellings: [{text: 'program', where: 'American', senses: []}, {text: 'programme', where: 'British', senses: []}],
      forms: [{form: 'programmed', reading: null, label: 'past and past participle', senses: []}],
      relations: [{label: 'from', lemma: 'program', partOfSpeech: 'NOUN', senses: [2], compare: false}],
    });
  });
});
