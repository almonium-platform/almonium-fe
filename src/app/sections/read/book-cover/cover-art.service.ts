import {Injectable, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {catchError, map} from 'rxjs/operators';
import {of} from 'rxjs';
import {AppConstants} from '../../../app.constants';
import {expectArray, expectNumber, expectRecord, expectString} from '../../../shared/runtime-validation';

/** A work that has cover art, and where its subject sits in the image, in percent from the left and the top. */
export interface CoverArt {
  workSlug: string;
  focusX: number;
  focusY: number;
}

export function parseCoverArt(value: unknown): CoverArt[] {
  return expectArray(value, 'covers').map((item, index) => {
    const cover = expectRecord(item, `covers[${index}]`);
    return {
      workSlug: expectString(cover['workSlug'], `covers[${index}].workSlug`),
      focusX: expectNumber(cover['focusX'], `covers[${index}].focusX`),
      focusY: expectNumber(cover['focusY'], `covers[${index}].focusY`),
    };
  });
}

/**
 * Which works have cover art. Asked once per visit and shared by every cover on the page; a work that is not in
 * the answer, or an answer that never came, leaves the typographic cover in place.
 */
@Injectable({providedIn: 'root'})
export class CoverArtService {
  private readonly http = inject(HttpClient);
  private requested = false;

  private readonly byWork = signal<ReadonlyMap<string, CoverArt>>(new Map());

  /** The art for a work, if it has any. Reading it from a template keeps the cover in step with the answer. */
  for(workSlug: string): CoverArt | null {
    this.load();
    return this.byWork().get(workSlug) ?? null;
  }

  imageUrl(workSlug: string): string {
    return `${AppConstants.PUBLIC_URL}/covers/${encodeURIComponent(workSlug)}/image`;
  }

  /** Ask now, beside the shelf, and not when the first cover is drawn after it. */
  warm(): void {
    this.load();
  }

  private load(): void {
    if (this.requested) return;
    this.requested = true;
    this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/covers`).pipe(
      map(parseCoverArt),
      catchError(() => of([] as CoverArt[])),
    ).subscribe(covers => this.byWork.set(new Map(covers.map(cover => [cover.workSlug, cover]))));
  }
}
