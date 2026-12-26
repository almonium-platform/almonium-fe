import {DiscoverForm, DiscoverLexeme, DiscoverSense, NO_ENTRY} from './discover.service';
import {GUEST_LANGUAGES} from './discover-field';
import {senseDetails, soundDetails} from './entry-details';
import {citedParts, formLabel, languageName, grammarMarks, lexemeFacts, relationLabel, senseFacts, senseMarks, senseTags, withoutCitations} from './entry-shape';

describe('entry shape', () => {
  it('shows the fields of prompt v4.29', () => {
    expect(grammarMarks({gender: 'Masc', animacy: 'Hum'}, 'PL', varietyName, 'NOUN')).toEqual(['masculine', 'personal']);
    expect(grammarMarks({aspect: 'Imp', aspect_also: 'Perf'}, 'RU', varietyName, 'VERB')).toEqual(['imperfective', 'also perfective']);
    expect(grammarMarks({after_number: 'Sing'}, 'NL', varietyName, 'NOUN')).toEqual(['singular after a number']);
    expect(grammarMarks({auxiliary: 'both', be_with: 'Direction'}, 'NL', varietyName, 'VERB').join(' | '))
      .toContain('when a direction is named');
    expect(formLabel(form({Degree: 'Dim'}), varietyName, 'NL')).toBe('diminutive');
    expect(formLabel(form({Style: 'Coll', Case: 'Dat'}), varietyName, 'PL')).toBe('colloquial dative');
  });

  it('names a Dutch noun by its article, de or het', () => {
    expect(grammarMarks({gender: 'Neut'}, 'NL', varietyName, 'NOUN')).toEqual(['het']);
    expect(grammarMarks({gender: 'Com'}, 'NL', varietyName, 'NOUN')).toEqual(['de']);
    expect(grammarMarks({gender: 'Fem'}, 'NL', varietyName, 'NOUN')).toEqual(['de', 'feminine']);
    expect(grammarMarks({gender: 'Masc', gender_also: ['Neut']}, 'NL', varietyName, 'NOUN')).toEqual(['de', 'masculine', 'also het']);
    expect(grammarMarks({gender: 'Neut', gender_also: ['Masc']}, 'NL', varietyName, 'NOUN')).toEqual(['het', 'also de']);
    expect(grammarMarks({gender: 'Fem', gender_also: ['Masc']}, 'NL', varietyName, 'NOUN')).toEqual(['de', 'feminine', 'also masculine']);
    expect(grammarMarks({gender: 'Neut'}, 'NL', varietyName, 'PRON')).toEqual(['neuter']);
  });

  it('shows a verb also used impersonally, a rarely used form and a form a spelling reform introduced', () => {
    expect(grammarMarks({valency: 'Intr', valency_also: 'Impers'}, 'RU', varietyName, 'VERB')).toEqual(['intransitive', 'also impersonal']);
    expect(grammarMarks({valency: 'Tr', valency_also: 'Impers', often: ['valency_also']}, 'UK', varietyName, 'VERB'))
      .toEqual(['transitive', 'often impersonal']);
    expect(grammarMarks({valency_also: 'Impers', sometimes: ['valency_also']}, 'PL', varietyName, 'VERB')).toEqual(['sometimes impersonal']);
    expect(grammarMarks({valency: 'Impers', valency_also: 'Impers'}, 'RU', varietyName, 'VERB')).toEqual(['impersonal']);
    expect(formLabel({...form({Degree: 'Dim'}), frequency: 'rarely'}, varietyName, 'NL')).toBe('diminutive, rarely used');
    expect(formLabel(form({Case: 'Gen', Number: 'Sing', Reformed: 'Yes'}), varietyName, 'UK')).toBe('genitive singular since the spelling reform');
  });

  it('names the governed case and the verb form of an open place in Turkish and Dutch patterns', () => {
    expect(senseDetails({patterns: [
      {frame: 'bir şeyden korkmak', parts: [{slot: ['thing'], case: ['Abl']}, {head: 'korkmak'}]},
      {frame: 'proberen iets te doen', parts: [{head: 'proberen'}, {slot: ['verb'], form: 'te-inf'}]},
    ]}).patterns).toEqual({
      'bir şeyden korkmak': '[something · ablative] korkmak',
      'proberen iets te doen': 'proberen [verb · te + verb]',
    });
  });

  const varieties: Record<string, string> = {'en-GB': 'British', 'en-US': 'American', 'de-AT': 'Austrian', 'es-MX': 'Mexican'};
  const varietyName = (tag: string) => varieties[tag] ?? tag;
  const form = (features: Record<string, string>, extra: Partial<DiscoverForm> = {}): DiscoverForm =>
    ({form: 'x', features, varieties: [], senses: [], reading: null, note: null, ...extra});

  it('names what Swedish and Turkish entries add: en and ett, the supine, the two presents, cases and verb relations', () => {
    expect(grammarMarks({gender: 'Com'}, 'SV', varietyName, 'NOUN')).toEqual(['en']);
    expect(grammarMarks({gender: 'Neut'}, 'SV', varietyName, 'NOUN')).toEqual(['ett']);
    expect(grammarMarks({gender: 'Neut'}, 'RU', varietyName, 'NOUN')).toEqual(['neuter']);
    expect(formLabel(form({VerbForm: 'Sup'}), varietyName, 'SV')).toBe('supine');
    expect(formLabel(form({Number: 'Plur', Definite: 'Def'}), varietyName, 'SV')).toBe('plural definite');
    expect(formLabel(form({Tense: 'Pres', Aspect: 'Hab', Person: '3', Number: 'Sing'}), varietyName, 'TR')).toBe('3rd person singular aorist');
    expect(formLabel(form({Tense: 'Pres', Aspect: 'Prog', Person: '3', Number: 'Sing'}), varietyName, 'TR')).toBe('3rd person singular present continuous');
    expect(formLabel(form({Case: 'Abl'}), varietyName, 'TR')).toBe('ablative');
    expect(grammarMarks({object_case: 'Abl'}, 'TR', varietyName, 'VERB')).toEqual(['takes an ablative object']);
    expect(grammarMarks({object_case: 'Ins', mainly: ['object_case']}, 'TR', varietyName, 'VERB')).toEqual(['usually takes an instrumental object']);
    expect(grammarMarks({object_case: 'Loc'}, 'TR', varietyName, 'VERB')).toEqual(['takes a locative object']);
    expect(soundDetails({accent: 2}, 'sv-SE').qualifier).toBe('word accent 2');
    expect(soundDetails({accent: 2, notation: 'kana'}, 'ja-JP').qualifier).toBe('kana · Tokyo pitch accent 2');
    const relation = (type: string) => relationLabel({type, lemma: 'x', partOfSpeech: 'VERB', senses: [], features: null});
    expect(['causative_of', 'passive_of', 'reciprocal_of', 'reflexive_of'].map(relation))
      .toEqual(['causative of', 'passive of', 'reciprocal of', 'reflexive of']);
  });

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
    // What the Polish, Russian and Ukrainian dictionaries mark mos and nmos, кратк. ф., местн., з прийм.
    expect(formLabel(form({Gender: 'Vir', Case: 'Nom', Number: 'Plur'}), varietyName)).toBe('masculine personal nominative plural');
    expect(formLabel(form({Gender: 'Nvir', Number: 'Plur'}), varietyName)).toBe('not masculine personal plural');
    expect(formLabel(form({Variant: 'Short', Gender: 'Fem', Number: 'Sing'}), varietyName)).toBe('short form feminine singular');
    expect(formLabel(form({Case: 'Loc2', Number: 'Sing'}), varietyName)).toBe('second locative singular');
    expect(formLabel(form({Case: 'Gen', PrepCase: 'Pre'}), varietyName)).toBe('genitive after a preposition');
    expect(grammarMarks({aspect: 'Both'}, 'RU', varietyName)).toEqual(['imperfective and perfective']);
    // What a form stands before (studio prompt v4.24): Italian quel, quell', quegli, la; Spanish gran.
    expect(formLabel(form({Gender: 'Masc', Number: 'Sing', Before: 'Cons'}), varietyName)).toBe('masculine singular, before a consonant');
    expect(formLabel(form({Gender: 'Masc', Number: 'Plur', Before: 'Vowel,Impure'}), varietyName))
      .toBe('masculine plural, before a vowel or s + consonant, z, gn');
    expect(formLabel(form({Gender: 'Fem', Number: 'Sing', Before: 'Cons,Impure'}), varietyName)).toBe('feminine singular, before any consonant');
    expect(formLabel(form({Number: 'Sing', Placement: 'Pre'}), varietyName)).toBe('singular before the noun');
    expect(grammarMarks({next_start: 'Double'}, 'IT', varietyName)).toEqual(['doubles the next consonant']);
    expect(grammarMarks({read: 'Full'}, 'DE', varietyName)).toEqual(['read as the full words']);
    expect(grammarMarks({read: 'Letters'}, 'EN', varietyName)).toEqual(['said letter by letter']);
    expect(grammarMarks({read: 'Word'}, 'EN', varietyName)).toEqual(['said as a word']);
    expect(grammarMarks({gender: 'Fem', initial: 'Cons'}, 'ES', varietyName)).toEqual(['feminine', 'takes la, not el']);
    expect(grammarMarks({gender: 'Fem', initial: 'Vowel'}, 'ES', varietyName)).toEqual(['feminine', 'takes el and un in the singular']);
    // cacti beside cactuses: the plural the word mostly takes, and the one it sometimes takes.
    expect(formLabel(form({Number: 'Plur'}, {frequency: 'mainly'}), varietyName)).toBe('plural, usually');
    expect(formLabel(form({Number: 'Plur'}, {frequency: 'sometimes', varieties: ['en-GB']}), varietyName)).toBe('plural, British, sometimes');
    expect(formLabel(form({Case: 'Par'}), varietyName)).toBe('partitive');
    expect(formLabel(form({Case: 'Gen,Loc'}), varietyName, 'RU', 'NUM')).toBe('genitive / prepositional');
    expect(formLabel(form({Case: 'Loc'}), varietyName, 'RU', 'NOUN')).toBe('prepositional');
    expect(formLabel(form({Case: 'Loc'}), varietyName, 'RU')).toBe('prepositional');
    expect(formLabel(form({Case: 'Loc2'}), varietyName, 'RU', 'NOUN')).toBe('second locative');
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

  it('puts what a learner could be hurt by first among the tags, and where the sense is said last', () => {
    const labels = {...NO_ENTRY.labels, formality: 'informal', attitude: ['humorous', 'vulgar']};
    const tags = senseTags(labels, [{variety: 'en-GB', extent: 'only'}], varietyName, 'en');
    expect(tags[0]).toEqual({text: 'vulgar', hazard: true});
    expect(tags.slice(1)).toEqual(['informal', 'humorous', 'British'].map(text => ({text, hazard: false})));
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
    expect(grammarMarks({valency: 'Intr', auxiliary: 'be', irregular: true, separable: true, separable_prefix: 'auf'}, 'DE', varietyName)
      .map(withoutCitations)).toEqual(['intransitive', 'with sein', 'irregular', 'separable', 'prefix auf']);
    const [both] = grammarMarks({auxiliary: 'both'}, 'FR', varietyName);
    expect(withoutCitations(both)).toBe('with avoir or être');
    // The auxiliary and the prefix are the language's words: the sheet prints them apart.
    expect(citedParts(both).filter(part => part.cited).map(part => part.text)).toEqual(['avoir', 'être']);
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

  it('says "sometimes" for a value that holds for some uses, wherever "often" has words', () => {
    expect(grammarMarks({countability: 'Count', valency: 'Tr', sometimes: ['countability', 'valency']}, 'EN', varietyName))
      .toEqual(['sometimes countable', 'sometimes transitive']);
    expect(grammarMarks({countability: 'Mass', valency: 'Intr', sometimes: ['countability', 'valency']}, 'EN', varietyName))
      .toEqual(['sometimes uncountable', 'sometimes intransitive']);
    expect(grammarMarks({number: 'Sing', sometimes: ['number']}, 'EN', varietyName)).toEqual(['sometimes singular']);
    expect(grammarMarks({number: 'Plur', sometimes: ['number']}, 'EN', varietyName)).toEqual(['sometimes plural']);
    expect(grammarMarks({position: 'Attr', sometimes: ['position']}, 'EN', varietyName, 'ADJ')).toEqual(['sometimes before a noun']);
    expect(grammarMarks({position: 'Pred', sometimes: ['position']}, 'EN', varietyName)).toEqual(['sometimes not before a noun']);
    expect(grammarMarks({position: 'Attr', sometimes: ['position']}, 'EN', varietyName, 'NOUN')).toEqual(['sometimes before another noun']);
    expect(grammarMarks({comparable: false, sometimes: ['comparable']}, 'EN', varietyName)).toEqual(['sometimes not comparable']);
    expect(grammarMarks({comparable: true, sometimes: ['comparable']}, 'EN', varietyName)).toEqual([]);
    expect(grammarMarks({article: 'Def', sometimes: ['article']}, 'EN', varietyName)).toEqual(['sometimes with the definite article']);
    expect(grammarMarks({article: 'Ind', sometimes: ['article']}, 'EN', varietyName, 'NOUN')).toEqual(['sometimes with the indefinite article']);
    expect(grammarMarks({article: 'No', sometimes: ['article']}, 'EN', varietyName)).toEqual(['sometimes without an article']);
    expect(grammarMarks({agreement: 'Sing', sometimes: ['agreement']}, 'EN', varietyName)).toEqual(['sometimes takes a singular verb']);
    expect(grammarMarks({agreement: 'Plur', sometimes: ['agreement']}, 'EN', varietyName)).toEqual(['sometimes takes a plural verb']);
    expect(grammarMarks({agreement: 'Both', sometimes: ['agreement']}, 'EN', varietyName)).toEqual(['sometimes takes a singular or plural verb']);
    expect(grammarMarks({placement: 'Pre', sometimes: ['placement']}, 'FR', varietyName)).toEqual(['sometimes before the noun']);
    expect(grammarMarks({placement: 'Post', sometimes: ['placement']}, 'FR', varietyName)).toEqual(['sometimes after the noun']);
    expect(grammarMarks({used_in: [{Voice: 'Pass'}], sometimes: ['used_in']}, 'EN', varietyName)).toEqual(['sometimes in the passive']);
    expect(grammarMarks({used_in: [{Polarity: 'Neg'}, {Mood: 'Int'}], sometimes: ['used_in']}, 'EN', varietyName))
      .toEqual(['sometimes in negative sentences or in questions']);
    // A value with no words of its own under "sometimes" is said as it stands, and a key under no list is untouched.
    expect(grammarMarks({countability: 'Both', number: 'Plur', sometimes: ['countability']}, 'EN', varietyName))
      .toEqual(['countable or uncountable', 'plural only']);
    expect(grammarMarks({number: 'Plur', sometimes: 'number'}, 'EN', varietyName)).toEqual(['plural only']);
  });

  it('says a verb is reflexive plainly, usually, often and sometimes', () => {
    expect(grammarMarks({reflexive: true}, 'ES', varietyName, 'VERB')).toEqual(['reflexive']);
    expect(grammarMarks({reflexive: true, mainly: ['reflexive']}, 'ES', varietyName, 'VERB')).toEqual(['usually reflexive']);
    expect(grammarMarks({reflexive: true, often: ['reflexive']}, 'ES', varietyName, 'VERB')).toEqual(['often reflexive']);
    expect(grammarMarks({reflexive: true, sometimes: ['reflexive']}, 'ES', varietyName, 'VERB')).toEqual(['sometimes reflexive']);
    expect(grammarMarks({valency: 'Refl', reflexive: true, often: ['reflexive']}, 'ES', varietyName)).toEqual(['often reflexive']);
    expect(grammarMarks({valency: 'Tr', reflexive: true, sometimes: ['reflexive']}, 'ES', varietyName)).toEqual(['transitive', 'sometimes reflexive']);
    expect(grammarMarks({reflexive: false, sometimes: ['reflexive']}, 'ES', varietyName)).toEqual([]);
  });

  it('names the genders a noun is also used with, right after its gender', () => {
    // der or das Joghurt
    expect(grammarMarks({gender: 'Masc', gender_also: ['Neut']}, 'DE', varietyName, 'NOUN')).toEqual(['der', 'also neuter']);
    expect(grammarMarks({gender: 'Fem', gender_also: ['Masc'], plural_class: '-s', countability: 'Count'}, 'FR', varietyName, 'NOUN'))
      .toEqual(['feminine', 'also masculine', 'plural -s', 'countable']);
    expect(grammarMarks({gender: 'Neut', gender_also: ['Fem']}, 'NL', varietyName)).toEqual(['neuter', 'also feminine']);
    expect(grammarMarks({gender: 'Fem', gender_also: ['Masc', 'Neut']}, 'DE', varietyName)).toEqual(['die', 'also masculine or neuter']);
    // It has no levels, and a value this build has no words for is left out.
    expect(grammarMarks({gender: 'Masc', gender_also: ['Fem'], mainly: ['gender_also']}, 'ES', varietyName)).toEqual(['masculine', 'also feminine']);
    expect(grammarMarks({gender_also: ['Com', 'Neut', 7, 'Neut']}, 'ES', varietyName)).toEqual(['also neuter']);
    expect(grammarMarks({gender_also: ['Com']}, 'ES', varietyName)).toEqual([]);
    expect(grammarMarks({gender_also: 'Neut'}, 'ES', varietyName)).toEqual([]);
  });

  it('names the language a loanword is still felt to belong to, and says nothing for a code it cannot name', () => {
    const names: Record<string, string> = {
      en: 'English', fr: 'French', de: 'German', it: 'Italian', es: 'Spanish', pt: 'Portuguese', la: 'Latin', el: 'Greek',
      ja: 'Japanese', ar: 'Arabic', ru: 'Russian', nl: 'Dutch', he: 'Hebrew', yi: 'Yiddish', sa: 'Sanskrit', hi: 'Hindi',
      tr: 'Turkish', zh: 'Chinese', ko: 'Korean', pl: 'Polish', sv: 'Swedish', no: 'Norwegian', da: 'Danish', fa: 'Persian',
      haw: 'Hawaiian', ga: 'Irish', cy: 'Welsh', ca: 'Catalan', eu: 'Basque', qu: 'Quechua', nah: 'Nahuatl', tup: 'Tupi',
      hu: 'Hungarian', cs: 'Czech', fi: 'Finnish', ms: 'Malay', sw: 'Swahili', af: 'Afrikaans', tl: 'Tagalog', mi: 'Maori',
    };
    for (const [code, name] of Object.entries(names)) {
      expect(grammarMarks({loan: code}, 'EN', varietyName)).withContext(code).toEqual(['borrowed from ' + name]);
    }
    for (const loan of ['qqq', 'xx', 'FR', 'French', 'f', 'fr-CA', '', 7, true, ['fr']]) {
      expect(grammarMarks({loan}, 'EN', varietyName)).withContext(String(loan)).toEqual([]);
    }
    // It has no levels.
    expect(grammarMarks({loan: 'fr', often: ['loan']}, 'EN', varietyName)).toEqual(['borrowed from French']);
  });

  it('says a word is or was a trademark', () => {
    expect(grammarMarks({trademark: 'Yes'}, 'EN', varietyName)).toEqual(['a trademark']);
    expect(grammarMarks({trademark: 'Orig'}, 'EN', varietyName)).toEqual(['originally a trademark']);
    expect(grammarMarks({trademark: 'Orig', mainly: ['trademark']}, 'EN', varietyName)).toEqual(['originally a trademark']);
    expect(grammarMarks({trademark: 'No'}, 'EN', varietyName)).toEqual([]);
    expect(grammarMarks({trademark: true}, 'EN', varietyName)).toEqual([]);
  });

  it('says a word is written in italics, plainly, usually, often and sometimes', () => {
    expect(grammarMarks({italics: true}, 'ES', varietyName)).toEqual(['written in italics']);
    expect(grammarMarks({italics: true, mainly: ['italics']}, 'ES', varietyName)).toEqual(['usually written in italics']);
    expect(grammarMarks({italics: true, often: ['italics']}, 'ES', varietyName)).toEqual(['often written in italics']);
    expect(grammarMarks({italics: true, sometimes: ['italics']}, 'ES', varietyName)).toEqual(['sometimes written in italics']);
    expect(grammarMarks({italics: false, often: ['italics']}, 'ES', varietyName)).toEqual([]);
    expect(grammarMarks({italics: 'Yes'}, 'ES', varietyName)).toEqual([]);
    expect(grammarMarks({loan: 'en', italics: true}, 'ES', varietyName, 'NOUN')).toEqual(['borrowed from English', 'written in italics']);
  });

  it('makes the sentence of a respelling from its fields, one for each item', () => {
    const said = (...respelling: unknown[]) => grammarMarks({respelling}, 'ES', varietyName, 'VERB');
    expect(said({change: 'c', to: 'qu', before: ['e'], examples: ['toqué']})).toEqual(['c becomes qu before e: toqué']);
    expect(said({change: 'é', to: 'è', when: 'silent', examples: ['je cède']})).toEqual(['é becomes è before a silent ending: je cède']);
    expect(said({change: 'l', to: 'll', examples: ['excelled']})).toEqual(['l doubles: excelled']);
    expect(said({change: 'p', to: 'pp', examples: ['snipped', 'snipping']})).toEqual(['p doubles: snipped, snipping']);
    expect(said({change: 'l', to: 'll', optional: true})).toEqual(['l can double']);
    expect(said({change: 'e', to: 'ie', when: 'stressed', examples: ['pienso']})).toEqual(['e becomes ie when stressed: pienso']);
    expect(said({change: 'g', to: 'gu', before: ['e', 'i']})).toEqual(['g becomes gu before e or i']);
    expect(said({change: 'c', to: 'ç', before: ['a', 'o', 'u'], examples: ['plaçons']})).toEqual(['c becomes ç before a, o or u: plaçons']);
    expect(said({change: 'z', to: 'c', before: ['e'], optional: true, examples: []})).toEqual(['z can become c before e']);
    expect(said({change: 'e', to: 'è', before: ['e'], when: 'silent'})).toEqual(['e becomes è before e before a silent ending']);
    expect(said({change: 'c', to: 'qu', before: ['e'], examples: ['toqué']}, {change: 'z', to: 'c', before: ['e'], examples: ['crucé']}))
      .toEqual(['c becomes qu before e: toqué', 'z becomes c before e: crucé']);
    // A condition this build has no words for is left out; an item that does not say which letter becomes what says nothing.
    expect(said({change: 'c', to: 'qu', before: 'e', when: 'final', optional: 'yes', examples: 'toqué'})).toEqual(['c becomes qu']);
    expect(said({from: 'c', to: 'qu'}, {change: 'c'}, {change: '', to: 'qu'}, 'c', null, ['c', 'qu'])).toEqual([]);
    expect(grammarMarks({respelling: {change: 'c', to: 'qu'}}, 'ES', varietyName)).toEqual([]);
  });

  it('says where in its sentence a word stands, plainly, usually, often and sometimes', () => {
    expect(grammarMarks({sentence_place: ['Start']}, 'EN', varietyName, 'ADV')).toEqual(['at the start of a sentence']);
    expect(grammarMarks({sentence_place: ['End']}, 'EN', varietyName, 'ADV')).toEqual(['at the end of a sentence']);
    expect(grammarMarks({sentence_place: ['Start', 'End']}, 'EN', varietyName)).toEqual(['at the start or the end of a sentence']);
    expect(grammarMarks({sentence_place: ['End', 'Start']}, 'EN', varietyName)).toEqual(['at the start or the end of a sentence']);
    expect(grammarMarks({sentence_place: ['Start'], mainly: ['sentence_place']}, 'EN', varietyName, 'ADV')).toEqual(['usually at the start of a sentence']);
    expect(grammarMarks({sentence_place: ['Start'], often: ['sentence_place']}, 'EN', varietyName)).toEqual(['often at the start of a sentence']);
    expect(grammarMarks({sentence_place: ['Start'], sometimes: ['sentence_place']}, 'EN', varietyName)).toEqual(['sometimes at the start of a sentence']);
    expect(grammarMarks({sentence_place: ['End'], mainly: ['sentence_place']}, 'EN', varietyName)).toEqual(['usually at the end of a sentence']);
    expect(grammarMarks({sentence_place: ['End'], often: ['sentence_place']}, 'EN', varietyName)).toEqual(['often at the end of a sentence']);
    expect(grammarMarks({sentence_place: ['End'], sometimes: ['sentence_place']}, 'EN', varietyName)).toEqual(['sometimes at the end of a sentence']);
    expect(grammarMarks({sentence_place: ['Start', 'End'], mainly: ['sentence_place']}, 'EN', varietyName))
      .toEqual(['usually at the start or the end of a sentence']);
    expect(grammarMarks({sentence_place: ['Start', 'End'], often: ['sentence_place']}, 'EN', varietyName))
      .toEqual(['often at the start or the end of a sentence']);
    expect(grammarMarks({sentence_place: ['Start', 'End'], sometimes: ['sentence_place']}, 'EN', varietyName))
      .toEqual(['sometimes at the start or the end of a sentence']);
    expect(grammarMarks({sentence_place: ['Middle', 'Start', 'Start']}, 'EN', varietyName)).toEqual(['at the start of a sentence']);
    expect(grammarMarks({sentence_place: ['Middle']}, 'EN', varietyName)).toEqual([]);
    expect(grammarMarks({sentence_place: []}, 'EN', varietyName)).toEqual([]);
    expect(grammarMarks({sentence_place: 'Start'}, 'EN', varietyName)).toEqual([]);
  });

  it('says a word is set off by commas, plainly, usually, often and sometimes', () => {
    expect(grammarMarks({parenthetical: true}, 'EN', varietyName)).toEqual(['set off by commas']);
    expect(grammarMarks({parenthetical: true, mainly: ['parenthetical']}, 'EN', varietyName)).toEqual(['usually set off by commas']);
    expect(grammarMarks({parenthetical: true, often: ['parenthetical']}, 'EN', varietyName)).toEqual(['often set off by commas']);
    expect(grammarMarks({parenthetical: true, sometimes: ['parenthetical']}, 'EN', varietyName)).toEqual(['sometimes set off by commas']);
    expect(grammarMarks({parenthetical: false, often: ['parenthetical']}, 'EN', varietyName)).toEqual([]);
  });

  it('names the verb "to be" an adjective takes, in the language\'s own word', () => {
    expect(grammarMarks({copula: 'ser'}, 'ES', varietyName, 'ADJ')).toEqual(['with ser']);
    expect(grammarMarks({copula: 'ser', mainly: ['copula']}, 'ES', varietyName, 'ADJ')).toEqual(['usually with ser']);
    expect(grammarMarks({copula: 'ser', often: ['copula']}, 'PT', varietyName, 'ADJ')).toEqual(['often with ser']);
    expect(grammarMarks({copula: 'ser', sometimes: ['copula']}, 'ES', varietyName, 'ADJ')).toEqual(['sometimes with ser']);
    expect(grammarMarks({copula: 'estar'}, 'ES', varietyName, 'ADJ')).toEqual(['with estar']);
    expect(grammarMarks({copula: 'estar', mainly: ['copula']}, 'ES', varietyName, 'ADJ')).toEqual(['usually with estar']);
    expect(grammarMarks({copula: 'estar', often: ['copula']}, 'ES', varietyName, 'ADJ')).toEqual(['often with estar']);
    expect(grammarMarks({copula: 'estar', sometimes: ['copula']}, 'PT', varietyName, 'ADJ')).toEqual(['sometimes with estar']);
    expect(grammarMarks({copula: 'both'}, 'ES', varietyName, 'ADJ')).toEqual([]);
    expect(grammarMarks({copula: true}, 'ES', varietyName, 'ADJ')).toEqual([]);
  });

  it('says where a word comes from, how it is written and where it stands after its other marks, on a word and on a sense', () => {
    expect(grammarMarks({
      gender: 'Masc', gender_also: ['Fem'], countability: 'Count', reflexive: true, article: 'Def', used_in: [{Voice: 'Pass'}],
      copula: 'estar', parenthetical: true, sentence_place: ['End'], respelling: [{change: 'l', to: 'll', optional: true}], italics: true,
      trademark: 'Yes', loan: 'en', mainly: ['copula'], often: ['italics'], sometimes: ['parenthetical', 'reflexive'],
      by_variety: {'es-MX': {loan: 'fr'}},
    }, 'ES', varietyName, 'NOUN')).toEqual([
      'masculine', 'also feminine', 'countable', 'sometimes reflexive', 'with the definite article', 'used in the passive',
      'borrowed from English', 'a trademark', 'often written in italics', 'l can double', 'at the end of a sentence',
      'sometimes set off by commas', 'usually with estar', 'Mexican: borrowed from French',
    ]);
    const sense: DiscoverSense = {
      ...NO_ENTRY, index: 0, key: null, headword: 'x', partOfSpeech: 'NOUN', transcription: null, translations: [], definition: null,
      cefr: null, examples: [],
      grammar: {
        gender: 'Masc', gender_also: ['Neut'], loan: 'ja', trademark: 'Orig', sentence_place: ['Start'], parenthetical: true, copula: 'ser',
        often: ['sentence_place'],
      },
    };
    expect(senseFacts(sense, 'ES', varietyName, 'en').grammar).toEqual([
      'masculine', 'also neuter', 'borrowed from Japanese', 'originally a trademark', 'often at the start of a sentence', 'set off by commas',
      'with ser',
    ]);
    const word: DiscoverLexeme = {
      index: 1, lemma: 'x', partOfSpeech: 'NOUN', kind: 'word', spellings: [], forms: [], relations: [],
      grammar: {loan: 'en', italics: true, respelling: [{change: 'c', to: 'qu', before: ['e'], examples: ['toqué']}]},
    };
    expect(lexemeFacts(word, 'ES', varietyName).grammar).toEqual(['borrowed from English', 'written in italics', 'c becomes qu before e: toqué']);
    // The language is named in the display language, as that language writes it in a sentence.
    expect(lexemeFacts(word, 'ES', varietyName, [], 'fr').grammar[0]).toBe('borrowed from anglais');
    expect(senseFacts(sense, 'ES', varietyName, 'fr').grammar[2]).toBe('borrowed from japonais');
    expect(grammarMarks({loan: 'mi'}, 'EN', varietyName, 'NOUN', 'pseudo')).toEqual(['borrowed from Maori']);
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
    // French ognon beside oignon: the newer of two spellings that are both correct.
    expect(lexemeFacts(word([{text: 'oignon', ...plain}, {text: 'ognon', ...plain, reformed: true}]), 'FR', varietyName).spellings)
      .toEqual([{text: 'oignon', where: '', senses: []}, {text: 'ognon', where: 'since the spelling reform', senses: []}]);
    // "Earth" is written so in the second meaning only; the third sense is another word's and is not counted.
    const earth = word([{text: 'earth', ...plain}, {text: 'Earth', ...plain, frequency: 'mainly'}]);
    expect(lexemeFacts(earth, 'EN', varietyName, [sense(1, ['earth']), sense(2, ['earth', 'Earth']), sense(3, undefined, 2)]).spellings)
      .toEqual([{text: 'earth', where: '', senses: []}, {text: 'Earth', where: 'usually', senses: [2]}]);
    expect(lexemeFacts(earth, 'EN', varietyName, [sense(1, ['earth', 'Earth']), sense(2)]).spellings[1].senses).toEqual([]);
  });

  it('sets a word of the entry\'s language apart from the words the app writes around it', () => {
    const [line] = grammarMarks({said_of: [{role: 'Subject', kinds: ['Thing'], words: ['événement'], level: 'mainly'}]}, 'FR', varietyName);
    expect(citedParts(line)).toEqual([{text: 'the subject is usually a thing or ', cited: false}, {text: 'événement', cited: true}]);
    expect(withoutCitations(line)).toBe('the subject is usually a thing or événement');
    const [beside] = grammarMarks({beside: [{side: 'Before', words: ['de', 'du']}]}, 'FR', varietyName);
    expect(citedParts(beside)).toEqual([
      {text: 'before ', cited: false}, {text: 'de', cited: true}, {text: ' or ', cited: false}, {text: 'du', cited: true},
    ]);
    // A line with no such word is one piece, and a mark left open is plain text.
    expect(citedParts('usually plural')).toEqual([{text: 'usually plural', cited: false}]);
    expect(citedParts('before \u2068de')).toEqual([{text: 'before ', cited: false}, {text: 'de', cited: false}]);
  });

  it('says what stands beside a word, what it is said of and what its reflexive pronoun means', () => {
    const marks = (grammar: Record<string, unknown>) => grammarMarks(grammar, 'ES', varietyName).map(withoutCitations);
    expect(marks({beside: [{side: 'Before', kinds: ['ADJ', 'ADV'], level: 'mainly'}]})).toEqual(['usually before an adjective or an adverb']);
    expect(marks({beside: [{side: 'Before', words: ['de']}, {side: 'With', kinds: ['Poss'], level: 'often'}]}))
      .toEqual(['before de', 'often with a possessive']);
    expect(marks({beside: [{side: 'After', kinds: ['Neg', 'Unknown'], level: 'sometimes'}]})).toEqual(['sometimes after a negative word']);
    // A kind this build has no words for, a side it does not know and an item that is no object say nothing.
    expect(marks({beside: [{side: 'After', kinds: ['Unknown']}, {side: 'Above', kinds: ['NOUN']}, 'Before NOUN']})).toEqual([]);
    expect(marks({said_of: [{role: 'Subject', kinds: ['Thing'], level: 'mainly'}]})).toEqual(['the subject is usually a thing']);
    expect(marks({said_of: [{role: 'Object', kinds: ['Person', 'Animal']}]})).toEqual(['the object is a person or an animal']);
    expect(marks({said_of: [{words: ['fruit', 'wine'], level: 'often'}, {kinds: ['Woman']}]})).toEqual(['often said of fruit or wine', 'said of a woman']);
    expect(marks({reflexive_meaning: 'Each'})).toEqual(['the pronoun means each other']);
    expect(marks({reflexive_meaning: 'Fixed', mainly: ['reflexive_meaning']})).toEqual(['the pronoun usually has no meaning of its own']);
    expect(marks({object_case: 'Dat'})).toEqual(['takes a dative object']);
    expect(marks({object_case: 'Gen', sometimes: ['object_case']})).toEqual(['sometimes takes a genitive object']);
    expect(marks({reflexive_case: 'Dat'})).toEqual(['reflexive pronoun in the dative']);
    expect(marks({mood_after: 'Sub', often: ['mood_after']})).toEqual(['often followed by the subjunctive']);
    expect(marks({num_type: 'Ord'})).toEqual(['ordinal number']);
    expect(marks({collective: true, proverb: true, defective: true, gender_fixed: false})).toEqual(['collective noun', 'proverb', 'lacks some forms']);
    expect(marks({gender_fixed: true, address: true, mainly: ['address']})).toEqual(['same gender for a man or a woman', 'usually used to address someone']);
    expect(marks({title: true, stands_alone: true, often: ['stands_alone']})).toEqual(['used as a title before a name', 'often used alone as a sentence']);
    expect(marks({also_as: ['NOUN']})).toEqual(['also used as a noun']);
    expect(marks({also_as: ['ADJ', 'ADV'], mainly: ['also_as']})).toEqual(['mostly used as an adjective or an adverb']);
    expect(marks({not_used_in: [{Polarity: 'Neg'}]})).toEqual(['not used in negative sentences']);
    expect(marks({not_used_in: [{Mood: 'Imp'}], mainly: ['not_used_in']})).toEqual(['not usually used as an order']);
    expect(marks({invariable: true, mainly: ['invariable']})).toEqual(['usually does not change its form']);
    const relation = (type: string) => relationLabel({type, lemma: 'x', partOfSpeech: null, senses: [], features: null});
    expect(relation('short_form')).toBe('shortened to');
    expect(relation('short_for')).toBe('short for');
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
