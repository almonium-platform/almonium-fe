import {provideHttpClient, withXhr} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {firstValueFrom} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {DiscoverService, entryBeingWritten, parseDiscoverLookup, parseDiscoverWanted, NO_ENTRY} from './discover.service';

describe('DiscoverService', () => {
  let service: DiscoverService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(withXhr()), provideHttpClientTesting()]});
    service = TestBed.inject(DiscoverService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the shared word allowance with session credentials without submitting a passage', async () => {
    const result = firstValueFrom(service.contextAllowance());
    const request = http.expectOne(`${AppConstants.API_URL}/discover/context-allowance`);
    expect(request.request.method).toBe('GET');
    expect(request.request.withCredentials).toBeTrue();
    request.flush({premium: false, remaining: 2});
    expect((await result).remaining).toBe(2);
  });

  it('requests a public lookup with source context', async () => {
    const result = firstValueFrom(service.lookup('Ausgabe', LanguageCode.DE, LanguageCode.EN, 'Die Ausgabe erschien.'));
    const request = http.expectOne(req => req.url === `${AppConstants.PUBLIC_URL}/discover/lookup/DE/EN`);
    expect(request.request.params.get('entry')).toBe('Ausgabe');
    expect(request.request.params.get('context')).toBe('Die Ausgabe erschien.');
    request.flush({
      entry: 'Ausgabe', sourceContext: 'Die Ausgabe erschien.', language: 'DE', translationLanguage: 'EN', provider: 'dictionary',
      frequency: {score: 64, band: 'Common', provenance: 'wordfreq · Zipf 4.6'},
      senses: [{index: 1, headword: 'die Ausgabe', partOfSpeech: 'noun', transcription: 'aʊsɡaːbə', translations: ['edition']}],
    });
    expect((await result).senses[0].translations).toEqual(['edition']);
  });

  it('encodes semicolons so the passage reaches the API with the tapped word at its original position', async () => {
    const context = 'Heaven; for nothing contributes so much to calming the mind as a steady purpose,—a point on which the soul may fix its intellectual eye.';
    const start = context.indexOf('purpose');
    const result = firstValueFrom(service.lookup('purpose', LanguageCode.EN, LanguageCode.UK, context, true, undefined, false, start));
    const request = http.expectOne(req => req.url.endsWith('/discover/lookup/EN/UK'));
    const url = new URL(request.request.urlWithParams);
    expect(url.search).toContain('Heaven%3B');
    expect(url.searchParams.get('context')).toBe(context);
    expect(url.searchParams.get('wordStart')).toBe(String(start));
    request.flush({entry: 'purpose', language: 'EN', translationLanguage: 'UK', senses: []});
    expect((await result).entry).toBe('purpose');
  });

  it('keeps offset zero when reading back a targeted answer', async () => {
    const result = firstValueFrom(service.resolveWord('Bank', LanguageCode.DE, LanguageCode.EN, 'Bank und Bank.', 0));
    const resolve = http.expectOne(req => req.url.endsWith('/discover/resolve/DE'));
    expect(resolve.request.body).toEqual({text: 'Bank und Bank.', entry: 'Bank', wordStart: 0});
    resolve.flush({status: 'completed'});
    const read = http.expectOne(req => req.url.endsWith('/discover/lookup/DE/EN'));
    expect(read.request.params.get('wordStart')).toBe('0');
    read.flush({entry: 'Bank', language: 'DE', translationLanguage: 'EN', senses: [], resolutionStatus: 'unmatched'});
    expect((await result).entry).toBe('Bank');
  });

  it('does not silently replace a completed analysis with an ordinary lookup', async () => {
    const result = firstValueFrom(service.resolveWord('down', LanguageCode.EN, LanguageCode.UK, 'She turned the job down', 19));
    http.expectOne(req => req.url.endsWith('/discover/resolve/EN')).flush({status: 'completed'});
    http.expectOne(req => req.url.endsWith('/discover/lookup/EN/UK')).flush({entry: 'down', language: 'EN', translationLanguage: 'UK', senses: []});
    await expectAsync(result).toBeRejectedWithError(/reload/);
  });

  it('waits for a contextual decision before parsing the sheet', async () => {
    const result = firstValueFrom(service.lookup('down', LanguageCode.EN, LanguageCode.DE, 'They turned it down.'));
    const lookup = () => http.expectOne(req => req.url.endsWith('/discover/lookup/EN/DE'));
    lookup().flush({status: 'pending'}, {status: 202, statusText: 'Accepted'});
    await new Promise(resolve => setTimeout(resolve, 2050));
    lookup().flush({entry: 'turn down', language: 'EN', translationLanguage: 'DE', senses: []});
    expect((await result).entry).toBe('turn down');
  });

  it('asks for the book sentences of a word by its language and reads them by sense key', async () => {
    const result = firstValueFrom(service.bookExamples('bank', LanguageCode.EN));
    const request = http.expectOne(req => req.url === `${AppConstants.PUBLIC_URL}/discover/examples/EN`);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('entry')).toBe('bank');
    const book = {editionSlug: 'dubliners-en-original-b1', title: 'Dubliners', author: 'James Joyce', cefrLevel: 'B1', editionType: 'adaptation'};
    request.flush({entry: 'bank', language: 'EN', senses: [
      {senseKey: 'key-river', examples: [{text: 'We lay on the bank for some time without speaking.', wordStart: 14, wordEnd: 18, chapterSequence: 3, book}]},
    ]});
    const bySense = await result;
    expect(Array.from(bySense.keys())).toEqual(['key-river']);
    expect(bySense.get('key-river')?.[0].book.title).toBe('Dubliners');
    expect(bySense.get('key-money')).toBeUndefined();
  });

  it('reads the answer the server gives before any sentence exists as no book sentences', async () => {
    const result = firstValueFrom(service.bookExamples('bank', LanguageCode.EN));
    http.expectOne(req => req.url.endsWith('/discover/examples/EN')).flush({entry: 'bank', language: 'EN', senses: []});
    expect((await result).size).toBe(0);
  });

  it('posts an explicit authenticated generation request and reads its queue state', async () => {
    const result = firstValueFrom(service.requestEntry('look upon', LanguageCode.EN));
    const request = http.expectOne(`${AppConstants.API_URL}/lexicon/EN/requests`);
    expect(request.request.method).toBe('POST');
    expect(request.request.withCredentials).toBeTrue();
    expect(request.request.body).toEqual({entry: 'look upon'});
    request.flush({state: 'QUEUED', word: 'look upon'});
    expect((await result).state).toBe('QUEUED');
  });

  it('reads availability from the suggestion endpoint for a three-letter language', async () => {
    const result = firstValueFrom(service.suggest('sa', LanguageCode.FIL, LanguageCode.EN));
    const request = http.expectOne(req => req.url.endsWith('/lexicon/fil/suggestions'));
    request.flush([{headword: 'sa', availability: 'INDEX_NOT_APPROVED', pos: null, gender: null, gloss: null}]);
    expect((await result)[0].availability).toBe('INDEX_NOT_APPROVED');
  });

  it('sends a read-only lookup when selecting an index-only suggestion', () => {
    service.lookup('sa', LanguageCode.FIL, LanguageCode.EN, undefined, false).subscribe();
    const request = http.expectOne(req => req.url.endsWith('/discover/lookup/FIL/EN'));
    expect(request.request.params.get('requestEntry')).toBe('false');
    request.flush({entry: 'sa', language: 'FIL', translationLanguage: 'EN', senses: []});
  });

  it('reads the words said alike, and none when the backend sends no list', () => {
    const lookup = parseDiscoverLookup({
      entry: 'site', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: 'lexicon', frequency: null, senses: [],
      homophones: [{word: 'sight', varieties: ['en-GB', 'en-US'], senses: [1, 2]}],
    });
    expect(lookup.homophones).toEqual([{word: 'sight', varieties: ['en-GB', 'en-US'], senses: [1, 2]}]);
    expect(parseDiscoverLookup({
      entry: 'site', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: null, frequency: null, senses: [],
    }).homophones).toEqual([]);
  });

  it('omits partial syllables and keeps stress on the matching pronunciation', () => {
    const sheet = {entry: 'record', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: 'lexicon', frequency: null, senses: []};
    const voice = {variety: 'en-US', ipa: '/ˈɹɛk.ɚd/', context: null, clipUrl: null, clipStatus: null, segments: null, senses: [1]};
    const syllables = [{text: 'rec', stress: 'primary' as const}, {text: 'ord'}];
    const result = parseDiscoverLookup({...sheet, pronunciations: [
      {...voice, syllables}, {...voice, syllables: [syllables[0], {}]}, voice,
    ]});
    expect(result.pronunciations.map(p => p.syllables)).toEqual([syllables, undefined, undefined]);
  });

  it('reads what the language leads with and each respelling, and leaves out what it is not sent or does not know', () => {
    const sheet = {entry: 'рука', sourceContext: null, language: 'UK', translationLanguage: 'EN', provider: 'lexicon', frequency: null, senses: []};
    const said = {variety: 'uk-UA', ipa: '/ru.ˈkɑ/', context: null, clipUrl: null, clipStatus: null, segments: null, senses: [1]};
    const lookup = parseDiscoverLookup({...sheet, pronunciationGuide: 'stress', pronunciations: [{...said, respelling: 'roo-KAH'}, {...said, respelling: null}]});
    expect(lookup.pronunciationGuide).toBe('stress');
    expect(lookup.pronunciations.map(each => each.respelling)).toEqual(['roo-KAH', undefined]);
    expect('pronunciationGuide' in parseDiscoverLookup(sheet)).toBeFalse();
    expect('pronunciationGuide' in parseDiscoverLookup({...sheet, pronunciationGuide: 'gesture'})).toBeFalse();
  });

  it('accepts an honest degraded lookup without provider data', () => {
    expect(parseDiscoverLookup({
      entry: 'Ausgabe', sourceContext: null, language: 'DE', translationLanguage: 'EN', provider: null, frequency: null, senses: [],
    }).senses).toEqual([]);
  });

  it('reads the words behind the senses and what a sense is said with, and nothing of either from another provider', () => {
    const lookup = parseDiscoverLookup({
      entry: 'Kraft', sourceContext: null, language: 'DE', translationLanguage: 'UK', provider: 'lexicon', frequency: null,
      senses: [{
        index: 1, headword: 'Kraft', partOfSpeech: 'NOUN', transcription: null, translations: [], definition: 'körperliche Stärke', cefr: 'A2',
        examples: [], lexeme: 1, labels: {formality: 'formal', style: ['official'], figurative: true},
        regions: [{variety: 'de-AT', extent: 'mainly'}], grammar: {countability: 'Mass'}, frames: ['Kraft für etw. haben'],
        collocations: ['mit aller Kraft'], antonyms: ['Schwäche'], antonymPartsOfSpeech: ['NOUN'], standardAlternative: null,
      }],
      lexemes: [{
        index: 1, lemma: 'Kraft', partOfSpeech: 'NOUN', kind: 'word', grammar: {gender: 'Fem', plural_class: '-¨e'},
        spellings: [{text: 'Kraft', varieties: ['de-DE'], pre_reform: true}],
        forms: [{form: 'Kräfte', features: {Case: 'Nom', Number: 'Plur', Person: 3}, varieties: [], senses: [1], reading: null, note: null, frequency: 'mainly'}],
        relations: [{type: 'derived_from', lemma: 'kräftig', partOfSpeech: 'ADJ', senses: []}],
        components: [], separable: null,
      }],
    });
    expect(lookup.senses[0]).toEqual(jasmine.objectContaining({
      lexeme: 1,
      labels: {formality: 'formal', attitude: [], time: null, style: ['official'], normativity: null, domain: null, politeness: null, figurative: true, rare: false},
      regions: [{variety: 'de-AT', extent: 'mainly'}], grammar: {countability: 'Mass'}, frames: ['Kraft für etw. haben'],
      collocations: ['mit aller Kraft'], antonyms: ['Schwäche'], antonymPartsOfSpeech: ['NOUN'], standardAlternative: null,
    }));
    expect(lookup.lexemes).toEqual([{
      index: 1, lemma: 'Kraft', partOfSpeech: 'NOUN', kind: 'word', grammar: {gender: 'Fem', plural_class: '-¨e'},
      spellings: [{text: 'Kraft', varieties: ['de-DE'], preReform: true}],
      forms: [{form: 'Kräfte', features: {Case: 'Nom', Number: 'Plur', Person: '3'}, varieties: [], senses: [1], reading: null, note: null, frequency: 'mainly'}],
      relations: [{type: 'derived_from', lemma: 'kräftig', partOfSpeech: 'ADJ', senses: [], features: null}],
    }]);
    const plain = parseDiscoverLookup({
      entry: 'Ausgabe', sourceContext: null, language: 'DE', translationLanguage: 'EN', provider: 'dictionary', frequency: null,
      senses: [{index: 1, headword: 'die Ausgabe', partOfSpeech: 'noun', transcription: null, translations: ['edition']}],
    });
    expect(plain.lexemes).toEqual([]);
    expect(plain.senses[0]).toEqual(jasmine.objectContaining(NO_ENTRY));
  });

  it('reads how often a word is written one way, and nothing from a mark it has no words for', () => {
    const spelling = (more: Record<string, unknown>) => ({text: 'x', varieties: [], ...more});
    const lookup = parseDiscoverLookup({
      entry: 'sphynx', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: 'lexicon', frequency: null, senses: [],
      lexemes: [{
        index: 1, lemma: 'sphynx', partOfSpeech: 'NOUN', kind: 'word', grammar: {}, forms: [], relations: [],
        spellings: [spelling({}), spelling({frequency: 'mainly'}), spelling({frequency: 'often'}), spelling({frequency: 'always'}), spelling({frequency: null})],
      }],
    });
    expect(lookup.lexemes[0].spellings.map(each => each.frequency)).toEqual([undefined, 'mainly', 'often', undefined, undefined]);
    expect(lookup.lexemes[0].spellings[0]).toEqual({text: 'x', varieties: [], preReform: false});
  });

  it('reads the lexicon fields: pronunciations, definition, level and examples', () => {
    const lookup = parseDiscoverLookup({
      entry: 'colour', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: 'lexicon', frequency: null,
      pronunciations: [
        {variety: 'en-GB', ipa: 'ˈkʌlə', context: 'in careful speech', clipUrl: '/public/lexicon/clips/0b7c1b6e-9d8d-4c2a-9f1e-3a2d6c5b4a10', clipStatus: 'verified',
          segments: [{text: 'ˈkʌl', differs: false}, {text: 'ə', differs: true}], senses: [1]},
        {variety: 'en-US', ipa: 'ˈkʌlɚ', clipUrl: null, clipStatus: null, senses: [1]},
      ],
      senses: [{
        index: 1, headword: 'colour', partOfSpeech: 'noun', transcription: null, translations: ['колір'],
        definition: 'The property of an object that depends on the light it reflects.', cefr: 'A1',
        examples: [{text: 'What colour is it?', translation: 'Якого воно кольору?'}, {text: 'A splash of colour.', translation: null}],
      }],
    });
    expect(lookup.pronunciations).toEqual([
      {variety: 'en-GB', ipa: 'ˈkʌlə', context: 'in careful speech', clipUrl: '/public/lexicon/clips/0b7c1b6e-9d8d-4c2a-9f1e-3a2d6c5b4a10', clipStatus: 'verified',
        segments: [{text: 'ˈkʌl', differs: false}, {text: 'ə', differs: true}], senses: [1]},
      {variety: 'en-US', ipa: 'ˈkʌlɚ', context: null, clipUrl: null, clipStatus: null, segments: null, senses: [1]},
    ]);
    expect(lookup.senses[0].definition).toBe('The property of an object that depends on the light it reflects.');
    expect(lookup.senses[0].cefr).toBe('A1');
    expect(lookup.senses[0].examples).toEqual([
      {text: 'What colour is it?', translation: 'Якого воно кольору?'},
      {text: 'A splash of colour.', translation: null},
    ]);
  });

  it('reads a response from a backend that does not send the lexicon fields yet', () => {
    const lookup = parseDiscoverLookup({
      entry: 'Ausgabe', sourceContext: null, language: 'DE', translationLanguage: 'EN', provider: 'dictionary', frequency: null,
      senses: [{index: 1, headword: 'die Ausgabe', partOfSpeech: 'noun', transcription: 'aʊsɡaːbə', translations: ['edition']}],
    });
    expect(lookup.pronunciations).toEqual([]);
    expect(lookup.requestedLanguage).toBeNull();
    expect(lookup.availableLanguages).toEqual([]);
    expect(lookup.scriptMismatch).toBeFalse();
    expect(lookup.senses[0].definition).toBeNull();
    expect(lookup.senses[0].cefr).toBeNull();
    expect(lookup.senses[0].examples).toEqual([]);
  });

  it('reads cross-language redirect and script-mismatch fields when sent', () => {
    const lookup = parseDiscoverLookup({
      entry: 'word', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: 'lexicon', frequency: null,
      senses: [], requestedLanguage: 'FR', availableLanguages: ['DE'], scriptMismatch: true,
    });
    expect(lookup.requestedLanguage).toBe(LanguageCode.FR);
    expect(lookup.availableLanguages).toEqual([LanguageCode.DE]);
    expect(lookup.scriptMismatch).toBeTrue();
  });

  it('reads why a word has no entry, with the entries spelled nearly like it', () => {
    const lookup = parseDiscoverLookup({
      entry: 'recieve', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: null, frequency: null, senses: [],
      miss: {kind: 'SHORTENED_OR_MISSPELLED', word: null, suggestions: [{headword: 'receive', pos: 'VERB', zipf: 4.85}, {headword: 'relieve', pos: 'VERB'}]},
    });
    expect(lookup.miss).toEqual({kind: 'SHORTENED_OR_MISSPELLED', word: null, suggestions: ['receive', 'relieve']});
  });

  it('reads no miss from an older backend and a kind it has no words for as unknown', () => {
    const base = {entry: 'x', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: null, frequency: null, senses: []};
    expect(parseDiscoverLookup(base).miss).toBeNull();
    expect(parseDiscoverLookup({...base, miss: {kind: 'SOMETHING_NEW', word: 'x'}}).miss).toEqual({kind: 'UNKNOWN', word: 'x', suggestions: []});
  });

  it('reads how far the entry of a word not written yet has come, and none from an older backend or for a state it has no words for', () => {
    const base = {
      entry: 'flâneries', sourceContext: null, language: 'FR', translationLanguage: 'EN', provider: null, frequency: null, senses: [],
      miss: {kind: 'NOT_WRITTEN', word: 'flânerie', suggestions: []},
    };
    expect(parseDiscoverLookup({...base, wanted: {word: 'flânerie', state: 'QUEUED'}}).wanted).toEqual({word: 'flânerie', state: 'QUEUED'});
    expect(parseDiscoverLookup(base).wanted).toBeNull();
    expect(parseDiscoverLookup({...base, wanted: null}).wanted).toBeNull();
    expect(parseDiscoverLookup({...base, wanted: {word: 'flânerie', state: 'SOMETHING_NEW'}}).wanted).toBeNull();
    for (const state of ['QUEUED', 'WRITING', 'WRITTEN']) {
      expect(entryBeingWritten(parseDiscoverLookup({...base, wanted: {word: 'flânerie', state}}))).withContext(state).toBeTrue();
    }
    for (const state of ['LATER', 'FAILED']) {
      expect(entryBeingWritten(parseDiscoverLookup({...base, wanted: {word: 'flânerie', state}}))).withContext(state).toBeFalse();
    }
    expect(entryBeingWritten(parseDiscoverLookup(base))).toBeFalse();
    const shortened = {...base, entry: 'thx', miss: {kind: 'SHORTENED_OR_MISSPELLED', word: 'thx', suggestions: [], generation: 'ON_DEMAND'}};
    expect(entryBeingWritten(parseDiscoverLookup({...shortened, wanted: {word: 'thx', state: 'WRITING'}}))).toBeTrue();
    expect(entryBeingWritten(parseDiscoverLookup(shortened))).toBeFalse();
    const unknown = {...base, entry: 'km/h', miss: {kind: 'UNKNOWN', word: 'km/h', suggestions: [], generation: 'ON_DEMAND'}};
    expect(entryBeingWritten(parseDiscoverLookup({...unknown, wanted: {word: 'km/h', state: 'QUEUED'}}))).toBeTrue();
    const name = {...base, miss: {kind: 'NAME', word: null, suggestions: []}};
    expect(entryBeingWritten(parseDiscoverLookup({...name, wanted: {word: 'Anna', state: 'WRITING'}}))).toBeFalse();
  });

  it('asks how far an entry being written has come, without looking the word up, and how long the answer may be held', async () => {
    const result = firstValueFrom(service.wanted('flâneries', LanguageCode.FR, 20));
    const request = http.expectOne(req => req.url === `${AppConstants.PUBLIC_URL}/discover/wanted/FR`);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('entry')).toBe('flâneries');
    expect(request.request.params.get('wait')).toBe('20');
    request.flush({word: 'flânerie', state: 'WRITING'});
    expect(await result).toEqual({word: 'flânerie', state: 'WRITING'});
  });

  it('reads an entry nobody is writing, and a state it has no words for as that', () => {
    expect(parseDiscoverWanted({word: null, state: 'NOT_WANTED'})).toEqual({word: null, state: 'NOT_WANTED'});
    expect(parseDiscoverWanted({state: 'NOT_WANTED'})).toEqual({word: null, state: 'NOT_WANTED'});
    expect(parseDiscoverWanted({word: 'flânerie', state: 'SOMETHING_NEW'})).toEqual({word: 'flânerie', state: 'NOT_WANTED'});
    expect(parseDiscoverWanted({word: 'flânerie', state: 'LATER'})).toEqual({word: 'flânerie', state: 'LATER'});
    expect(() => parseDiscoverWanted({word: 'flânerie'})).toThrowError(/discoverWanted.state/);
  });

  it('rejects a clip status outside the contract', () => {
    expect(() => parseDiscoverLookup({
      entry: 'colour', sourceContext: null, language: 'EN', translationLanguage: 'UK', provider: 'lexicon', frequency: null, senses: [],
      pronunciations: [{variety: 'en-GB', ipa: null, clipUrl: null, clipStatus: 'pending', senses: []}],
    })).toThrowError(/discoverLookup.pronunciations\[0\].clipStatus/);
  });

  it('still rejects a response missing the established fields', () => {
    expect(() => parseDiscoverLookup({entry: 'colour', language: 'EN', translationLanguage: 'UK', pronunciations: []}))
      .toThrowError(/discoverLookup.senses/);
  });
});

