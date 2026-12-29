import {ComponentFixture, TestBed} from '@angular/core/testing';
import {Router, provideRouter} from '@angular/router';
import {NEVER, of} from 'rxjs';
import {AppConstants} from '../../../app.constants';
import {LanguageCode} from '../../../models/language.enum';
import {UserInfo} from '../../../models/userinfo.model';
import {CardService} from '../../../services/card.service';
import {LanguageNameService} from '../../../services/language-name.service';
import {ReturnPathService} from '../../../services/return-path.service';
import {UserInfoService} from '../../../services/user-info.service';
import {DiscoverLookup, DiscoverService, NO_ENTRY} from '../../discover/discover.service';
import {EntryReportService} from '../../discover/report/entry-report.service';
import {WordCardComponent} from './word-card.component';

describe('WordCardComponent', () => {
  const lookup: DiscoverLookup = {
    entry: 'Bank', sourceContext: null, language: LanguageCode.DE, translationLanguage: LanguageCode.EN, provider: 'lexicon',
    frequency: null, pronunciations: [], homophones: [], lexemes: [],
    requestedLanguage: null, availableLanguages: [], scriptMismatch: false, miss: null, wanted: null,
    senses: [
      {index: 1, key: 'key-1', headword: 'Bank', partOfSpeech: 'noun', transcription: null, translations: ['bench'], definition: null, cefr: null, examples: [], ...NO_ENTRY},
      {index: 2, key: 'key-2', headword: 'Bank', partOfSpeech: 'noun', transcription: null, translations: ['bank'], definition: null, cefr: null, examples: [], ...NO_ENTRY},
    ],
  };

  let fixture: ComponentFixture<WordCardComponent>;
  let reportSpy: jasmine.Spy;

  function render(signedIn: boolean, shown: DiscoverLookup = lookup, senseId?: string, premium = false): HTMLElement {
    reportSpy = jasmine.createSpy('report').and.returnValue(of({id: 'report-1'}));
    TestBed.configureTestingModule({
      imports: [WordCardComponent],
      providers: [
        provideRouter([]),
        {provide: DiscoverService, useValue: {lookup: () => of(shown), resolveWord: () => of({...shown, resolutionStatus: 'matched'}), wanted: () => NEVER}},
        {provide: EntryReportService, useValue: {report: reportSpy}},
        {provide: CardService, useValue: {createCard: () => of({})}},
        {provide: LanguageNameService, useValue: {getLanguageName: () => 'German'}},
        {provide: UserInfoService, useValue: {currentUserInfo: signedIn ? {premium} as UserInfo : null}},
      ],
    });
    fixture = TestBed.createComponent(WordCardComponent);
    fixture.componentRef.setInput('entry', 'Bank');
    fixture.componentRef.setInput('senseId', senseId);
    fixture.componentRef.setInput('context', 'Er sitzt auf der Bank.');
    fixture.componentRef.setInput('language', LanguageCode.DE);
    fixture.componentRef.setInput('translationLanguage', LanguageCode.EN);
    fixture.componentRef.setInput('bookSlug', 'kafka-de');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('offers fresh resolution only on an unresolved Premium word card', () => {
    const view = render(true, lookup, undefined, true);
    const action = view.querySelector<HTMLButtonElement>('.plate__context button')!;
    expect(action.textContent).toContain('Find meaning in context');
    action.click();
    fixture.detectChanges();
    expect(view.textContent).toContain('Contextual meaning shown first');
    expect(view.querySelector('.plate__context button')).toBeNull();
  });

  it('shows shared matches to guests without a generation action', () => {
    const view = render(false, {...lookup, resolutionStatus: 'matched'});
    expect(view.textContent).toContain('Contextual meaning shown first');
    expect(view.querySelector('.plate__context button')).toBeNull();
  });

  it('keeps the reading position and save request but drops missing word details on sign-up', async () => {
    const element = render(false);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?parallel=de&senseId=old&context=old#paragraph');
    const remember = spyOn(TestBed.inject(ReturnPathService), 'remember');
    spyOn(router, 'navigate');
    fixture.componentRef.setInput('context', '');
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.plate__save')!.click();
    const path = router.parseUrl(remember.calls.mostRecent().args[0]);
    expect(path.fragment).toBe('paragraph');
    expect(path.queryParams).toEqual(jasmine.objectContaining({parallel: 'de', word: 'Bank', wordLanguage: 'DE', save: '1'}));
    expect(path.queryParamMap.has('senseId')).toBeFalse();
    expect(path.queryParamMap.has('context')).toBeFalse();
  });

  it('shows the conditions on the readings of the displayed headword sense', () => {
    const reading = {variety: 'fr-FR', ipa: '/sis/', clipUrl: null, clipStatus: null, segments: null, senses: [1]};
    const element = render(false, {...lookup, pronunciations: [
      {...reading, matchesContext: true, context: 'at the end of a phrase'}, {...reading, context: 'other sense', senses: [2]},
    ]});
    expect(element.querySelector('[aria-current=true]')?.textContent).toContain('at the end of a phrase');
    expect(element.textContent).not.toContain('other sense');
  });

  it('names the region on the card and speaker even without a variety setting', () => {
    const reading = {variety: 'ru-RU', ipa: '/bank/', clipUrl: null, clipStatus: null, segments: null, senses: [1]};
    const element = render(false, {...lookup, language: LanguageCode.RU, pronunciations: [reading]});
    expect(element.querySelector('.plate__accent small')?.textContent).toBe('Russia');
    expect(element.querySelector('button.speaker')?.getAttribute('aria-label')).toBe('Play the Russia pronunciation');
  });

  it('shows a shared contextual pronunciation once and names both accents', () => {
    const reading = {
      variety: 'en-GB', ipa: '/ˈhæ.pi/', clipUrl: null, clipStatus: null, segments: null, senses: [1], matchesContext: true,
      syllables: [{text: 'hap', stress: 'primary' as const}, {text: 'py'}],
    };
    const element = render(false, {...lookup, language: LanguageCode.EN, pronunciations: [reading, {...reading, variety: 'en-US'}]});
    expect(element.querySelectorAll('app-syllables').length).toBe(1);
    expect(element.querySelectorAll('.plate__ipa').length).toBe(1);
    const line = element.querySelector('[aria-current=true]')?.textContent;
    expect(line).toContain('British');
    expect(line).toContain('American');
  });

  it('shows strong and weak readings once each across regions', () => {
    const strong = {variety: 'es-ES', ipa: '/ˈde/', clipUrl: null, clipStatus: null, segments: null, senses: [1, 2]};
    const weak = {...strong, ipa: '/de/', context: 'forma débil', senses: [1]};
    const element = render(false, {...lookup, language: LanguageCode.ES, pronunciations: [strong, weak, {...strong, variety: 'es-MX'}, {...weak, variety: 'es-MX'}]});
    expect(Array.from(element.querySelectorAll('.plate__ipa'), el => el.textContent)).toEqual(['/ˈde/', '/de/']);
    expect(Array.from(element.querySelectorAll('.plate__accent small'), el => el.textContent?.trim()))
      .toEqual(['Spain', 'Mexico', 'Spain', 'Mexico']);
    expect(element.querySelector('.plate__note')?.textContent).toBe('forma débil');
    const speakers = element.querySelectorAll<HTMLButtonElement>('button.speaker');
    expect(Array.from(speakers, button => button.disabled)).toEqual([false, false, true, true]);
    expect(element.querySelector('p.plate__note')?.textContent).toContain('no recording yet');
    const speak = spyOn(window.speechSynthesis, 'speak');
    speakers[1].click();
    expect(speak.calls.mostRecent().args[0].lang).toBe('es-MX');
  });

  it('plays ordinary regional clips, replays slowly and stops on a word change or close', () => {
    const play = spyOn(HTMLMediaElement.prototype, 'play').and.resolveTo();
    const pause = spyOn(HTMLMediaElement.prototype, 'pause');
    const german = {variety: 'de-DE', ipa: '/baŋk/', clipUrl: '/de', clipStatus: 'verified' as const, segments: null, senses: [1]};
    const element = render(false, {...lookup, pronunciations: [german, {...german, variety: 'de-AT', clipUrl: '/at'}]});
    const speakers = element.querySelectorAll<HTMLButtonElement>('button.speaker');
    expect(speakers[1].getAttribute('aria-label')).toBe('Play the Austria pronunciation');
    speakers[1].click();
    expect((play.calls.mostRecent().object as HTMLAudioElement).src).toBe(AppConstants.API_URL + '/at');
    speakers[1].click();
    expect((play.calls.mostRecent().object as HTMLAudioElement).playbackRate).toBe(0.6);
    fixture.detectChanges();
    expect(element.querySelector('.slow')).not.toBeNull();
    pause.calls.reset();
    fixture.componentRef.setInput('entry', 'Banken');
    fixture.detectChanges();
    expect(pause).toHaveBeenCalledTimes(1);
    element.querySelector<HTMLButtonElement>('button.speaker')!.click();
    expect((play.calls.mostRecent().object as HTMLAudioElement).src).toBe(AppConstants.API_URL + '/de');
    fixture.destroy();
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it('ignores a failed clip after the card has switched words', async () => {
    const speak = spyOn(window.speechSynthesis, 'speak');
    spyOn(HTMLMediaElement.prototype, 'play').and.rejectWith(new DOMException('no source', 'NotSupportedError'));
    const element = render(false, {...lookup, pronunciations: [
      {variety: 'de-DE', ipa: '/baŋk/', clipUrl: '/de', clipStatus: 'verified', segments: null, senses: [1]},
    ]});
    element.querySelector<HTMLButtonElement>('button.speaker')!.click();
    fixture.componentRef.setInput('entry', 'Banken');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(speak).not.toHaveBeenCalled();
  });

  it('never synthesises a secondary reading just because its sense was selected', () => {
    const main = {variety: 'de-DE', ipa: '/a/', clipUrl: null, clipStatus: null, segments: null, senses: [1]};
    const element = render(false, {...lookup, pronunciations: [main, {...main, ipa: '/b/', senses: [2]}]}, 'key-2');
    expect(element.querySelectorAll('button.speaker').length).toBe(1);
    expect(element.querySelector<HTMLButtonElement>('button.speaker')?.disabled).toBeTrue();
    expect(element.querySelector('p.plate__note')?.textContent).toContain('no recording yet');
  });

  it('opens the matched occurrence first and keeps ordinary order for a retired sense', () => {
    expect(render(false, lookup, 'key-2').querySelector('.plate__meaning')?.textContent).toBe('bank');
    TestBed.resetTestingModule();
    expect(render(false, lookup, 'retired').querySelector('.plate__meaning')?.textContent).toBe('bench');
  });

  it('groups overlapping glosses, preserves untranslated senses and saves the matched sense in either view', () => {
    const element = render(true, {...lookup, senses: [
      {...lookup.senses[0], definition: 'a seat', translations: ['bench', 'seat']},
      {...lookup.senses[1], definition: 'a long seat', translations: ['bench']},
      {...lookup.senses[1], index: 3, key: 'key-3', definition: 'a lender', translations: []},
    ]}, 'key-2');
    const save = spyOn(TestBed.inject(CardService), 'createCard').and.returnValue(NEVER);
    expect(Array.from(element.querySelectorAll('.translation'), node => node.textContent)).toEqual(['bench', 'seat']);
    expect(element.querySelector('summary small')?.textContent).toContain('2 senses');
    expect(element.querySelector('details .detail')?.textContent).toContain('a long seat');
    expect(element.querySelector('app-meaning-view')?.textContent).toContain('a lender');
    element.querySelectorAll<HTMLButtonElement>('.modes button')[1].click();
    fixture.detectChanges();
    expect(Array.from(element.querySelectorAll('.plate__meaning'), node => node.textContent)).toEqual(['a long seat', 'a seat', 'a lender']);
    element.querySelector<HTMLButtonElement>('.plate__save')!.click();
    expect(save).toHaveBeenCalledWith(jasmine.objectContaining({senseKey: 'key-2', translations: [{translation: 'bench'}]}));
  });

  it('keeps homonyms separate even when the gloss is identical', () => {
    const element = render(false, {...lookup, senses: lookup.senses.map(sense => ({
      ...sense, lexeme: sense.index, translations: ['bank'],
    }))});
    expect(element.querySelectorAll('.plate__meaning').length).toBe(2);
    expect(element.querySelector('.modes')).toBeNull();
  });

  it('flags a sense with its key, the sentence met and the book', () => {
    const element = render(true);
    const flags = element.querySelectorAll<HTMLButtonElement>('.plate__senses .plate__flag');
    expect(flags.length).toBe(2);
    flags[0].click();
    fixture.detectChanges();
    const panel = element.querySelector<HTMLElement>('.plate__senses app-entry-report')!;
    panel.querySelectorAll<HTMLInputElement>('input[type=radio]')[0].click();
    fixture.detectChanges();
    panel.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    expect(reportSpy).toHaveBeenCalledWith({
      language: LanguageCode.DE, headword: 'Bank', senseKey: 'key-1', reason: 'WRONG_SENSE', comment: null,
      context: 'Er sitzt auf der Bank.', book: 'kafka-de',
    });
  });

  it('says when the entry of a word with none is being written now', () => {
    const unwritten: DiscoverLookup = {...lookup, senses: [], miss: {kind: 'NOT_WRITTEN', word: 'Bank', suggestions: []}};
    expect(render(true, unwritten).querySelector('.plate__empty')?.textContent).toBe('No entry for this word yet.');
    TestBed.resetTestingModule();
    const element = render(true, {...unwritten, wanted: {word: 'Bank', state: 'QUEUED'}});
    expect(element.querySelector('.plate__empty')?.textContent).toBe('We’re writing the entry for this word now. Look it up again in a minute or two.');
  });

  it('offers no flag to a guest', () => {
    const element = render(false);
    expect(element.querySelector('.plate__flag')).toBeNull();
  });
});
