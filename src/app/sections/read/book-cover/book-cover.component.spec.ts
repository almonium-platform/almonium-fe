import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';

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
      .flush([{workSlug: 'frankenstein', focusX: 45, focusY: 20}]);
    fixture.detectChanges();

    const image = fixture.debugElement.query(By.css('.art-cover__image')).nativeElement as HTMLElement;
    expect(image.style.backgroundImage).toContain('/public/covers/frankenstein/image');
    expect(image.style.backgroundPosition).toBe('45% 20%');
    expect(fixture.debugElement.query(By.css('.typographic-cover'))).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Mary Shelley');
  });

  it('falls back when an external cover fails to load', () => {
    fixture.componentRef.setInput('coverUrl', 'https://example.test/missing.jpg');
    fixture.detectChanges();
    fixture.debugElement.query(By.css('img')).triggerEventHandler('error');
    fixture.detectChanges();

    expect(fixture.debugElement.query(By.css('.typographic-cover'))).not.toBeNull();
  });
});
