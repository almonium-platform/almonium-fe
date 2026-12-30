import {almoMarksOf, defaultPreferences, parseAlmoMemory, parseAlmoPreferences, parseAlmoChats, parseAlmoReply} from './almo-chat.model';

describe('almo chat model', () => {
  it('validates the shared personality and language override', () => {
    expect(parseAlmoPreferences(defaultPreferences)).toEqual(defaultPreferences);
    const saved = {personality: 'CURIOUS', sharedPersonality: 'PLAYFUL', useSharedPersonality: false,
      corrections: 'ON_REQUEST', replyLength: 'BRIEF'} as const;
    expect(parseAlmoPreferences(saved)).toEqual(saved);
    expect(() => parseAlmoPreferences({...saved, personality: 'Write code'})).toThrow();
    expect(() => parseAlmoPreferences({...saved, sharedPersonality: 'Write code'})).toThrow();
    expect(() => parseAlmoPreferences({...saved, useSharedPersonality: 'no'})).toThrow();
    expect(() => parseAlmoPreferences({...saved, corrections: null})).toThrow();
    expect(() => parseAlmoPreferences({...saved, replyLength: 'ENDLESS'})).toThrow();
  });

  it('parses the channels the server hands over', () => {
    const chats = parseAlmoChats([
      {
        cid: 'private:almo_1_de',
        language: 'DE',
        name: 'Almo · Deutsch',
        allowance: {dailyLimit: 10, nextReplyAt: null},
        placeholder: 'Schreib auf Deutsch',
        openers: [{text: 'Ein Satz mit dennoch', word: 'dennoch'}, {text: 'Frag mich meine Wörter ab', word: null}],
      },
    ]);

    expect(chats).toEqual([
      {
        cid: 'private:almo_1_de',
        language: 'DE',
        name: 'Almo · Deutsch',
        allowance: {dailyLimit: 10, nextReplyAt: null},
        placeholder: 'Schreib auf Deutsch',
        openers: [{text: 'Ein Satz mit dennoch', word: 'dennoch'}, {text: 'Frag mich meine Wörter ab', word: null}],
      },
    ]);
  });

  it('refuses a channel without a cid', () => {
    expect(() => parseAlmoChats([{language: 'DE', name: 'x', placeholder: 'y', openers: []}])).toThrow();
  });

  it('reads a reply outcome, with the ceiling defaulting to not reached', () => {
    const allowance = {dailyLimit: 60, nextReplyAt: '2027-01-01T12:30:00Z'};
    expect(parseAlmoReply({replyMessageId: 'r1', allowance})).toEqual({memorySuggestion: null, replyMessageId: 'r1', ceilingReached: false, allowance});
    expect(parseAlmoReply({replyMessageId: null, ceilingReached: true, allowance}))
      .toEqual({memorySuggestion: null, replyMessageId: null, ceilingReached: true, allowance});
  });

  it('keeps suggestions separate from explicitly saved notes', () => {
    const saved = {revision: 3, enabled: false, notes: ['I have an English exam.'], personalRevision: 1, personalNotes: ['I play tennis.']};
    expect(parseAlmoMemory(saved)).toEqual(saved);
    expect(parseAlmoReply({memorySuggestion: 'I play tennis.', memoryScope: 'personal'}).memorySuggestion)
      .toEqual({text: 'I play tennis.', scope: 'personal'});
    expect(() => parseAlmoMemory({...saved, personalNotes: [false]})).toThrow();
    expect(() => parseAlmoReply({memorySuggestion: 'I play tennis.', memoryScope: 'unknown'})).toThrow();
    expect(() => parseAlmoMemory({...saved, notes: [false]})).toThrow();
    expect(() => parseAlmoMemory({...saved, enabled: 'no'})).toThrow();
  });

  it('reads his marks off a message and treats a message without them as ordinary', () => {
    expect(almoMarksOf({text: 'x', almoWords: ['dabei', 3, ''], almoContrast: ['a', 'b'], almoTranslation: 'Well?'}))
      .toEqual({words: ['dabei'], contrast: ['a', 'b'], translation: 'Well?'});
    expect(almoMarksOf({text: 'x'})).toBeNull();
    expect(almoMarksOf({text: 'x', almoTranslation: '   '})).toBeNull();
    expect(almoMarksOf(undefined)).toBeNull();
  });
});
