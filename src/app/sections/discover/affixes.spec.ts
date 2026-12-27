import {affixIn} from './affixes';

describe('affixIn', () => {
  it('cuts a made word around its prefix or suffix', () => {
    expect(affixIn({form: 'un-', kind: 'prefix'}, 'unhappy')).toEqual({before: '', affix: 'un', after: 'happy'});
    expect(affixIn({form: '-ness', kind: 'suffix'}, 'happiness')).toEqual({before: 'happi', affix: 'ness', after: ''});
  });

  it('leaves a word whole when its spelling does not show the affix', () => {
    expect(affixIn({form: 'in-', kind: 'prefix'}, 'impossible')).toEqual({before: 'impossible', affix: '', after: ''});
    expect(affixIn({form: '-er', kind: 'suffix'}, 'er')).toEqual({before: 'er', affix: '', after: ''});
  });
});
