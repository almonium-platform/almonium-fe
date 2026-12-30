import {EmblemComponent} from '../../../shared/emblem/emblem.component';
import {logger} from "../../../shared/logger";
import {getErrorMessage} from '../../../shared/http-error';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, ViewChild, inject, ChangeDetectionStrategy } from '@angular/core';
import {FormControl, FormsModule} from "@angular/forms";
import {RouterLink} from '@angular/router';
import {SettingsTabsComponent} from "../tabs/settings-tabs.component";
import {
  FluentLanguageSelectorComponent
} from "../../../shared/fluent-language-selector/fluent-language-selector.component";
import {LanguageApiService} from "../../../services/language-api.service";
import {Language} from "../../../models/language.model";
import {UserInfoService} from "../../../services/user-info.service";
import {CEFRLevel, Learner, SENSE_LEADS, SenseLead, UserInfo} from "../../../models/userinfo.model";
import {ProfileSettingsService} from "../profile/profile-settings.service";
import {LanguageNameService} from "../../../services/language-name.service";
import {TuiIcon, TuiNotificationService} from "@taiga-ui/core/components";
import {TuiHintDirective} from "@taiga-ui/core/portals";
import {AsyncPipe} from "@angular/common";
import {TuiSwitch} from "@taiga-ui/kit/components";
import {BehaviorSubject, filter, finalize, of, Subject, switchMap, takeUntil} from "rxjs";
import {ConfirmModalComponent} from "../../../shared/modals/confirm-modal/confirm-modal.component";
import {TargetLanguageDropdownService} from "../../../services/target-language-dropdown.service";
import {LanguageCode} from "../../../models/language.enum";
import {ActiveLanguagePolicy, capped, switchAvailable} from "../../../models/active-language-policy.model";
import {ActivatedRoute} from "@angular/router";
import {UrlService} from "../../../services/url.service";
import {PaywallComponent} from "../../../shared/paywall/paywall.component";
import {RecentAuthGuardService} from "../../../authentication/auth/recent-auth-guard.service";
import {RecentAuthGuardComponent} from "../../../shared/recent-auth-guard/recent-auth-guard.component";
import {SupportedLanguagesService} from "../../../services/supported-langs.service";
import {LanguageSetupComponent} from "../../../onboarding/language-setup/language-setup.component";
import {PopupTemplateStateService} from "../../../shared/modals/popup-template/popup-template-state.service";
import {UtilsService} from "../../../services/utils.service";
import {LANGUAGE_COLOURS} from "../../../shared/language-colours";
import {CEFR_LEVEL_COPY, CEFR_LEVEL_ENTRIES} from "../../../shared/cefr-level-copy";
import {LanguageVariety, LanguageVarietyRow, varietyOf, varietyRow} from "../../../shared/language-varieties";
import {NgClickOutsideDirective} from "ng-click-outside2";

@Component({
  selector: 'app-lang-settings',
  imports: [
    EmblemComponent,
    FormsModule,
    SettingsTabsComponent,
    FluentLanguageSelectorComponent,
    AsyncPipe,
    TuiIcon,
    ConfirmModalComponent,
    PaywallComponent,
    RecentAuthGuardComponent,
    LanguageSetupComponent,
    TuiSwitch,
    TuiHintDirective,
    RouterLink,
    NgClickOutsideDirective,
  ],
  templateUrl: './lang-settings.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './lang-settings.component.less'
})
export class LangSettingsComponent implements OnInit, OnDestroy {
  private languageService = inject(LanguageApiService);
  protected languageNameService = inject(LanguageNameService);
  private userInfoService = inject(UserInfoService);
  private alertService = inject(TuiNotificationService);
  private cdr = inject(ChangeDetectorRef);
  private languageApiService = inject(LanguageApiService);
  private targetLanguageDropdownService = inject(TargetLanguageDropdownService);
  private popupTemplateStateService = inject(PopupTemplateStateService);
  private route = inject(ActivatedRoute);
  private urlService = inject(UrlService);
  private recentAuthGuardService = inject(RecentAuthGuardService);
  private supportedLanguagesService = inject(SupportedLanguagesService);
  private utilsService = inject(UtilsService);
  private profileSettingsService = inject(ProfileSettingsService);

