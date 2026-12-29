import {ChangeDetectorRef} from '@angular/core';
import {fakeAsync, TestBed, tick} from '@angular/core/testing';
import {EMPTY, of} from 'rxjs';
import {AuthService} from '../../authentication/auth/auth.service';
import {passwordAttempts} from '../../authentication/auth/password-wait';
import {RecentAuthGuardService} from '../../authentication/auth/recent-auth-guard.service';
import {AuthSettingsService} from '../../sections/settings/auth/auth-settings.service';
import {UserInfoService} from '../../services/user-info.service';
import {PopupTemplateStateService} from '../modals/popup-template/popup-template-state.service';
import {RecentAuthGuardStateService} from './recent-auth-guard-state.service';
import {RecentAuthGuardComponent} from './recent-auth-guard.component';

class TestGuard extends RecentAuthGuardComponent {
  submit() {
    this.form.controls.password.setValue('password-for-test');
    this.submitPassword();
  }
}

describe('Password reauthentication', () => {
  it('blocks form submission during the shared wait and permits a retry at expiry', fakeAsync(() => {
    const reauth = jasmine.createSpy('reauth').and.returnValue(EMPTY);
    const email = 'reader@example.com';
    TestBed.configureTestingModule({providers: [
      {provide: AuthService, useValue: {reauth}},
      {provide: AuthSettingsService, useValue: {populateAuthMethods: () => of([{provider: 'local'}])}},
      {provide: UserInfoService, useValue: {currentUserInfo: {email}}},
      {provide: PopupTemplateStateService, useValue: {drawerState$: EMPTY, open: () => undefined}},
      {provide: RecentAuthGuardService, useValue: {}},
      {provide: ChangeDetectorRef, useValue: {markForCheck: () => undefined}},
    ]});
    spyOn(passwordAttempts, 'watch').and.callFake((address, update) => {
      expect(address).toBe(email);
      update(5);
      const timer = setTimeout(() => update(0), 5000);
      return () => clearTimeout(timer);
    });
    const guard = TestBed.runInInjectionContext(() => new TestGuard());
    guard.ngOnInit();
    TestBed.inject(RecentAuthGuardStateService).open();
    guard.submit();
    expect(reauth).not.toHaveBeenCalled();
    tick(5000);
    guard.submit();
    expect(reauth).toHaveBeenCalledTimes(1);
    guard.ngOnDestroy();
  }));
});
