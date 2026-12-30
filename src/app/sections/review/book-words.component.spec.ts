import {TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {BookWordsComponent} from './book-words.component';
import {ReviewService} from './review.service';

describe('BookWordsComponent in the reader', () => {
  it('uses the saved piece, resets practice on navigation and refreshes after saving', () => {
    const word = {itemId: 'first', entry: 'crow', meaning: 'corbeau', context: 'A crow.', chapter: 1, sequence: 0};
    const bookWords = jasmine.createSpy().and.returnValues(
      of([word, {...word, itemId: 'second', entry: 'raven', sequence: 1}]), of([]));
    TestBed.configureTestingModule({providers: [{provide: ReviewService, useValue: {bookWords}}]});
    const fixture = TestBed.createComponent(BookWordsComponent);
    const host = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('language', 'EN');
    fixture.componentRef.setInput('bookId', 'edition');
    fixture.componentRef.setInput('sequence', 0);
    fixture.detectChanges();
    expect(bookWords).toHaveBeenCalledOnceWith('EN', 'edition');
    expect(host.textContent).toContain('crow');
    expect(host.textContent).not.toContain('raven');
    host.querySelector('button')!.click();
    fixture.detectChanges();
    expect(host.textContent).toContain('Show meaning');
    fixture.componentRef.setInput('sequence', 1);
    fixture.detectChanges();
    expect(host.textContent).toContain('raven');
    expect(host.textContent).not.toContain('Show meaning');
    fixture.componentRef.setInput('revision', 1);
    fixture.detectChanges();
    expect(bookWords).toHaveBeenCalledTimes(2);
    expect(host.textContent?.trim()).toBe('');
  });
});
