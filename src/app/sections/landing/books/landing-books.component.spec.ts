import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {of} from 'rxjs';
import {ReadService} from '../../read/read.service';
import {LandingBooksComponent} from './landing-books.component';

describe('LandingBooksComponent', () => {
  it('orders available works with art first and links to their live original editions', () => {
    const edition = (workSlug: string, language: string, editionType = 'original') => ({
      workSlug, language, editionType, editionSlug: `${workSlug}-${editionType}`, title: workSlug, author: 'Author',
    });
    const books = [
      edition('another-work', 'EN'),
      edition('cuentos-de-la-selva', 'ES'),
      edition('der-prozess', 'DE', 'adaptation'),
      edition('der-prozess', 'DE'),
      edition('alices-adventures-in-wonderland', 'EN'),
      edition('quiet-work', 'RU'),
    ];
    TestBed.configureTestingModule({
      imports: [LandingBooksComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        {provide: ReadService, useValue: {getBooks: () => of(books)}},
      ],
    });
    const fixture = TestBed.createComponent(LandingBooksComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(request => request.url.endsWith('/public/covers')).flush(
      ['der-prozess', 'cuentos-de-la-selva', 'another-work', 'quiet-work'].map(workSlug =>
        ({workSlug, imageVersion: 'v1', focusX: 40, focusY: 50})),
    );
    fixture.detectChanges();
    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a.cover'));
    const pass = ['der-prozess', 'cuentos-de-la-selva', 'another-work', 'alices-adventures-in-wonderland'];
    expect(links.map(link => link.pathname)).toEqual([...pass, ...pass].map(slug => `/books/${slug}-original`));
    expect(links[0].querySelector<HTMLElement>('.art-cover__image')?.style.backgroundImage)
      .toContain('/covers/der-prozess/image?v=v1');
    http.verify();
  });
});
