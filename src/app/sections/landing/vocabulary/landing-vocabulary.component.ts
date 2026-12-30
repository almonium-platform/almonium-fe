import {afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {KNOWN_PERCENT, roundWords} from '../../read/vocabulary-profile';

// Like the excerpts below, a snapshot of Frankenstein. English languageVariants[].vocabulary.wordsFor95
// from /v1/public/books/shelley-frankenstein-en-orig, 30 Dec 2026. Keep the catalogue off the first screen.
const original = 'shelley-frankenstein-en-orig';
const originalWords = roundWords(11685);

@Component({
  selector: 'app-landing-vocabulary',
  imports: [RouterLink],
  templateUrl: './landing-vocabulary.component.html',
  styleUrl: './landing-vocabulary.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingVocabularyComponent {
  protected readonly knownPercent = KNOWN_PERCENT;
  protected readonly editions = [
    {level: 'B1', label: $localize`Adapted`, slug: original + '-b1', words: roundWords(3711)},
    {level: 'B2', label: $localize`Adapted`, slug: original + '-b2', words: roundWords(6922)},
    {level: 'C1', label: $localize`Original`, slug: original, words: originalWords},
  ].map(row => ({...row, width: row.words / originalWords * 100, count: row.words.toLocaleString()}));

  protected readonly revealed = signal(false);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof IntersectionObserver === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          this.revealed.set(true);
          observer.disconnect();
        }
      });
      observer.observe(host.nativeElement);
      destroy.onDestroy(() => observer.disconnect());
    });
  }
}
