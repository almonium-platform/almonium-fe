import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed, fakeAsync, tick} from '@angular/core/testing';
import {BehaviorSubject} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {UserInfoService} from '../../services/user-info.service';
import {GrammarNoteComponent} from './grammar-note.component';

describe('GrammarNoteComponent', () => {
  const userInfo$ = new BehaviorSubject<{fluentLangs: LanguageCode[]} | null>(null);
  let http: HttpTestingController;

  beforeEach(() => {
    userInfo$.next(null);
    TestBed.configureTestingModule({providers: [
      provideHttpClient(), provideHttpClientTesting(), {provide: UserInfoService, useValue: {userInfo$}},
    ]});
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function render(index: number, groups?: {label: string; text: string}[]) {
    const fixture = TestBed.createComponent(GrammarNoteComponent);
    fixture.componentRef.setInput('language', LanguageCode.EN);
    fixture.componentRef.setInput('note', {index, groups, ref: 'saved', label: index ? 'Present' : 'Past', explanation: 'Read'});
    fixture.detectChanges();
    return fixture;
  }

  it('shares polls across occurrences and preserves the original English', fakeAsync(() => {
    userInfo$.next({fluentLangs: [LanguageCode.EN, LanguageCode.ES]});
    const past = render(0, [{label: 'Subject', text: 'I'}, {label: 'Verb', text: 'read'}]);
    const present = render(1);
    const url = `${AppConstants.API_URL}/discover/grammar/ES`;
    const first = http.expectOne(url);
    expect(first.request.body).toEqual({ref: 'saved'});
    expect(first.request.withCredentials).toBeTrue();
    first.flush({status: 'pending'}, {status: 202, statusText: 'Accepted'});
    expect((past.nativeElement as HTMLElement).textContent).toContain('Past');
    tick(2000);
    http.expectOne(url).flush({status: 'completed', notes: [
      {label: 'Pasado', explanation: 'Ayer', roles: ['Sujeto', 'Verbo']}, {label: 'Presente', explanation: 'Cada domingo'},
    ]});
    past.detectChanges();
    present.detectChanges();
    expect((past.nativeElement as HTMLElement).querySelector('[lang="es"]')?.textContent).toContain('Ayer');
    expect((past.nativeElement as HTMLElement).querySelector('.role')?.textContent).toBe('Sujeto');
    expect((past.nativeElement as HTMLElement).querySelector('bdi')?.textContent).toBe('I');
    expect((present.nativeElement as HTMLElement).textContent).toContain('Cada domingo');
    expect((present.nativeElement as HTMLElement).textContent).toContain('Present');
    expect((present.nativeElement as HTMLElement).textContent).not.toContain('Ayer');
    userInfo$.next({fluentLangs: [LanguageCode.EN]});
    present.detectChanges();
    expect((present.nativeElement as HTMLElement).textContent).not.toContain('Cada domingo');
  }));

  it('leaves English visible on a guest cache miss', () => {
    const fixture = render(0);
    http.expectOne(`${AppConstants.PUBLIC_URL}/discover/grammar/UK`).flush({status: 'unresolved'});
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Past');
    expect((fixture.nativeElement as HTMLElement).querySelector('[lang="uk"]')).toBeNull();
  });
});
