import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';

import {environment} from '../../../../environments/environment';
import {environment as staging} from '../../../../environments/environment.staging';
import {AppConstants} from '../../../app.constants';
import {CoverArtService} from './cover-art.service';
import {BookCoverComponent} from './book-cover.component';

describe('BookCoverComponent', () => {
  let fixture: ComponentFixture<BookCoverComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({imports: [BookCoverComponent], providers: [provideHttpClient(), provideHttpClientTesting()]}).compileComponents();
    fixture = TestBed.createComponent(BookCoverComponent);
    fixture.componentRef.setInput('title', 'Frankenstein');
    fixture.componentRef.setInput('author', 'Mary Shelley');
    fixture.componentRef.setInput('workSlug', 'frankenstein');
  });

  it('reads production artwork locally while sending reader data to localhost', () => {
    expect(AppConstants.MANAGES_LIBRARY).toBeFalse();
    expect(AppConstants.PUBLIC_BOOKS_URL).toBe('http://localhost:9998/v1/public/books');
    fixture.detectChanges();
    const request = TestBed.inject(HttpTestingController).expectOne('https://api.almonium.com/v1/public/covers');
    expect(request.request.credentials).toBe('omit');
    expect(request.request.withCredentials).toBeFalse();
    request.flush([]);
  });

  it('uses production artwork on staging without moving edition requests or sending credentials', () => {
    const original = {...environment};
    try {
      Object.assign(environment, staging);
      expect(AppConstants.MANAGES_LIBRARY).toBeFalse();
      expect(staging.apiUrl).toBe('https://staging.api.almonium.com');
      fixture.detectChanges();
      const url = 'https://api.almonium.com/v1/public/covers';
      const request = TestBed.inject(HttpTestingController).expectOne(url);
      expect(request.request.withCredentials).toBeFalse();
      expect(request.request.credentials).toBe('omit');
      request.flush([{workSlug: 'frankenstein', imageVersion: 'abc', focusX: 45, focusY: 20}]);
      fixture.detectChanges();
      const image = fixture.debugElement.query(By.css('.art-cover__image')).nativeElement as HTMLElement;
      expect(image.style.backgroundImage).toContain(url + '/frankenstein/image?v=abc');
    } finally {
      Object.assign(environment, original);
    }
  });

  it('renders a typographic fallback when there is no cover URL', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(fixture.debugElement.query(By.css('.typographic-cover'))).not.toBeNull();
    expect(element.textContent).toContain('Frankenstein');
    expect(element.textContent).toContain('Mary Shelley');
    expect(element.querySelector('.typographic-cover__initial')?.textContent).toBe('F');
  });

  it('prints the work\'s illustration in one ink once the server says it has one', () => {
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .expectOne(request => request.url.endsWith('/public/covers'))
      .flush([{workSlug: 'frankenstein', imageVersion: 'abc', focusX: 45, focusY: 20}]);
    fixture.detectChanges();

    const image = fixture.debugElement.query(By.css('.art-cover__image')).nativeElement as HTMLElement;
    expect(image.style.backgroundImage).toContain('/public/covers/frankenstein/image?v=abc');
    expect(image.style.backgroundPosition).toBe('45% 20%');
    expect(fixture.debugElement.query(By.css('.typographic-cover'))).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Mary Shelley');
  });

  it('revalidates the shared index on the next shelf visit and keeps the image URL for crop edits', () => {
    const service = TestBed.inject(CoverArtService);
    const http = TestBed.inject(HttpTestingController);
    const publish = (imageVersion: string, focusX: number) => {
      http.expectOne(request => request.url.endsWith('/public/covers'))
        .flush([{workSlug: 'frankenstein', imageVersion, focusX, focusY: 50}]);
      fixture.detectChanges();
    };
    service.warm();
    fixture.detectChanges();
    publish('first', 10);
    const plate = fixture.debugElement.query(By.css('.art-cover__image')).nativeElement as HTMLElement;
    const original = plate.style.backgroundImage;
    service.warm();
    publish('first', 80);
    expect(plate.style.backgroundImage).toBe(original);
    expect(plate.style.backgroundPosition).toBe('80% 50%');
    service.warm();
    publish('second', 80);
    expect(plate.style.backgroundImage).toContain('/image?v=second');
    expect(plate.style.backgroundImage).not.toBe(original);
    http.verify();
  });

  it('falls back when an external cover fails to load', () => {
    fixture.componentRef.setInput('coverUrl', 'https://example.test/missing.jpg');
    fixture.detectChanges();
    fixture.debugElement.query(By.css('img')).triggerEventHandler('error');
    fixture.detectChanges();

    expect(fixture.debugElement.query(By.css('.typographic-cover'))).not.toBeNull();
  });
});
