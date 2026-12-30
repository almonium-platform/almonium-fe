import {Injectable, inject} from '@angular/core';
import {takeUntilDestroyed, toSignal} from '@angular/core/rxjs-interop';
import {BehaviorSubject, combineLatest, distinctUntilChanged, map} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {LocalStorageService} from '../../services/local-storage.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';

/** Browse across library tabs without changing the language being learned. */
@Injectable({providedIn: 'root'})
export class LibraryLanguageService {
  private readonly storage = inject(LocalStorageService);
  private readonly users = inject(UserInfoService);
  private readonly choice = new BehaviorSubject<LanguageCode | ''>('');
  readonly language$ = this.choice.asObservable();
  readonly tag = toSignal(this.language$.pipe(map(code => code.toLowerCase())), {requireSync: true});

  constructor() {
    combineLatest([
      this.users.userInfo$.pipe(map(user => user?.id), distinctUntilChanged()),
      inject(TargetLanguageDropdownService).currentLanguage$.pipe(distinctUntilChanged()),
    ]).pipe(takeUntilDestroyed()).subscribe(([id, target]) => {
      const remembered = this.storage.getItem<string>('read_visitor_language');
      this.choice.next(id ? target : Object.values(LanguageCode).find(code => code === remembered) ?? '');
    });
  }

  choose(tag: string): void {
    const language = Object.values(LanguageCode).find(code => String(code) === tag.toUpperCase()) ?? '';
    this.choice.next(language);
    if (!this.users.currentUserInfo) this.storage.saveItem('read_visitor_language', language);
  }
}
