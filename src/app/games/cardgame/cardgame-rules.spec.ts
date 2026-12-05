import {
  CardDef, CardIndex, Decision, DecisionContext, DecisionKind, GameAction, GameEvent, GameView, PlayerView, Room,
} from './cardgame.models';
import {
  canProposeTrade, cardName, describeAction, describeDecision, describeEffects, describeEvent, describeRejection, describeResult,
  describeStatus, describeWaiting, eventTone, groupActionList, groupActions, ownCards, playerPower, primaryAction,
  rotateSeats, seatName, visibleCards,
} from './cardgame-rules';

function def(id: string, name: string, type: CardDef['type'], extra: Partial<CardDef> = {}): CardDef {
  return {id, name, type, deck: 'book', set: 'core', ...extra};
}

const CARDS: CardIndex = new Map([
  def('paper_cut', 'Paper Cut', 'monster', {level: 1}),
  def('wedding_crasher', 'Wedding Crasher', 'monster', {level: 4}),
  def('silverfish', 'Silverfish', 'monster', {level: 2}),
  def('red_herring', 'Red Herring', 'monster', {level: 6}),
  def('spoiler', 'Spoiler', 'curse'),
  def('unreturned_book', 'Unreturned Book', 'curse', {kind: 'junk', effects: [{id: 'junk', remove_cost_gold: 300}]}),
  def('space_bureaucrat', 'Space Bureaucrat', 'monster', {level: 8, abilities: [{id: 'toll', gold: 500}]}),
  def('plot_armour', 'Plot Armour', 'special', {subtype: 'one_shot'}),
  def('second_draft', 'Second Draft', 'special', {subtype: 'one_shot'}),
  def('chain_letter', 'Chain Letter', 'curse', {kind: 'junk'}),
  def('ray_gun', 'Ray Gun', 'gear'),
  def('jetpack', 'Jetpack', 'gear'),
  def('trench_coat', 'Trench Coat', 'gear'),
  def('throne_of_overdue_books', 'Throne of Overdue Books', 'gear'),
  def('poison_pen', 'Poison Pen', 'gear'),
  def('annotation', 'Annotation', 'boost'),
  def('dramatic_pause', 'Dramatic Pause', 'special', {subtype: 'one_shot'}),
  def('annotated_edition', 'Annotated Edition', 'special', {subtype: 'enhancer'}),
  def('nullifier', 'Nullifier', 'special'),
  def('reflect', 'Reflect', 'special'),
  def('dead_end', 'Dead End', 'special'),
  def('poetic_licence', 'Poetic Licence', 'special'),
  def('payback', 'Payback', 'special'),
  def('cameo', 'Cameo', 'special'),
  def('tame', 'Tame', 'special'),
  def('turn_the_page', 'Turn the Page', 'special'),
  def('emergency_exit', 'Emergency Exit', 'special'),
  def('special_permission', 'Special Permission', 'special'),
  def('mixed_reviews', 'Mixed Reviews', 'special', {
    effects: [{
      id: 'choose_one',
      options: [[{id: 'gain_levels', count: 1, max_level: 8}], [{id: 'lose_levels', count: 1, target: 'chosen_player'}]],
    }],
  }),
  def('critic', 'Critic', 'role'),
  def('poet', 'Poet', 'role'),
  def('editor', 'Editor', 'role'),
  def('librarian', 'Librarian', 'role'),
  def('bookseller', 'Bookseller', 'role'),
  def('ghostwriter', 'Ghostwriter', 'role'),
  def('silence_please', 'Silence, Please', 'event'),
  def('objective_beat_two_same_genre', 'Beat two monsters of the same genre.', 'objective'),
].map(card => [card.id, card]));

const ROOM: Room = {
  id: 'room', status: 'ACTIVE', seats: 4, hostSeat: 0, youSeat: 3, createdAt: '2026-12-02T00:10:00Z', result: null,
  players: [
    {seat: 0, userId: 'u0', username: 'olena', avatarUrl: null, bot: false},
    {seat: 1, userId: null, username: 'Bot 1', avatarUrl: null, bot: true},
    {seat: 2, userId: null, username: 'Bot 2', avatarUrl: null, bot: true},
    {seat: 3, userId: 'u3', username: 'taras', avatarUrl: null, bot: false},
  ],
};

function player(seat: number, extra: Partial<PlayerView> = {}): PlayerView {
  return {
    seat, level: 1, handCount: 0, hand: null, gear: [], gearBonus: 0, roles: [], attached: [], statuses: [],
    objectiveCount: 2, completed: [], ...extra,
  };
}

/** Seat 3 is the viewer. Instance ids: hand 10-29, own table 30-39, seat 0's table 40-49. */
function view(extra: Partial<GameView> = {}): GameView {
  return {
    you: {
      seat: 3, level: 2, handLimit: 6, topBook: null,
      hand: [
        {card: 10, def: 'ray_gun'}, {card: 11, def: 'jetpack'}, {card: 12, def: 'dramatic_pause'},
        {card: 13, def: 'annotated_edition'}, {card: 14, def: 'spoiler'}, {card: 15, def: 'silverfish'},
        {card: 16, def: 'red_herring'}, {card: 17, def: 'annotation'}, {card: 18, def: 'nullifier'},
        {card: 19, def: 'poetic_licence'}, {card: 20, def: 'critic'}, {card: 21, def: 'unreturned_book'},
        {card: 22, def: 'payback'}, {card: 23, def: 'mixed_reviews'}, {card: 24, def: 'cameo'},
        {card: 25, def: 'reflect'}, {card: 26, def: 'dead_end'}, {card: 27, def: 'turn_the_page'},
        {card: 28, def: 'poison_pen'}, {card: 29, def: 'paper_cut'},
      ],
      objectives: [{card: 60, def: 'objective_beat_two_same_genre'}],
    },
    players: [
      player(0, {gear: [{card: 40, def: 'ray_gun', boost: null, permit: false, active: true, bonus: 3}], gearBonus: 3}),
      player(1),
      player(2),
      player(3, {
        level: 2,
        gear: [
          {card: 30, def: 'trench_coat', boost: null, permit: false, active: true, bonus: 2},
          {card: 31, def: 'throne_of_overdue_books', boost: null, permit: false, active: true, bonus: 5},
        ],
        gearBonus: 7,
        roles: [{card: 32, def: 'poet'}],
      }),
    ],
    turn: 9, activeSeat: 3, firstSeat: 3, phase: 'PREPARE', bookDeckCount: 75, treasureDeckCount: 71,
    bookDiscard: [], treasureDiscard: [], activeEvents: [], fight: null,
    waitingFor: 3, waitingKind: 'PREPARE', finalRound: false, result: null,
    ...extra,
  };
}

function fight(fighter = 3): GameView {
  return view({
    fight: {
      fighter, helpers: [], fighters: 9, monstersTotal: 5, doubleDown: false, toAct: 3, step: 'actions',
      cardsPlayed: {}, monsterSideSeats: [],
      modifiers: [{card: 109, def: 'plot_armour', side: 'FIGHTER', amount: 3, by: 3}, {side: 'FIGHTER', amount: 1, by: 3}],
      monsters: [
        {key: 0, card: 7, def: 'wedding_crasher', level: 4, treasure: 2, enhancers: [{card: 119, def: 'annotated_edition'}], isCopy: false},
        {key: 2, card: 8, def: 'paper_cut', level: 1, treasure: 1, enhancers: [], isCopy: false},
        {key: 3, card: 9, def: 'space_bureaucrat', level: 8, treasure: 3, enhancers: [], isCopy: false},
      ],
    },
  });
}

function decision(kind: DecisionKind, legalActions: GameAction[] = [], context: DecisionContext = {}): Decision {
  return {id: 1, kind, legalActions, context};
}

function label(action: GameAction, kind: DecisionKind, context: DecisionContext = {}, table: GameView = view()): string {
  return describeAction(action, table, CARDS, decision(kind, [action], context), ROOM);
}

