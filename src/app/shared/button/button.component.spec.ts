import {TestBed} from '@angular/core/testing';
import {BehaviorSubject} from 'rxjs';
import {ButtonComponent} from './button.component';

describe('ButtonComponent', () => {
  for (const appearance of ['solid', 'text']) {
    it(`shows the emblem only while the ${appearance} button is busy and preserves its label`, () => {
      const loading = new BehaviorSubject(false);
      const fixture = TestBed.createComponent(ButtonComponent);
      fixture.componentRef.setInput('appearance', appearance);
      fixture.componentRef.setInput('label', 'Continue');
      fixture.componentRef.setInput('loading$', loading);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const button = host.querySelector('button')!;
      expect(button.querySelector('app-emblem')).toBeNull();

      loading.next(true);
      fixture.detectChanges();
      expect(button.querySelector('app-emblem svg')).not.toBeNull();
      expect(button.disabled).toBeTrue();
      expect(button.getAttribute('aria-busy')).toBe('true');
      expect(button.textContent?.trim()).toBe('Continue');

      loading.next(false);
      fixture.detectChanges();
      expect(button.querySelector('app-emblem')).toBeNull();
      expect(button.disabled).toBeFalse();
      expect(button.textContent?.trim()).toBe('Continue');
    });
  }
});
