import {ComponentFixture, TestBed} from '@angular/core/testing';
import {CardDef, CardIndex, Decision, GameAction, GameView, PlayerView, Room, UpdateFrame} from './cardgame.models';
import {AutopilotChange, CardgameTableComponent} from './cardgame-table.component';

function def(id: string, name: string, type: CardDef['type'], extra: Partial<CardDef> = {}): CardDef {
  return {id, name, type, deck: 'book', set: 'core', ...extra};
}

const CARDS: CardIndex = new Map([
  def('ray_gun', 'Ray Gun', 'gear', {bonus: 3, slot: 'gear'}),
  def('trench_coat', 'Trench Coat', 'gear', {bonus: 2, slot: 'gear'}),
  def('spoiler', 'Spoiler', 'curse', {rules_text: 'Lose a level.'}),
  def('paper_cut', 'Paper Cut', 'monster', {level: 1, treasure: 1, levels_won: 1}),
  def('critic', 'Critic', 'role', {passive_text: 'Wins ties.'}),
].map(card => [card.id, card]));

const ROOM: Room = {
  id: 'room', status: 'ACTIVE', seats: 3, hostSeat: 0, youSeat: 2, createdAt: '2026-12-02T00:10:00Z', result: null,
  players: [
    {seat: 0, userId: 'u0', username: 'olena', avatarUrl: null, bot: false},
    {seat: 1, userId: null, username: 'Bot 1', avatarUrl: null, bot: true},
    {seat: 2, userId: 'u2', username: 'taras', avatarUrl: null, bot: false},
  ],
};

function player(seat: number, extra: Partial<PlayerView> = {}): PlayerView {
  return {
    seat, level: 1, handCount: 3, hand: null, gear: [], gearBonus: 0, roles: [], attached: [], statuses: [],
    objectiveCount: 2, completed: [], ...extra,
  };
}

function view(extra: Partial<GameView> = {}): GameView {
  return {
    you: {seat: 2, level: 2, hand: [{card: 10, def: 'ray_gun'}, {card: 11, def: 'spoiler'}], objectives: [], handLimit: 6, topBook: null},
    players: [
      player(0, {level: 4, gear: [{card: 40, def: 'trench_coat', boost: null, permit: false, active: false, bonus: 2}], gearBonus: 0,
        roles: [{card: 41, def: 'critic'}], statuses: [{name: 'fight_modifier', amount: -5}]}),
      player(1),
      player(2, {level: 2, handCount: 2}),
    ],
    turn: 3, activeSeat: 2, firstSeat: 0, phase: 'PREPARE', bookDeckCount: 70, treasureDeckCount: 60,
    bookDiscard: [{card: 50, def: 'spoiler'}], treasureDiscard: [], activeEvents: [], fight: null,
    waitingFor: 2, waitingKind: 'PREPARE', finalRound: false, result: null,
    ...extra,
  };
}

function frame(decision: Decision | null, extra: Partial<UpdateFrame> = {}): UpdateFrame {
  return {type: 'update', gameId: 'room', seq: 5, events: [], view: view(), decision, waitingFor: decision ? 2 : 0, interrupts: [], ...extra};
}

const PREPARE: Decision = {
  id: 9, kind: 'PREPARE', context: {},
  legalActions: [{type: 'equip', card: 10}, {type: 'play_card', card: 11, targets: {seat: 0}}, {type: 'open_book'}],
};

