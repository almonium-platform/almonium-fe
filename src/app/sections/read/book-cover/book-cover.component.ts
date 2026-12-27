import {ChangeDetectorRef, Component, Input, OnChanges, inject, ChangeDetectionStrategy} from '@angular/core';
import {BookHue, bookInk, dominantBookHue, hashedBookHue} from '../book-hue';
import {CoverArt, CoverArtService, coverImageUrl} from './cover-art.service';
import {TitleFit, titleFit, titleInitial} from './title-fit';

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

  protected artImage(picture: CoverArt): string {
    return `url("${coverImageUrl(picture)}")`;
  }

  /** The ink is the book's own hue, darkened until an engraving reads in it. */
  protected get ink(): string {
    return bookInk(hashedBookHue(this.workSlug));
  }

  /** Without art the cover takes the hue of the book's own image when that failed to load or has one. */
  protected get fallbackInk(): string {
    return bookInk(this.hue);
  }

  protected get coverLabel(): string {
    return $localize`${this.title}:title: by ${this.author}:author: cover`;
  }

  protected imageFailed = false;
  /** One of the eight shelf hues: sampled from the cover art when it can be read, hashed from the work otherwise. */
  protected hue: BookHue = hashedBookHue('');
  protected initial = '';
  protected fit: TitleFit = 'large';

  ngOnChanges(): void {
    this.imageFailed = false;
    this.hue = hashedBookHue(this.workSlug);
    this.initial = titleInitial(this.title);
    this.setFit();
    // The title face may still be on its way; measure again once it is here.
    void document.fonts.ready.then(() => {
      this.setFit();
      this.cdr.markForCheck();
    });
    const url = this.coverUrl;
    if (!url) return;
    void dominantBookHue(url).then(sampled => {
      if (sampled === null || url !== this.coverUrl) return;
      this.hue = sampled;
      this.cdr.markForCheck();
    });
  }

  private setFit(): void {
    const canvas = document.createElement('canvas').getContext('2d');
    if (!canvas) return;
    this.fit = titleFit(this.title, (text, size) => {
      canvas.font = `600 ${size}px Literata, serif`;
      return canvas.measureText(text).width;
    });
  }

  protected onImageError(): void {
    this.imageFailed = true;
  }
}
