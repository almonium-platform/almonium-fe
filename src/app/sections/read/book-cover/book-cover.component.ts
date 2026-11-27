import {ChangeDetectorRef, Component, Input, OnChanges, inject, ChangeDetectionStrategy} from '@angular/core';
import {BookHue, bookColor, bookInk, dominantBookHue, hashedBookHue} from '../book-hue';
import {CoverArt, CoverArtService} from './cover-art.service';

@Component({
  selector: 'app-book-cover',
  templateUrl: './book-cover.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './book-cover.component.less',
})
export class BookCoverComponent implements OnChanges {
  @Input({required: true}) title = '';
  @Input({required: true}) author = '';
  @Input({required: true}) workSlug = '';
  @Input() coverUrl: string | null = null;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly coverArt = inject(CoverArtService);

  /** The work's period illustration, when one was found for it: printed in the book's one ink on paper. */
  protected get art(): CoverArt | null {
    return this.workSlug ? this.coverArt.for(this.workSlug) : null;
  }

  protected get artImage(): string {
    return `url("${this.coverArt.imageUrl(this.workSlug)}")`;
  }

  /** The ink is the book's own hue, darkened until an engraving reads in it. */
  protected get ink(): string {
    return bookInk(hashedBookHue(this.workSlug));
  }

  protected get coverLabel(): string {
    return $localize`${this.title}:title: by ${this.author}:author: cover`;
  }

  protected imageFailed = false;
  /** One of the eight shelf hues: sampled from the cover art when it can be read, hashed from the work otherwise. */
  protected hue: BookHue = hashedBookHue('');

  protected get color(): string {
    return bookColor(this.hue);
  }

  ngOnChanges(): void {
    this.imageFailed = false;
    this.hue = hashedBookHue(this.workSlug);
    const url = this.coverUrl;
    if (!url) return;
    void dominantBookHue(url).then(sampled => {
      if (sampled === null || url !== this.coverUrl) return;
      this.hue = sampled;
      this.cdr.markForCheck();
    });
  }

  protected onImageError(): void {
    this.imageFailed = true;
  }
}