  private readonly destroy$ = new Subject<void>();

  /** What the plan allows: how many languages stay active, and whether this month's switch is still available. */
  protected policy: ActiveLanguagePolicy | null = null;
  @ViewChild(LanguageSetupComponent, {static: false}) languageSetupComponent!: LanguageSetupComponent;
  @ViewChild(PaywallComponent, {static: true}) private paywallComponent!: PaywallComponent;
  /** Non-null while the paywall is a detour out of the add-language sheet, which offers the way back. */
  protected paywallBackLabel: string | null = null;

  protected userInfo: UserInfo | null = null;
  protected readonly senseLeads = SENSE_LEADS;
  protected languages: Language[] = [];

  // fluent languages
  protected selectedFluentLanguages: string[] = [];
  protected currentFluentLanguages: string[] = [];
  protected fluentEditable = false;
  protected fluentEnabled$: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(true);
  private readonly loadingSubject$ = new BehaviorSubject<boolean>(false);
  protected readonly loading$ = this.loadingSubject$.asObservable();

  // target languages
  protected targetLanguageNames: string[] = [];
  protected learners: Learner[] = [];
  protected addTargetLangModalVisible = false;
  protected targetLanguageSelectControl = new FormControl('', {nonNullable: true});
  protected colourPickerLanguage: LanguageCode | null = null;
  /** Which row's level list is open. One at a time: the panel is wider than the control it hangs off. */
  protected levelPickerLearnerId: string | null = null;
  /** Which row's variety list is open; the same rule. */
  protected varietyPickerLearnerId: string | null = null;
  protected readonly cefrLevelEntries = CEFR_LEVEL_ENTRIES;
  protected readonly languageColours = LANGUAGE_COLOURS;
  protected readonly updatingLearnerIds = new Set<string>();
  /** The control the list was opened from: it greys while the save is in flight, so focus has to be handed back. */
  private levelTriggerToRefocus: HTMLElement | null = null;
  private langColors: Record<string, string> = {};

  // TL deletion modal
  protected isConfirmTargetLangDeletionModalVisible = false;
  protected modalTitle = '';
  protected modalMessage = '';
  protected modalConfirmText = '';
  protected modalAction: (() => void) | null = null;

