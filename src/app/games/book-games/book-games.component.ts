import {Component, Input, OnChanges} from '@angular/core';
import {RouterLink} from '@angular/router';
import {classicGames, Game, Round, sampleBook, Story, storyGames} from './book-games';

@Component({
  selector: 'app-book-games',
  imports: [RouterLink],
  templateUrl: './book-games.component.html',
  styleUrl: './book-games.component.less',
})
export class BookGamesComponent implements OnChanges {
  @Input() story?: Story;
  @Input() guide?: {book: {title: string}; chapters: {recap: string}[]; characters: {label: string; explanation: string}[]};
  protected games = classicGames();
  protected practice = storyGames(sampleBook);
  protected title = '';
  protected round?: Round;
  protected copied = '';

  ngOnChanges() {
    const guide = this.guide;
    const story = guide ? {
      title: guide.book.title, total: guide.chapters.length,
      scenes: guide.chapters.map((chapter, index) => ({number: index + 1, text: chapter.recap})),
      people: guide.characters.map(person => ({name: person.label, reminder: person.explanation})),
    } : this.story;
    if (story) {
      this.title = story.title;
      this.games = storyGames(story);
      this.round = undefined;
    }
  }

  protected start(game: Game) {
    this.copied = '';
    this.round = new Round(game);
  }

  protected async share(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.copied = 'Result copied';
    } catch {
      this.copied = text;
    }
  }
}
