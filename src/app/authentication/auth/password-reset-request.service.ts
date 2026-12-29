import {inject, Injectable, signal} from '@angular/core';
import {defer, EMPTY, finalize, interval, map, takeWhile, tap} from 'rxjs';
import {httpStatus} from '../../shared/http-error';
import {AuthService} from './auth.service';

@Injectable({providedIn: 'root'})
export class PasswordResetRequestService {
  private readonly auth = inject(AuthService);
  private readonly states = signal(new Map<string, 'sending' | number>());

  status(email: string | null): string | null {
    const state = this.states().get(email?.trim().toLowerCase() ?? '');
    if (state === 'sending') return $localize`Sending…`;
    return state ? $localize`Resend in ${state}s` : null;
  }

  send(email: string) {
    return defer(() => {
      const key = email.trim().toLowerCase();
      if (this.states().has(key)) return EMPTY;
      this.set(key, 'sending');
      return this.auth.forgotPassword(email).pipe(
        tap({
          next: () => this.startCountdown(key),
          error: error => {
            if (httpStatus(error) === 429) this.startCountdown(key);
          },
        }),
        finalize(() => {
          if (this.states().get(key) === 'sending') this.set(key, 0);
        }),
      );
    });
  }

  private startCountdown(key: string) {
    const deadline = Date.now() + 60_000;
    this.set(key, 60);
    interval(1000).pipe(
      map(() => Math.ceil((deadline - Date.now()) / 1000)),
      takeWhile(seconds => seconds > 0, true),
    ).subscribe(seconds => this.set(key, seconds));
  }

  private set(key: string, value: 'sending' | number) {
    const states = new Map(this.states());
    if (value === 'sending' || value > 0) states.set(key, value);
    else states.delete(key);
    this.states.set(states);
  }
}
