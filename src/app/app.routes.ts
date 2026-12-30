import {Routes} from '@angular/router';
import {authGuard} from "./authentication/auth/guard/auth.guard";
import {unauthGuard} from "./authentication/auth/guard/unauth.guard";
import {adminGuard} from "./authentication/auth/guard/admin.guard";
import {readerEntryGuard} from "./sections/read/reader/reader-entry.guard";
import {certificatePageMatcher} from "./sections/read/certificate/certificate-page.matcher";

// A new top-level path also goes into `$almonium_app_page` in nginx.conf (and almonium-infra's spa.conf),
// or a direct visit to it is answered 404 (docs/SEO.md).
export const routes: Routes = [
  {path: '', loadComponent: () => import('./sections/landing/landing.component').then(m => m.LandingComponent)},
  {
    path: '',
    canActivate: [unauthGuard],
    children: [
      // Authentication flow
      {path: 'auth', loadComponent: () => import('./authentication/login/login.component').then(m => m.LoginComponent)},
      {path: 'login', redirectTo: '/auth'},
      {path: 'reset-password', loadComponent: () => import('./authentication/reset-password/reset-password.component').then(m => m.ResetPasswordComponent)},
    ]
  },
  {
    path: '',
    canActivate: [authGuard],
    children: [
      {path: 'onboarding', loadComponent: () => import('./onboarding/onboarding.component').then(m => m.OnboardingComponent)},
      {path: 'home', loadComponent: () => import('./sections/home/home.component').then(m => m.HomeComponent)},
      {path: 'review', loadComponent: () => import('./sections/review/review.component').then(m => m.ReviewComponent)},
      {path: 'fluency', loadComponent: () => import('./sections/fluency/fluency.component').then(m => m.FluencyComponent)},
      {path: 'decks', loadComponent: () => import('./sections/decks/decks.component').then(m => m.DecksComponent)},
      // The Wanted page (W3): the public queue of books readers want, members only.
      {path: 'read/daily', loadComponent: () => import('./sections/daily-read/daily-read.component').then(m => m.DailyReadComponent)},
      {path: 'read/wanted', loadComponent: () => import('./sections/read/wanted/wanted.component').then(m => m.WantedComponent)},
      {path: 'my-books/import', loadComponent: () => import('./sections/read/book-import/book-import.component').then(m => m.BookImportComponent)},
      {path: 'my-books/:id', loadComponent: () => import('./sections/read/book-import/book-import.component').then(m => m.BookImportComponent)},
      {path: 'reader/private/:id', canActivate: [readerEntryGuard], children: []},
      {path: 'reader/private/:id/:sequence', loadComponent: () => import('./sections/read/reader/reader.component').then(m => m.ReaderComponent)},
      {path: 'social', loadComponent: () => import('./sections/social/social.component').then(m => m.SocialComponent)},
      {path: 'membership', loadComponent: () => import('./sections/membership/membership.component').then(m => m.MembershipComponent)},
      {
        path: 'settings',
        loadChildren:
          () => import('../app/sections/settings/settings.module')
            .then(m => m.SettingsModule),
      },

      {path: 'ops', canActivate: [adminGuard], loadComponent: () => import('./ops/ops.component').then(m => m.OpsComponent)},

      // Games
      {path: 'play/ladder', loadComponent: () => import('./games/ladder/ladder.component').then(m => m.LadderComponent)},
      {path: 'play/higher-lower', loadComponent: () => import('./games/higher-lower/higher-lower.component').then(m => m.HigherLowerComponent)},
      {path: 'play/passage', loadComponent: () => import('./games/passage/passage.component').then(m => m.PassageComponent)},
      {path: 'play/crossword', loadComponent: () => import('./games/crossword/crossword.component').then(m => m.CrosswordComponent)},
      {path: 'play/duel', loadComponent: () => import('./games/duel/duel.component').then(m => m.DuelComponent)},
      {path: 'play/spell-the-sound', loadComponent: () => import('./games/spell-the-sound/spell-the-sound.component').then(m => m.SpellTheSoundComponent)},
      {path: 'play/cardgame', loadComponent: () => import('./games/cardgame/cardgame-lobby.component').then(m => m.CardgameLobbyComponent)},
      {path: 'play/cardgame/:id', loadComponent: () => import('./games/cardgame/cardgame-room.component').then(m => m.CardgameRoomComponent)},
    ]
  },

  {path: 'logout', loadComponent: () => import('./authentication/logout/logout.component').then(m => m.LogoutComponent)},
  {path: 'change-email', loadComponent: () => import('./authentication/email-verification/email-verification.component').then(m => m.EmailVerificationComponent)}, // same component, determine purpose by route
  {path: 'verify-email', loadComponent: () => import('./authentication/email-verification/email-verification.component').then(m => m.EmailVerificationComponent)},

  {path: 'users/:username', loadComponent: () => import('./shared/user-card/user-card.component').then(m => m.UserCardComponent)},

  // Shared links: a card or a deck opened by anyone, signed in or not
  {path: 'c/:id', loadComponent: () => import('./sections/shared-link/shared-card/shared-card.component').then(m => m.SharedCardComponent)},
  {path: 'd/:id', loadComponent: () => import('./sections/shared-link/shared-deck/shared-deck.component').then(m => m.SharedDeckComponent)},

  // Static pages
  {path: 'terms-of-use', loadComponent: () => import('./static/legal/terms-of-use/terms-of-use.component').then(m => m.TermsOfUseComponent)},
  {path: 'privacy-policy', loadComponent: () => import('./static/legal/privacy-policy/privacy-policy.component').then(m => m.PrivacyPolicyComponent)},
  // Public by policy: Google Play's data-deletion link is opened by a signed-out reviewer.
  {path: 'delete-account', loadComponent: () => import('./static/legal/delete-account/delete-account.component').then(m => m.DeleteAccountComponent)},
  {path: 'refund-policy', loadComponent: () => import('./static/legal/refund-policy/refund-policy.component').then(m => m.RefundPolicyComponent)},

  // Payment
  {path: 'payment/checkout', loadComponent: () => import('./static/payment-checkout/payment-checkout.component').then(m => m.PaymentCheckoutComponent)},
  {path: 'payment/success', loadComponent: () => import('./static/payment-success/payment-success.component').then(m => m.PaymentSuccessComponent)},

  // Marketing
  {path: 'pricing', loadComponent: () => import('./static/pricing/pricing.component').then(m => m.PricingComponent)},
  // What works in which language, with the speech engines named. Public and indexable.
  {path: 'languages/:language/grammar/:topic', loadComponent: () => import('./static/languages/grammar-article.component').then(m => m.GrammarArticleComponent)},
  {path: 'languages', loadComponent: () => import('./static/languages/languages.component').then(m => m.LanguagesComponent)},
  // The dictionary as a product for other builders: one response, the comparison, coverage and prices. Public and indexable.
  {path: 'lexicon-api', loadComponent: () => import('./static/lexicon-api/lexicon-api.component').then(m => m.LexiconApiComponent)},
  {path: 'about', loadComponent: () => import('./static/about/about.component').then(m => m.AboutComponent)},

  // sections of both auth and unauth
  {path: 'play/books', loadComponent: () => import('./games/book-games/book-games.component').then(m => m.BookGamesComponent)},
  {path: 'play', loadComponent: () => import('./sections/play/play.component').then(m => m.PlayComponent)},
  {path: 'discover', loadComponent: () => import('./sections/discover/discover.component').then(m => m.DiscoverComponent)},
  // A shared or indexed link names the language the field listens in (/discover/de).
  {path: 'discover/:language', loadComponent: () => import('./sections/discover/discover.component').then(m => m.DiscoverComponent)},
  {path: 'read', loadComponent: () => import('./sections/read/read.component').then(m => m.ReadComponent)},
  {path: 'authors', loadComponent: () => import('./sections/read/directory/authors.component').then(m => m.AuthorsComponent)},
  {path: 'series', loadComponent: () => import('./sections/read/directory/series.component').then(m => m.SeriesComponent)},
  {path: 'summaries', loadComponent: () => import('./sections/read/summaries/summaries.component').then(m => m.SummariesComponent)},
  {path: 'summaries/:workSlug', loadComponent: () => import('./sections/read/summaries/summaries.component').then(m => m.SummariesComponent)},
  {path: 'summaries/:workSlug/:language', loadComponent: () => import('./sections/read/summaries/summaries.component').then(m => m.SummariesComponent)},
  // The public certificate (K1): /read/@{username}/{editionSlug}, indexable, 404 while the reader keeps it off.
  {matcher: certificatePageMatcher, loadComponent: () => import('./sections/read/certificate/certificate-page.component').then(m => m.CertificatePageComponent)},
  // The page a copyrighted catalogue work opens (W15): public and indexable, with the refusal where Start reading would be.
  // Before works/:id, which would take "authors" and "series" for books.
  {path: 'works/authors', pathMatch: 'full', redirectTo: 'authors'},
  {path: 'works/series', pathMatch: 'full', redirectTo: 'series'},
  {path: 'works/authors/:slug', data: {author: true}, loadComponent: () => import('./sections/read/directory/collection.component').then(m => m.CollectionComponent)},
  {path: 'works/series/:slug', loadComponent: () => import('./sections/read/directory/collection.component').then(m => m.CollectionComponent)},
  {path: 'works/:id', loadComponent: () => import('./sections/read/catalog/catalog-work.component').then(m => m.CatalogWorkComponent)},
  {path: 'books/:slug', loadComponent: () => import('./sections/read/book/book.component').then(m => m.BookComponent)},
  // One page per chapter (J): the public reader is the chapter page. `/reader/{slug}` is its front door.
  {path: 'books/:slug/:sequence', loadComponent: () => import('./sections/read/reader/reader.component').then(m => m.ReaderComponent)},
  {path: 'reader/:slug', canActivate: [readerEntryGuard], children: []},

  // Test route
  {path: 'test', loadComponent: () => import('./test/test.component').then(m => m.TestComponent)},
  {path: '404', loadComponent: () => import('./static/not-found/not-found.component').then(m => m.NotFoundComponent)},
  {path: '**', redirectTo: '404'}  // Fallback route for unknown paths
];
