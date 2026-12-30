import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {LoadingIndicatorComponent} from '../../shared/loading-indicator/loading-indicator.component';
import {ChangeDetectionStrategy, Component, OnInit, inject} from '@angular/core';
import {DatePipe} from '@angular/common';
import {Observable} from 'rxjs';
import {finalize} from 'rxjs/operators';
import {coverImageUrl} from '../../sections/read/book-cover/cover-art.service';
import {getErrorMessage} from '../../shared/http-error';
import {CoverRow, OpsCoversService} from '../ops-covers.service';

/**
 * /ops → Covers: nobody approves a cover before it shows, so this is where one is taken down afterwards. Each row
 * says what was chosen for a work, where it came from, the licence category it was accepted on and the model's
 * reason, or why nothing was chosen. The choosing itself runs on the owner's plan, from the backend's
 * the book processor, after each publication and by its choose_covers command; this page only says how many works wait for it.
 */
@Component({
  selector: 'app-ops-covers',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [EmblemComponent, LoadingIndicatorComponent, DatePipe],
  templateUrl: './ops-covers.component.html',
  styleUrl: './ops-covers.component.less',
})
export class OpsCoversComponent implements OnInit {
  private coversService = inject(OpsCoversService);

  protected rows: CoverRow[] | null = null;
  /** Works the judge has not looked at yet. */
  protected pending: string[] = [];
  protected loading = false;
  protected error = '';
  /** The work a request is out for, so its buttons wait. */
  protected busy: string | null = null;

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading = true;
    this.error = '';
    this.coversService.pending().subscribe({next: pending => this.pending = pending, error: () => this.pending = []});
    this.coversService.covers()
      .pipe(finalize(() => this.loading = false))
      .subscribe({
        next: rows => this.rows = rows,
        error: error => {
          this.rows = null;
          this.error = getErrorMessage(error, 'The covers could not be loaded');
        },
      });
  }

  protected retry(row: CoverRow): void {
    this.act(row, this.coversService.retry(row.workSlug), 'Could not queue the work again');
  }

  protected reject(row: CoverRow): void {
    this.act(row, this.coversService.reject(row.workSlug), 'Could not take the cover down');
  }

  protected readonly imageUrl = coverImageUrl;

  protected statusLabel(row: CoverRow): string {
    if (row.status === 'APPROVED') return 'Showing';
    return row.status === 'REJECTED' ? 'Taken down' : 'No art';
  }

  private act(row: CoverRow, request: Observable<unknown>, failure: string): void {
    this.busy = row.workSlug;
    this.error = '';
    request.pipe(finalize(() => this.busy = null)).subscribe({
      next: () => this.load(),
      error: (error: unknown) => this.error = getErrorMessage(error, failure),
    });
  }
}