describe('CardgameTableComponent', () => {
  let fixture: ComponentFixture<CardgameTableComponent>;
  let element: HTMLElement;
  let acted: GameAction[];
  let interrupted: GameAction[];
  let autopilot: AutopilotChange[];

  function render(update: UpdateFrame, inputs: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(CardgameTableComponent);
    fixture.componentRef.setInput('update', update);
    fixture.componentRef.setInput('room', inputs['room'] ?? ROOM);
    fixture.componentRef.setInput('cards', CARDS);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    acted = [];
    interrupted = [];
    autopilot = [];
    fixture.componentInstance.autopilot.subscribe(change => autopilot.push(change));
    fixture.componentInstance.act.subscribe(action => acted.push(action));
    fixture.componentInstance.interrupt.subscribe(action => interrupted.push(action));
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
  }

  const barButtons = () => [...element.querySelectorAll<HTMLButtonElement>('.bar-buttons button')];
  const playable = () => [...element.querySelectorAll<HTMLButtonElement>('.slot.playable')];
  const menuItems = () => [...element.querySelectorAll<HTMLButtonElement>('.action-menu .menu-item')];

  it('asks the question and offers exactly one primary button', () => {
    render(frame(PREPARE));
    expect(element.querySelector('.prompt')?.textContent).toBe('Phase 1: prepare, then open a book');
    expect(barButtons().map(button => button.textContent.trim())).toEqual(['Open a book']);
    expect(element.querySelectorAll('.bar-buttons .primary-action').length).toBe(1);

    barButtons()[0].click();
    expect(acted).toEqual([{type: 'open_book'}]);
  });

  it('raises the cards that can be played and names them for a screen reader', () => {
    render(frame(PREPARE));
    expect(playable().map(button => button.getAttribute('aria-label'))).toEqual(['Ray Gun: 1 action available', 'Spoiler: 1 action available']);
    expect(element.querySelector('.own-level .track')?.getAttribute('aria-label')).toBe('Level 2 of 10');
  });

  it('lists a card’s actions on a click and plays nothing until one is chosen', () => {
    render(frame(PREPARE));
    playable()[0].click();
    fixture.detectChanges();

    expect(acted).toEqual([]);
    expect(menuItems().map(item => item.textContent.trim())).toEqual(['Equip Ray Gun', 'Not now']);
    expect(element.querySelector('.menu-title')?.textContent).toBe('Ray Gun');

    menuItems()[0].click();
    fixture.detectChanges();
    expect(acted).toEqual([{type: 'equip', card: 10}]);
    expect(element.querySelector('.action-menu')).toBeNull();
  });

  it('closes the menu on Escape', () => {
    render(frame(PREPARE));
    playable()[1].click();
    fixture.detectChanges();
    expect(menuItems()[0].textContent.trim()).toBe('Curse olena with Spoiler');

    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    fixture.detectChanges();
    expect(element.querySelector('.action-menu')).toBeNull();
    expect(acted).toEqual([]);
  });

  it('says who the table is waiting for when it is not the viewer’s decision', () => {
    render(frame(null));
    expect(element.querySelector('.prompt')?.textContent).toBe('Waiting for olena…');
    expect(barButtons()).toEqual([]);
    expect(playable()).toEqual([]);
  });

  it('sends a card played out of turn as an interrupt', () => {
    const curse: GameAction = {type: 'play_card', card: 11, targets: {seat: 0}};
    render(frame(null, {interrupts: [curse]}));
    expect(element.querySelector('.prompt')?.textContent).toBe('Waiting for olena… It is not your turn, but you may play a raised card.');

    playable()[0].click();
    fixture.detectChanges();
    menuItems()[0].click();

    expect(interrupted).toEqual([curse]);
    expect(acted).toEqual([]);
  });

  it('holds every control while an answer is on its way', () => {
    render(frame(PREPARE), {busy: true});
    expect(barButtons().every(button => button.disabled)).toBeTrue();
    expect(playable().every(button => button.disabled)).toBeTrue();
  });

  it('shows the other players with level, power, gear and status, the viewer left out', () => {
    render(frame(PREPARE));
    const opponents = [...element.querySelectorAll<HTMLElement>('.opponent')];
    expect(opponents.map(opponent => opponent.querySelector('.username')?.textContent)).toEqual(['olena', 'Bot 1']);
    expect(opponents[0].querySelector('.level-number')?.textContent).toBe('4');
    expect(opponents[0].querySelector('.chip.role')?.textContent).toBe('Critic');
    expect(opponents[0].querySelector('.chip.gear')?.classList).toContain('inactive');
    expect(opponents[0].querySelector('.chip.status')?.textContent).toBe('−5 next fight');
    expect(opponents[0].querySelectorAll('.pip.reached').length).toBe(4);
  });

  it('shows the fight with both totals', () => {
    render(frame(null, {view: view({fight: {
      fighter: 0, helpers: [{seat: 1, treasure: 1, noReward: false}],
      modifiers: [{card: 109, def: 'spoiler', side: 'MONSTERS', amount: 2, by: 2}, {side: 'FIGHTER', amount: 1, by: 0}],
      monsters: [{key: 0, card: 7, def: 'paper_cut', level: 6, treasure: 2, enhancers: [{card: 119, def: 'ray_gun'}], isCopy: true}],
      fighters: 14, monstersTotal: 16, doubleDown: true, toAct: 1, step: 'actions', cardsPlayed: {}, monsterSideSeats: [2],
    }})}));
    const fight = element.querySelector<HTMLElement>('.fight');
    expect([...(fight?.querySelectorAll('.total') ?? [])].map(total => total.textContent)).toEqual(['14', '16']);
    expect(fight?.querySelector('.totals')?.getAttribute('aria-label')).toBe('14 against 16');
    expect(fight?.querySelector('.side-name')?.textContent).toBe('olena');
    expect(fight?.textContent).toContain('Bot 1 helps for 1 treasure');
    expect(fight?.textContent).toContain('Doubled down');
    expect(fight?.textContent).toContain('Bot 1 to act');
    expect(fight?.querySelector('.level')?.textContent).toBe('6');
    expect(fight?.querySelector('.fight-monsters .note')?.textContent).toBe('A copy · Ray Gun');
    expect(fight?.querySelector('.monsters-side')?.textContent).toContain('+2 Spoiler · taras');
    expect(fight?.querySelector('.side')?.textContent).toContain('+1 A card discarded by the Critic · olena');
  });

  it('opens a discard pile to look through', () => {
    render(frame(PREPARE));
    element.querySelector<HTMLButtonElement>('.pile-button:not([disabled])')?.click();
    fixture.detectChanges();
    const dialog = element.querySelector('.pile-dialog');
    expect(dialog?.querySelector('h2')?.textContent.trim()).toBe('Book discard');
    expect(dialog?.querySelector('.name')?.textContent).toBe('Spoiler');
  });

  it('writes the log latest first and announces the newest line', () => {
    render(frame(PREPARE), {log: [
      {id: 1, seq: 4, event: {type: 'turn_started', seat: 2, turn: 3}},
      {id: 2, seq: 5, event: {type: 'die_rolled', seat: 0, roll: 5, purpose: 'run_away'}},
    ]});
    const latest = element.querySelector('.latest');
    expect(latest?.getAttribute('aria-live')).toBe('polite');
    expect(latest?.textContent.trim()).toBe('olena rolls 5 to run away.');
    expect(latest?.classList).toContain('tone-roll');
    expect([...element.querySelectorAll('.log-list li')].map(line => line.textContent)).toEqual(['olena rolls 5 to run away.', 'Turn 3: taras.']);
  });

  const click = (text: string) => {
    const button = [...element.querySelectorAll<HTMLButtonElement>('button')].find(candidate => candidate.textContent.trim() === text);
    expect(button).withContext(text).toBeDefined();
    button?.click();
    fixture.detectChanges();
  };
  const withGear = (extra: Partial<GameView> = {}) => {
    const table = view(extra);
    table.players[2].gear = [{card: 30, def: 'ray_gun', boost: null, permit: false, active: true, bonus: 3}];
    return table;
  };

  it('builds a trade from ticked gear and sends it as the answer to the viewer’s own decision', () => {
    render(frame(PREPARE, {view: withGear()}));
    click('Propose a trade');
    expect([...element.querySelectorAll('.trade-partner')].map(partner => partner.textContent)).toEqual(['olena', 'Bot 1']);
    expect(element.querySelector('.trade-partner.chosen')?.textContent).toBe('olena');
    const offer = [...element.querySelectorAll<HTMLButtonElement>('.trade-foot button')][0];
    expect(offer.disabled).toBeTrue();
    expect(element.querySelector('.trade-foot .own-note')?.textContent).toBe('Tick at least one piece of gear, yours or theirs.');

    const ticks = [...element.querySelectorAll<HTMLInputElement>('.trade .tick input')];
    expect(ticks.length).toBe(2);
    ticks.forEach(tick => tick.click());
    fixture.detectChanges();
    expect(element.querySelector('.trade-foot .own-note')?.textContent).toBe('Offer olena Ray Gun for Trench Coat');

    click('Offer');
    expect(acted).toEqual([{type: 'propose_trade', to: 0, give: [30], take: [40]}]);
    expect(interrupted).toEqual([]);
    expect(element.querySelector('.trade')).toBeNull();
  });

  it('offers a trade only to players with gear when the viewer has none to give', () => {
    render(frame(PREPARE));
    click('Propose a trade');
    expect([...element.querySelectorAll('.trade-partner')].map(partner => partner.textContent)).toEqual(['olena']);
  });

  it('sends a trade out of turn as an interrupt', () => {
    render(frame(null, {view: withGear({activeSeat: 0, waitingFor: 0})}));
    click('Propose a trade');
    element.querySelector<HTMLInputElement>('.trade .tick input')?.click();
    fixture.detectChanges();
    click('Offer');
    expect(interrupted).toEqual([{type: 'propose_trade', to: 0, give: [30], take: []}]);
    expect(acted).toEqual([]);
  });

  it('greys the trade control and says why during a fight, and when nobody has gear', () => {
    render(frame(null, {view: withGear({waitingKind: 'FIGHT_ACTION'})}));
    const trade = () => [...element.querySelectorAll<HTMLButtonElement>('.own-controls button')].find(button => button.textContent.trim() === 'Propose a trade');
    expect(trade()?.disabled).toBeTrue();
    expect(element.querySelector('.own-head > .own-note')?.textContent).toContain('A trade waits for a quiet moment');

    const bare = view();
    bare.players[0].gear = [];
    render(frame(PREPARE, {view: bare}));
    expect(trade()?.disabled).toBeTrue();
    expect(element.querySelector('.own-head > .own-note')?.textContent).toBe('Nobody has gear on the table to trade.');
  });

  it('lets the viewer step away and come back, with a banner while a bot plays the seat', () => {
    render(frame(PREPARE));
    expect(element.querySelector('.autopilot-banner')).toBeNull();
    click('Step away');
    expect(autopilot).toEqual([{seat: 2, on: true}]);

    const away = {...ROOM, players: ROOM.players.map(player => (player.seat === 2 ? {...player, bot: true} : player))};
    render(frame(PREPARE), {room: away});
    expect(element.querySelector('.autopilot-banner')?.textContent).toContain('A bot is playing your seat');
    expect([...element.querySelectorAll('.own-controls button')].map(button => button.textContent.trim())).toEqual(['Propose a trade']);
    click('I am back');
    expect(autopilot).toEqual([{seat: 2, on: false}]);
  });

  it('lets the host put a bot on a member’s seat and hand it back, and never on a bot’s own seat', () => {
    const hosting = {...ROOM, hostSeat: 2};
    render(frame(PREPARE), {room: hosting});
    expect([...element.querySelectorAll('.seat-control')].map(control => control.textContent.trim())).toEqual(['Let a bot play for olena']);
    click('Let a bot play for olena');
    expect(autopilot).toEqual([{seat: 0, on: true}]);

    render(frame(PREPARE), {room: {...hosting, players: hosting.players.map(player => (player.seat === 0 ? {...player, bot: true} : player))}});
    expect(element.querySelector('.opponent .markers')?.textContent).toContain('Bot playing');
    click('Hand the seat back');
    expect(autopilot).toEqual([{seat: 0, on: false}]);

    render(frame(PREPARE));
    expect(element.querySelector('.seat-control')).toBeNull();
    render(frame(PREPARE, {view: view({result: {winners: [0], reason: 'clock'}})}), {room: hosting});
    expect(element.querySelector('.seat-control')).toBeNull();
  });

  it('unfolds a player’s gear on a tap', () => {
    render(frame(PREPARE));
    const olena = element.querySelector<HTMLElement>('.opponent');
    const toggle = olena?.querySelector<HTMLButtonElement>('.more-toggle');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    toggle?.click();
    fixture.detectChanges();
    expect(olena?.classList).toContain('open');
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelectorAll('.more-toggle').length).toBe(1);
  });

  it('tells a spectator that hands stay hidden', () => {
    render(frame(null, {view: view({you: null})}));
    expect(element.querySelector('.spectator-note')).not.toBeNull();
    expect(element.querySelectorAll('.opponent').length).toBe(3);
  });
});
