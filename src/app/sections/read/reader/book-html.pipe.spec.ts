import {SecurityContext} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {DomSanitizer} from '@angular/platform-browser';

import {BookHtmlPipe} from './book-html.pipe';

describe('BookHtmlPipe', () => {
  it('keeps chapter anchors after sanitizing reader HTML', () => {
    TestBed.configureTestingModule({});
    const pipe = TestBed.runInInjectionContext(() => new BookHtmlPipe());
    const sanitizer = TestBed.inject(DomSanitizer);
    const html = sanitizer.sanitize(
      SecurityContext.HTML,
      pipe.transform('<section class="chapter"><h2 class="chapter-title" id="chapter-0">Chapter 1</h2></section><script>bad()</script>'),
    );
    const document = new DOMParser().parseFromString(html ?? '', 'text/html');

    expect(document.querySelector('section.chapter > h2#chapter-0')?.textContent).toBe('Chapter 1');
    expect(document.querySelector('script')).toBeNull();
  });
  it('keeps reviewed gloss data while removing event handlers', () => {
    TestBed.configureTestingModule({});
    const pipe = TestBed.runInInjectionContext(() => new BookHtmlPipe());
    const sanitizer = TestBed.inject(DomSanitizer);
    const html = sanitizer.sanitize(SecurityContext.HTML, pipe.transform('<span class="almonium-gloss" data-gloss-note="A nest" onclick="bad()">eyry</span>')) ?? '';
    const element = new DOMParser().parseFromString(html, 'text/html').querySelector('span')!;
    expect(element.getAttribute('data-gloss-note')).toBe('A nest');
    expect(element.hasAttribute('onclick')).toBeFalse();
  });
  it('keeps character card text attributes through the reader sanitizer', () => {
    TestBed.configureTestingModule({});
    const pipe = TestBed.runInInjectionContext(() => new BookHtmlPipe());
    const html = TestBed.inject(DomSanitizer).sanitize(SecurityContext.HTML, pipe.transform(
      '<span class="almonium-character" data-character-name="Victor" data-character-reminder="A &lt;friend&gt;" onclick="bad()">Victor</span>',
    )) ?? '';
    const mark = new DOMParser().parseFromString(html, 'text/html').querySelector('span')!;
    expect(mark.dataset['characterName']).toBe('Victor');
    expect(mark.dataset['characterReminder']).toBe('A <friend>');
    expect(mark.hasAttribute('onclick')).toBeFalse();
  });
});
