import {DestroyRef, inject, signal} from '@angular/core';
import {PasswordAttempts, passwordFailure} from './password-attempts';

const prefix = 'password-attempts:';

async function storageKey(email: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
  return prefix + btoa(String.fromCharCode(...new Uint8Array(digest)));
}

export const passwordAttempts = new PasswordAttempts({
  async read(email) {
    return localStorage.getItem(await storageKey(email));
  },
  async write(email, value) {
    const key = await storageKey(email);
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  },
});

export function passwordMessage(error: unknown) {
  switch (passwordFailure(error)) {
    case 'invalid': return $localize`Check your email and password.`;
    case 'limited': return $localize`Too many attempts.`;
    default: return '';
  }
}

export function passwordWait() {
  const seconds = signal(0);
  let stop: (() => void) | undefined;
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith(prefix)) passwordAttempts.refresh();
  };
  window.addEventListener('storage', onStorage);
  inject(DestroyRef).onDestroy(() => {
    stop?.();
    window.removeEventListener('storage', onStorage);
  });
  return {
    seconds: seconds.asReadonly(),
    watch(email: string) {
      stop?.();
      seconds.set(0);
      stop = email ? passwordAttempts.watch(email, value => seconds.set(value)) : undefined;
    },
  };
}
