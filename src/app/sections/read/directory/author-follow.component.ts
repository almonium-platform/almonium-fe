import {Component, inject, input, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {distinctUntilChanged, of, switchMap, tap} from 'rxjs';
import {UserInfoService} from '../../../services/user-info.service';
import {DirectoryService} from './directory.service';

@Component({
  selector: 'app-author-follow',
  imports: [RouterLink],
  styles: [`
    :host { display:flex; gap:.75rem; flex-wrap:wrap; align-items:center; }
    a, button { box-sizing:border-box; display:inline-flex; min-height:2.5rem; align-items:center; padding:.5rem 1.1rem; border:1px solid var(--control-border-color); border-radius:999px;
      background:var(--card-color); color:var(--brand-margin); font:600 .875rem var(--font-family-ui); text-decoration:none; cursor:pointer; }
    a:hover, button:hover { border-color:currentColor; }
    small { color:var(--subhead-color); }
  `],
  template: `
    @if (following() === null) {
      <a routerLink="/auth" [queryParams]="{returnUrl: '/works/authors/' + slug()}" title="Sign in to follow this author" i18n-title i18n>Follow author</a>
    } @else if (following(); as ids) {
      @if (saving()) { <small role="status" i18n>Saving…</small> }
      @else if (ids.includes(person())) {
        <button type="button" (click)="change(false)" i18n>Unfollow</button>
        <small role="status" i18n>You’ll be notified when a new book arrives.</small>
      } @else {
        <button type="button" (click)="change(true)" i18n>Follow author</button>
        <small i18n>Get notified about new books.</small>
      }
    }
    @if (failed()) { <small role="alert" i18n>Couldn’t update your follows. Please try again.</small> }
  `,
})
export class AuthorFollowComponent {
  readonly person = input.required<string>();
  readonly slug = input.required<string>();
  private readonly directory = inject(DirectoryService);
  protected readonly following = signal<string[] | null | undefined>(undefined);
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    const info = inject(UserInfoService);
    info.loadUserInfo().pipe(
      switchMap(() => info.userInfo$), distinctUntilChanged(),
      tap(() => this.following.set(undefined)),
      switchMap(user => user ? this.directory.following() : of(null)),
      takeUntilDestroyed(),
    ).subscribe({next: ids => this.following.set(ids), error: () => this.failed.set(true)});
  }

  protected change(follow: boolean): void {
    const id = this.person();
    const ids = this.following();
    if (!ids || this.saving()) return;
    this.saving.set(true);
    this.failed.set(false);
    this.directory.changeFollow(id, follow).subscribe({
      next: () => {
        if (this.following() === ids) this.following.set(follow ? [...ids, id] : ids.filter(i => i !== id));
        this.saving.set(false);
      },
      error: () => { this.failed.set(true); this.saving.set(false); },
    });
  }
}
