import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, provideRouter} from '@angular/router';
import {of} from 'rxjs';
import {GrammarArticleComponent} from './grammar-article.component';

describe('GrammarArticleComponent', () => {
  function render() {
    TestBed.configureTestingModule({providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      {provide: ActivatedRoute, useValue: {paramMap: of(convertToParamMap({language: 'en', topic: 'past-simple'}))}},
    ]});
    const fixture = TestBed.createComponent(GrammarArticleComponent);
    const request = TestBed.inject(HttpTestingController).expectOne('https://studio.almonium.com/api/v1/public/languages/grammar/en/');
    return {fixture, request, view: fixture.nativeElement as HTMLElement};
  }

  it('marks the cited form without changing the example or the Discover query', () => {
    const {fixture, request, view} = render();
    request.flush({'past-simple': {title: 'Past simple', rule: 'Finished actions', examples: [
      {text: 'I read yesterday.', focus: 'read', why: 'Yesterday tells you when.'},
    ]}});
    fixture.detectChanges();
    expect(view.querySelector('mark')?.textContent).toBe('read');
    expect(view.querySelector('.sample')?.textContent).toBe('I read yesterday.');
    expect(view.querySelector('.example a')?.getAttribute('href')).toBe('/discover/en?text=I%20read%20yesterday.');
  });

  it('offers a path back to coverage for an unknown topic', () => {
    const {fixture, request, view} = render();
    request.flush({});
    fixture.detectChanges();
    expect(view.querySelector('[role=status]')?.textContent).toContain('unavailable');
  });
});
