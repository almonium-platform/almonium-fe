import {DecimalPipe, NgTemplateOutlet} from '@angular/common';
import {ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, viewChild} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {RouterLink} from '@angular/router';
import {distinctUntilChanged, Subscription, switchMap, timer} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {CardService} from '../../services/card.service';
import {LanguageNameService} from '../../services/language-name.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';
import {Deck, DeckCount, DeckPage, describe, Library, Meaning, Rules, toggle} from './decks';
import {DecksService} from './decks.service';

@Component({
  selector: 'app-decks',
  imports: [FormsModule, RouterLink, NgTemplateOutlet, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './decks.component.html',
  styleUrl: './decks.component.less',
})
export class DecksComponent {
  private readonly api = inject(DecksService);
  private readonly cards = inject(CardService);
  private readonly user = inject(UserInfoService);
  private readonly names = inject(LanguageNameService);
  private readonly destroy = inject(DestroyRef);
  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private request?: Subscription;
  private language = LanguageCode.EN;
  protected languageName = '';
  protected library?: Library;
  protected selected?: Deck;
  protected page?: DeckPage;
  protected offset = 0;
  protected practice = -1;
  protected revealed = false;
  protected draft: Deck = {title: '', rules: {}};
  protected filter = '';
  protected query = '';
  protected error = '';
  protected saving = false;
  protected pending = new Set<string>();
  protected count?: DeckCount | null;
  protected counting?: Subscription;

  constructor() {
    inject(TargetLanguageDropdownService).currentLanguage$.pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(language => {
        if (this.library) this.sheet().nativeElement.close();
        this.language = language;
        this.languageName = this.names.getLanguageName(language);
        this.query = '';
        this.pending = new Set();
        this.saving = false;
        this.load();
      });
  }

  protected load() {
    this.back();
    this.library = undefined;
    this.request = this.api.library(this.language).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: data => this.library = data,
      error: () => this.error = $localize`Couldn’t load your decks.`,
    });
  }

  protected describe(rules: Rules) {
    return describe(rules, this.library?.catalogue.facets ?? []);
  }

  protected matching(decks: Deck[]) {
    const query = this.query.trim().toLowerCase();
    return query ? decks.filter(d => (d.title + ' ' + this.describe(d.rules)).toLowerCase().includes(query)) : decks;
  }

  protected get facets() {
    const query = this.filter.trim().toLowerCase();
    const facets = this.library?.catalogue.facets ?? [];
    return query ? facets.map(f => ({...f, options: f.options.filter(o =>
      (o.name + ' ' + f.name).toLowerCase().includes(query))})).filter(f => f.options.length) : facets;
  }

  protected back() {
    this.request?.unsubscribe();
    this.selected = undefined;
    this.practice = -1;
    this.error = '';
    this.page = undefined;
  }

  protected open(deck: Deck, offset = 0, practice = false) {
    this.back();
    this.selected = deck;
    this.offset = offset;
    this.revealed = false;
    const fluent = this.user.currentUserInfo?.fluentLangs.find(code => code !== this.language)
      ?? (this.language === LanguageCode.EN ? LanguageCode.UK : LanguageCode.EN);
    this.request = this.api.search(this.language, fluent, deck.rules, offset).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: page => {
        this.page = page;
        if (practice && page.items.length) this.practice = 0;
      },
      error: () => this.error = $localize`Couldn’t load these meanings.`,
    });
    window.scrollTo(0, 0);
  }

  protected edit(deck?: Deck) {
    this.draft = {id: deck?.id, title: deck?.title ?? '', rules: deck?.rules ?? {}};
    this.filter = '';
    this.updateCount();
    this.sheet().nativeElement.showModal();
  }

  protected toggle(facet: string, value: string) {
    this.draft.rules = toggle(this.draft.rules, facet, value);
    this.updateCount();
  }

  protected clear() {
    this.draft.rules = {};
    this.updateCount();
  }

  private updateCount() {
    this.counting?.unsubscribe();
    this.count = undefined;
    const {rules} = this.draft;
    if (!Object.keys(rules).length) return;
    this.counting = timer(250).pipe(
      switchMap(() => this.api.count(this.language, rules)),
      takeUntilDestroyed(this.destroy),
    ).subscribe({
      next: count => this.count = count,
      error: () => this.count = null,
    });
  }

  protected preview() {
    this.sheet().nativeElement.close();
    this.open({...this.draft, title: this.draft.title.trim() || $localize`My deck`});
  }

  protected save(deck: Deck) {
    const library = this.library;
    if (!library || this.saving) return;
    this.saving = true;
    this.error = '';
    this.api.save(this.language, deck).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: saved => {
        if (library !== this.library) return;
        library.saved = [saved, ...library.saved.filter(d => d.id !== saved.id)];
        if (deck === this.selected) this.selected = saved;
        this.saving = false;
      },
      error: () => {
        if (library !== this.library) return;
        this.error = $localize`Couldn’t save this deck. Try again.`;
        this.saving = false;
      },
    });
  }

  protected remove(deck: Deck) {
    const library = this.library;
    if (!library || !deck.id || !confirm($localize`Delete “${deck.title}”? Words kept for review will stay.`)) return;
    this.saving = true;
    this.api.remove(this.language, deck.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        if (library !== this.library) return;
        this.saving = false;
        library.saved = library.saved.filter(d => d.id !== deck.id);
        if (deck === this.selected) this.back();
      },
      error: () => {
        if (library !== this.library) return;
        this.saving = false;
        this.error = $localize`Couldn’t delete this deck. Try again.`;
      },
    });
  }

  protected keep(item: Meaning) {
    const {word, key, example, definition, translation, pos} = item;
    const pending = this.pending;
    if (pending.has(key)) return;
    pending.add(key);
    this.error = '';
    this.cards.createCard({
      language: this.language, entry: word, partOfSpeech: pos, selectedSense: definition, senseKey: key,
      translations: [{translation: translation ?? definition}], learningIntents: ['UNDERSTAND'],
      itemType: word.includes(' ') ? 'PHRASE' : 'WORD',
      examples: example ? [{example, translation: ''}] : [], activeLearning: true, learnt: false, priority: 0,
    }).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        pending.delete(key);
        if (pending === this.pending) this.page?.kept.push(key);
      },
      error: () => {
        pending.delete(key);
        if (pending === this.pending) this.error = $localize`Couldn’t keep this meaning. Try again.`;
      },
    });
  }
}