describe('cardgame rules', () => {
  describe('names', () => {
    it('names a seat by its username and falls back to its number', () => {
      expect(seatName(ROOM, 0)).toBe('olena');
      expect(seatName(ROOM, 5)).toBe('Seat 6');
      expect(seatName(null, 1)).toBe('Seat 2');
      expect(seatName(ROOM, null)).toBe('someone');
    });

    it('names a card from the card data, an unknown one from its id, and a hidden one as "a card"', () => {
      expect(cardName(CARDS, 'ray_gun')).toBe('Ray Gun');
      expect(cardName(CARDS, 'book_cart')).toBe('Book cart');
      expect(cardName(CARDS, null)).toBe('a card');
      expect(cardName(CARDS, 'objective_beat_two_same_genre')).toBe('Beat two monsters of the same genre');
    });

    it('finds every visible card instance', () => {
      const seen = visibleCards(view({
        bookDiscard: [{card: 70, def: 'spoiler'}],
        treasureDiscard: [{card: 71, def: 'jetpack'}],
        activeEvents: [{card: 72, def: 'silence_please', openedBy: 1, rule: 'no_curses'}],
      }));
      expect(seen.get(10)).toBe('ray_gun');
      expect(seen.get(30)).toBe('trench_coat');
      expect(seen.get(32)).toBe('poet');
      expect(seen.get(40)).toBe('ray_gun');
      expect(seen.get(60)).toBe('objective_beat_two_same_genre');
      expect(seen.get(70)).toBe('spoiler');
      expect(seen.get(71)).toBe('jetpack');
      expect(seen.get(72)).toBe('silence_please');
    });

    it('finds the monsters, enhancers and one-shots of a fight, and skips a bonus with no card', () => {
      const seen = visibleCards(fight());
      expect(seen.get(7)).toBe('wedding_crasher');
      expect(seen.get(119)).toBe('annotated_edition');
      expect(seen.get(109)).toBe('plot_armour');
      expect(seen.has(undefined as unknown as number)).toBeFalse();
    });
  });

  describe('describeAction', () => {
    it('labels table management', () => {
      expect(label({type: 'equip', card: 10}, 'PREPARE')).toBe('Equip Ray Gun');
      expect(label({type: 'equip', card: 11, replaces: 30}, 'PREPARE')).toBe('Equip Jetpack, replacing Trench Coat');
      expect(label({type: 'equip', card: 10, replaces: null}, 'SETUP', {for: 'starting_table'})).toBe('Equip Ray Gun');
      expect(label({type: 'unequip', card: 30}, 'END_TURN')).toBe('Take Trench Coat back into your hand');
      expect(label({type: 'attach_boost', boost: 17, gear: 30}, 'PREPARE')).toBe('Attach Annotation to Trench Coat');
      expect(label({type: 'play_role', card: 20}, 'PREPARE')).toBe('Become the Critic');
      expect(label({type: 'play_role', card: 20, replaces: 32}, 'PREPARE')).toBe('Become the Critic in place of the Poet');
    });

    it('labels selling and paying', () => {
      expect(label({type: 'sell', cards: [31, 30]}, 'PREPARE')).toBe('Sell Throne of Overdue Books and Trench Coat for a level');
      expect(label({type: 'sell', cards: [31, 30, 10]}, 'END_TURN'))
        .toBe('Sell Throne of Overdue Books, Trench Coat and Ray Gun for a level');
      expect(label({type: 'sell', cards: [31], doubled: 31}, 'PREPARE'))
        .toBe('Sell Throne of Overdue Books for a level, Throne of Overdue Books at double value');
      expect(label({type: 'pay_gold', cards: [30], forCard: 21}, 'PREPARE')).toBe('Pay 300 gold with Trench Coat to get rid of Unreturned Book');
      expect(label({type: 'pay_gold', cards: [30], forCard: 14}, 'PREPARE')).toBe('Pay with Trench Coat to get rid of Spoiler');
      expect(label({type: 'pay_gold', cards: [30], forCard: 999}, 'PREPARE')).toBe('Pay with Trench Coat');
      expect(label({type: 'pay_gold', cards: [30, 10], forCard: 9}, 'PAY_TOLL', {monster: 'space_bureaucrat'}, fight()))
        .toBe('Pay Space Bureaucrat’s toll of 500 gold with Trench Coat and Ray Gun');
      expect(label({type: 'pay_gold', cards: [30], forCard: 99}, 'PASS_OR_FIGHT', {monster: 'space_bureaucrat'}))
        .toBe('Pay Space Bureaucrat’s toll of 500 gold with Trench Coat');
      expect(label({type: 'pay_gold', cards: [30], forCard: 99}, 'PAY_TOLL', {monster: 'paper_cut'})).toBe('Pay Paper Cut’s toll with Trench Coat');
      expect(label({type: 'pay_gold', cards: [30], forCard: 99}, 'PAY_TOLL', {})).toBe('Pay the toll with Trench Coat');
    });

    it('labels the turn actions', () => {
      expect(label({type: 'open_book'}, 'PREPARE')).toBe('Open a book');
      expect(label({type: 'second_draw'}, 'PHASE_THREE')).toBe('Draw a second book');
      expect(label({type: 'look_for_trouble', monster: 29}, 'PHASE_THREE')).toBe('Look for trouble with Paper Cut');
      expect(label({type: 'double_down', declare: true}, 'DOUBLE_DOWN')).toBe('Double down');
      expect(label({type: 'double_down', declare: false}, 'DOUBLE_DOWN')).toBe('Fight without doubling');
    });

    it('words pass by the decision it answers', () => {
      const pass: GameAction = {type: 'pass'};
      expect(label(pass, 'SETUP', {for: 'starting_table'})).toBe('Ready');
      expect(label(pass, 'PREPARE')).toBe('Go on without a book');
      expect(label(pass, 'OPEN_BOOK', {opened: 'paper_cut'})).toBe('Keep the book');
      expect(label(pass, 'PHASE_THREE')).toBe('Go on');
      expect(label(pass, 'END_TURN')).toBe('End turn');
      expect(label(pass, 'FIGHT_ACTION')).toBe('Pass');
      expect(label(pass, 'RESPOND', {to: 'spoiler'})).toBe('Let it happen');
      expect(label(pass, 'RUN_AWAY', {monster: 'paper_cut', roll: 2})).toBe('Accept the roll');
      expect(label(pass, 'CHOOSE_OPTION', {for: 'payback'})).toBe('Keep Payback');
      expect(describeAction(pass, view(), CARDS, null, ROOM)).toBe('Pass');
    });

    it('labels help', () => {
      expect(label({type: 'ask_help', seat: 2, deal: {treasure: 1}}, 'FIGHT_ACTION', {}, fight())).toBe('Ask Bot 2 for help for 1 treasure');
      expect(label({type: 'ask_help', seat: 2, deal: {treasure: 2}}, 'FIGHT_ACTION', {}, fight())).toBe('Ask Bot 2 for help for 2 treasures');
      expect(label({type: 'ask_help', seat: 0, deal: {treasure: 0}}, 'FIGHT_ACTION', {}, fight())).toBe('Ask olena for help for nothing');
      expect(label({type: 'answer_help', accept: true}, 'ANSWER_HELP', {fighter: 0, treasure: 1}, fight(0))).toBe('Help olena');
      expect(label({type: 'answer_help', accept: false}, 'ANSWER_HELP', {fighter: 0, treasure: 1}, fight(0))).toBe('Refuse');
    });

    it('labels cards played in a fight', () => {
      expect(label({type: 'play_card', card: 12, targets: {side: 'monsters'}}, 'FIGHT_ACTION', {}, fight()))
        .toBe('Play Dramatic Pause for the monsters');
      expect(label({type: 'play_card', card: 12, targets: {side: 'fighter'}}, 'FIGHT_ACTION', {}, fight()))
        .toBe('Play Dramatic Pause for yourself');
      expect(label({type: 'play_card', card: 12, targets: {side: 'fighter'}}, 'FIGHT_ACTION', {}, fight(0)))
        .toBe('Play Dramatic Pause for the fighter');
      expect(label({type: 'play_card', card: 13, targets: {monster: 0}}, 'FIGHT_ACTION', {}, fight()))
        .toBe('Play Annotated Edition on Wedding Crasher');
      expect(label({type: 'play_card', card: 14, targets: {seat: 0}}, 'FIGHT_ACTION', {}, fight())).toBe('Curse olena with Spoiler');
      expect(label({type: 'play_card', card: 15, option: 'add'}, 'FIGHT_ACTION', {}, fight())).toBe('Add Silverfish to the fight');
      expect(label({type: 'play_card', card: 16, option: 'defend', targets: {monster: 2}}, 'FIGHT_ACTION', {}, fight()))
        .toBe('Throw Red Herring at Paper Cut');
      expect(label({type: 'play_card', card: 24, targets: {card: 15}}, 'FIGHT_ACTION', {}, fight()))
        .toBe('Add Silverfish to the fight with Cameo');
      expect(label({type: 'play_card', card: 26, targets: {seat: 1}}, 'FIGHT_ACTION', {}, fight())).toBe('Play Dead End on Bot 1');
    });

    it('names the one-shot a Second Draft doubles', () => {
      const table = fight();
      table.you?.hand.push({card: 61, def: 'second_draft'});
      expect(label({type: 'play_card', card: 61, targets: {card: 109}}, 'FIGHT_ACTION', {}, table)).toBe('Play Second Draft on Plot Armour');
    });

    it('reads a monster key the fight no longer holds as "the monster"', () => {
      expect(label({type: 'play_card', card: 13, targets: {monster: 7}}, 'FIGHT_ACTION', {}, fight()))
        .toBe('Play Annotated Edition on the monster');
    });

    it('labels cards played outside a fight', () => {
      expect(label({type: 'play_card', card: 14, targets: {seat: 0}}, 'PREPARE')).toBe('Curse olena with Spoiler');
      expect(label({type: 'play_card', card: 27}, 'OPEN_BOOK', {opened: 'paper_cut'})).toBe('Play Turn the Page');
      expect(label({type: 'play_card', card: 23, option: '0'}, 'PREPARE')).toBe('Mixed Reviews: go up a level');
      expect(label({type: 'play_card', card: 23, option: '1', targets: {seat: 0}}, 'PREPARE')).toBe('Mixed Reviews: olena loses a level');
      expect(label({type: 'play_card', card: 12, targets: {card: 30}}, 'PREPARE')).toBe('Play Dramatic Pause on Trench Coat');
      expect(label({type: 'play_card', card: 12, targets: {card: 999}}, 'PREPARE')).toBe('Play Dramatic Pause');
      expect(label({type: 'play_card', card: 999}, 'PREPARE')).toBe('Play a card');
    });

    it('labels the answers to a card, a run and a die', () => {
      expect(label({type: 'play_card', card: 18, targets: {card: 77}}, 'RESPOND', {to: 'spoiler', card: 77})).toBe('Cancel Spoiler with Nullifier');
      expect(label({type: 'play_card', card: 18, targets: {card: 77}}, 'RESPOND')).toBe('Cancel it with Nullifier');
      expect(label({type: 'play_card', card: 25, targets: {card: 77}}, 'RESPOND', {to: 'spoiler', card: 77})).toBe('Send Spoiler back with Reflect');
      expect(label({type: 'play_card', card: 25, targets: {card: 77}}, 'RESPOND')).toBe('Send it back with Reflect');
      expect(label({type: 'play_card', card: 19, option: '6'}, 'RESPOND', {to: 'die', roll: 2, roller: 0})).toBe('Set the die to 6 (Poetic Licence)');
      expect(label({type: 'play_card', card: 26, targets: {seat: 0}}, 'RESPOND', {to: 'run_away', runner: 0}))
        .toBe('Make olena fail the roll with Dead End');
      expect(label({type: 'use_ability', ability: 'key_cancel', targets: {card: 77}}, 'RESPOND', {to: 'spoiler'}))
        .toBe('Discard the Fire Exit Key to cancel it');
    });

    it('labels a trade offered and a trade answered', () => {
      expect(label({type: 'propose_trade', to: 0, give: [30], take: [40]}, 'PREPARE')).toBe('Offer olena Trench Coat for Ray Gun');
      expect(label({type: 'propose_trade', to: 0, give: [30, 31], take: []}, 'PREPARE')).toBe('Give Trench Coat and Throne of Overdue Books to olena');
      expect(label({type: 'propose_trade', to: 0, give: [], take: [40]}, 'END_TURN')).toBe('Ask olena for Ray Gun');
      expect(describeAction({type: 'propose_trade', to: 0, give: [30], take: [40]}, view(), CARDS, null, ROOM)).toBe('Offer olena Trench Coat for Ray Gun');
      const context = {from: 0, give: [{card: 40, def: 'ray_gun'}], take: [{card: 30, def: 'trench_coat'}]};
      expect(label({type: 'answer_trade', accept: true}, 'ANSWER_TRADE', context)).toBe('Accept');
      expect(label({type: 'answer_trade', accept: false}, 'ANSWER_TRADE', context)).toBe('Decline');
    });

    it('labels Payback', () => {
      expect(label({type: 'play_card', card: 22, option: 'cards'}, 'CHOOSE_OPTION', {for: 'payback'}))
        .toBe('Payback: take a hand card from each of them');
      expect(label({type: 'play_card', card: 22, option: 'gear', targets: {seat: 0, card: 40}}, 'CHOOSE_OPTION', {for: 'payback'}))
        .toBe('Payback: take Ray Gun from olena');
    });

    it('labels paid abilities with the card they cost', () => {
      expect(label({type: 'use_ability', role: 'critic', ability: 'bonus', cost: [28]}, 'FIGHT_ACTION', {}, fight()))
        .toBe('Discard Poison Pen: +1 (Critic)');
      expect(label({type: 'use_ability', role: 'poet', ability: 'run_bonus', cost: [10]}, 'RUN_AWAY', {monster: 'paper_cut', bonus: 0}, fight()))
        .toBe('Discard Ray Gun: +1 to run away (Poet)');
      expect(label({type: 'use_ability', role: 'poet', ability: 'charm', targets: {monster: 2}}, 'FIGHT_ACTION', {}, fight()))
        .toBe('Discard your hand to charm Paper Cut (Poet)');
      expect(label({type: 'use_ability', role: 'editor', ability: 'cancel', cost: [10], targets: {card: 500}}, 'FIGHT_ACTION', {}, fight()))
        .toBe('Discard Ray Gun: cancel an enhancer (Editor)');
      expect(label({type: 'use_ability', role: 'editor', ability: 'cancel', cost: [10], targets: {card: 119}}, 'FIGHT_ACTION', {}, fight()))
        .toBe('Discard Ray Gun: cancel Annotated Edition (Editor)');
      expect(label({type: 'use_ability', role: 'editor', ability: 'take_discard'}, 'PHASE_THREE'))
        .toBe('Take the top of the book discard instead (Editor)');
      expect(label({type: 'use_ability', role: 'librarian', ability: 'peek', cost: [10], targets: {seat: 0}}, 'PREPARE'))
        .toBe('Discard Ray Gun: look at olena’s hand (Librarian)');
      expect(label({type: 'use_ability', role: 'bookseller', ability: 'exempt', cost: [10], targets: {card: 30}}, 'PREPARE'))
        .toBe('Discard Ray Gun: Trench Coat ignores its role (Bookseller)');
      expect(label({type: 'use_ability', role: 'ghostwriter', ability: 'reroll', cost: [10]}, 'RUN_AWAY', {monster: 'paper_cut', roll: 2}))
        .toBe('Discard Ray Gun: roll again (Ghostwriter)');
      expect(label({type: 'use_ability', ability: 'fire_exit'}, 'RUN_AWAY', {monster: 'paper_cut', bonus: 0}))
        .toBe('Use the Fire Exit Key: escape and lose a level');
      expect(label({type: 'use_ability', ability: 'saucer'}, 'PASS_OR_FIGHT', {monster: 'paper_cut'})).toBe('Try the Saucer of Milk');
      expect(label({type: 'use_ability', role: 'critic', ability: 'new_trick'}, 'PREPARE')).toBe('Use new trick (Critic)');
      expect(label({type: 'use_ability', ability: 'new_trick'}, 'PREPARE')).toBe('Use new trick');
    });

    it('labels the choices before a fight and on the run', () => {
      expect(label({type: 'choose', option: 'fight'}, 'PASS_OR_FIGHT', {monster: 'paper_cut'})).toBe('Fight Paper Cut');
      expect(label({type: 'choose', option: 'pass'}, 'PASS_OR_FIGHT', {monster: 'paper_cut'})).toBe('Walk past Paper Cut');
      expect(label({type: 'choose', option: 'fight'}, 'PAY_TOLL', {monster: 'wedding_crasher'})).toBe('Fight Wedding Crasher');
      expect(label({type: 'play_card', card: 999}, 'PASS_OR_FIGHT', {monster: 'paper_cut'})).toBe('Play a card');
      expect(label({type: 'choose', option: '2'}, 'RUN_ORDER', {monsters: [0, 2]}, fight())).toBe('Run from Paper Cut first');
      expect(label({type: 'choose', option: '0'}, 'RUN_ORDER', {monsters: [0, 2]}, fight())).toBe('Run from Wedding Crasher first');
      expect(label({type: 'choose', option: 'roll'}, 'RUN_AWAY', {monster: 'paper_cut', bonus: 0})).toBe('Roll the die');
    });

    it('labels picking a card for each purpose', () => {
      const pick: GameAction = {type: 'choose', cards: [10]};
      expect(label({type: 'choose', cards: [60]}, 'SETUP', {for: 'return_objective'})).toBe('Return “Beat two monsters of the same genre”');
      expect(label(pick, 'CHOOSE_CARDS', {for: 'discard', from: 3, count: 2})).toBe('Discard Ray Gun');
      expect(label(pick, 'CHOOSE_CARDS', {for: 'give_card', from: 3, count: 1})).toBe('Give Ray Gun away');
      expect(label({type: 'choose', cards: [30]}, 'CHOOSE_CARDS', {for: 'lose_gear', from: 3, count: 1})).toBe('Lose Trench Coat');
      expect(label({type: 'choose', cards: [40]}, 'CHOOSE_CARDS', {for: 'lose_gear', from: 0, count: 1})).toBe('olena loses Ray Gun');
      expect(label({type: 'choose', cards: [30]}, 'CHOOSE_CARDS', {for: 'give_gear', from: 3, count: 1})).toBe('Give Trench Coat away');
      expect(label({type: 'choose', cards: [30]}, 'CHOOSE_CARDS', {for: 'give_gear:fantasy,scifi', from: 3, count: 1})).toBe('Give Trench Coat away');
      expect(label({type: 'choose', cards: [40]}, 'CHOOSE_CARDS', {for: 'steal_gear', from: 0, count: 1})).toBe('Take Ray Gun');
      expect(label({type: 'choose', cards: [32]}, 'CHOOSE_CARDS', {for: 'lose_role', from: 3, count: 1})).toBe('Give up Poet');
      expect(label(pick, 'CHOOSE_CARDS', {for: 'give_card', from: 3, count: 1, to: 0})).toBe('Give Ray Gun to olena');
      expect(label({type: 'choose', cards: [30]}, 'CHOOSE_CARDS', {for: 'give_gear:fantasy,scifi', from: 3, count: 1, to: 1})).toBe('Give Trench Coat to Bot 1');
      expect(label({type: 'choose', cards: [40]}, 'CHOOSE_CARDS', {for: 'steal_gear', from: 0, count: 1, to: 3})).toBe('Take Ray Gun');
      expect(label({type: 'choose', cards: [30]}, 'CHOOSE_CARDS', {for: 'steal_gear', from: 3, count: 1, to: 0})).toBe('olena takes Trench Coat');
      expect(label({type: 'choose', cards: [30]}, 'CHOOSE_CARDS', {for: 'fit_gear', from: 3, count: 1})).toBe('Give up Trench Coat');
      expect(label(pick, 'CHOOSE_CARDS', {for: 'something_new', from: 3, count: 1})).toBe('Choose Ray Gun');
      expect(label({type: 'choose', cards: [999]}, 'CHOOSE_CARDS', {for: 'discard', from: 3, count: 1})).toBe('Discard a card');
    });

    it('labels charity, with the taker when several players are tied', () => {
      expect(label({type: 'choose', cards: [10]}, 'CHARITY', {for: 'charity', from: 3, count: 1})).toBe('Give Ray Gun away');
      expect(label({type: 'choose', cards: [10], seat: 1}, 'CHARITY', {for: 'charity', from: 3, count: 2})).toBe('Give Ray Gun to Bot 1');
    });

    it('labels choosing a player and an option', () => {
      expect(label({type: 'choose', seat: 0}, 'CHOOSE_PLAYER', {for: 'chain_letter'})).toBe('Pass the Chain Letter to olena');
      expect(label({type: 'choose', seat: 0}, 'CHOOSE_PLAYER', {})).toBe('Choose olena');
      expect(label({type: 'choose', option: 'steal'}, 'CHOOSE_OPTION', {for: 'light_fingers'})).toBe('Roll to take a treasure');
      expect(label({type: 'choose', option: 'skip'}, 'CHOOSE_OPTION', {for: 'light_fingers'})).toBe('Leave it');
      expect(label({type: 'choose', option: 'share'}, 'SHARE_WIN', {tied: [0, 3]})).toBe('Share the win');
      expect(label({type: 'choose', option: 'duel'}, 'SHARE_WIN', {tied: [0, 3]})).toBe('Settle it with a duel');
    });

    it('describes each option of a choice from its effects', () => {
      const options = [
        [{id: 'gain_levels', count: 1}], [{id: 'draw_treasure', count: 2}], [{id: 'lose_levels', count: 2}],
        [{id: 'lose_gear', count: 2, pick: 'owner'}], [{id: 'discard', count: 1}, {id: 'lose_levels', count: 1}],
      ];
      const labels = options.map((_, index) => label({type: 'choose', option: String(index)}, 'CHOOSE_OPTION', {options}));
      expect(labels).toEqual(['Go up a level', 'Draw 2 treasures', 'Lose 2 levels', 'Lose 2 pieces of gear', 'Discard a card and lose a level']);
    });

    it('describes effects in the singular, the plural and when unknown', () => {
      expect(describeEffects([{id: 'gain_levels', count: 2}])).toBe('Go up 2 levels');
      expect(describeEffects([{id: 'lose_levels', count: 1}])).toBe('Lose a level');
      expect(describeEffects([{id: 'draw_treasure', count: 1}])).toBe('Draw 1 treasure');
      expect(describeEffects([{id: 'lose_gear', count: 1}])).toBe('Lose a piece of gear');
      expect(describeEffects([{id: 'discard', count: 3}])).toBe('Discard 3 cards');
      expect(describeEffects([{id: 'discard_hand'}])).toBe('Discard your hand');
      expect(describeEffects([{id: 'lose_role'}])).toBe('Lose your role');
      expect(describeEffects([{id: 'fall_to_checkpoint'}])).toBe('Fall back to the checkpoint');
      expect(describeEffects([{id: 'something_else'}])).toBe('Something else');
      expect(describeEffects([])).toBe('Nothing');
    });

    it('still labels a choice it has no words for', () => {
      expect(label({type: 'choose', option: 'side_door'}, 'CHOOSE_OPTION', {})).toBe('Side door');
      expect(label({type: 'choose'}, 'CHOOSE_OPTION', {})).toBe('Choose');
      expect(label({type: 'choose', option: '1'}, 'CHOOSE_OPTION', {})).toBe('Option 2');
      expect(describeAction({type: 'teleport'} as unknown as GameAction, view(), CARDS, null, ROOM)).toBe('Teleport');
    });

    it('gives every action type a label under every decision kind', () => {
      const kinds: DecisionKind[] = [
        'SETUP', 'PREPARE', 'OPEN_BOOK', 'PASS_OR_FIGHT', 'PAY_TOLL', 'PHASE_THREE', 'END_TURN', 'DOUBLE_DOWN', 'FIGHT_ACTION',
        'ANSWER_HELP', 'ANSWER_TRADE', 'RESPOND', 'RUN_ORDER', 'RUN_AWAY', 'CHOOSE_CARDS', 'CHOOSE_PLAYER', 'CHOOSE_OPTION', 'CHARITY', 'SHARE_WIN',
      ];
      const actions: GameAction[] = [
        {type: 'equip', card: 10}, {type: 'unequip', card: 30}, {type: 'attach_boost', boost: 17, gear: 30},
        {type: 'sell', cards: [30]}, {type: 'pay_gold', cards: [30], forCard: 21}, {type: 'play_role', card: 20},
        {type: 'open_book'}, {type: 'second_draw'}, {type: 'pass'}, {type: 'look_for_trouble', monster: 29},
        {type: 'double_down', declare: true}, {type: 'ask_help', seat: 0, deal: {treasure: 1}}, {type: 'answer_help', accept: true},
        {type: 'play_card', card: 12}, {type: 'use_ability', role: 'critic', ability: 'bonus', cost: [10]},
        {type: 'choose', cards: [10]}, {type: 'choose', seat: 0}, {type: 'choose', option: '0'},
        {type: 'answer_trade', accept: true}, {type: 'propose_trade', to: 0, give: [30], take: [40]},
      ];
      for (const kind of kinds) {
        for (const action of actions) {
          const text = label(action, kind, {}, fight());
          expect(text.length).withContext(`${action.type} under ${kind}`).toBeGreaterThan(2);
          expect(text).withContext(`${action.type} under ${kind}`).not.toMatch(/undefined|null|NaN|\[object/);
        }
      }
    });
  });

  describe('groupActions', () => {
    it('ties an action to the card it is played from', () => {
      const groups = groupActions(decision('PREPARE', [
        {type: 'equip', card: 10}, {type: 'equip', card: 10, replaces: 30}, {type: 'unequip', card: 30},
        {type: 'attach_boost', boost: 17, gear: 30}, {type: 'play_role', card: 20}, {type: 'play_card', card: 14, targets: {seat: 0}},
        {type: 'play_card', card: 14, targets: {seat: 1}}, {type: 'open_book'},
      ]), view());

      expect([...groups.byCard.keys()]).toEqual([10, 30, 17, 20, 14]);
      expect(groups.byCard.get(10)?.length).toBe(2);
      expect(groups.byCard.get(14)?.length).toBe(2);
      expect(groups.byCard.get(17)).toEqual([{type: 'attach_boost', boost: 17, gear: 30}]);
      expect(groups.table.map(entry => entry.actions[0].type)).toEqual(['open_book']);
    });

    it('ties look for trouble to the monster and a pick to the picked card', () => {
      const groups = groupActions(decision('PHASE_THREE', [
        {type: 'look_for_trouble', monster: 29}, {type: 'second_draw'}, {type: 'choose', cards: [10]}, {type: 'choose', cards: [60]},
      ]), view());
      expect([...groups.byCard.keys()]).toEqual([29, 10, 60]);
      expect(groups.table.length).toBe(1);
    });

    it('keeps a pick with a taker on the card, one entry per taker', () => {
      const groups = groupActions(decision('CHARITY', [
        {type: 'choose', cards: [10], seat: 0}, {type: 'choose', cards: [10], seat: 1},
      ], {for: 'charity'}), view());
      expect(groups.byCard.get(10)?.length).toBe(2);
      expect(groups.table).toEqual([]);
    });

    it('makes buttons of everything that is not on one of the viewer’s cards', () => {
      const actions: GameAction[] = [
        {type: 'pass'}, {type: 'open_book'}, {type: 'second_draw'}, {type: 'double_down', declare: true},
        {type: 'answer_help', accept: true}, {type: 'sell', cards: [30, 31]}, {type: 'pay_gold', cards: [30], forCard: 21},
        {type: 'choose', option: 'fight'}, {type: 'choose', seat: 0}, {type: 'choose', cards: [40]},
        {type: 'choose', cards: [10, 11]},
      ];
      const groups = groupActions(decision('PREPARE', actions), view());
      expect(groups.byCard.size).toBe(0);
      expect(groups.table.map(entry => entry.actions[0])).toEqual(actions);
      expect(groups.table.every(entry => entry.title === null && entry.actions.length === 1)).toBeTrue();
      expect(new Set(groups.table.map(entry => entry.key)).size).toBe(actions.length);
    });

    it('groups a paid ability by role and ability, one entry per cost card', () => {
      const groups = groupActions(decision('FIGHT_ACTION', [
        {type: 'use_ability', role: 'critic', ability: 'bonus', cost: [10]},
        {type: 'use_ability', role: 'critic', ability: 'bonus', cost: [11]},
        {type: 'use_ability', role: 'poet', ability: 'charm', targets: {monster: 0}},
        {type: 'use_ability', role: 'poet', ability: 'charm', targets: {monster: 2}},
        {type: 'use_ability', role: 'editor', ability: 'cancel', cost: [10], targets: {card: 500}},
        {type: 'pass'},
      ]), fight(), CARDS, ROOM);

      expect(groups.byCard.size).toBe(0);
      expect(groups.table.map(entry => entry.title)).toEqual(['Critic: discard a card for +1', 'Poet: charm a monster', null, null]);
      expect(groups.table.map(entry => entry.actions.length)).toEqual([2, 2, 1, 1]);
      expect(groups.table[0].key).toBe('ability:critic:bonus');
    });

    it('titles every paid ability', () => {
      const titles = ['bonus', 'run_bonus', 'charm', 'cancel', 'peek', 'exempt', 'reroll', 'new_trick'].map(ability => groupActionList([
        {type: 'use_ability', role: 'poet', ability, cost: [10]}, {type: 'use_ability', role: 'poet', ability, cost: [11]},
      ], view(), CARDS, ROOM).table[0].title);
      expect(titles).toEqual([
        'Poet: discard a card for +1', 'Poet: discard a card for +1 to run away', 'Poet: charm a monster', 'Poet: cancel an enhancer',
        'Poet: look at a hand', 'Poet: free a piece of gear', 'Poet: discard a card to roll again', 'Poet',
      ]);
    });

    it('groups requests for help by the player asked', () => {
      const groups = groupActions(decision('FIGHT_ACTION', [
        {type: 'ask_help', seat: 0, deal: {treasure: 0}}, {type: 'ask_help', seat: 0, deal: {treasure: 1}},
        {type: 'ask_help', seat: 1, deal: {treasure: 0}}, {type: 'pass'},
      ]), fight(), CARDS, ROOM);
      expect(groups.table.map(entry => entry.title)).toEqual(['Ask olena for help', null, null]);
      expect(groups.table[0].actions.length).toBe(2);
    });

    it('groups out-of-turn plays the same way', () => {
      const groups = groupActionList([{type: 'play_card', card: 14, targets: {seat: 0}}], view());
      expect(groups.byCard.get(14)?.length).toBe(1);
      expect(groups.table).toEqual([]);
    });

    it('has nothing for a spectator or for no decision', () => {
      expect(groupActions(null, view()).table).toEqual([]);
      const spectator = view({you: null});
      expect(ownCards(spectator).size).toBe(0);
      expect(groupActionList([{type: 'equip', card: 10}], spectator).table.length).toBe(1);
    });

    it('knows which cards are the viewer’s own', () => {
      const own = ownCards(view());
      expect(own.has(10)).toBeTrue();
      expect(own.has(30)).toBeTrue();
      expect(own.has(32)).toBeTrue();
      expect(own.has(60)).toBeTrue();
      expect(own.has(40)).toBeFalse();
    });
  });

  describe('primaryAction', () => {
    it('picks the action that moves the game on', () => {
      expect(primaryAction(decision('PREPARE', [{type: 'equip', card: 10}, {type: 'open_book'}]))).toEqual({type: 'open_book'});
      expect(primaryAction(decision('FIGHT_ACTION', [{type: 'play_card', card: 12}, {type: 'pass'}]))).toEqual({type: 'pass'});
      expect(primaryAction(decision('RUN_AWAY', [{type: 'play_card', card: 12}, {type: 'choose', option: 'roll'}])))
        .toEqual({type: 'choose', option: 'roll'});
      expect(primaryAction(decision('PASS_OR_FIGHT', [{type: 'choose', option: 'pass'}, {type: 'choose', option: 'fight'}])))
        .toEqual({type: 'choose', option: 'fight'});
      expect(primaryAction(decision('DOUBLE_DOWN', [{type: 'double_down', declare: false}, {type: 'double_down', declare: true}])))
        .toEqual({type: 'double_down', declare: false});
      expect(primaryAction(decision('ANSWER_HELP', [{type: 'answer_help', accept: true}, {type: 'answer_help', accept: false}]))).toBeNull();
      expect(primaryAction(decision('ANSWER_TRADE', [{type: 'answer_trade', accept: false}, {type: 'answer_trade', accept: true}])))
        .toEqual({type: 'answer_trade', accept: true});
      expect(primaryAction(null)).toBeNull();
    });
  });

  describe('describeDecision', () => {
    const prompt = (kind: DecisionKind, context: DecisionContext = {}, table: GameView = view()) =>
      describeDecision(decision(kind, [], context), table, CARDS, ROOM);

    it('asks each question in plain words', () => {
      expect(prompt('SETUP', {for: 'return_objective'})).toBe('Before the game: return one of your three objectives');
      expect(prompt('SETUP', {for: 'starting_table'})).toBe('Before the game: put gear and a role on the table, then say you are ready');
      expect(prompt('PREPARE')).toBe('Phase 1: prepare, then open a book');
      expect(prompt('OPEN_BOOK', {opened: 'paper_cut'})).toBe('You opened Paper Cut: keep it or turn the page');
      expect(prompt('PASS_OR_FIGHT', {monster: 'paper_cut'})).toBe('Paper Cut is out: decide before the fight starts');
      expect(prompt('PAY_TOLL', {monster: 'paper_cut'})).toBe('Paper Cut asks for a toll: pay it or fight');
      expect(prompt('PHASE_THREE')).toBe('Phase 3: look for trouble or draw a second book');
      expect(prompt('END_TURN')).toBe('Phase 4: set your table, then end your turn');
      expect(prompt('DOUBLE_DOWN')).toBe('Double down? One more level if you win, one more lost if you fail to escape');
      expect(prompt('FIGHT_ACTION', {}, fight())).toBe('Your fight: play a card or pass');
      expect(prompt('FIGHT_ACTION', {}, fight(0))).toBe('olena’s fight: play a card or pass');
      expect(prompt('ANSWER_HELP', {fighter: 0, treasure: 1})).toBe('olena asks for your help for 1 treasure');
      expect(prompt('ANSWER_HELP', {fighter: 0, treasure: 0})).toBe('olena asks for your help for nothing');
      expect(prompt('RESPOND', {to: 'spoiler'})).toBe('Spoiler is being played: answer it or let it happen');
      expect(prompt('RESPOND', {to: 'run_away', runner: 0})).toBe('olena is about to roll to run away');
      expect(prompt('RESPOND', {to: 'die', roll: 2, roller: 1})).toBe('Bot 1 rolled 2: change it or let it stand');
      expect(prompt('RUN_ORDER', {monsters: [0, 2]})).toBe('Choose which monster to run from first');
      expect(prompt('CHARITY', {for: 'charity', count: 2})).toBe('You hold too many cards: give one away (2 left)');
      expect(prompt('CHOOSE_PLAYER', {for: 'chain_letter'})).toBe('Choose who gets the Chain Letter');
      expect(prompt('CHOOSE_OPTION', {options: []})).toBe('Choose one');
      expect(prompt('CHOOSE_OPTION', {for: 'light_fingers'})).toBe('Light Fingers: roll to take one of the treasures, or leave it');
      expect(prompt('CHOOSE_OPTION', {for: 'payback'})).toBe('Payback: take cards or a piece of gear, or keep it');
      expect(prompt('SHARE_WIN', {tied: [0, 3]})).toBe('The game ends level: share the win or settle it with a duel');
    });

    it('says what is offered in a trade', () => {
      const ray = [{card: 40, def: 'ray_gun'}];
      const coat = [{card: 30, def: 'trench_coat'}];
      expect(prompt('ANSWER_TRADE', {from: 0, give: ray, take: coat})).toBe('olena offers Ray Gun for your Trench Coat');
      expect(prompt('ANSWER_TRADE', {from: 0, give: ray, take: []})).toBe('olena offers you Ray Gun for nothing');
      expect(prompt('ANSWER_TRADE', {from: 0, give: [], take: coat})).toBe('olena asks for your Trench Coat for nothing');
    });

    it('says who played the card being answered, from the event that came with the question', () => {
      const ask = (events: GameEvent[]) => describeDecision(decision('RESPOND', [], {to: 'spoiler', card: 77}), view(), CARDS, ROOM, events);
      expect(ask([{type: 'card_played', seat: 1, card: 77, def: 'spoiler', targetSeat: 3}])).toBe('Bot 1 plays Spoiler on you: answer it or let it happen');
      expect(ask([{type: 'card_played', seat: 1, card: 77, def: 'spoiler', targetSeat: 0}])).toBe('Bot 1 plays Spoiler on olena: answer it or let it happen');
      expect(ask([{type: 'card_played', seat: 1, card: 77, def: 'spoiler', targetSeat: null}])).toBe('Bot 1 plays Spoiler: answer it or let it happen');
      expect(ask([{type: 'card_played', seat: 1, card: 12, def: 'dramatic_pause'}])).toBe('Spoiler is being played: answer it or let it happen');
    });

    it('reads who played the card from the context when the server gives it', () => {
      const ask = (context: DecisionContext) => describeDecision(decision('RESPOND', [], {to: 'spoiler', card: 77, ...context}), view(), CARDS, ROOM, [
        {type: 'card_played', seat: 2, card: 77, def: 'spoiler', targetSeat: 0},
      ]);
      expect(ask({by: 1, target: 3})).toBe('Bot 1 plays Spoiler on you: answer it or let it happen');
      expect(ask({by: 1, target: 0})).toBe('Bot 1 plays Spoiler on olena: answer it or let it happen');
      expect(ask({by: 1, target: null})).toBe('Bot 1 plays Spoiler: answer it or let it happen');
      expect(ask({})).toBe('Bot 2 plays Spoiler on olena: answer it or let it happen');
    });

    it('names a way out that lies in the hand before a fight', () => {
      const tame = view();
      tame.you?.hand.push({card: 62, def: 'tame'});
      const ask = (kind: DecisionKind, actions: GameAction[]) => describeDecision(decision(kind, actions, {monster: 'paper_cut'}), tame, CARDS, ROOM);
      expect(ask('PASS_OR_FIGHT', [{type: 'play_card', card: 62}, {type: 'choose', option: 'fight'}]))
        .toBe('Paper Cut is out: decide before the fight starts, or play Tame from your hand');
      expect(ask('PAY_TOLL', [{type: 'pay_gold', cards: [30], forCard: 8}, {type: 'play_card', card: 62}, {type: 'choose', option: 'fight'}]))
        .toBe('Paper Cut asks for a toll: pay it or fight, or play Tame from your hand');
      expect(ask('PASS_OR_FIGHT', [{type: 'choose', option: 'fight'}])).toBe('Paper Cut is out: decide before the fight starts');
    });

    it('allows a trade only in a quiet moment of a turn', () => {
      expect(canProposeTrade(view())).toBeTrue();
      expect(canProposeTrade(view({waitingKind: 'PHASE_THREE'}))).toBeTrue();
      expect(canProposeTrade(view({waitingKind: 'END_TURN'}))).toBeTrue();
      expect(canProposeTrade(view({waitingKind: 'RESPOND'}))).toBeFalse();
      expect(canProposeTrade(view({waitingKind: 'ANSWER_TRADE'}))).toBeFalse();
      expect(canProposeTrade(fight())).toBeFalse();
      expect(canProposeTrade(view({you: null}))).toBeFalse();
      expect(canProposeTrade(view({result: {winners: [0], reason: 'clock'}}))).toBeFalse();
    });

    it('says what a run-away roll needs', () => {
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', bonus: 0, need: 5})).toBe('Run from Paper Cut: you need 5 or more');
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', bonus: 2, need: 3})).toBe('Run from Paper Cut: you need 3 or more');
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', bonus: -1, need: 6})).toBe('Run from Paper Cut: you need a 6');
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', bonus: 4, need: 1})).toBe('Run from Paper Cut: any roll gets you away');
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', bonus: 9, need: -4})).toBe('Run from Paper Cut: any roll gets you away');
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', bonus: -2, need: 7})).toBe('Run from Paper Cut: no roll can get you away');
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', bonus: 0})).toBe('Run from Paper Cut: roll the die');
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', roll: 2, need: 5})).toBe('You rolled 2 and needed 5 or more: roll again or let Paper Cut have you');
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', roll: 5, need: 6})).toBe('You rolled 5 and needed a 6: roll again or let Paper Cut have you');
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', roll: 6, need: 8}))
        .toBe('You rolled 6 and needed more than a die can show: roll again or let Paper Cut have you');
      expect(prompt('RUN_AWAY', {monster: 'paper_cut', roll: 2})).toBe('You rolled 2 and Paper Cut has you: roll again or accept it');
    });

    it('says what a card is being picked for and how many are left', () => {
      expect(prompt('CHOOSE_CARDS', {for: 'discard', from: 3, count: 2})).toBe('Choose a card to discard (2 left)');
      expect(prompt('CHOOSE_CARDS', {for: 'discard', from: 3, count: 1})).toBe('Choose a card to discard');
      expect(prompt('CHOOSE_CARDS', {for: 'give_card', from: 3, count: 1})).toBe('Choose a card to give away');
      expect(prompt('CHOOSE_CARDS', {for: 'lose_gear', from: 3, count: 1})).toBe('Choose a piece of gear to lose');
      expect(prompt('CHOOSE_CARDS', {for: 'lose_gear', from: 0, count: 1})).toBe('Choose a piece of olena’s gear for them to lose');
      expect(prompt('CHOOSE_CARDS', {for: 'give_gear:fantasy,scifi', from: 3, count: 1})).toBe('Choose a piece of gear to give away');
      expect(prompt('CHOOSE_CARDS', {for: 'steal_gear', from: 0, count: 1})).toBe('Choose a piece of gear to take');
      expect(prompt('CHOOSE_CARDS', {for: 'lose_role', from: 3, count: 1})).toBe('Choose a role to give up');
      expect(prompt('CHOOSE_CARDS', {for: 'give_card', from: 3, count: 2, to: 0})).toBe('Choose a card to give to olena (2 left)');
      expect(prompt('CHOOSE_CARDS', {for: 'give_gear', from: 3, count: 1, to: 1})).toBe('Choose a piece of gear to give to Bot 1');
      expect(prompt('CHOOSE_CARDS', {for: 'steal_gear', from: 0, count: 1, to: 3})).toBe('Choose a piece of gear to take');
      expect(prompt('CHOOSE_CARDS', {for: 'steal_gear', from: 3, count: 1, to: 0})).toBe('Choose a piece of gear for olena to take');
      expect(prompt('CHOOSE_CARDS', {for: 'fit_gear', from: 3, count: 3})).toBe('Your gear no longer fits: give up a piece');
      expect(prompt('CHOOSE_CARDS', {for: 'something_new', count: 3})).toBe('Choose a card (3 left)');
    });
  });

  describe('waiting, rejections and results', () => {
    it('names who the table is waiting for', () => {
      expect(describeWaiting(view(), ROOM, 0)).toBe('Waiting for olena…');
      expect(describeWaiting(view(), ROOM, null)).toBe('Waiting…');
      expect(describeWaiting(view({result: {winners: [0], reason: 'clock'}}), ROOM, null)).toBe('The game is over');
    });

    it('explains each rejection', () => {
      const reasons = ['stale_decision', 'not_your_decision', 'illegal_action', 'not_in_game', 'game_over', 'bad_message', 'server_error'];
      expect(describeRejection('server_error')).toBe('That did not go through. Try again in a moment.');
      const texts = reasons.map(describeRejection);
      expect(new Set(texts).size).toBe(reasons.length);
      expect(texts.every(text => text.length > 10 && !text.includes('!'))).toBeTrue();
    });

    it('says how the game ended', () => {
      expect(describeResult({winners: [0], reason: 'clock'}, ROOM)).toBe('olena wins on the clock');
      expect(describeResult({winners: [0, 3], reason: 'clock'}, ROOM)).toBe('olena and taras win on the clock');
      expect(describeResult({winners: [0], reason: 'level_10'}, ROOM)).toBe('olena reaches level 10');
      expect(describeResult({winners: [0, 1, 3], reason: 'shared'}, ROOM)).toBe('olena, Bot 1 and taras share the win');
      expect(describeResult({winners: [3], reason: 'duel'}, ROOM)).toBe('taras wins the final duel');
      expect(describeResult({winners: [3], reason: 'gold'}, ROOM)).toBe('taras wins on gold');
      expect(describeResult({winners: [3], reason: 'stopped'}, ROOM)).toBe('The game was stopped');
      expect(describeResult({winners: [], reason: 'stopped'}, ROOM)).toBe('The game was stopped with no winner');
      expect(describeResult({winners: [3], reason: 'new_reason'}, ROOM)).toBe('taras wins');
    });

    it('words each status chip', () => {
      expect(describeStatus('fight_modifier', -5)).toBe('−5 next fight');
      expect(describeStatus('run_away_modifier', -2)).toBe('−2 next run-away roll');
      expect(describeStatus('no_one_shots', 0)).toBe('No one-shots next fight');
      expect(describeStatus('no_help', 0)).toBe('No helper next fight');
      expect(describeStatus('may_not_open_book', 0)).toBe('May not open a book');
      expect(describeStatus('hand_revealed', 0)).toBe('Hand face up');
      expect(describeStatus('must_help', 0)).toBe('Must help for nothing');
      expect(describeStatus('new_status', 2)).toBe('New status +2');
      expect(describeStatus('new_status', 0)).toBe('New status');
    });
  });

  describe('the table', () => {
    it('adds level and gear for a player’s power', () => {
      expect(playerPower({level: 2, gearBonus: 7})).toBe(9);
      expect(playerPower({level: 1, gearBonus: 0})).toBe(1);
    });

    it('turns the seats so the viewer comes first and the rest follow clockwise', () => {
      const seats = [{seat: 2}, {seat: 0}, {seat: 3}, {seat: 1}];
      expect(rotateSeats(seats, 3).map(p => p.seat)).toEqual([3, 0, 1, 2]);
      expect(rotateSeats(seats, 1).map(p => p.seat)).toEqual([1, 2, 3, 0]);
      expect(rotateSeats(seats, 0).map(p => p.seat)).toEqual([0, 1, 2, 3]);
    });

    it('shows a spectator the seats from seat 0', () => {
      const seats = [{seat: 2}, {seat: 0}, {seat: 1}];
      expect(rotateSeats(seats, null).map(p => p.seat)).toEqual([0, 1, 2]);
      expect(rotateSeats(seats, 9).map(p => p.seat)).toEqual([0, 1, 2]);
      expect(seats.map(p => p.seat)).toEqual([2, 0, 1]);
    });
  });

  describe('describeEvent', () => {
    const line = (event: GameEvent) => describeEvent(event, CARDS, ROOM);

    it('tells the game and the turn', () => {
      expect(line({type: 'game_started', players: 4, firstSeat: 3})).toBe('The game begins. taras goes first.');
      expect(line({type: 'turn_started', seat: 0, turn: 9})).toBe('Turn 9: olena.');
      expect(line({type: 'phase_changed', phase: 'OPEN_BOOK'})).toBe('Phase 2: a book is opened.');
      expect(line({type: 'phase_changed', phase: 'PHASE_THREE'})).toBe('Phase 3: trouble or a second book.');
      expect(line({type: 'phase_changed', phase: 'END_TURN'})).toBe('Phase 4: the turn winds down.');
      expect(line({type: 'phase_changed', phase: 'OTHER'})).toBe('The phase changes.');
      expect(line({type: 'game_over', winners: [0], reason: 'clock'})).toBe('olena wins on the clock.');
    });

    it('tells what happens to cards, and hides a card the viewer may not see', () => {
      expect(line({type: 'card_drawn', seat: 0, deck: 'treasure_deck'})).toBe('olena draws a card from the treasure deck.');
      expect(line({type: 'card_drawn', seat: 3, deck: 'book_discard', card: 10, def: 'ray_gun'})).toBe('taras draws Ray Gun from the book discard.');
      expect(line({type: 'card_drawn', seat: 0, deck: 'treasure'})).toBe('olena draws a card from the treasure deck.');
      expect(line({type: 'book_opened', seat: 0, card: 5, def: 'paper_cut'})).toBe('olena opens a book: Paper Cut.');
      expect(line({type: 'card_played', seat: 1, card: 109, def: 'dramatic_pause', side: 'monsters'})).toBe('Bot 1 plays Dramatic Pause for the monsters.');
      expect(line({type: 'card_played', seat: 1, def: 'dramatic_pause', side: 'fighter'})).toBe('Bot 1 plays Dramatic Pause for the fighter.');
      expect(line({type: 'card_played', seat: 1, def: 'spoiler', targetSeat: 0, side: null, monster: null})).toBe('Bot 1 plays Spoiler on olena.');
      expect(line({type: 'card_played', seat: 1, def: 'nullifier', against: 'spoiler'})).toBe('Bot 1 plays Nullifier against Spoiler.');
      expect(line({type: 'card_played', seat: 1, def: 'tame'})).toBe('Bot 1 plays Tame.');
      expect(line({type: 'card_cancelled', def: 'spoiler', seat: 0})).toBe('Spoiler is cancelled.');
      expect(line({type: 'card_cancelled', seat: 0})).toBe('A card is cancelled.');
      expect(line({type: 'card_cancelled', def: 'spoiler', seat: 0, by: 'dust_jacket'})).toBe('The Dust Jacket stops Spoiler.');
      expect(line({type: 'card_discarded', seat: 0, def: 'ray_gun'})).toBe('olena discards Ray Gun.');
      expect(line({type: 'card_discarded', seat: 0})).toBe('olena discards a card.');
      expect(line({type: 'card_moved', from: 0, to: 3})).toBe('A card goes from olena to taras.');
      expect(line({type: 'card_moved', def: 'ray_gun', from: 0, to: 3})).toBe('Ray Gun goes from olena to taras.');
      expect(line({type: 'card_moved', from: 0, to: 3, reason: 'charity'})).toBe('A card goes from olena to taras, over the hand limit.');
      expect(line({type: 'hand_revealed', seat: 0, to: 1})).toBe('Bot 1 looks at olena’s hand.');
      expect(line({type: 'card_moved', def: 'paper_cut', to: 'book_deck_top'})).toBe('Paper Cut goes to the top of the book deck.');
      expect(line({type: 'card_moved', def: 'paper_cut', to: 'book_deck'})).toBe('Paper Cut goes to the book deck.');
      expect(line({type: 'hand_revealed', seat: 0})).toBe('olena’s hand is looked at.');
      expect(line({type: 'curse_applied', seat: 0, def: 'spoiler', by: 1})).toBe('Spoiler hits olena.');
    });

    it('tells what happens to a player', () => {
      expect(line({type: 'level_changed', seat: 0, from: 2, to: 3, reason: 'sell'})).toBe('olena goes up to level 3 by selling.');
      expect(line({type: 'level_changed', seat: 0, from: 2, to: 3, reason: 'objective'})).toBe('olena goes up to level 3 for an objective.');
      expect(line({type: 'level_changed', seat: 0, from: 2, to: 3, reason: 'underdog'})).toBe('olena goes up to level 3 as the lowest helper.');
      expect(line({type: 'level_changed', seat: 0, from: 2, to: 3, reason: 'shared_glory'})).toBe('olena goes up to level 3 for helping to win.');
      expect(line({type: 'level_changed', seat: 0, from: 3, to: 2, reason: 'fire_exit_key'})).toBe('olena drops to level 2 for the Fire Exit Key.');
      for (const reason of ['fight', 'card', 'effect', 'checkpoint', 'drop_to_lowest', 'double_down']) {
        expect(line({type: 'level_changed', seat: 0, from: 2, to: 3, reason})).withContext(reason).toBe('olena goes up to level 3.');
      }
      expect(line({type: 'level_changed', seat: 0, from: 3, to: 1, reason: 'effect'})).toBe('olena drops to level 1.');
      expect(line({type: 'gear_changed', seat: 0, card: 17, def: 'annotation', attachedTo: 'ray_gun'})).toBe('olena attaches Annotation to Ray Gun.');
      expect(line({type: 'gear_changed', seat: 0})).toBe('olena’s gear changes.');
      expect(line({type: 'gear_changed', seat: 0, card: 10, def: 'ray_gun'})).toBe('olena puts Ray Gun on the table.');
      expect(line({type: 'role_changed', seat: 0, roles: ['critic']})).toBe('olena is now the Critic.');
      expect(line({type: 'role_changed', seat: 0, roles: ['critic', 'poet']})).toBe('olena is now the Critic and Poet.');
      expect(line({type: 'role_changed', seat: 0, roles: []})).toBe('olena has no role now.');
      expect(line({type: 'status_added', seat: 0, name: 'fight_modifier', amount: -5})).toBe('olena: −5 next fight.');
      expect(line({type: 'status_removed', seat: 0, name: 'no_one_shots'})).toBe('olena: “no one-shots next fight” is over.');
      expect(line({type: 'objective_completed', seat: 0, def: 'objective_beat_two_same_genre'}))
        .toBe('olena completes an objective: Beat two monsters of the same genre.');
      expect(line({type: 'checkpoint_fall', seat: 0})).toBe('olena falls back to the checkpoint.');
    });

    it('tells a fight', () => {
      expect(line({type: 'fight_started', fighter: 0, card: 5, def: 'paper_cut'})).toBe('olena fights Paper Cut.');
      expect(line({type: 'monster_added', def: 'silverfish', by: 1})).toBe('Silverfish joins the fight.');
      expect(line({type: 'monster_added', def: 'silverfish', by: 1, copy: true})).toBe('A copy of Silverfish joins the fight.');
      expect(line({type: 'monster_removed', def: 'silverfish', reason: 'charmed'})).toBe('Silverfish is charmed and leaves the fight.');
      expect(line({type: 'monster_removed', def: 'silverfish', reason: 'defended'})).toBe('Silverfish is driven out of the fight.');
      expect(line({type: 'monster_removed', def: 'silverfish'})).toBe('Silverfish leaves the fight.');
      expect(line({type: 'help_asked', fighter: 0, seat: 2, treasure: 1})).toBe('olena asks Bot 2 for help for 1 treasure.');
      expect(line({type: 'help_answered', seat: 2, accept: true, treasure: 1})).toBe('Bot 2 joins the fight.');
      expect(line({type: 'help_answered', seat: 2, accept: false})).toBe('Bot 2 refuses to help.');
      expect(line({type: 'helper_left', seat: 2})).toBe('Bot 2 leaves the fight.');
      expect(line({type: 'fighter_changed', seat: 2, by: 0})).toBe('Bot 2 takes over the fight.');
      expect(line({type: 'double_down', seat: 0})).toBe('olena doubles down.');
      expect(line({type: 'totals_changed', fighters: 14, monsters: 16})).toBe('14 against 16.');
      expect(line({type: 'fight_won', fighter: 0, helpers: [2], fighters: 17, monsters: 16})).toBe('olena wins the fight, 17 against 16.');
      expect(line({type: 'fight_lost', fighter: 0, fighters: 14, monsters: 16})).toBe('olena loses the fight, 14 against 16.');
      expect(line({type: 'fight_ended', outcome: 'resolved'})).toBe('The fight is over.');
      expect(line({type: 'fight_ended', outcome: 'tamed'})).toBe('The monster is tamed. No fight.');
      expect(line({type: 'fight_ended', outcome: 'passed'})).toBe('The monster lets them pass. No fight.');
      expect(line({type: 'fight_ended', outcome: 'toll'})).toBe('The toll is paid. No fight.');
      expect(line({type: 'fight_ended', outcome: 'empty'})).toBe('No monster is left. The fight is over.');
    });

    it('tells dice and escapes', () => {
      expect(line({type: 'die_rolled', seat: 0, roll: 5, purpose: 'run_away'})).toBe('olena rolls 5 to run away.');
      expect(line({type: 'die_rolled', seat: 0, roll: 2, purpose: 'rough_draft'})).toBe('olena rolls 2 for the monster’s level.');
      expect(line({type: 'die_rolled', seat: 0, roll: 2, purpose: 'penalty'})).toBe('olena rolls 2 for the penalty.');
      expect(line({type: 'die_rolled', seat: 0, roll: 6, purpose: 'saucer'})).toBe('olena rolls 6 for the Saucer of Milk.');
      expect(line({type: 'die_rolled', seat: 0, roll: 1, purpose: 'light_fingers'})).toBe('olena rolls 1 for Light Fingers.');
      expect(line({type: 'die_rolled', seat: 0, roll: 3})).toBe('olena rolls 3.');
      expect(line({type: 'die_set', seat: 1, roll: 6})).toBe('Bot 1 sets the die to 6.');
      expect(line({type: 'escaped', seat: 0, def: 'paper_cut', how: 'roll'})).toBe('olena escapes from Paper Cut.');
      expect(line({type: 'escaped', seat: 0, def: 'paper_cut', how: 'no_roll'})).toBe('olena slips away from Paper Cut without a roll.');
      expect(line({type: 'escaped', seat: 0, def: 'paper_cut', how: 'reroll'})).toBe('olena escapes from Paper Cut on the second roll.');
      expect(line({type: 'caught', seat: 0, def: 'paper_cut'})).toBe('Paper Cut catches olena.');
    });

    it('tells table events and still writes a line for a type it does not know', () => {
      expect(line({type: 'event_started', card: 190, def: 'silence_please', seat: 1})).toBe('Silence, Please begins.');
      expect(line({type: 'event_ended', card: 190, def: 'silence_please'})).toBe('Silence, Please is over.');
      expect(line({type: 'trade_proposed', from: 1, to: 0, give: ['ray_gun'], take: ['jetpack']})).toBe('Bot 1 offers olena Ray Gun for Jetpack.');
      expect(line({type: 'trade_proposed', from: 1, to: 0, give: ['ray_gun'], take: []})).toBe('Bot 1 offers olena Ray Gun for nothing.');
      expect(line({type: 'trade_done', from: 1, to: 0, give: ['ray_gun'], take: ['jetpack', 'trench_coat']}))
        .toBe('Bot 1 and olena trade: Ray Gun for Jetpack and Trench Coat.');
      expect(line({type: 'trade_declined', from: 1, to: 0})).toBe('olena turns the trade down.');
      expect(line({type: 'trade_declined'})).toBe('The trade is turned down.');
      expect(line({type: 'something_new'})).toBe('Something new.');
    });

    it('has a line with no hole in it for every event type in the contract', () => {
      const types = [
        'game_started', 'turn_started', 'phase_changed', 'game_over', 'card_drawn', 'book_opened', 'card_played', 'card_cancelled',
        'card_discarded', 'card_moved', 'hand_revealed', 'curse_applied', 'level_changed', 'gear_changed', 'role_changed',
        'status_added', 'status_removed', 'objective_completed', 'checkpoint_fall', 'fight_started', 'monster_added',
        'monster_removed', 'help_asked', 'help_answered', 'helper_left', 'fighter_changed', 'double_down', 'totals_changed',
        'fight_won', 'fight_lost', 'fight_ended', 'die_rolled', 'die_set', 'escaped', 'caught', 'event_started', 'event_ended',
        'trade_proposed', 'trade_done', 'trade_declined',
      ];
      for (const type of types) {
        const bare = line({type});
        expect(bare).withContext(type).not.toMatch(/undefined|null|NaN|\[object/);
        expect(bare).withContext(type).not.toBe(`${type.charAt(0).toUpperCase()}${type.slice(1).replace(/_/g, ' ')}.`);
        expect(bare.endsWith('.')).withContext(type).toBeTrue();
      }
    });

    it('marks rolls, level changes and fight results', () => {
      expect(eventTone({type: 'die_rolled'})).toBe('roll');
      expect(eventTone({type: 'die_set'})).toBe('roll');
      expect(eventTone({type: 'level_changed'})).toBe('level');
      expect(eventTone({type: 'checkpoint_fall'})).toBe('level');
      expect(eventTone({type: 'game_over'})).toBe('level');
      expect(eventTone({type: 'fight_won'})).toBe('fight');
      expect(eventTone({type: 'fight_lost'})).toBe('fight');
      expect(eventTone({type: 'card_played'})).toBe('plain');
    });
  });
});
