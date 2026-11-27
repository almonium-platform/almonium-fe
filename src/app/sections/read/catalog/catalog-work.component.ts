import {Component, OnDestroy, OnInit, ViewChild, inject} from '@angular/core';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {take} from 'rxjs/operators';
import {UserInfoService} from '../../../services/user-info.service';
import {PopupTemplateStateService} from '../../../shared/modals/popup-template/popup-template-state.service';
import {PaywallComponent} from '../../../shared/paywall/paywall.component';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {languageName} from '../../discover/entry-shape';
import {CatalogHit} from './catalog.model';
import {CatalogService} from './catalog.service';
import {readerFreeNote} from './public-domain-day';

/**
 * The page a copyrighted work opens (W15). It has the book page's header so it reads as a book page, and every
 * slot that would imply we hold the text is empty or gone: a blank outline cover, no level, no chapters, no
 * description. The refusal sits where Start reading would. A work that can be opened, wanted or counted down to
 * is not this page's business and goes back to the search that shows it.
 */
@Component({
  selector: 'app-catalog-work',
  imports: [RouterLink, PaywallComponent],
  templateUrl: './catalog-work.component.html',
  styleUrl: './catalog-work.component.less',
})
export class CatalogWorkComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly catalog = inject(CatalogService);
  private readonly userInfo = inject(UserInfoService);
  private readonly popups = inject(PopupTemplateStateService);
  private readonly seo = inject(PageSeoService);

  @ViewChild(PaywallComponent) private paywall?: PaywallComponent;

  protected work: CatalogHit | null = null;
  protected missing = false;
  private authenticated = false;
  private premium = false;

  ngOnInit(): void {
    this.userInfo.loadUserInfo().pipe(take(1)).subscribe(user => {
      this.authenticated = user !== null;
      this.premium = user?.premium ?? false;
    });
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    this.catalog.work(id).subscribe({
      next: work => this.show(work),
      error: () => this.missing = true,
    });
  }

  ngOnDestroy(): void {
    this.seo.clear();
  }

  /** "Stephenie Meyer · 2005 · English": who, when, and the language it was written in. */
  protected get meta(): string {
    const work = this.work;
    if (!work) return '';
    const language = work.originalLanguage ? languageName(work.originalLanguage, $localize.locale ?? 'en') : null;
    return [work.author, work.year === null ? null : String(work.year), language].filter(Boolean).join(' · ');
  }

  /** Three fixed claims: it is under copyright, only a licence would change that, we do not expect one. */
  protected get refusal(): string {
    const work = this.work;
    if (!work) return '';
    const until = work.readerFreeFrom ?? work.freeFrom;
    const term = until !== null && until > new Date().getFullYear()
      ? $localize`${work.title}:title: is under copyright until 1 January ${until}:year:.`
      : $localize`${work.title}:title: is under copyright and will be for decades.`;
    return $localize`${term}:term: We could only publish it with a licence from its publisher, and we don’t expect to get one.`;
  }

  /** The way to read it anyway: a guest signs up, a free reader meets Premium, a member goes to the import page. */
  protected importCopy(): void {
    if (!this.authenticated) {
      void this.router.navigate(['/auth'], {fragment: 'sign-up'});
      return;
    }
    if (!this.premium) {
      if (this.paywall) this.popups.open(this.paywall.content, 'paywall');
      return;
    }
    void this.router.navigate(['/my-books/import']);
  }

  private show(work: CatalogHit): void {
    // On the shelf, wantable, or free within the countdown's reach (W6): the search under the shelf is that page.
    const countingDown = readerFreeNote(work.readerFreeFrom, new Date())?.kind === 'live';
    if (work.state !== 'UNDER_COPYRIGHT' || countingDown) {
      void this.router.navigate(['/read'], {queryParams: {q: work.title}, replaceUrl: true});
      return;
    }
    this.work = work;
    const byline = work.author ? $localize`${work.title}:title: by ${work.author}:author:` : work.title;
    this.seo.describe({
      title: $localize`${byline}:book: | Almonium`,
      description: $localize`${work.title}:title: is under copyright, so Almonium can’t offer it. If you own a copy, you can import it and read it privately.`,
      path: `/works/${work.id}`,
    });
  }
}
