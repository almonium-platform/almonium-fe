import {ChangeDetectorRef} from '@angular/core';
import {fakeAsync, tick, TestBed} from '@angular/core/testing';
import {AppHttpError} from '../../shared/app-http-error';
import {HttpClient, HttpErrorResponse} from '@angular/common/http';
import {ActivatedRoute, Router} from '@angular/router';
import {TuiNotificationService} from '@taiga-ui/core';
import {of, Subject, throwError} from 'rxjs';
import {AuthSettingsService} from '../../sections/settings/auth/auth-settings.service';
import {PopupTemplateStateService} from '../../shared/modals/popup-template/popup-template-state.service';
import {UserInfoService} from '../../services/user-info.service';
import {UrlService} from '../../services/url.service';
import {AuthComponent} from './auth.component';
import {AuthService} from './auth.service';

class TestAuthComponent extends AuthComponent {
  reset(): void { this.onForgotPassword(); }

  submit(): void {
    this.onSubmit();
  }

  get identified(): boolean {
    return this.emailIdentified;
  }

  get registered(): boolean {
    return this.accountExists;
  }
}

describe('AuthComponent email-first flow', () => {
  let component: TestAuthComponent;
  let authService: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    authService = jasmine.createSpyObj<AuthService>('AuthService', [
      'lookupEmailAccount',
      'login',
      'register',
      'forgotPassword',
    ]);

    TestBed.configureTestingModule({
      providers: [
        {provide: AuthService, useValue: authService},
        {provide: AuthSettingsService, useValue: {}},
        {provide: TuiNotificationService, useValue: {open: () => of(undefined)}},
        {provide: Router, useValue: {navigate: () => Promise.resolve(true), url: '/auth'}},
        {provide: ActivatedRoute, useValue: {}},
        {provide: ChangeDetectorRef, useValue: {markForCheck: () => undefined}},
        {provide: UserInfoService, useValue: {userInfo$: of(null)}},
        {provide: HttpClient, useValue: {}},
        {provide: UrlService, useValue: {}},
        {provide: PopupTemplateStateService, useValue: {close: () => undefined}},
      ],
    });

    component = TestBed.runInInjectionContext(() => new TestAuthComponent());
  });

  it('blocks double submits while identifying an email', () => {
    authService.lookupEmailAccount.and.returnValue(new Subject());
    component.authForm.controls.emailValue.setValue('learner@example.com');
    component.submit();
    component.submit();
    expect(authService.lookupEmailAccount.calls.count()).toBe(1);
  });

  it('blocks concurrent resets and waits a minute after success', fakeAsync(() => {
    const response = new Subject<{message: string}>();
    authService.forgotPassword.and.returnValue(response);
    component.authForm.controls.emailValue.setValue('learner@example.com');
    component.reset();
    component.reset();
    response.next({message: 'Sent'});
    response.complete();
    tick(59000);
    component.reset();
    expect(authService.forgotPassword.calls.count()).toBe(1);
    tick(1000);
    component.reset();
    expect(authService.forgotPassword.calls.count()).toBe(2);
  }));

  it('allows retry after network failure and counts down on a rate limit', fakeAsync(() => {
    authService.forgotPassword.and.returnValues(
      throwError(() => new Error('offline')),
      throwError(() => new AppHttpError(new HttpErrorResponse({status: 429}))),
    );
    component.authForm.controls.emailValue.setValue('learner@example.com');
    component.reset();
    component.reset();
    component.reset();
    expect(authService.forgotPassword.calls.count()).toBe(2);
    tick(60000);
  }));

  it('routes a registered email to sign in', () => {
    authService.lookupEmailAccount.and.returnValue(of({registered: true}));
    component.authForm.controls.emailValue.setValue('learner@example.com');

    component.submit();

    expect(authService.lookupEmailAccount.calls.mostRecent().args).toEqual(['learner@example.com']);
    expect(component.identified).toBeTrue();
    expect(component.registered).toBeTrue();
    expect(component.actionBtnText).toBe('Sign In');
    expect(component.authForm.controls.emailValue.disabled).toBeTrue();
  });

  it('routes an unregistered email to account creation', () => {
    authService.lookupEmailAccount.and.returnValue(of({registered: false}));
    component.authForm.controls.emailValue.setValue('new@example.com');

    component.submit();

    expect(component.identified).toBeTrue();
    expect(component.registered).toBeFalse();
    expect(component.actionBtnText).toBe('Create account');
  });
});
