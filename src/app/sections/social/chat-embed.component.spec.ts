import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {MessageService} from 'stream-chat-angular';
import {environment} from '../../../environments/environment';
import {CardgameApiService} from '../../games/cardgame/cardgame-api.service';
import {CoverArtService} from '../read/book-cover/cover-art.service';
import {ReadService} from '../read/read.service';
import {SharedLinkService} from '../shared-link/shared-link.service';
import {AlmoMessageTextComponent} from './almo/almo-message-text.component';

describe('Stream message previews', () => {
  const id = '0198f1c2-8590-4000-8000-0123456789ab';

  function bubble() {
    const shares = {
      previewCard: jasmine.createSpy().and.returnValue(of({language: 'FR', word: {entry: 'mer', translations: ['sea']}})),
      previewDeck: jasmine.createSpy().and.returnValue(of({status: 'REVOKED', title: 'Old title'})),
    };
    const books = {getPublicBook: jasmine.createSpy().and.returnValue(throwError(() => new Error('offline')))};
    const art = {for: jasmine.createSpy().and.returnValue(null)};
    const games = {room: jasmine.createSpy().and.returnValue(of({status: 'LOBBY', players: [{}], seats: 4}))};
    TestBed.configureTestingModule({
      imports: [AlmoMessageTextComponent],
      providers: [
        {provide: SharedLinkService, useValue: shares},
        {provide: ReadService, useValue: books},
        {provide: CoverArtService, useValue: art},
        {provide: CardgameApiService, useValue: games},
        {provide: MessageService, useValue: {displayAs: 'text'}},
      ],
    });
    const fixture = TestBed.createComponent(AlmoMessageTextComponent);
    const root = fixture.nativeElement as HTMLElement;
    async function send(text: string, cid = 'private:friends', quote = false) {
      fixture.componentRef.setInput('message', {text, cid});
      fixture.componentRef.setInput('isQuoted', quote);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }
    return {root, send, shares, games, books, art};
  }

  it('keeps the caption, replaces a card on edit and drops the embed on a plain message', async () => {
    const {root, send, shares} = bubble();
    const url = environment.feUrl + '/c/' + id;
    await send('The coast\n' + url);
    expect(shares.previewCard).toHaveBeenCalledOnceWith(id);
    expect(root.textContent).toContain('The coast');
    expect(root.textContent).toContain('mer');
    expect(root.textContent).toContain('sea');
    expect(root.querySelector('app-chat-embed a')?.getAttribute('href')).toBe(url);
    await send(environment.feUrl + '/d/Abcd1234');
    expect(root.textContent).toContain('no longer shared');
    expect(root.textContent).not.toContain('Old title');
    expect(root.textContent).not.toContain('The coast');
    await send('Hi');
    expect(root.querySelector('app-chat-embed')).toBeNull();
    expect(root.textContent?.trim()).toBe('Hi');
  });

  it('prints a library cover by work even when the edition has no cover URL', async () => {
    const {root, send, books, art} = bubble();
    const book = {
      title: "Gulliver's Travels", author: 'Jonathan Swift', language: 'EN', cefrLevel: 'C1',
      coverUrl: null, workSlug: 'gullivers-travels', hook: 'A shipwrecked surgeon wakes up.',
    };
    books.getPublicBook.and.returnValue(of(book));
    art.for.and.returnValue({workSlug: book.workSlug, imageVersion: 'abc', focusX: 50, focusY: 0});
    const url = environment.feUrl + '/books/gullivers-travels-en-original';
    await send(url);
    expect(root.querySelector('a')?.href).toBe(url);
    expect(root.querySelector('.art-cover__image')?.getAttribute('src')).toContain('/gullivers-travels/image?v=abc');
    expect(root.querySelector('.label')?.textContent).toContain('English');
    expect(root.querySelector('.level')?.textContent).toBe('C1');
    expect(root.querySelector('.hook')?.textContent).toBe(book.hook);
    art.for.and.returnValue(null);
    books.getPublicBook.and.returnValue(of({...book, hook: null, levelProvisional: true}));
    await send(environment.feUrl + '/books/another-edition');
    expect(root.querySelector('.typographic-cover__initial')?.textContent).toBe('G');
    expect(root.querySelector('.level')).toBeNull();
    expect(root.querySelector('.hook')).toBeNull();
  });

  it('reads the table without joining and keeps a fallback link if a book cannot load', async () => {
    const {root, send, games} = bubble();
    await send(environment.feUrl + '/play/cardgame/' + id);
    expect(games.room).toHaveBeenCalledOnceWith(id);
    expect(root.textContent).toContain('1 of 4 seats taken');
    games.room.and.returnValue(of({status: 'ACTIVE'}));
    await send(environment.feUrl + '/play/cardgame/' + id.replace('ab', 'ac'));
    expect(root.textContent).toContain('In progress');
    const url = environment.feUrl + '/books/the-trial';
    await send(url);
    expect(root.textContent).toContain('Preview unavailable');
    expect(root.querySelector('a')?.getAttribute('href')).toBe(url);
  });

  it('leaves quotes and Almo messages with their existing renderers', async () => {
    const {root, send, shares} = bubble();
    const url = environment.feUrl + '/c/' + id;
    await send(url, 'private:friends', true);
    expect(root.querySelector('stream-message-text')).not.toBeNull();
    await send(url, 'private:almo_user_de');
    expect(root.querySelector('.almo-text')).not.toBeNull();
    expect(shares.previewCard).not.toHaveBeenCalled();
  });
});
