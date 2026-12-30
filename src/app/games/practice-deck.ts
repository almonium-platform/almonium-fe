import {inject} from '@angular/core';
import {catchError, distinctUntilChanged, map, of, startWith, switchMap} from 'rxjs';
import {CardService} from '../services/card.service';
import {TargetLanguageDropdownService} from '../services/target-language-dropdown.service';
import {UserInfoService} from '../services/user-info.service';

/** Both practice games live behind the signed-in route and follow the header language. */
export function practiceDeck() {
  const cards = inject(CardService);
  const userId = inject(UserInfoService).currentUserInfo?.id;
  return inject(TargetLanguageDropdownService).currentLanguage$.pipe(
    distinctUntilChanged(),
    switchMap(language => cards.getCardsInLanguage(language).pipe(
      map(deck => ({language, userId, cards: deck.filter(card => card.activeLearning !== false)})),
      catchError(() => of({language, userId, cards: null})),
      startWith(null),
    )),
  );
}
