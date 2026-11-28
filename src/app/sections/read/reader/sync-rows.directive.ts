import {Directive, ElementRef, inject, OnDestroy} from '@angular/core';
import {layOutSyncRows} from './sync-rows';

/**
 * Keeps the sync rows (L9) right for the text on screen: they are laid out when a page is rendered
 * and again when the column or the type changes size, or a typeface arrives late. All of it happens
 * before the next paint.
 */
@Directive({
  selector: '[appSyncRows]',
  standalone: true,
})
export class SyncRowsDirective implements OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly onFontsLoaded = (): void => layOutSyncRows(this.host, true);
  private readonly resizes = new ResizeObserver(() => layOutSyncRows(this.host));
  // Only the host's own children: a new page replaces them, and laying out rows never touches them.
  private readonly pages = new MutationObserver(() => layOutSyncRows(this.host));

  constructor() {
    this.resizes.observe(this.host);
    this.pages.observe(this.host, {childList: true});
    document.fonts.addEventListener('loadingdone', this.onFontsLoaded);
  }

  ngOnDestroy(): void {
    this.resizes.disconnect();
    this.pages.disconnect();
    document.fonts.removeEventListener('loadingdone', this.onFontsLoaded);
  }
}
