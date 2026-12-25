import {parseChapterPlace} from '../../models/chapter-place.model';
import {HttpClient} from '@angular/common/http';
import {Injectable, inject} from '@angular/core';
import {Observable, map} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {
  expectArray, expectBoolean, expectNullableString, expectNumber, expectRecord, expectString,
} from '../../shared/runtime-validation';
import {SpellGrade, SpellHint, SpellWord} from './spell-the-sound-rules';

export interface SpellStatus {
  /** False for a language the lexicon cannot align yet; the row on /play is then absent. */
  supported: boolean;
  variety: string | null;
  /** Deck words whose spelling departs from their sound. */
  words: number;
  /** How many a round takes. */
  needed: number;
}

export interface SpellRound {
  variety: string | null;
  words: SpellWord[];
}

export interface SpellResult {
  grade: SpellGrade;
  right: boolean;
}

/** Spell the sound's three calls: whether it can be played, a round of deck words, and grading one answer. */
@Injectable({providedIn: 'root'})
export class SpellTheSoundService {
  private readonly http = inject(HttpClient);

  status(language: LanguageCode): Observable<SpellStatus> {
    return this.http.get<unknown>(`${AppConstants.API_URL}/play/spell-the-sound/${language}/status`, {withCredentials: true})
      .pipe(map(body => {
        const row = expectRecord(body, 'status');
        return {
          supported: expectBoolean(row['supported'], 'status.supported'),
          variety: expectNullableString(row['variety'], 'status.variety'),
          words: expectNumber(row['words'], 'status.words'),
          needed: expectNumber(row['needed'], 'status.needed'),
        };
      }));
  }

  round(language: LanguageCode): Observable<SpellRound> {
    return this.http.get<unknown>(`${AppConstants.API_URL}/play/spell-the-sound/${language}/round`, {withCredentials: true})
      .pipe(map(body => {
        const row = expectRecord(body, 'round');
        return {
          variety: expectNullableString(row['variety'], 'round.variety'),
          words: expectArray(row['words'], 'round.words').map((item, index) => word(item, `round.words[${index}]`)),
        };
      }));
  }

  answer(itemId: string, answer: string, secondTry: boolean, hints: readonly SpellHint[]): Observable<SpellResult> {
    return this.http.post<unknown>(`${AppConstants.API_URL}/play/spell-the-sound/items/${itemId}/answer`,
      {answer, secondTry, hints}, {withCredentials: true})
      .pipe(map(body => {
        const row = expectRecord(body, 'grade');
        return {
          grade: expectString(row['grade'], 'grade.grade') as SpellGrade,
          right: expectBoolean(row['right'], 'grade.right'),
        };
      }));
  }
}

function word(value: unknown, path: string): SpellWord {
  const row = expectRecord(value, path);
  return {
    itemId: expectString(row['itemId'], `${path}.itemId`),
    ipa: expectString(row['ipa'], `${path}.ipa`),
    clipUrl: expectNullableString(row['clipUrl'], `${path}.clipUrl`),
    pos: expectNullableString(row['pos'], `${path}.pos`),
    meaning: expectNullableString(row['meaning'], `${path}.meaning`),
    accepted: expectArray(row['accepted'], `${path}.accepted`).map((item, index) => expectString(item, `${path}.accepted[${index}]`)),
    cells: expectArray(row['cells'], `${path}.cells`).map((item, index) => {
      const cell = expectRecord(item, `${path}.cells[${index}]`);
      return {
        letters: expectString(cell['letters'], `${path}.cells[${index}].letters`),
        sound: expectString(cell['sound'], `${path}.cells[${index}].sound`),
        unusual: expectBoolean(cell['unusual'], `${path}.cells[${index}].unusual`),
      };
    }),
    context: expectNullableString(row['context'], `${path}.context`),
    contextWord: expectNullableString(row['contextWord'], `${path}.contextWord`),
    sourceBookTitle: expectNullableString(row['sourceBookTitle'], `${path}.sourceBookTitle`),
    sourcePlace: parseChapterPlace(row['sourcePlace'], `${path}.sourcePlace`),
    homophones: expectArray(row['homophones'], `${path}.homophones`).map((item, index) => {
      const homophone = expectRecord(item, `${path}.homophones[${index}]`);
      return {
        word: expectString(homophone['word'], `${path}.homophones[${index}].word`),
        meaning: expectNullableString(homophone['meaning'], `${path}.homophones[${index}].meaning`),
      };
    }),
  };
}
