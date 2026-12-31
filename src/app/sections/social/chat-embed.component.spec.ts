import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {ChatClientService, MessageService} from 'stream-chat-angular';
import {environment} from '../../../environments/environment';
import {CardgameApiService} from '../../games/cardgame/cardgame-api.service';
import {CoverArtService} from '../read/book-cover/cover-art.service';
import {ReadService} from '../read/read.service';
import {SharedLinkService} from '../shared-link/shared-link.service';
import {AlmoMessageTextComponent} from './almo/almo-message-text.component';

describe('Stream message previews', () => {
  const id = '0198f1c2-8590-4000-8000-0123456789ab';

  function bubble() {
    const sendReaction = jasmine.createSpy().and.resolveTo({});
    const client = {userID: 'me', channel: jasmine.createSpy().and.returnValue({sendReaction})};
    const shares = {
      quiz: jasmine.createSpy().and.returnValue(of({language: 'FR', prompt: 'mer', reverse: false, choices: ['sea', 'tide', 'sand', 'bay']})),
      addCard: jasmine.createSpy().and.returnValue(of({added: 1})),
      previewCard: jasmine.createSpy().and.returnValue(of({language: 'FR', word: {entry: 'mer', translations: ['sea'], examples: []}})),
      previewDeck: jasmine.createSpy().and.returnValue(of({status: 'REVOKED', title: 'Old title'})),
    };
    const books = {getPublicPassage: jasmine.createSpy(), getPublicBook: jasmine.createSpy().and.returnValue(throwError(() => new Error('offline')))};
    const art = {for: jasmine.createSpy().and.returnValue(null)};
    const games = {createRoom: jasmine.createSpy(), room: jasmine.createSpy().and.returnValue(of({status: 'LOBBY', players: [{}], seats: 4}))};
    TestBed.configureTestingModule({
      imports: [AlmoMessageTextComponent],
      providers: [
        {provide: SharedLinkService, useValue: shares},
        {provide: ReadService, useValue: books},
        {provide: CoverArtService, useValue: art},
        {provide: CardgameApiService, useValue: games},
        {provide: ChatClientService, useValue: {chatClient: client}},
        {provide: MessageService, useValue: {displayAs: 'text'}},
      ],
    });
    const fixture = TestBed.createComponent(AlmoMessageTextComponent);
    const root = fixture.nativeElement as HTMLElement;
    async function send(text: string, cid = 'private:friends', quote = false, extra = {}) {
      fixture.componentRef.setInput('message', {text, cid, ...extra});
      fixture.componentRef.setInput('isQuoted', quote);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }
    return {root, fixture, send, client, sendReaction, shares, games, books, art};
  }

  it('checks a quiz only on tap, saves the card and starts over on a new round', async () => {
    const {root, fixture, send, shares, sendReaction} = bubble();
    const url = environment.feUrl + '/c/' + id + '?quiz=';
    await send('Guess!\n' + url + 1, 'self:me', false, {id: 'solo', user: {id: 'me'}});
    expect(root.textContent).toContain('Guess!');
    expect(root.querySelectorAll('.choice').length).toBe(4);
    expect(shares.previewCard).not.toHaveBeenCalled();
    root.querySelectorAll<HTMLButtonElement>('.choice')[1].click();
    fixture.detectChanges();
    expect(shares.previewCard).toHaveBeenCalledOnceWith(id);
    expect(root.querySelector('.correct')?.textContent).toContain('sea');
    expect(root.querySelector('.wrong')?.textContent).toContain('tide');
    root.querySelector<HTMLButtonElement>('.keep')!.click();
    fixture.detectChanges();
    expect(shares.addCard).toHaveBeenCalledOnceWith(id);
    expect(sendReaction).not.toHaveBeenCalled();
    expect(root.textContent).toContain('Added to my words');
    await send(url + 2);
    expect(root.querySelector('.correct')).toBeNull();
    root.querySelector<HTMLButtonElement>('.choice')!.click();
    fixture.detectChanges();
    expect(root.textContent).toContain('Correct!');
  });

  it('receives the friend’s answer on the original quiz and ignores other reactions and edited rounds', async () => {
    const {root, send, shares, sendReaction} = bubble();
    const url = environment.feUrl + '/c/' + id + '?quiz=16';
    const quiz = {id: 'm', user: {id: 'me'}};
    const reply = {type: 'quiz_answer', message_id: 'm', user: {id: 'pat', name: 'Pat'}, quiz_url: url, quiz_choice: 'bay'};
    const render = (latest_reactions: unknown[]) => send(url, 'private:private_123', false, {...quiz, latest_reactions});
    await render([{...reply, type: 'love'}, {...reply, user_id: 'me'}, {...reply, message_id: 'old'}, {...reply, quiz_url: url + '1'}]);
    expect(root.textContent).toContain('Waiting for an answer');
    expect(root.querySelector<HTMLButtonElement>('.choice')?.disabled).toBeTrue();
    expect(shares.previewCard).not.toHaveBeenCalled();
    await render([reply]);
    expect(root.textContent).toContain('Pat chose bay');
    expect(root.querySelector('.wrong')?.textContent).toContain('bay');
    expect(root.querySelector('.correct')?.textContent).toContain('sea');
    expect(root.querySelector('.keep')).toBeNull();
    expect(sendReaction).not.toHaveBeenCalled();
    await send(url + '1', 'private:private_123', false, {...quiz, latest_reactions: [reply]});
    expect(root.textContent).toContain('Waiting for an answer');
  });

  it('warns before sharing, retries network failure and restores the answer without resending', async () => {
    const {root, fixture, client, sendReaction, send} = bubble();
    const url = environment.feUrl + '/c/' + id + '?quiz=16';
    const quiz = {id: 'm', user: {id: 'pat'}};
    await send(url, 'private:private_123', false, quiz);
    expect(root.textContent).toContain('share your answer');
    sendReaction.and.rejectWith(new Error('offline'));
    const pick = async () => {
      root.querySelector<HTMLButtonElement>('.choice')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await pick();
    expect(root.textContent).toContain('Could not send');
    sendReaction.and.resolveTo({});
    await pick();
    expect(client.channel).toHaveBeenCalledWith('private', 'private_123');
    const reaction = {type: 'quiz_answer', quiz_url: url, quiz_choice: 'sea'};
    expect(sendReaction).toHaveBeenCalledWith('m', reaction);
    expect(root.textContent).toContain('Correct!');
    await send('hello');
    await send(url, 'private:private_123', false, {...quiz, own_reactions: [{...reaction, message_id: 'm', user_id: 'me'}]});
    expect(root.textContent).toContain('You chose sea');
    expect(root.textContent).toContain('Correct!');
    expect(sendReaction).toHaveBeenCalledTimes(2);
  });

  it('falls back to a card link when the round is no longer available', async () => {
    const {root, send, shares} = bubble();
    shares.quiz.and.returnValue(of(null));
    await send(environment.feUrl + '/c/' + id + '?quiz=3');
    expect(root.textContent).toContain('unavailable');
    expect(root.querySelector('.choice')).toBeNull();
    expect(shares.previewCard).not.toHaveBeenCalled();
  });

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

  it('sets the headword with its language, part of speech, meaning and first available sentence', async () => {
    const {root, send, shares} = bubble();
    const word = {
      entry: 'mer', partOfSpeech: 'NOUN', selectedSense: '1: sea', translations: ['sea'],
      examples: [{example: 'La mer est calme.'}], sourceContext: 'Une mer agitée.',
    };
    shares.previewCard.and.returnValue(of({language: 'FR', word}));
    await send(environment.feUrl + '/c/' + id);
    expect(root.querySelector('.label')?.textContent).toContain('French');
    expect(root.querySelector('.level')?.textContent).toBe('noun');
    expect(root.querySelector('.detail')?.textContent).toBe('sea');
    expect(root.querySelector('.example')?.textContent).toBe('La mer est calme.');
    shares.previewCard.and.returnValue(of({language: 'FR', word: {...word, examples: [], translations: []}}));
    await send(environment.feUrl + '/c/' + id.replace('ab', 'ac'));
    expect(root.querySelector('.detail')?.textContent).toBe('sea');
    expect(root.querySelector('.example')?.textContent).toBe(word.sourceContext);
  });

  it('counts the full deck, samples three pairs and clears them on revocation', async () => {
    const {root, send, shares} = bubble();
    const deck = {
      title: 'At sea', status: 'ACTIVE', language: 'FR',
      words: ['mer', 'sable', 'voile', 'écume'].map(entry => ({entry, translations: ['sea']})),
    };
    shares.previewDeck.and.returnValue(of(deck));
    await send(environment.feUrl + '/d/Abcd1234');
    expect(root.querySelector('.level')?.textContent).toBe('4 words');
    expect(root.querySelectorAll('.word-pair').length).toBe(3);
    expect(root.querySelector('.word-pair')?.textContent).toContain('sea');
    expect(root.textContent).not.toContain('écume');
    shares.previewDeck.and.returnValue(of({...deck, status: 'REVOKED'}));
    await send(environment.feUrl + '/d/Abcd1235');
    expect(root.querySelector('.sample')).toBeNull();
    expect(root.textContent).not.toContain('At sea');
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
    expect(root.querySelectorAll('.seats span').length).toBe(4);
    expect(root.querySelectorAll('.taken').length).toBe(1);
    games.room.and.returnValue(of({status: 'ACTIVE'}));
    await send(environment.feUrl + '/play/cardgame/' + id.replace('ab', 'ac'));
    expect(root.textContent).toContain('In progress');
    expect(root.querySelector('.seats')).toBeNull();
    games.room.and.returnValue(of({status: 'FINISHED'}));
    await send(environment.feUrl + '/play/cardgame/' + id);
    expect(root.textContent).toContain('Game over');
    const url = environment.feUrl + '/books/the-trial';
    await send(url);
    expect(root.textContent).toContain('Preview unavailable');
    expect(root.querySelector('a')?.getAttribute('href')).toBe(url);
  });

  it('attributes only a verified quotation and links to the highlighted passage', async () => {
    const {root, send, books} = bubble();
    const book = {title: 'Emma', author: 'Jane Austen', language: 'EN', hook: 'Not the quote', workSlug: 'emma'};
    books.getPublicPassage.and.returnValue(of({book, chapter: 'Chapter I', text: 'The real quote.'}));
    const url = environment.feUrl + '/books/emma-en/4?passage=The%20real%20quote.';
    await send(url);
    expect(books.getPublicPassage).toHaveBeenCalledOnceWith('emma-en', 4, 'The real quote.');
    expect(root.querySelector('.quotation')?.textContent).toBe('The real quote.');
    expect(root.querySelector('.chapter')?.textContent).toBe('Chapter I');
    expect(root.textContent).toContain('Jane Austen');
    expect(root.textContent).not.toContain(book.hook);
    expect(root.querySelector('a')?.href).toBe(url);
    books.getPublicPassage.and.returnValue(throwError(() => new Error('not found')));
    await send(url + 'invented');
    expect(root.querySelector('.quotation')).toBeNull();
    expect(root.textContent).not.toContain('invented');
  });

  it('respects a shared win and creates a fresh table only on an explicit rematch', async () => {
    const {root, send, games} = bubble();
    games.room.and.returnValue(of({
      status: 'FINISHED', seats: 3, result: {winners: [1, 2], levels: [9, 7, 8]},
      players: ['Olena', 'Marta', 'Ivan'].map((username, seat) => ({seat, username})),
    }));
    games.createRoom.and.returnValue(throwError(() => new Error('offline')));
    await send(environment.feUrl + '/play/cardgame/' + id + '?result=1');
    expect(root.querySelector('.label')?.textContent).toContain('Game results');
    expect(root.querySelectorAll('.winner').length).toBe(2);
    expect(root.querySelector('.winner')?.textContent).toContain('Ivan');
    expect(root.querySelector('.winner')?.textContent).toContain('Level 8');
    expect(games.createRoom).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('app-rematch button')!.click();
    expect(games.createRoom).toHaveBeenCalledOnceWith(3);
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
