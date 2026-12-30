import {inject, Injectable} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable} from 'rxjs';
import {map, tap} from 'rxjs/operators';
import {AppConstants} from '../../app.constants';
import {environment} from '../../../environments/environment';
import {
  AddedWordsResult,
  Deck,
  parseAddedWordsResult,
  parseDeck,
  parseSharedCardView,
  parseSharedDeckView,
  parseViewerStatus,
  SharedCardView,
  SharedDeckView,
  SharedLinkViewerStatus,
} from './shared-link.model';
import {expectArray, expectBoolean, expectRecord, expectString} from '../../shared/runtime-validation';
import type {QuizLink, QuizQuestion} from '../social/chat-embed';
import {AnalyticsService} from '../../services/analytics/analytics.service';

/** The two routes a link can open, and what a signed-in viewer may do there. */
@Injectable({providedIn: 'root'})
export class SharedLinkService {
  private http = inject(HttpClient);
  private analytics = inject(AnalyticsService);

  /** The public read: the same answer for everyone, signed in or not. */
  getCard(publicId: string): Observable<SharedCardView> {
    return this.previewCard(publicId).pipe(
      tap(() => this.analytics.track('share_link_opened', {kind: 'card'})),
    );
  }

  previewCard(publicId: string): Observable<SharedCardView> {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_SHARES_URL}/cards/${publicId}`)
      .pipe(map(parseSharedCardView));
  }

  quiz({id, round}: QuizLink): Observable<QuizQuestion | null> {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_SHARES_URL}/cards/${id}/quiz`, {params: {round}}).pipe(map(value => {
      if (!value) return null;
      const quiz = expectRecord(value, 'quiz');
      const choices = expectArray(quiz['choices'], 'quiz.choices').map(item => expectString(item, 'choice'));
      if (choices.length !== 4 || new Set(choices).size !== 4) return null;
      return {
        language: expectString(quiz['language'], 'quiz.language'), prompt: expectString(quiz['prompt'], 'quiz.prompt'),
        reverse: expectBoolean(quiz['reverse'], 'quiz.reverse'), choices,
      };
    }));
  }

  getDeck(shareId: string): Observable<SharedDeckView> {
    return this.previewDeck(shareId).pipe(
      tap(() => this.analytics.track('share_link_opened', {kind: 'deck'})),
    );
  }

  previewDeck(shareId: string): Observable<SharedDeckView> {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_SHARES_URL}/decks/${shareId}`)
      .pipe(map(parseSharedDeckView));
  }

  cardViewer(publicId: string): Observable<SharedLinkViewerStatus> {
    return this.http.get<unknown>(`${AppConstants.SHARES_URL}/cards/${publicId}/viewer`, {withCredentials: true})
      .pipe(map(parseViewerStatus));
  }

  deckViewer(shareId: string): Observable<SharedLinkViewerStatus> {
    return this.http.get<unknown>(`${AppConstants.SHARES_URL}/decks/${shareId}/viewer`, {withCredentials: true})
      .pipe(map(parseViewerStatus));
  }

  addCard(publicId: string): Observable<AddedWordsResult> {
    return this.http.post<unknown>(`${AppConstants.SHARES_URL}/cards/${publicId}/words`, {}, {withCredentials: true})
      .pipe(map(parseAddedWordsResult));
  }

  addFromDeck(shareId: string, wordIds: string[]): Observable<AddedWordsResult> {
    return this.http.post<unknown>(`${AppConstants.SHARES_URL}/decks/${shareId}/words`, {wordIds}, {withCredentials: true})
      .pipe(map(parseAddedWordsResult));
  }

  /** The owner's decks: the one whose share id matches is the one behind the page they are on. */
  myDecks(): Observable<Deck[]> {
    return this.http.get<unknown[]>(AppConstants.DECKS_URL, {withCredentials: true})
      .pipe(map(decks => decks.map(deck => parseDeck(deck))));
  }

  setShareEnabled(deckId: string, shareEnabled: boolean): Observable<Deck> {
    return this.http.patch<unknown>(`${AppConstants.DECKS_URL}/${deckId}`, {shareEnabled}, {withCredentials: true})
      .pipe(
        map(parseDeck),
        tap(deck => {
          if (shareEnabled && deck.shareEnabled) this.analytics.track('share_link_created', {kind: 'deck'});
        }),
      );
  }

  deckLink(shareId: string): string {
    return `${environment.feUrl}/d/${shareId}`;
  }

  static cardLink(publicId: string): string {
    return `${environment.feUrl}/c/${publicId}`;
  }
}