it('keeps written pronunciation, relation explanations and the structure of a phrase and its slots', () => {
  const lookup = parseDiscoverLookup({
    entry: 'turn down', language: 'EN', translationLanguage: 'UK', provider: 'lexicon', sourceContext: null, frequency: null,
    pronunciations: [{variety: 'ja-JP', ipa: null, senses: [1], clipUrl: null, clipStatus: null,
      details: {reading: 'はし', notation: 'kana', accent: 0, note: 'older'}}],
    lexemes: [{index: 1, lemma: 'turn down', partOfSpeech: 'VERB', kind: 'multiword', separable: true,
      components: [{text: 'turn', inflects: 'head'}, {text: 'down', inflects: 'fixed'}],
      relations: [{lemma: 'turn off', type: 'confusable', why: 'different particle'},
        {lemma: 'turn', type: 'form_of', partOfSpeech: 'VERB', features: {Number: 'Plur', Person: 3}}]}],
    senses: [{index: 1, headword: 'turn down', partOfSpeech: 'VERB', transcription: null, translations: [],
      spellings: ['turn down'], cues: [{text: 'An invitation'}], glosses: [{text: 'refuse', exact: false}, {text: 'decline'}, {text: 'reject', when: 'an offer'}], noWord: 'said with the dative',
      patterns: [{frame: 'turn sth down', parts: [{head: 'turn'}, {slot: ['thing']}, {word: 'down'}]}]}],
  });
  expect(lookup.pronunciations[0].reading).toBe('はし');
  expect(lookup.pronunciations[0].qualifier).toContain('0 (no drop)');
  expect(lookup.lexemes[0].relations[0].why).toBe('different particle');
  expect(lookup.lexemes[0].relations.map(relation => relation.features)).toEqual([null, {Number: 'Plur', Person: '3'}]);
  expect(lookup.lexemes[0].structure).toEqual(['multiword expression · separable', 'turn (inflects) + down (fixed)']);
  expect(lookup.senses[0].patterns?.['turn sth down']).toBe('turn [something] down');
  // a translation that says when it is the one to use says so under the sense; one with nothing to add is not repeated
  expect(lookup.senses[0].glossNotes).toEqual(['no word · said with the dative', 'refuse · approximate', 'reject · an offer']);
  expect(lookup.senses[0].hints).toEqual(['An invitation']);
});
