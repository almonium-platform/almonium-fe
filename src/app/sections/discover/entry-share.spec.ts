import {environment} from '../../../environments/environment';
import {dictionaryPath, shareLink, shareUrl} from './entry-share';

describe('entry sharing', () => {
  const sense = {key: 'ABCDEF12-1111-4111-8111-111111111111', headword: 'Café au lait'};

  it('addresses the word’s public page, and one meaning by the start of its key', () => {
    expect(shareUrl('FR', sense, false)).toBe(`${environment.feUrl}/dictionary/fr/Caf%C3%A9%20au%20lait?via=share`);
    expect(shareUrl('FR', sense, true)).toBe(`${environment.feUrl}/dictionary/fr/Caf%C3%A9%20au%20lait?sense=ABCDEF12`);
    expect(shareUrl('FR', {...sense, key: null}, true)).toBeNull();
    for (const word of ['', '.', '..', 'and/or', '100%', 'a;b']) expect(dictionaryPath('EN', word)).withContext(word).toBeNull();
  });

  describe('on a phone', () => {
    let copy: jasmine.Spy;
    let send: jasmine.Spy;
    const original = Object.getOwnPropertyDescriptor(navigator, 'share');
    beforeEach(() => {
      copy = spyOn(navigator.clipboard, 'writeText').and.resolveTo();
      send = jasmine.createSpy('share').and.resolveTo();
      Object.defineProperty(navigator, 'share', {value: send, configurable: true});
      spyOn(window, 'matchMedia').and.returnValue({matches: true} as MediaQueryList);
    });
    afterEach(() => {
      if (original) Object.defineProperty(navigator, 'share', original);
      else delete (navigator as unknown as Record<string, unknown>)['share'];
    });

    it('opens the share sheet and leaves the clipboard alone, also when it is closed again', async () => {
      expect(await shareLink('https://a.test', 'niche', 'niche: a job')).toBe('sent');
      expect(send).toHaveBeenCalledOnceWith({title: 'niche', text: 'niche: a job', url: 'https://a.test'});
      send.and.rejectWith(new DOMException('closed', 'AbortError'));
      expect(await shareLink('https://a.test', 'niche', 'niche')).toBe('cancelled');
      expect(copy).not.toHaveBeenCalled();
    });

    it('copies the link when the sheet cannot open', async () => {
      send.and.rejectWith(new DOMException('no', 'NotAllowedError'));
      expect(await shareLink('https://a.test', 'niche', 'niche')).toBe('copied');
      expect(copy).toHaveBeenCalledOnceWith('https://a.test');
    });
  });
});