  ngOnInit(): void {
    this.loadPolicy();

    this.popupTemplateStateService.drawerState$
      .pipe(
        takeUntil(this.destroy$),
        filter((state) => state.type === 'add-target-lang' && !state.visible)
      ).subscribe(() => {
      this.addTargetLangModalVisible = false;
      this.cdr.detectChanges();
    });

    this.route.queryParams.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      if (params['target_lang'] === 'success') {
        this.alertService.open($localize`Your target language has been successfully saved`, {appearance: 'positive'}).subscribe();
        this.urlService.clearUrl();
      }

      if (params['intent'] === 'reauth') {
        this.recentAuthGuardService.updateStatusAndShowAlert();
        this.urlService.clearUrl();
      }
    });

    this.supportedLanguagesService.supportedLanguages$.pipe(takeUntil(this.destroy$)).subscribe((languages) => {
      if (languages) {
        this.languages = languages;
        this.populateFromUserInfo();
      }
    });

    this.targetLanguageDropdownService.langColors$
      .pipe(takeUntil(this.destroy$))
      .subscribe((colors) => {
        this.langColors = colors;
        this.syncLanguageColours();
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private populateFromUserInfo() {
    this.userInfoService.userInfo$.pipe(takeUntil(this.destroy$)).subscribe((info: UserInfo | null) => {

      if (info) {
        this.userInfo = info;
        const fluentLanguageNames = this.languageNameService.mapLanguageCodesToNames(this.languages, info.fluentLangs);
        this.selectedFluentLanguages = fluentLanguageNames;
        this.currentFluentLanguages = fluentLanguageNames;
        this.targetLanguageNames = this.languageNameService.mapLanguageCodesToNames(this.languages, info.targetLangs);
        this.targetLanguageSelectControl.setValue(this.targetLanguageNames[0] ?? '');
        this.learners = info.learners;
        this.syncLanguageColours();
        this.updateFluentEnabled();
      }
    });
  }

  protected onCefrLevelChange(learner: Learner, newValue: CEFRLevel): void {
    if (learner.selfReportedLevel === newValue) {
      return;
    }
    this.saveLearnerChange(
      learner,
      {level: newValue},
      new Learner(learner.id, learner.language, newValue, learner.active, learner.variety),
    );
  }

  /** Takes effect at once for the voice; what the learner has kept stays exactly as kept (design V7). */
  protected onVarietyChange(learner: Learner, tag: string): void {
    if (this.varietyOf(learner)?.tag === tag) {
      return;
    }
    this.saveLearnerChange(
      learner,
      {variety: tag},
      new Learner(learner.id, learner.language, learner.selfReportedLevel, learner.active, tag),
    );
  }

  private saveLearnerChange(
    learner: Learner,
    updates: Partial<{level: CEFRLevel; variety: string}>,
    optimisticLearner: Learner,
  ): void {
    if (this.updatingLearnerIds.has(learner.id)) {
      return;
    }

    const previousLearners = this.learners;
    this.learners = this.learners.map((currentLearner) =>
      currentLearner.id === learner.id ? optimisticLearner : currentLearner,
    );
    this.updatingLearnerIds.add(learner.id);

    this.languageApiService.updateLearner(learner.language, updates).pipe(
      finalize(() => {
        this.updatingLearnerIds.delete(learner.id);
        this.returnLevelFocus();
      }),
    ).subscribe({
      next: (savedLearner) => {
        const persistedLearner = savedLearner ?? optimisticLearner;
        this.learners = this.learners.map((currentLearner) =>
          currentLearner.id === learner.id ? persistedLearner : currentLearner,
        );
        this.userInfoService.updateUserInfo({learners: this.learners});
      },
      error: (err) => {
        logger.error('Failed to update the language', err);
        this.alertService.open(
          updates.variety !== undefined
            ? $localize`Failed to update the variety`
            : $localize`Failed to update CEFR level`,
          {appearance: 'negative'},
        ).subscribe();
        this.learners = previousLearners;
      },
    });
  }

  private validateFluentLanguages() {
    return this.selectedFluentLanguages.length <= this.userInfo!.subscription.getMaxFluentLanguages()
      && this.selectedFluentLanguages.length > 0;
  }

  private updateFluentEnabled(): void {
    const isEnabled =
      !this.fluentEditable ||
      (this.validateFluentLanguages() && !this.utilsService.areArraysEqual(this.selectedFluentLanguages, this.currentFluentLanguages, (a, b) => a === b));

    void Promise.resolve().then(() => {
      this.fluentEnabled$.next(isEnabled);
      this.cdr.detectChanges();
    });
  }

  protected onFluentLanguagesSelected(state: { languages: string[]; valid: boolean }): void {
    this.selectedFluentLanguages = state.languages;
    // TODO validity check
    this.updateFluentEnabled();
  }

  protected onFluentEdit(): void {
    if (!this.fluentEditable) {
      this.fluentEditable = true;
      this.updateFluentEnabled();
      return;
    }

    if (!this.fluentEnabled$) {
      logger.error('This should not happen: form is invalid but submit was called');
      return;
    }

    this.loadingSubject$.next(true);

    const fluentLanguageCodes = this.languageNameService.mapLanguageNamesToCodes(this.languages, this.selectedFluentLanguages);
    this.languageService.saveFluentLanguages({
      langCodes: fluentLanguageCodes,
    }).pipe(finalize(() => this.loadingSubject$.next(false)))
      .subscribe({
        next: () => {
          this.alertService.open($localize`Fluent languages saved`, {appearance: 'positive'}).subscribe();
          this.fluentEditable = false;
          this.userInfoService.updateUserInfo({fluentLangs: fluentLanguageCodes});
        },
        error: (error) => {
          this.alertService.open(getErrorMessage(error, $localize`Failed to save fluent languages`), {appearance: 'negative'}).subscribe();
          this.restoreFluent();
        },
      });
  }

  private restoreFluent() {
    this.fluentEditable = false;
    this.selectedFluentLanguages = this.currentFluentLanguages;
  }


  // TARGET
  protected deleteTargetLang(learner: Learner) {
    this.restoreFluent();
    if (this.learners.length === 1) {
      logger.error("This should not happen: trying to delete the last target language");
      return;
    }
    this.targetLanguageSelectControl.setValue(this.getLanguageName(learner.language));
    this.recentAuthGuardService.guardAction(() => {
      this.prepareTargetLangDeletionModal();
    });
  }

  protected getCurrentTargetLanguageName(): string {
    return this.targetLanguageSelectControl.value;
  }

  private prepareTargetLangDeletionModal() {
    this.modalTitle = $localize`Delete ${this.getCurrentTargetLanguageName()}:language: Profile`;
    this.modalMessage = $localize`Are you sure? All your cards, progress, and settings will be lost.`;
    this.modalConfirmText = $localize`Delete`;
    this.modalAction = this.confirmTargetLangDeletion.bind(this);
    this.isConfirmTargetLangDeletionModalVisible = true;
  }

  protected closeTargetLangDeletionConfirmModal() {
    this.isConfirmTargetLangDeletionModalVisible = false;
  }

  protected confirmTargetLangDeletion() {
    const deletedLanguageName = this.targetLanguageSelectControl.value;
    const deletedLanguageCode = this.languageNameService.mapLanguageNameToCode(this.languages, deletedLanguageName);

    if (!deletedLanguageCode) {
      logger.error(`Language code not found for ${deletedLanguageName}`);
      return;
    }

    this.languageApiService.deleteLearner(deletedLanguageCode).subscribe({
      next: () => {
        this.alertService
          .open($localize`Your ${deletedLanguageName}:language: profile has been deleted`, {appearance: 'positive'})
          .subscribe();

        // Remove from UI list
        this.targetLanguageNames = this.targetLanguageNames.filter(lang => lang !== deletedLanguageName);

        // Reset selection to the first available language
        this.targetLanguageSelectControl.setValue(this.targetLanguageNames[0] ?? '');

        // Remove from service and update user info
        this.targetLanguageDropdownService.removeTargetLanguage(deletedLanguageCode);
        this.userInfoService.updateUserInfo({
          learners: this.userInfo?.learners.filter(learner => learner.language !== deletedLanguageCode)
        });
      },
      error: (error) => {
        this.alertService
          .open(getErrorMessage(error, $localize`Failed to delete your target language`), {appearance: 'negative'})
          .subscribe();
      },
    });
  }

  protected openPaywall() {
    this.paywallBackLabel = null;
    this.popupTemplateStateService.open(this.paywallComponent.content, 'paywall');
  }

  // The upsell is a detour, not a destination: the reader still means to add a language, so the
  // plans replace the sheet's content in place rather than routing the page underneath it.
  protected openPaywallFromLangSetup() {
    this.paywallBackLabel = $localize`Back to languages`;
    this.popupTemplateStateService.open(this.paywallComponent.content, 'paywall');
  }

  protected returnToLangSetupPopup() {
    this.paywallBackLabel = null;
    // The sheet's component stays mounted while the paywall shows, so its form keeps what was typed.
    this.popupTemplateStateService.open(this.languageSetupComponent.content, 'add-target-lang', false, true);
  }

  protected openLangSetupPopup() {
    this.addTargetLangModalVisible = true;
    setTimeout(() => {
      // Taiga renders the language picker in a document-level portal, which the
      // popup's click-outside directive would otherwise treat as a dismissal.
      this.popupTemplateStateService.open(this.languageSetupComponent.content, 'add-target-lang', false, true);
    }, 50);
  }

  /** At the allowance the row is a choice, not a switch: turning one on turns another off. */
  protected get atAllowance(): boolean {
    return capped(this.policy) && this.getActiveLearnersCount() >= this.policy!.allowance;
  }

  protected get allowance(): number | null {
    return capped(this.policy) ? this.policy!.allowance : null;
  }

  /** How many languages the account may hold at all. The same on every plan, so reaching it is not an upsell. */
  protected get languageCeiling(): number {
    return this.userInfo?.subscription.getMaxTargetLanguages() ?? 0;
  }

  protected get atLanguageCeiling(): boolean {
    return this.userInfo?.isAtLanguageCeiling() ?? false;
  }

  /**
   * What adding one more would actually do. The account can hold it either way; at the allowance it arrives set
   * aside, and saying so beforehand is the difference between a limit and a surprise.
   */
  protected get allowanceNote(): string {
    const allowance = this.allowance;
    const held = allowance === 1 ? $localize`one active language` : $localize`${allowance}:count: active languages`;
    return $localize`Your plan keeps ${held}:held:. Another one is saved with everything in it, but waits until you make it active or upgrade.`;
  }

  /** Words kept in a language, so a read-only row says what it is holding rather than just that it is off. */
  private wordsKept(learner: Learner): number | null {
    return this.policy?.languages.find(choice => choice.language === learner.language)?.wordsKept ?? null;
  }

  protected get switchAvailable(): boolean {
    return switchAvailable(this.policy);
  }

  protected get nextSwitchOn(): Date | null {
    return this.policy?.nextSwitchAllowedAt ?? null;
  }

  /**
   * One visible line per row for whatever is greying that row's control. An active row only ever says why it cannot
   * be switched off. A set-aside row is read-only, so its line says what it is holding and, at the allowance where the
   * switch is greyed, what still has to happen: the cooldown to run out, or the decision to be taken on its record.
   */
  protected learnerLockNote(learner: Learner): string | null {
    if (learner.active) {
      if (this.getActiveLearnersCount() !== 1) {
        return null;
      }
      return this.learners.length === 1
        ? $localize`This is your only language. Add another before you can turn it off.`
        : $localize`This is your only active language. Make another one active to turn it off.`;
    }

    const parts = [$localize`Read-only.`];
    const kept = this.wordsKept(learner);
    if (kept) {
      parts.push($localize`${kept.toLocaleString($localize.locale)}:count: words kept.`);
    }
    if (this.atAllowance) {
      const next = this.nextSwitchOn;
      parts.push(!this.switchAvailable && next
        ? $localize`Next switch ${new Intl.DateTimeFormat($localize.locale, {day: 'numeric', month: 'long'}).format(next)}:date:.`
        : $localize`Make it active from its record.`);
    }
    return parts.join(' ');
  }

  /**
   * At the allowance the toggle is display-only: turning one language on has to turn another off, and that swap is a
   * decision taken on the record page, with the word count and the next switch date in view.
   */
  protected activeToggleDisabled(learner: Learner): boolean {
    if (learner.active) {
      return this.getActiveLearnersCount() === 1;
    }
    return this.atAllowance;
  }

  protected getActiveLearnersCount(): number {
    return this.learners.filter((learner) => learner.active).length;
  }

  protected onToggleActiveStatus(active: boolean, learner: Learner): void {
    if (!active && this.getActiveLearnersCount() === 1) {
      this.alertService.open($localize`You must have at least one active target language`, {appearance: 'negative'}).subscribe();
      return;
    }

    learner.active = active;
    this.updatingLearnerIds.add(learner.id);

    this.languageApiService.updateLearner(learner.language, {active: active}).pipe(
      // Taking a language up at the allowance sets another one aside on the server, and only the server knows which:
      // it picks by reading history. Re-read the account instead of guessing, so the list never shows two active.
      switchMap(() => active ? this.userInfoService.fetchUserInfoFromServer() : of(null)),
      finalize(() => this.updatingLearnerIds.delete(learner.id)),
    ).subscribe({
      next: (refreshed) => {
        this.loadPolicy();
        if (!refreshed) {
          // Setting aside touches one row, and a failed re-read still leaves the local flip as the best picture.
          this.userInfoService.updateUserInfo({learners: this.learners});
        }
        if (!active) {
          this.targetLanguageDropdownService.removeTargetLanguage(learner.language);
        } else {
          this.targetLanguageDropdownService.initializeLanguages(this.userInfo!);
        }
      },
      error: (err) => {
        this.alertService.open(getErrorMessage(err, $localize`Failed to update active status`), {appearance: 'negative'}).subscribe();
        learner.active = !active;
      },
    });
  }

  /** Settings → Learning (design 5b): what each sense leads with, wherever a sense is shown. */
  protected get senseLead(): SenseLead {
    return this.userInfo?.uiPreferences.learning.senseLead ?? 'level';
  }

  protected pickSenseLead(lead: SenseLead): void {
    const user = this.userInfo;
    if (!user || lead === this.senseLead) return;
    const previous = user.uiPreferences;
    const uiPreferences = structuredClone(previous);
    uiPreferences.learning.senseLead = lead;
    this.userInfoService.updateUserInfo({uiPreferences});
    this.profileSettingsService.saveUiPreferences(uiPreferences).subscribe({
      error: (error: unknown) => {
        this.userInfoService.updateUserInfo({uiPreferences: previous});
        this.alertService.open(getErrorMessage(error, $localize`The setting could not be saved. Please try again.`), {appearance: 'negative'}).subscribe();
      },
    });
  }

  protected getLanguageName(languageCode: LanguageCode): string {
    return this.languageNameService.mapLanguageCodesToNames(this.languages, [languageCode])[0] ?? languageCode;
  }

  /** The row's control labels, built here so each is one message with the language name as a placeholder. */
  protected colourTriggerLabel(learner: Learner): string {
    return $localize`Choose colour for ${this.getLanguageName(learner.language)}:language:`;
  }

  protected levelTriggerLabel(learner: Learner): string {
    return $localize`Level for ${this.getLanguageName(learner.language)}:language:: ${this.levelSentence(learner.selfReportedLevel)}:level:`;
  }

  protected levelListLabel(learner: Learner): string {
    return $localize`Level for ${this.getLanguageName(learner.language)}:language:`;
  }

  protected varietyRow(language: LanguageCode): LanguageVarietyRow | null {
    return varietyRow(language);
  }

  protected varietyOf(learner: Learner): LanguageVariety | null {
    return varietyOf(learner.language, learner.variety);
  }

  /** The closed control's text: a place or an adjective, never a tag. */
  protected varietyLabel(learner: Learner): string {
    return this.varietyOf(learner)?.label ?? '';
  }

  protected varietyTriggerLabel(learner: Learner): string {
    return $localize`Variety for ${this.getLanguageName(learner.language)}:language:: ${this.varietyOf(learner)?.name ?? ''}:variety:`;
  }

  protected toggleVarietyPicker(learner: Learner, anchor: HTMLElement): void {
    if (this.varietyPickerLearnerId === learner.id) {
      this.closeVarietyPicker();
      return;
    }
    this.colourPickerLanguage = null;
    this.levelPickerLearnerId = null;
    this.varietyPickerLearnerId = learner.id;
    this.cdr.detectChanges();
    anchor.querySelector<HTMLElement>('.level-option.selected')?.focus();
  }

  protected closeVarietyPicker(): void {
    this.varietyPickerLearnerId = null;
  }

  protected selectVariety(learner: Learner, tag: string, trigger: HTMLElement): void {
    this.closeVarietyPicker();
    trigger.focus();
    this.levelTriggerToRefocus = this.varietyOf(learner)?.tag === tag ? null : trigger;
    this.onVarietyChange(learner, tag);
  }

  protected activeToggleLabel(learner: Learner): string {
    const name = this.getLanguageName(learner.language);
    return learner.active ? $localize`Deactivate ${name}:language:` : $localize`Activate ${name}:language:`;
  }

  protected openRecordLabel(learner: Learner): string {
    return $localize`Open the ${this.getLanguageName(learner.language)}:language: record`;
  }

  protected deleteLanguageLabel(learner: Learner): string {
    return $localize`Delete ${this.getLanguageName(learner.language)}:language:`;
  }

  protected getLanguageColor(languageCode: LanguageCode, index: number): string {
    return this.langColors[languageCode] ?? this.languageColours[index % this.languageColours.length].hex;
  }

  protected toggleColourPicker(languageCode: LanguageCode): void {
    this.levelPickerLearnerId = null;
    this.varietyPickerLearnerId = null;
    this.colourPickerLanguage = this.colourPickerLanguage === languageCode ? null : languageCode;
  }

  /** The sentence behind a code, so the closed control still reads as the answer that was given. */
  protected levelSentence(level: CEFRLevel): string {
    return CEFR_LEVEL_COPY[level];
  }

  protected toggleLevelPicker(learner: Learner, anchor: HTMLElement): void {
    if (this.levelPickerLearnerId === learner.id) {
      this.closeLevelPicker();
      return;
    }
    this.colourPickerLanguage = null;
    this.varietyPickerLearnerId = null;
    this.levelPickerLearnerId = learner.id;
    // The list opens on the level already held, so the first arrow key steps from there rather than from the top.
    // Event coalescing defers the render past a timeout, so draw the list before reaching into it for the option.
    this.cdr.detectChanges();
    anchor.querySelector<HTMLElement>('.level-option.selected')?.focus();
  }

  protected closeLevelPicker(): void {
    this.levelPickerLearnerId = null;
  }

  protected selectLevel(learner: Learner, level: CEFRLevel, trigger: HTMLElement): void {
    this.closeLevelPicker();
    trigger.focus();
    this.levelTriggerToRefocus = learner.selfReportedLevel === level ? null : trigger;
    this.onCefrLevelChange(learner, level);
  }

  /** A disabled control cannot hold focus, so the keyboard would be left on the body once the save lands. */
  private returnLevelFocus(): void {
    const trigger = this.levelTriggerToRefocus;
    this.levelTriggerToRefocus = null;
    if (!trigger) {
      return;
    }
    this.cdr.detectChanges();
    trigger.focus();
  }

  /** Arrow keys walk the list, Escape hands focus back to the control that opened it. Serves both lists. */
  protected onLevelListKeydown(event: KeyboardEvent, trigger: HTMLElement): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeLevelPicker();
      this.closeVarietyPicker();
      trigger.focus();
      return;
    }

    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) {
      return;
    }
    event.preventDefault();
    const options = Array.from(
      (event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('.level-option'),
    );
    const current = options.indexOf(document.activeElement as HTMLButtonElement);
    const next = (current + step + options.length) % options.length;
    options[next]?.focus();
  }

  protected selectLanguageColour(languageCode: LanguageCode, colour: string): void {
    this.targetLanguageDropdownService.setLanguageColor(languageCode, colour);
    this.colourPickerLanguage = null;
  }

  /** The list covers the languages set aside too, which the navbar's own pass over the active ones never reaches. */
  private syncLanguageColours(): void {
    this.targetLanguageDropdownService.ensurePaletteColours(this.learners.map((learner) => learner.language));
  }

  protected getActiveToggleTooltip(learner: Learner): string {
    if (this.getActiveLearnersCount() === 1 && learner.active) {
      return $localize`You must have at least one active target language`;
    }
    if (!learner.active && this.atAllowance) {
      return $localize`Open its record to make it active`;
    }
    if (learner.active) {
      return $localize`Deactivating language removes it from the navbar dropdown`;
    }
    return $localize`Activating language adds it to the navbar dropdown`;
  }

  private loadPolicy(): void {
    this.languageApiService.getActiveLanguagePolicy()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: policy => this.policy = policy,
        error: error => logger.error('Could not load your language allowance', error),
      });
  }
}
