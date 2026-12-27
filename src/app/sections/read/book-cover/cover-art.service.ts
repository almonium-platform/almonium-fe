import {Injectable, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {EMPTY, catchError, finalize, map} from 'rxjs';
import {AppConstants} from '../../../app.constants';
import {expectArray, expectNumber, expectRecord, expectString} from '../../../shared/runtime-validation';

/** A work’s illustration and the CSS position of its square crop. */
export interface CoverArt {
  workSlug: string;
  imageVersion: string;
  focusX: number;
  focusY: number;
}

export function parseCoverArt(value: unknown): CoverArt[] {
  return expectArray(value, 'covers').map((item, index) => {
    const cover = expectRecord(item, `covers[${index}]`);
    return {
      workSlug: expectString(cover['workSlug'], `covers[${index}].workSlug`),
      imageVersion: expectString(cover['imageVersion'], `covers[${index}].imageVersion`),
      focusX: expectNumber(cover['focusX'], `covers[${index}].focusX`),
      focusY: expectNumber(cover['focusY'], `covers[${index}].focusY`),
    };
  });
}

export function coverImageUrl({workSlug, imageVersion}: {workSlug: string; imageVersion: string | null}): string {
  const url = `${AppConstants.PUBLIC_COVERS_URL}/${encodeURIComponent(workSlug)}/image`;
  return imageVersion ? `${url}?v=${encodeURIComponent(imageVersion)}` : url;
}

/** Each shelf visit revalidates one shared index. Keep the previous art visible while it loads. */
@Injectable({providedIn: 'root'})
export class CoverArtService {
  private readonly http = inject(HttpClient);
  private readonly byWork = signal<ReadonlyMap<string, CoverArt>>(new Map());
  private requested = false;
  private loading = false;

  for(workSlug: string): CoverArt | null {
    if (!this.requested) this.warm();
    return this.byWork().get(workSlug) ?? null;
  }

  warm(): void {
    if (this.loading) return;
    this.requested = true;
    this.loading = true;
    this.http.get<unknown>(AppConstants.PUBLIC_COVERS_URL, {credentials: 'omit'}).pipe(
      map(parseCoverArt),
      catchError(() => EMPTY),
      finalize(() => this.loading = false),
    ).subscribe(covers => this.byWork.set(new Map(covers.map(cover => [cover.workSlug, cover]))));
  }
}
