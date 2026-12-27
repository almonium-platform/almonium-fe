import type {DiscoverPronunciation} from './discover.service';
import {leadsWithTranscription, sharedPronunciation, saidOnOneLine} from './said';

describe('how a sheet shows the way a word is said', () => {
  const said = (more: Partial<DiscoverPronunciation>): DiscoverPronunciation =>
    ({variety: 'xx', ipa: null, clipUrl: null, clipStatus: null, segments: null, senses: [1], ...more});

  it('keeps boundaries, stress, sense, context and alternative readings distinct', () => {
    const uk = said({variety: 'en-GB', ipa: '/fə.ˈtɒɡ.ɹə.fi/', syllables: [
      {text: 'pho'}, {text: 'tog', stress: 'primary'}, {text: 'ra'}, {text: 'phy'},
    ]});
    const us = {...uk, variety: 'en-US'};
    expect(sharedPronunciation([uk, us])?.sound).toBe(uk);
    expect(sharedPronunciation([uk, {...us, ipa: '/fə.ˈtɑː.ɡɹə.fi/', syllables: [
      {text: 'pho'}, {text: 'to', stress: 'primary'}, {text: 'gra'}, {text: 'phy'},
    ]}])).toBeNull();
    expect(sharedPronunciation([uk, {...us, syllables: us.syllables?.map(s => ({text: s.text}))}])).toBeNull();
    expect(sharedPronunciation([uk, {...us, senses: [2]}])).toBeNull();
    expect(sharedPronunciation([uk, {...us, context: 'before vowels'}])).toBeNull();
    expect(sharedPronunciation([uk, {...us, form: 'photographies'}])).toBeNull();
    expect(sharedPronunciation([uk, uk, us])).toBeNull();
    expect(sharedPronunciation([uk, {...us, respelling: 'other'}], true)?.sound).toBeNull();
  });

  it('leads with the transcription where the language needs it or nothing says what it needs', () => {
    expect(leadsWithTranscription('transcription')).toBeTrue();
    expect(leadsWithTranscription(undefined)).toBeTrue();
    expect(leadsWithTranscription(null)).toBeTrue();
    expect(leadsWithTranscription('stress')).toBeFalse();
    expect(leadsWithTranscription('spelling')).toBeFalse();
    expect(leadsWithTranscription('reading')).toBeFalse();
  });

  describe('on a card with one line', () => {
    const book = said({ipa: '/bʊk/', respelling: 'бук'});
    const hand = said({ipa: '/ru.ˈkɑ/', reading: 'рука́', respelling: 'roo-KAH'});
    const house = said({ipa: '/ˈka.sa/', respelling: 'KAH-sah'});

    it('shows the transcription of a language that needs one, in plain letters when the reader chose them', () => {
      expect(saidOnOneLine({pronunciations: [book], pronunciationGuide: 'transcription'}, 'bʊk', false)).toBe('/bʊk/');
      expect(saidOnOneLine({pronunciations: [book], pronunciationGuide: 'transcription'}, '/bʊk/', true)).toBe('бук');
      expect(saidOnOneLine({pronunciations: [said({ipa: '/bʊk/'})], pronunciationGuide: 'transcription'}, '/bʊk/', true)).toBe('/bʊk/');
      expect(saidOnOneLine({pronunciations: []}, '/bʊk/', false)).toBe('/bʊk/');
      expect(saidOnOneLine(null, null, false)).toBeNull();
    });

    it('shows the stressed spelling or the kana where the language leads with it', () => {
      expect(saidOnOneLine({pronunciations: [hand], pronunciationGuide: 'stress'}, '/ru.ˈkɑ/', false)).toBe('рука́');
      expect(saidOnOneLine({pronunciations: [hand], pronunciationGuide: 'stress'}, '/ru.ˈkɑ/', true)).toBe('рука́');
      expect(saidOnOneLine({pronunciations: [said({reading: 'たべる'})], pronunciationGuide: 'reading'}, null, false)).toBe('たべる');
    });

    it('shows nothing where the spelling says it, unless the reader chose plain letters', () => {
      expect(saidOnOneLine({pronunciations: [house], pronunciationGuide: 'spelling'}, '/ˈka.sa/', false)).toBeNull();
      expect(saidOnOneLine({pronunciations: [house], pronunciationGuide: 'spelling'}, '/ˈka.sa/', true)).toBe('KAH-sah');
    });

    it('reads the word, not one of its forms, and the reading the sense names', () => {
      const plural = said({ipa: '/ˈru.kɪ/', reading: 'ру́ки', form: 'руки'});
      expect(saidOnOneLine({pronunciations: [plural, hand], pronunciationGuide: 'stress'}, '/ru.ˈkɑ/', false)).toBe('рука́');
      const american = said({ipa: '/ˈkʌlɚ/', respelling: 'КА-лер'});
      const british = said({ipa: '/ˈkʌlə/', respelling: 'КА-ле'});
      expect(saidOnOneLine({pronunciations: [american, british], pronunciationGuide: 'transcription'}, '/ˈkʌlə/', true)).toBe('КА-ле');
    });
  });
});
