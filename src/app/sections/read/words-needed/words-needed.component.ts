import {ChangeDetectionStrategy, Component, inject, Input} from '@angular/core';
import {LanguageCode} from '../../../models/language.enum';
import {LanguageNameService} from '../../../services/language-name.service';
import {compareVocabulary, KNOWN_PERCENT, roundWords, VocabularyProfile, VocabularyRow} from '../vocabulary-profile';

/** A text whose words may have been counted: an edition of a library book, or the reader's own upload. */
export interface CountedText {
  id: string;
  label: string;
  language: LanguageCode;
  vocabulary?: VocabularyProfile;
}

/** "Words you need": how large a vocabulary a text asks for, beside its other editions in the language. */
@Component({
  selector: 'app-words-needed',
  templateUrl: './words-needed.component.html',
  styleUrl: './words-needed.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WordsNeededComponent {
  private readonly languageNames = inject(LanguageNameService);

  @Input({required: true}) editions: readonly CountedText[] = [];
  @Input({required: true}) currentId = '';

  protected readonly knownPercent = KNOWN_PERCENT;

  protected get rows(): VocabularyRow<CountedText>[] | null {
    return compareVocabulary(this.editions);
  }

  private get current(): CountedText | undefined {
    return this.editions.find(edition => edition.id === this.currentId);
  }

  protected get bookLanguage(): string {
    return this.current ? this.languageNames.getLanguageName(this.current.language) : '';
  }

  /** The text itself in one line: its length, how many different words, how long its sentences run. */
  protected get textFacts(): string {
    return textFacts(this.current?.vocabulary);
  }
}

/** A counted text in one line: its length, how many different words, how long its sentences run. */
export function textFacts(counted: VocabularyProfile | undefined): string {
  if (!counted) return '';
  const words = roundWords(counted.words).toLocaleString();
  const headwords = roundWords(counted.headwords).toLocaleString();
  const facts = [$localize`${words}:words: words`, $localize`${headwords}:headwords: different ones`];
  if (counted.sentenceWords !== null) facts.push($localize`about ${Math.round(counted.sentenceWords)}:count: words a sentence`);
  return facts.join(' · ');
}
