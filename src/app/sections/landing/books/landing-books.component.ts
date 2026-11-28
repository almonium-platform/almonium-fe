import {ChangeDetectionStrategy, Component, computed, signal} from '@angular/core';
import {RouterLink} from '@angular/router';

interface ShelfBook {
  title: string;
  author: string;
  /** The plate's own ink: the cover is printed in it, and the title is set in it. */
  ink: string;
  initial?: string;
  /** A photograph printed in the ink where there is one; otherwise the title's initial on a solid plate. */
  cover?: {file: string; position: string; filter: string};
}

const PRINT = 'grayscale(1) contrast(1.2)';

/**
 * The shelf the landing draws (Landing v3, #books): books that are in the public library, so a cover's search
 * finds the book it shows.
 */
const SHELF: ShelfBook[] = [
  {title: 'Madame Bovary', author: 'Gustave Flaubert', ink: '#5a1a74', cover: {file: 'bovary', position: '50% 45%', filter: PRINT}},
  {title: 'Die Verwandlung', initial: 'V', author: 'Franz Kafka', ink: '#2c4a52'},
  {title: 'Frankenstein', initial: 'F', author: 'Mary Shelley', ink: '#2c2530'},
  {title: 'Effi Briest', initial: 'E', author: 'Theodor Fontane', ink: '#6b4a2b'},
  {title: 'Dracula', initial: 'D', author: 'Bram Stoker', ink: '#7a2e2e'},
  {title: 'Le avventure di Pinocchio', initial: 'A', author: 'Carlo Collodi', ink: '#8a5a2b'},
  {title: 'Pride and Prejudice', author: 'Jane Austen', ink: '#872657', cover: {file: 'pride', position: '40% 20%', filter: PRINT}},
  {title: 'Buddenbrooks', initial: 'B', author: 'Thomas Mann', ink: '#4a3d6b'},
  {title: 'Les Trois Mousquetaires', initial: 'T', author: 'Alexandre Dumas', ink: '#2d4a6b'},
  {title: 'Marianela', initial: 'M', author: 'Benito Pérez Galdós', ink: '#6b2e4a'},
  {title: 'Dom Casmurro', initial: 'C', author: 'Machado de Assis', ink: '#3d5a3a'},
  {title: 'Candide', initial: 'C', author: 'Voltaire', ink: '#5a3a52'},
  {title: 'Seitsemän veljestä', initial: 'S', author: 'Aleksis Kivi', ink: '#3a4f5e'},
  {title: 'Hemsöborna', initial: 'H', author: 'August Strindberg', ink: '#4f5a2e'},
];

/**
 * "Any public-domain book, or your own": a search over the shelf and a slow roll of its covers. A hit, a miss
 * and a cover all lead to the library with the search carried over, where reading and requesting really happen.
 */
@Component({
  selector: 'app-landing-books',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterLink],
  templateUrl: './landing-books.component.html',
  styleUrl: './landing-books.component.less',
})
export class LandingBooksComponent {
  protected readonly shelf = SHELF;
  protected readonly query = signal('');
  protected readonly term = computed(() => this.query().trim());
  protected readonly hits = computed(() => {
    const term = this.term().toLowerCase();
    if (!term) return [];
    return SHELF.filter(book => `${book.title} ${book.author}`.toLowerCase().includes(term)).slice(0, 5);
  });

  protected coverUrl(book: ShelfBook): string | null {
    return book.cover ? `url(/assets/img/landing/covers/${book.cover.file}.jpg)` : null;
  }
}
