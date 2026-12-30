import {fakeAsync, TestBed, tick} from '@angular/core/testing';
import {EMPTY, Subject} from 'rxjs';
import {Router} from '@angular/router';
import {TuiNotificationService} from '@taiga-ui/core/components';
import {UtilsService} from '../../services/utils.service';
import {PopupTemplateStateService} from '../modals/popup-template/popup-template-state.service';
import {QRCodeComponent} from './qr-code.component';

describe('QRCodeComponent', () => {
  for (const outcome of ['success', 'failure']) {
    it(`stops displaying the emblem on QR code ${outcome}`, () => {
      const result = new Subject<string>();
      TestBed.configureTestingModule({
        providers: [
          {provide: UtilsService, useValue: {getQrCodeUrl: () => result}},
          {provide: PopupTemplateStateService, useValue: {}},
          {provide: TuiNotificationService, useValue: {open: () => EMPTY}},
        ],
      });
      const fixture = TestBed.createComponent(QRCodeComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelector('app-emblem')).not.toBeNull();
      if (outcome === 'success') result.next('data:image/png;base64,AA==');
      else result.error(new Error('Unavailable'));
      fixture.detectChanges();
      expect(host.querySelector('app-emblem')).toBeNull();
      expect(host.querySelector(outcome === 'success' ? '.qr-code' : 'button')).not.toBeNull();
    });
  }

  it('navigates to the route contained in a same-origin absolute URL', fakeAsync(() => {
    const router = jasmine.createSpyObj<Router>('Router', ['navigateByUrl']);
    router.navigateByUrl.and.resolveTo(true);
    const popup = jasmine.createSpyObj<PopupTemplateStateService>('PopupTemplateStateService', [
      'closeImmediately',
    ]);

    TestBed.configureTestingModule({
      providers: [
        {provide: Router, useValue: router},
        {provide: UtilsService, useValue: {}},
        {provide: PopupTemplateStateService, useValue: popup},
        {provide: TuiNotificationService, useValue: {}},
      ],
    });

    const component = TestBed.runInInjectionContext(() => new QRCodeComponent());
    component.linkToEncode = `${window.location.origin}/users/alice?from=qr#profile`;

    (component as unknown as {redirect(): void}).redirect();
    tick();

    expect(popup.closeImmediately.calls.count()).toBe(1);
    expect(router.navigateByUrl.calls.allArgs()).toEqual([['/users/alice?from=qr#profile']]);
  }));
});
