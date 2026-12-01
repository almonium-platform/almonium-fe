import {ComponentFixture, TestBed} from '@angular/core/testing';
import {CardgameCardComponent, cardEyebrow, cardFoot, genreName} from './cardgame-card.component';
import {CardDef} from './cardgame.models';

function def(extra: Partial<CardDef> & Pick<CardDef, 'id' | 'name' | 'type'>): CardDef {
  return {deck: 'book', set: 'core', ...extra};
}

const PAPER_CUT = def({
  id: 'paper_cut', name: 'Paper Cut', type: 'monster', level: 1, genre: 'thriller', treasure: 1, levels_won: 1,
  trait_text: null, penalty_text: 'Discard 1 card.',
});
const STAFF = def({id: 'staff_of_shushing', name: 'Staff of Shushing', type: 'gear', bonus: 4, slot: 'gear', slots_used: 1, only_for: 'librarian', gold: 400});

describe('CardgameCardComponent', () => {
  let fixture: ComponentFixture<CardgameCardComponent>;
  let element: HTMLElement;

  function render(inputs: Record<string, unknown>): void {
    fixture = TestBed.createComponent(CardgameCardComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
  }

  it('sets a monster on the dark ground with its level, penalty, reward and drawing', () => {
    render({card: PAPER_CUT});
    expect(element.querySelector('.face.monster')).not.toBeNull();
    expect(element.querySelector('.level')?.textContent).toBe('1');
    expect(element.querySelector('.name')?.textContent).toBe('Paper Cut');
    expect(element.querySelector('.eyebrow')?.textContent).toBe('Monster · Thriller');
    expect(element.querySelector('.penalty')?.textContent).toContain('If you lose');
    expect(element.querySelector('.penalty')?.textContent).toContain('Discard 1 card.');
    expect(element.querySelector('.foot')?.textContent).toBe('1 treasure · 1 level');
    expect(element.querySelector('img.art')?.getAttribute('src')).toBe('assets/img/cardgame/paper_cut.webp');
  });

  it('asks for no drawing where none exists, and shows the fight’s level and treasure over the printed ones', () => {
    render({card: def({id: 'clone', name: 'Clone', type: 'monster', level: null, treasure: 2, levels_won: 2}), level: 9, treasure: 3});
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('.level')?.textContent).toBe('9');
    expect(element.querySelector('.foot')?.textContent).toBe('3 treasures · 2 levels');
  });

  it('shows a question mark for a level that is not set yet', () => {
    render({card: def({id: 'clone', name: 'Clone', type: 'monster', level: null}), level: null});
    expect(element.querySelector('.level')?.textContent).toBe('?');
  });

  it('sets any other card as a light card with an eyebrow, a figure and a foot line', () => {
    render({card: STAFF, size: 'table', note: 'with Annotation', bonus: 6});
    expect(element.querySelector('.face.light')).not.toBeNull();
    expect(element.querySelector('.eyebrow')?.textContent).toBe('Gear +4');
    expect(element.querySelector('.figure')?.textContent).toBe('+6');
    expect(element.querySelector('.note')?.textContent).toBe('with Annotation');
    expect(element.querySelector('.foot')?.textContent).toBe('Only for Librarian · 400 gold');
    expect((fixture.nativeElement as HTMLElement).classList).toContain('size-table');
  });

  it('prints both lines of a role', () => {
    render({card: def({id: 'critic', name: 'Critic', type: 'role', passive_text: 'Wins ties.', paid_text: 'Discard up to three cards.'})});
    expect([...element.querySelectorAll('.text')].map(line => line.textContent)).toEqual(['Wins ties.', 'Discard up to three cards.']);
  });

  it('shows a chip with the name and the figure at mini size', () => {
    render({card: STAFF, size: 'mini'});
    expect(element.querySelector('.mini-name')?.textContent).toBe('Staff of Shushing');
    expect(element.querySelector('.mini-figure')?.textContent).toBe('+4');
  });

  it('shows its back when face down or when the card is unknown', () => {
    render({card: STAFF, faceDown: true});
    expect(element.querySelector('.back')).not.toBeNull();
    expect(element.textContent.trim()).toBe('');
    render({card: null});
    expect(element.querySelector('.back')).not.toBeNull();
  });

  it('names every kind of card', () => {
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'gear', bonus: 1, slot: 'trinket'}))).toBe('Trinket +1');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'gear', bonus: 0, slot: 'none'}))).toBe('Gear');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'boost', bonus: 2}))).toBe('Boost +2');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'special', subtype: 'one_shot'}))).toBe('One-shot');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'special', subtype: 'enhancer'}))).toBe('Enhancer');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'special', subtype: 'attached'}))).toBe('Stays on the table');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'special', subtype: 'special'}))).toBe('Special');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'curse', kind: 'instant'}))).toBe('Curse');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'curse', kind: 'lingering'}))).toBe('Lingering curse');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'curse', kind: 'junk'}))).toBe('Junk curse');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'role'}))).toBe('Role');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'event'}))).toBe('Event');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'objective'}))).toBe('Objective');
    expect(cardEyebrow(def({id: 'a', name: 'A', type: 'monster'}))).toBe('Monster');
  });

  it('writes the foot line from the facts a card has', () => {
    expect(cardFoot(def({id: 'a', name: 'A', type: 'gear', slot: 'gear', slots_used: 2, genre: 'scifi', gold: 600}))).toBe('2 slots · Sci-fi · 600 gold');
    expect(cardFoot(def({id: 'a', name: 'A', type: 'gear', slot: 'none', slots_used: 0, gold: 400}))).toBe('No slot · 400 gold');
    expect(cardFoot(def({id: 'a', name: 'A', type: 'boost', gold: 200}))).toBe('200 gold');
    expect(cardFoot(def({id: 'a', name: 'A', type: 'special', timing_text: 'During any fight'}))).toBe('During any fight');
    expect(cardFoot(def({id: 'a', name: 'A', type: 'curse', opened_text: 'It hits you.'}))).toBe('Opened from a book: It hits you.');
    expect(cardFoot(def({id: 'a', name: 'A', type: 'event'}))).toBe('');
    expect(genreName('fantasy')).toBe('Fantasy');
    expect(genreName('western')).toBe('Western');
    expect(genreName(null)).toBe('');
  });
});
