import {recordPageView} from './services/analytics/page-views';
import {NgDompurifySanitizer, SANITIZE_STYLE} from "@taiga-ui/dompurify";
import {TuiNotificationService, TuiRoot} from "@taiga-ui/core/components";
import { Component, DestroyRef, HostListener, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import {NavigationEnd, Router, RouterOutlet} from '@angular/router';
import {PopupTemplateComponent} from "./shared/modals/popup-template/popup-template.component";
import {DowngradePickComponent} from './shared/downgrade-pick/downgrade-pick.component';
import {NavbarWrapperComponent} from "./shared/navbars/navbar-wrapper/navbar-wrapper.component";
import {UrlService} from "./services/url.service";
import {FirebaseNotificationService} from "./services/firebase-notification.service";
import {filter} from "rxjs";
import {TimerMonitorService} from "./shared/navbars/navbar/timer/timer-monitor.service";
import {distinctUntilChanged} from "rxjs/operators";
import {UserInfoService} from "./services/user-info.service";
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {AppearanceService} from './services/appearance.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, TuiRoot, PopupTemplateComponent, NavbarWrapperComponent, DowngradePickComponent],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  providers: [{provide: SANITIZE_STYLE, useClass: NgDompurifySanitizer}]
})
export class AppComponent implements OnInit {
  private router = inject(Router);
  private urlService = inject(UrlService);
  private firebaseNotificationService = inject(FirebaseNotificationService);
  private alertService = inject(TuiNotificationService);
  private timerMonitorService = inject(TimerMonitorService);
  protected readonly userInfoService = inject(UserInfoService);
  private destroyRef = inject(DestroyRef);
  private appearanceService = inject(AppearanceService);

  title = 'almonium-fe';
  protected showNavbar = false;
  private noNavbarRoutes: string[] = [
    '/auth',
    '/login',
    '/logout',
    '/onboarding',
    '/reset-password',
    '/verify-email',
    '/change-email',
    '/payment/checkout',
    '/payment/success',
    '/users',
    '/reader'
  ];

  private noNavbarOnMobileRoutes: string[] = [
    '/social',
  ];

  constructor() {
    this.appearanceService.apply();
    const stopFollowingSystem = this.appearanceService.followSystem();
    this.listenForPushNotifications();
    this.listenToRouter();
    this.timerMonitorService.startMonitoring();
    this.destroyRef.onDestroy(() => {
      this.timerMonitorService.stopMonitoring();
      stopFollowingSystem();
    });
  }

  /** Ctrl/Cmd+/ flips light and dark from any page, inputs included: the chord types nothing. */
  @HostListener('window:keydown', ['$event'])
  handleAppearanceShortcut(event: KeyboardEvent): void {
    if (!AppearanceService.isToggleShortcut(event)) return;
    event.preventDefault();
    this.appearanceService.toggle();
  }

  ngOnInit(): void {
    this.userInfoService.userInfo$.pipe(
      distinctUntilChanged((prev, curr) => !!prev === !!curr),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(user => {
      if (user) {
        void this.firebaseNotificationService.initFCM().then();
      }
    });
  }

  private listenToRouter() {
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((event) => {
      // The build supplies this public first screen only for direct visits to /.
      document.getElementById('landing-preview')?.remove();

      const clearedUrl = this.urlService.getClearedUrl();
      const isMobile = window.innerWidth <= 640;

      // Hidden on an excluded path and everything under it: /auth and /auth/..., never /authors.
      this.showNavbar = !(
        this.noNavbarRoutes.some(route => clearedUrl === route || clearedUrl.startsWith(route + '/')) ||
        (isMobile && this.noNavbarOnMobileRoutes.includes(clearedUrl))
      );

      recordPageView(event.urlAfterRedirects);
    });
  }

  private listenForPushNotifications(): void {
    this.firebaseNotificationService.currentMessage$
      .pipe(
        filter((message) => !!message?.notification),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((message) => {
        this.alertService.open(message?.notification?.body ?? $localize`New Notification`, {appearance: "info"}).subscribe();
      });
  }
}
