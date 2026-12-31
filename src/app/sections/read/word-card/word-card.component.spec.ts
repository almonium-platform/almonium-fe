import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {Router, provideRouter} from '@angular/router';
import {NEVER, of} from 'rxjs';
import {AppConstants} from '../../../app.constants';
import {LanguageCode} from '../../../models/language.enum';
import {UserInfo} from '../../../models/userinfo.model';
import {CardService} from '../../../services/card.service';
import {ReturnPathService} from '../../../services/return-path.service';
import {UserInfoService} from '../../../services/user-info.service';
import {DiscoverLookup, DiscoverService, NO_ENTRY} from '../../discover/discover.service';
import {EntryReportService} from '../../discover/report/entry-report.service';
import {markedParts} from '../../../shared/context-preview';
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
  let allowance: jasmine.Spy;
  let resolveWord: jasmine.Spy;

  function render(signedIn: boolean, shown: DiscoverLookup = lookup, senseId?: string, premium = false, remaining = 3, variety?: string): HTMLElement {
    allowance = jasmine.createSpy('allowance').and.returnValue(of({premium, remaining}));
    resolveWord = jasmine.createSpy('resolveWord').and.returnValue(of({...shown, resolutionStatus: 'matched'}));
    reportSpy = jasmine.createSpy('report').and.returnValue(of({id: 'report-1'}));
    TestBed.configureTestingModule({
      imports: [WordCardComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        {provide: DiscoverService, useValue: {lookup: () => of(shown), contextAllowance: allowance, resolveWord, wanted: () => NEVER}},
        {provide: EntryReportService, useValue: {report: reportSpy}},
        {provide: CardService, useValue: {createCard: () => of({})}},
        {provide: UserInfoService, useValue: {currentUserInfo: signedIn ? {premium, learners: [{language: shown.language, variety}]} as UserInfo : null}},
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

  it('starts with the headword and groups frequency with the part of speech', () => {
    const view = render(true, {...lookup, frequency: {score: 64, band: 'Common', provenance: 'wordfreq'}});
    expect(view.querySelector('.plate__close + .plate__title .plate__word')?.textContent).toBe('Bank');
    expect(view.querySelector('.plate__word')?.getAttribute('lang')).toBe('de');
    expect(view.querySelector('.plate__pos ~ .plate__band')?.textContent).toBe('Common');
  });

  it('records the displayed lookup with context before any decision to save', () => {
    const view = render(true);
    const request = TestBed.inject(HttpTestingController).expectOne(AppConstants.API_URL + '/encounters');
    expect(request.request.body).toEqual(jasmine.objectContaining({
      source: 'READER', kind: 'INSPECTED', language: 'DE', entries: ['Bank'], context: 'Er sitzt auf der Bank.',
    }));
    request.flush(null);
    expect(view.querySelector('app-word-history')).not.toBeNull();
  });

  it('does not write or fetch private encounters for a guest', () => {
    const view = render(false);
    TestBed.inject(HttpTestingController).expectNone(() => true);
    expect(view.querySelector('app-word-history')).toBeNull();
  });

  it('waits for a choice on an ambiguous word and preserves an explicit first choice', () => {
    const view = render(true);
    expect(view.querySelectorAll('.plate__choice').length).toBe(2);
    expect(view.querySelector('.plate__choice[aria-pressed=true], .plate__tick, .plate__target, .plate__save')).toBeNull();
    expect(view.querySelector('.plate__pick')?.textContent).toContain('Choose a meaning');
    view.querySelector<HTMLButtonElement>('.plate__choice')!.click();
    fixture.detectChanges();
    expect(view.querySelector('.plate__save')?.textContent).toContain('Save meaning 1');
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    view.querySelector<HTMLButtonElement>('.plate__fold')!.click();
    expect(navigate.calls.mostRecent().args[1]?.queryParams?.['selectedSense']).toBe('key-1');
  });

  it('leaves even a single meaning unselected after an explicit no-match result', () => {
    const view = render(true, {...lookup, senses: [lookup.senses[0]], resolutionStatus: 'unmatched'});
    expect(view.querySelector('.plate__tick, .plate__save')).toBeNull();
    expect(view.querySelector('.plate__choice')).not.toBeNull();
  });

  it('uses the menu alone for a single sense and confirms before spending a trial', () => {
    const view = render(true, {...lookup, senses: [lookup.senses[0]]});
    expect(view.querySelector('.plate__resolve')).toBeNull();
    expect(view.querySelector('.plate__meaning')?.textContent).toBe('bench');
    expect(view.querySelector('.plate__tick')).not.toBeNull();
    view.querySelector<HTMLButtonElement>('app-word-context-menu .trigger')!.click();
    fixture.detectChanges();
    expect(allowance).not.toHaveBeenCalled();
    const action = () => view.querySelector<HTMLButtonElement>('app-word-context-menu .actions button')!;
    expect(action().textContent).toContain('Check meaning in context');
    action().click();
    fixture.detectChanges();
    expect(action().textContent).toContain('3 left');
    expect(resolveWord).not.toHaveBeenCalled();
    action().click();
    fixture.detectChanges();
    expect(resolveWord).toHaveBeenCalledTimes(1);
    expect(view.querySelector('.plate__matched')).not.toBeNull();
  });

  it('keeps lookup available for missing meanings, but never for the word alone', () => {
    const view = render(true, {...lookup, senses: []});
    expect(view.querySelector('.plate__resolve button')?.textContent).toContain('Find meaning in context');
    fixture.componentRef.setInput('context', 'Bank');
    fixture.detectChanges();
    expect(view.querySelector('app-word-context-menu')).toBeNull();
    expect(view.querySelector('.plate__resolve')).toBeNull();
  });

  it('checks a linked meaning locally even when the selected meaning changes', () => {
    const view = render(false, lookup, 'key-2');
    view.querySelector<HTMLButtonElement>('.plate__others .plate__choice')!.click();
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('app-word-context-menu .trigger')!.click();
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('app-word-context-menu .actions button')!.click();
    fixture.detectChanges();
    expect(view.querySelector('.actions [role=status]')?.textContent).toContain('bank');
    expect(allowance).not.toHaveBeenCalled();
    expect(resolveWord).not.toHaveBeenCalled();
  });

  it('resolves immediately on a Premium member’s explicit request', () => {
    const view = render(true, lookup, undefined, true);
    const action = view.querySelector<HTMLButtonElement>('.plate__resolve button')!;
    expect(action.textContent).toContain('Find the meaning in this sentence');
    action.click();
    fixture.detectChanges();
    expect(view.textContent).toContain('In this sentence');
    expect(view.querySelector('.plate__resolve button')).toBeNull();
  });

  it('shows shared matches to guests without a generation action', () => {
    const view = render(false, {...lookup, resolutionStatus: 'matched', senses: [
      ...lookup.senses, {...lookup.senses[1], index: 3, key: 'key-3'},
    ]});
    expect(view.querySelector('.plate__target')).toBeNull();
    expect(view.textContent).toContain('In this sentence');
    expect(view.querySelector('.plate__resolve button')).toBeNull();
  });

  it('shows the grammar note and every resolved component in the Reader', () => {
    const view = render(false, {...lookup, resolutionStatus: 'matched', contextParts: [[2,8], [17,21]],
      contextGrammar: {label: 'Past simple', explanation: 'Turned is a past form.', verbForm: 'past'}});
    fixture.componentRef.setInput('context', '🙂 turned the job down.');
    fixture.componentRef.setInput('wordStart', 17);
    fixture.detectChanges();
    expect(view.textContent).toContain('Turned is a past form.');
    expect(Array.from(view.querySelectorAll('blockquote mark'), el => el.textContent)).toEqual(['turned', 'down']);
  });

  it('marks and remembers the second occurrence for sign-in', () => {
    const element = render(false);
    fixture.componentRef.setInput('context', '🙂 Bank und Bank.');
    fixture.componentRef.setInput('wordStart', 11);
    fixture.detectChanges();
    const prefix = document.createRange();
    prefix.selectNodeContents(element.querySelector('blockquote q')!);
    prefix.setEndBefore(element.querySelector('blockquote mark')!);
    expect(prefix.toString()).toBe('🙂 Bank und ');
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate');
    const remember = spyOn(TestBed.inject(ReturnPathService), 'remember');
    element.querySelector<HTMLButtonElement>('.plate__resolve button')!.click();
    expect(router.parseUrl(remember.calls.mostRecent().args[0]).queryParamMap.get('wordStart')).toBe('11');
  });

  it('previews the tapped clause and expands without changing the selected occurrence', () => {
    const view = render(false);
    const prefix = '🙂 Bank ' + 'very '.repeat(30) + 'far away, ';
    const clause = 'he sat beside the old Bank under the spreading trees;';
    const context = prefix + clause + ' very'.repeat(30);
    fixture.componentRef.setInput('context', context);
    fixture.componentRef.setInput('wordStart', Array.from(prefix).length + clause.indexOf('Bank'));
    fixture.detectChanges();
    const quote = view.querySelector('blockquote q')!;
    const toggle = view.querySelector<HTMLButtonElement>('blockquote button')!;
    expect(quote.textContent).toBe('… ' + clause + ' …');
    toggle.click();
    fixture.detectChanges();
    expect(quote.textContent).toBe(context);
    expect(quote.querySelector('mark')?.textContent).toBe('Bank');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    fixture.detectChanges();
    expect(quote.textContent).toBe('… ' + clause + ' …');
  });

  it('marks every piece of a separated expression in the quoted sentence', () => {
    const element = render(false);
    fixture.componentRef.setInput('context', 'She turned the job down.');
    fixture.componentRef.setInput('wordStart', 19);
    fixture.componentRef.setInput('marks', [{start: 19, length: 4}, {start: 4, length: 6}]);
    fixture.detectChanges();
    expect(Array.from(element.querySelectorAll('.plate__context mark')).map(mark => mark.textContent)).toEqual(['turned', 'down']);
    expect(element.querySelector('.plate__context q')?.textContent).toBe('She turned the job down.');
    expect(markedParts('abc', [{start: 1, length: 1}, {start: 1, length: 2}, {start: 2, length: 9}]))
      .toEqual([{text: 'a', hit: false}, {text: 'b', hit: true}, {text: 'c', hit: false}]);
  });

  it('asks a guest to sign in without saving a card or resolving automatically', () => {
    const element = render(false);
    fixture.componentRef.setInput('highlight', 'Bänke');
    fixture.componentRef.setInput('context', 'Die Bänke sind leer.');
    fixture.detectChanges();
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    const remember = spyOn(TestBed.inject(ReturnPathService), 'remember');
    element.querySelector<HTMLButtonElement>('.plate__resolve button')!.click();
    expect(navigate).toHaveBeenCalledWith(['/auth'], {fragment: 'sign-in'});
    const path = TestBed.inject(Router).parseUrl(remember.calls.mostRecent().args[0]);
    expect(path.queryParamMap.get('wordForm')).toBe('Bänke');
    expect(path.queryParamMap.has('save')).toBeFalse();
    expect(resolveWord).not.toHaveBeenCalled();
  });

  it('confirms a free attempt before submitting and shows Premium when exhausted', () => {
    const element = render(true);
    expect(allowance).not.toHaveBeenCalled();
    element.querySelector<HTMLButtonElement>('.plate__resolve button')!.click();
    fixture.detectChanges();
    expect(element.textContent).toContain('3 left');
    expect(resolveWord).not.toHaveBeenCalled();
    element.querySelector<HTMLButtonElement>('.plate__resolve button')!.click();
    fixture.detectChanges();
    expect(resolveWord).toHaveBeenCalledTimes(1);
    expect(element.querySelector('.plate__matched')).not.toBeNull();
    TestBed.resetTestingModule();
    const exhausted = render(true, lookup, undefined, false, 0);
    exhausted.querySelector<HTMLButtonElement>('.plate__resolve button')!.click();
    fixture.detectChanges();
    expect(exhausted.querySelector('.plate__resolve a')?.getAttribute('href')).toBe('/pricing');
    expect(resolveWord).not.toHaveBeenCalled();
    expect(exhausted.querySelectorAll('.plate__meaning').length).toBe(2);
  });

  it('pins a linked sense with both lines and saves another sense without losing book context', () => {
    const element = render(true, {...lookup, senses: [lookup.senses[0], {...lookup.senses[1], definition: 'Geldinstitut'}]}, 'key-2');
    const create = spyOn(TestBed.inject(CardService), 'createCard').and.returnValue(of({entry: 'Bank', language: LanguageCode.DE, translations: []}));
    expect(element.querySelector('.plate__gloss')?.textContent).toBe('Geldinstitut');
    const others = element.querySelector<HTMLDetailsElement>('.plate__others')!;
    expect(others.open).toBeFalse();
    others.open = true;
    others.querySelector<HTMLButtonElement>('.plate__choice')!.click();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.plate__save')!.click();
    fixture.detectChanges();
    expect(create).toHaveBeenCalledWith(jasmine.objectContaining({senseKey: 'key-1', sourceContext: 'Er sitzt auf der Bank.', selectedSense: '1: bench'}));
    expect(element.querySelector('.plate__save--done')).not.toBeNull();
    element.querySelector<HTMLButtonElement>('.plate__choice')!.click();
    fixture.detectChanges();
    expect(element.querySelector('.plate__save--done')).toBeNull();
  });

  it('opens Discover with the tapped form and a manual selection separate from a confirmed match', () => {
    const view = render(true);
    fixture.componentRef.setInput('highlight', 'Bänke');
    fixture.componentRef.setInput('context', 'Bänke und Bänke.');
    fixture.componentRef.setInput('wordStart', 10);
    fixture.detectChanges();
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    view.querySelectorAll<HTMLButtonElement>('.plate__choice')[1].click();
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('.plate__fold')!.click();
    expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual(jasmine.objectContaining({
      text: 'Bänke', wordStart: 10, senseId: undefined, selectedSense: 'key-2',
    }));
  });

  it('remembers a guest’s selected meaning separately from the contextual match', () => {
    const element = render(false);
    const remember = spyOn(TestBed.inject(ReturnPathService), 'remember');
    spyOn(TestBed.inject(Router), 'navigate');
    element.querySelectorAll<HTMLButtonElement>('.plate__choice')[1].click();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.plate__save')!.click();
    expect(remember.calls.mostRecent().args[0]).toContain('saveSense=key-2');
    TestBed.resetTestingModule();
    const returned = render(true);
    const create = spyOn(TestBed.inject(CardService), 'createCard').and.returnValue(of({entry: 'Bank', language: LanguageCode.DE, translations: []}));
    fixture.componentRef.setInput('autoSave', true);
    fixture.componentRef.setInput('saveSense', 'key-2');
    fixture.detectChanges();
    expect(returned.querySelector('.plate__matched')).toBeNull();
    expect(create).toHaveBeenCalledWith(jasmine.objectContaining({senseKey: 'key-2'}));
  });

  it('uses readable grammar and folds only different secondary pronunciations', () => {
    const german = {variety: 'de-DE', ipa: '/a/', clipUrl: null, clipStatus: null, segments: null, senses: [1]};
    const element = render(true, {...lookup, senses: [{...lookup.senses[0], partOfSpeech: 'ADP'}], pronunciations: [
      german, {...german, variety: 'de-AT', ipa: '/b/'}, {...german, variety: 'de-CH', ipa: '/b/'},
    ]}, undefined, false, 3, 'de-AT');
    expect(element.querySelector('.plate__pos')?.textContent).toBe('preposition');
    expect(element.querySelectorAll('.plate__ipa').length).toBe(1);
    expect(element.querySelector('.plate__accent')?.textContent).toContain('Austria');
    expect(element.textContent).toContain('Switzerland');
    element.querySelector<HTMLButtonElement>('.plate__more')!.click();
    fixture.detectChanges();
    expect(element.querySelectorAll('.plate__ipa').length).toBe(2);
    expect(element.textContent).toContain('Germany');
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
    const speak = spyOn(window.speechSynthesis, 'speak');
    element.querySelector<HTMLButtonElement>('button.speaker')!.click();
    expect(speak.calls.mostRecent().args[0].text).toBe('Bank');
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
    expect(Array.from(speakers, button => button.disabled)).toEqual([false, false, false, false]);
    const speak = spyOn(window.speechSynthesis, 'speak');
    speakers[3].click();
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

  it('speaks the selected secondary reading when it has no clip', () => {
    const main = {variety: 'de-DE', ipa: '/a/', clipUrl: null, clipStatus: null, segments: null, senses: [1]};
    const element = render(false, {...lookup, pronunciations: [main, {...main, ipa: '/b/', senses: [2]}]}, 'key-2');
    expect(element.querySelectorAll('button.speaker').length).toBe(1);
    const speak = spyOn(window.speechSynthesis, 'speak');
    element.querySelector<HTMLButtonElement>('button.speaker')!.click();
    expect(speak.calls.mostRecent().args[0].lang).toBe('de-DE');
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
    ]});
    const save = spyOn(TestBed.inject(CardService), 'createCard').and.returnValue(NEVER);
    expect(Array.from(element.querySelectorAll('.translation'), node => node.textContent)).toEqual(['bench', 'seat']);
    expect(element.querySelector('summary small')?.textContent).toContain('2 senses');
    const choices = element.querySelectorAll<HTMLButtonElement>('details .detail');
    expect(element.querySelector('.detail[aria-pressed=true], .plate__target, .plate__save')).toBeNull();
    choices[1].click();
    fixture.detectChanges();
    expect(choices[1].getAttribute('aria-pressed')).toBe('true');
    expect(element.querySelector('app-meaning-view')?.textContent).toContain('a lender');
    element.querySelectorAll<HTMLButtonElement>('.modes button')[1].click();
    fixture.detectChanges();
    expect(Array.from(element.querySelectorAll('.plate__meaning'), node => node.textContent)).toEqual(['a seat', 'a long seat', 'a lender']);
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
  it('translates only the visible definition on demand without choosing a sense or sending the passage', () => {
    const view = render(true, {...lookup, senses: [
      {...lookup.senses[0], definition: 'eine lange Sitzgelegenheit'},
      {...lookup.senses[1], definition: 'ein Geldinstitut', translations: []},
    ]});
    const http = TestBed.inject(HttpTestingController);
    const url = AppConstants.API_URL + '/discover/translate/DE/EN';
    const buttons = () => view.querySelectorAll<HTMLButtonElement>('.plate__senses app-inline-translation button');
    expect(buttons().length).toBe(1);
    http.expectNone(url);
    buttons()[0].click();
    const request = http.expectOne(url);
    expect(request.request.body).toEqual(['ein Geldinstitut']);
    request.flush({lines: ['a financial institution']});
    fixture.detectChanges();
    expect(view.textContent).toContain('a financial institution');
    expect(view.textContent).toContain('ein Geldinstitut');
    expect(view.querySelector('.plate__tick')).toBeNull();
    buttons()[0].click();
    fixture.detectChanges();
    expect(view.textContent).not.toContain('a financial institution');
    buttons()[0].click();
    fixture.detectChanges();
    expect(view.textContent).toContain('a financial institution');
    http.expectNone(url);
    view.querySelectorAll<HTMLButtonElement>('app-meaning-mode button')[1].click();
    fixture.detectChanges();
    expect(buttons().length).toBe(2);
  });

  it('skips translation into the definition language', () => {
    const view = render(false, {...lookup, translationLanguage: LanguageCode.DE,
      senses: [{...lookup.senses[0], definition: 'eine lange Sitzgelegenheit', translations: []}]});
    expect(view.querySelector('app-inline-translation')).toBeNull();
  });
  it('keeps the encountered sentence out of the shared dictionary cache', () => {
    const view = render(true);
    const http = TestBed.inject(HttpTestingController);
    view.querySelector<HTMLButtonElement>('.plate__context app-inline-translation button')!.click();
    const request = http.expectOne(AppConstants.API_URL + '/reader/translate/DE/EN');
    expect(request.request.body).toEqual(['Er sitzt auf der Bank.']);
    request.flush({lines: ['He is sitting on the bench.']});
    fixture.detectChanges();
    expect(view.querySelector('.plate__context')?.textContent).toContain('He is sitting on the bench.');
    expect(view.querySelector('.plate__tick')).toBeNull();
    http.expectNone(AppConstants.API_URL + '/discover/translate/DE/EN');
  });

});
