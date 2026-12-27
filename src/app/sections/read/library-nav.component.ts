import {ChangeDetectionStrategy, Component} from '@angular/core';
import {RouterLink, RouterLinkActive} from '@angular/router';

@Component({
  selector: 'app-library-nav',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav aria-label="Library" i18n-aria-label>
      <a routerLink="/read" routerLinkActive="selected" [ariaCurrentWhenActive]="'page'" i18n>Books</a>
      <a routerLink="/authors" routerLinkActive="selected" [ariaCurrentWhenActive]="'page'" i18n>Authors</a>
      <a routerLink="/series" routerLinkActive="selected" [ariaCurrentWhenActive]="'page'" i18n>Series</a>
      <a routerLink="/summaries" routerLinkActive="selected" [ariaCurrentWhenActive]="'page'" i18n>Summaries</a>
    </nav>
  `,
  styles: [`
    nav { display: flex; flex-wrap: wrap; gap: .2rem 1.2rem; }
    a { display: inline-flex; align-items: center; min-height: 2.75rem; color: var(--subhead-color);
        font: 600 .9375rem var(--font-family-ui); border-bottom: 2px solid transparent; text-decoration: none; }
    a:hover, a.selected { color: var(--brand-margin); }
    a.selected { border-color: currentColor; }
  `],
})
export class LibraryNavComponent {}
