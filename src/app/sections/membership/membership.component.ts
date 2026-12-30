import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {LoadingIndicatorComponent} from '../../shared/loading-indicator/loading-indicator.component';
import {Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {HttpClient} from '@angular/common/http';
import {ActivatedRoute} from '@angular/router';
import {TuiNotificationService} from '@taiga-ui/core/components';
import {BehaviorSubject, catchError, finalize, forkJoin, map, of, take} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {
  BillingPeriod,
  paidTierFeatures,
  parseFoundingMemberStatus,
  PlanOffer,
} from '../../models/plan-offer';
import {
  PlanLimitKeys,
  PlanType,
  ScheduledCadenceChange,
  Subscription,
  UserInfo,
} from '../../models/userinfo.model';
import {CadenceChangeKind, CadenceChangePreview} from '../../models/cadence-change.model';
import {CadenceChangeModalComponent} from '../../shared/modals/cadence-change/cadence-change-modal.component';
import {ConfirmModalComponent} from '../../shared/modals/confirm-modal/confirm-modal.component';
import {PremiumStarComponent} from '../../shared/premium-star/premium-star.component';
import {CardService} from '../../services/card.service';
import {PlanService} from '../../services/plan.service';
import {UserInfoService} from '../../services/user-info.service';
import {ReadService} from '../read/read.service';
import {BookImportQuota} from '../read/book-import.model';
import {getErrorMessage} from '../../shared/http-error';
import {expectBoolean, expectRecord} from '../../shared/runtime-validation';
import {UrlService} from '../../services/url.service';

@Component({
  selector: 'app-membership',
  imports: [EmblemComponent, LoadingIndicatorComponent, CadenceChangeModalComponent, ConfirmModalComponent, PremiumStarComponent],
  templateUrl: './membership.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './membership.component.less',
})
export class MembershipComponent implements OnInit {
  private readonly userInfoService = inject(UserInfoService);
  private readonly planService = inject(PlanService);
  private readonly cardService = inject(CardService);
  private readonly readService = inject(ReadService);
  private readonly http = inject(HttpClient);
  private readonly alerts = inject(TuiNotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly urlService = inject(UrlService);
  private readonly destroyRef = inject(DestroyRef);

  protected userInfo: UserInfo | null = null;
  protected savedWords: number | null = null;
  protected importQuota: BookImportQuota | null = null;
  protected billingPeriod: BillingPeriod = 'yearly';
  // The same offer the paywall and the landing page price, rather than a third reading of the
  // same two endpoints.
  private offer: PlanOffer | null = null;
  protected priceLoading = true;
  protected readonly actionLoading$ = new BehaviorSubject(false);

  protected cadencePreview: CadenceChangePreview | null = null;
  protected cadenceModalVisible = false;
  protected cadenceLoading = false;
  protected cadencePending = false;

  protected cancelModalVisible = false;
  protected cancelPending = false;

  protected annualNudgeEligible = false;
  protected annualOfferDismissed = readAnnualOfferDismissed();


  ngOnInit(): void {
    this.userInfoService.userInfo$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(userInfo => {
        if (!userInfo) return;
        this.userInfo = userInfo;
        this.loadUsage(userInfo);
        this.loadAnnualNudge(userInfo);
      });

    forkJoin({
      plans: this.planService.getPlans(),
      foundingStatus: this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/founding-members`).pipe(
        map(parseFoundingMemberStatus),
        catchError(() => of(null)),
      ),
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.priceLoading = false)).subscribe({
      next: ({plans, foundingStatus}) => {
        this.offer = new PlanOffer(plans, foundingStatus);
        // The founder offer preselects monthly, because the barrier matters more there than
        // the fee ratio; without it, annual leads.
        this.billingPeriod = this.founderOfferAvailable ? 'monthly' : 'yearly';
      },
      error: error => this.showError(error, $localize`Could not load membership options`),
    });

    this.route.queryParams.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      if (params['portal'] === 'from') {
        this.userInfoService.fetchUserInfoFromServer().subscribe();
        this.urlService.clearUrl();
      } else if (params['portal'] === 'to') {
        this.openCustomerPortal();
      }
    });
  }

  protected get premium(): boolean {
    return this.userInfo?.premium ?? false;
  }

  protected get subscription(): Subscription | null {
    return this.userInfo?.subscription ?? null;
  }

  /** No price, renewal date or billing portal exists for a membership that was granted, not bought. */
  protected get billingManaged(): boolean {
    return this.subscription?.describesMembership() ?? false;
  }

  protected get membershipTitle(): string {
    if (!this.billingManaged) return $localize`Premium member`;
    if (this.subscription?.type === PlanType.LIFETIME) return $localize`Lifetime member`;
    if (this.subscription?.autoRenewal === false) return $localize`Premium until ${this.formatDate(this.subscription.endDate)}:date:`;
    return $localize`Premium member`;
  }

  /**
   * `subscription.name` is the plan's database key ("PREMIUM"), which the backend also looks plans
   * up by, so the row prints a label rather than letting the identifier through in caps.
   */
  protected get planLabel(): string {
    const name = this.subscription?.name;
    if (!name) return '—';
    if (!this.billingManaged) return $localize`Premium, granted`;
    return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  }

  protected get renewalLabel(): string {
    if (!this.billingManaged) return $localize`Granted access`;
    if (this.subscription?.type === PlanType.LIFETIME) return $localize`No renewal needed`;
    if (!this.subscription?.endDate) return $localize`Active membership`;
    return this.subscription.autoRenewal
      ? $localize`Renews ${this.accessEndsOn}:date:`
      : $localize`Access ends ${this.accessEndsOn}:date:`;
  }

  /** The day paid access stops, on its own for the note under a cancelled membership. */
  protected get accessEndsOn(): string {
    return this.formatDate(this.subscription?.endDate ?? null);
  }

  /** "unlimited" is printed, not flattened to a fallback digit. */
  protected get activeLanguageLimitLabel(): string {
    return this.activeLanguageLimit < 0 ? $localize`unlimited` : String(this.activeLanguageLimit);
  }

  protected get importLimitLabel(): string {
    const limit = this.importQuota?.limit ?? -1;
    return limit < 0 ? $localize`unlimited` : String(limit);
  }

  protected get memberSinceLabel(): string | null {
    return this.subscription?.startDate?.toLocaleDateString('en-GB', {month: 'long', year: 'numeric'}) ?? null;
  }

  protected get activeLanguagesUsed(): number {
    return this.userInfo?.activeTargetLangs.length ?? 0;
  }

  protected get fluentLanguagesUsed(): number {
    return this.userInfo?.fluentLangs.length ?? 0;
  }

  // The storage ceiling is the same on every plan, so quoting it here would print the same number to a member and
  // a free account. What the plan actually moves is how many may be active. Absent means unlimited, which the row
  // prints rather than flattening to a fallback digit.
  protected get activeLanguageLimit(): number {
    const limit = this.subscription?.getLimit(PlanLimitKeys.MAX_ACTIVE_LANGS, -1);
    return limit === undefined || !Number.isFinite(limit) ? -1 : limit;
  }

  protected get fluentLanguageLimit(): number {
    return this.displayLimit(this.subscription?.getLimit(PlanLimitKeys.MAX_FLUENT_LANGS, 1), 1);
  }

  protected get premiumFeatures(): string[] {
    return paidTierFeatures(this.offer);
  }

  protected get selectedPlanId(): string {
    return this.offer?.planId(this.billingPeriod) ?? '';
  }

  protected get offerPrice(): number | null {
    return this.offer?.priceFor(this.billingPeriod) ?? null;
  }

  protected get struckPrice(): number | null {
    return this.offer?.struckPriceFor(this.billingPeriod) ?? null;
  }

  protected get cadenceNotes(): string[] {
    return this.offer?.cadenceNotes(this.billingPeriod) ?? [];
  }

  protected get founderOfferAvailable(): boolean {
    return !!this.offer?.founderOfferAvailable;
  }

  protected get founderLimitNote(): string {
    return this.offer?.founderLimitNote ?? '';
  }

  protected usagePercent(used: number | null, limit: number): number {
    if (used === null || limit <= 0) return 0;
    return Math.min(100, Math.max(0, (used / limit) * 100));
  }

  protected choosePeriod(period: BillingPeriod): void {
    this.billingPeriod = period;
  }

  protected becomeMember(): void {
    const planId = this.selectedPlanId;
    if (!planId || this.actionLoading$.value) return;

    this.actionLoading$.next(true);
    this.planService.subscribeToPlan(planId, this.founderOfferAvailable).pipe(
      finalize(() => this.actionLoading$.next(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => window.location.href = response.sessionUrl,
      error: error => this.showError(error, $localize`Could not start checkout`),
    });
  }

  protected openCustomerPortal(): void {
    if (this.actionLoading$.value) return;

    this.actionLoading$.next(true);
    this.planService.accessCustomerPortal().pipe(
      finalize(() => this.actionLoading$.next(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => window.location.href = response.sessionUrl,
      error: error => this.showError(error, $localize`Could not open subscription management`),
    });
  }

  // ---- Billing cadence -------------------------------------------------------------------

  protected get scheduledChange(): ScheduledCadenceChange | null {
    return this.subscription?.scheduledChange ?? null;
  }

  protected get oppositeCadence(): PlanType | null {
    if (!this.subscription || this.subscription.type === PlanType.LIFETIME) return null;
    return this.subscription.type === PlanType.MONTHLY ? PlanType.YEARLY : PlanType.MONTHLY;
  }

  protected get cadenceSwitchLabel(): string {
    return this.oppositeCadence === PlanType.YEARLY ? $localize`Switch to annual billing` : $localize`Switch to monthly billing`;
  }

  protected scheduledChangeLabel(change: ScheduledCadenceChange): string {
    const date = this.formatDate(change.effectiveAt);
    return change.type === PlanType.YEARLY ? $localize`Annual from ${date}:date:` : $localize`Monthly from ${date}:date:`;
  }

  protected openCadenceChange(): void {
    const target = this.oppositeCadence;
    if (!target || this.cadenceLoading) return;

    this.cadenceLoading = true;
    this.planService.previewCadenceChange(target).pipe(
      finalize(() => this.cadenceLoading = false),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: preview => {
        this.cadencePreview = preview;
        this.cadenceModalVisible = true;
      },
      error: error => this.showError(error, $localize`Could not work out what that change would cost`),
    });
  }

  protected confirmCadenceChange(option: CadenceChangeKind): void {
    const target = this.cadencePreview?.targetType;
    if (!target || this.cadencePending) return;

    this.cadencePending = true;
    this.planService.changeCadence(target, option).pipe(
      finalize(() => this.cadencePending = false),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.cadenceModalVisible = false;
        this.dismissAnnualOffer();
        this.userInfoService.fetchUserInfoFromServer().subscribe();
        this.alerts.open($localize`Your billing has been updated.`, {appearance: 'positive'}).subscribe();
      },
      error: error => this.showError(error, $localize`Could not change your billing`),
    });
  }

  protected closeCadenceModal(): void {
    this.cadenceModalVisible = false;
  }

  /** A pending change must be reversible in one action. One without an undo generates support mail. */
  protected undoScheduledChange(): void {
    if (this.cadenceLoading) return;

    this.cadenceLoading = true;
    this.planService.undoCadenceChange().pipe(
      finalize(() => this.cadenceLoading = false),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => this.userInfoService.fetchUserInfoFromServer().subscribe(),
      error: error => this.showError(error, $localize`Could not cancel the scheduled change`),
    });
  }

  // ---- The annual offer, after eight sessions --------------------------------------------

  protected get annualOfferVisible(): boolean {
    return this.annualNudgeEligible && !this.annualOfferDismissed && !this.scheduledChange;
  }

  /** The member's own tier, priced as arithmetic: a founder keeps the founder rate whatever the offer's state today. */
  protected get annualPromptLine(): string | null {
    return this.offer?.annualPromptLine(this.subscription?.founder ?? false) ?? null;
  }

  protected acceptAnnualOffer(): void {
    this.dismissAnnualOffer();
    this.openCadenceChange();
  }

  /** Shown once. Opening the switch yourself counts as having seen it. */
  protected dismissAnnualOffer(): void {
    this.annualOfferDismissed = true;
    try {
      localStorage.setItem(ANNUAL_OFFER_SEEN_KEY, 'true');
    } catch {
      // A browser that refuses storage shows the offer again next visit. Not a reason to fail the click.
    }
  }

  // ---- Cancellation ----------------------------------------------------------------------

  protected get cancellationMessage(): string {
    return $localize`You keep everything until ${this.accessEndsOn}:date:. After that your saved words and reviews stay, and one language stays active.`;
  }

  protected get cancellationNote(): string {
    return this.subscription?.founder
      ? $localize`Founding-member pricing ends with your subscription and can't be restored later.`
      : '';
  }

  protected openCancellation(): void {
    this.cancelModalVisible = true;
  }

  protected closeCancellation(): void {
    this.cancelModalVisible = false;
  }

  protected confirmCancellation(): void {
    if (this.cancelPending) return;

    this.cancelPending = true;
    this.planService.cancelSubscription().pipe(
      finalize(() => this.cancelPending = false),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.cancelModalVisible = false;
        this.userInfoService.fetchUserInfoFromServer().subscribe();
      },
      error: error => this.showError(error, $localize`Could not cancel your subscription`),
    });
  }

  private loadUsage(userInfo: UserInfo): void {
    const languages = [...new Set(userInfo.targetLangs)];
    const cardRequests = languages.map(language => this.cardService.getCardsInLanguage(language).pipe(
      catchError(() => of([])),
    ));

    (cardRequests.length ? forkJoin(cardRequests) : of([])).pipe(
      map(stacks => stacks.reduce((total, cards) => total + cards.length, 0)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(total => this.savedWords = total);

    if (userInfo.premium) {
      this.readService.getBookImportQuota().pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe(quota => this.importQuota = quota);
    }
  }

  /** One request, and only for a paying member: nobody else can be offered a cheaper cadence. */
  private loadAnnualNudge(userInfo: UserInfo): void {
    if (!userInfo.premium || this.annualOfferDismissed) return;

    this.http.get<unknown>(`${AppConstants.SUBSCRIPTION_URL}/annual-nudge`, {withCredentials: true}).pipe(
      map(value => expectBoolean(expectRecord(value, 'annual nudge')['eligible'], 'annual nudge.eligible')),
      catchError(() => of(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(eligible => this.annualNudgeEligible = eligible);
  }

  private displayLimit(limit: number | undefined, fallback: number): number {
    return limit === undefined || !Number.isFinite(limit) || limit < 0 ? fallback : limit;
  }

  private formatDate(date: Date | null): string {
    if (!date) return $localize`your billing date`;
    return date.toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'});
  }

  private showError(error: unknown, fallback: string): void {
    this.alerts.open(getErrorMessage(error, fallback), {appearance: 'negative'}).subscribe();
  }
}

const ANNUAL_OFFER_SEEN_KEY = 'almonium.annualOfferSeen';

function readAnnualOfferDismissed(): boolean {
  try {
    return localStorage.getItem(ANNUAL_OFFER_SEEN_KEY) === 'true';
  } catch {
    return false;
  }
}
