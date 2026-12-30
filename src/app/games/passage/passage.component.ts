import {AsyncPipe} from '@angular/common';
import {ChangeDetectionStrategy, Component} from '@angular/core';
import {RouterLink} from '@angular/router';
import {map} from 'rxjs';
import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {practiceDeck} from '../practice-deck';
import {findPassage, samplePassage} from './passage';

@Component({
  selector: 'app-passage',
  imports: [AsyncPipe, RouterLink, EmblemComponent],
  templateUrl: './passage.component.html',
  styleUrls: ['../practice.less', './passage.component.less'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PassageComponent {
  protected readonly round = practiceDeck().pipe(map(deck => {
    if (!deck) return null;
    const passage = deck.cards && findPassage(deck.cards);
    return {sample: !passage, failed: !deck.cards, game: passage ?? samplePassage()};
  }));
}
