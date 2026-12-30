/**
 * The card game's wire shapes, as written in the backend's `docs/CARDGAME.md`. The client never works out a rule:
 * it shows the view, and sends back one of the server's `legalActions` unchanged.
 */

export type RoomStatus = 'LOBBY' | 'ACTIVE' | 'FINISHED';

export interface RoomPlayer {
  seat: number;
  userId: string | null;
  username: string;
  avatarUrl: string | null;
  /** True with a `userId`: a member's seat that a bot is playing for now. True without one: a bot's own seat. */
  bot: boolean;
}

export interface GameResult {
  winners: number[];
  /** Finished rooms include the final level of each seat. */
  levels?: number[];
  /** `level_10`, `clock`, `duel`, `shared`, `gold` or `stopped`. */
  reason: string;
}

export interface Room {
  id: string;
  status: RoomStatus;
  seats: number;
  hostSeat: number;
  youSeat: number | null;
  players: RoomPlayer[];
  createdAt: string;
  result: GameResult | null;
}

// ---- Card data (GET /cardgame/cards) ----

export type CardType = 'monster' | 'curse' | 'gear' | 'boost' | 'special' | 'role' | 'event' | 'objective';

/** One effect record: an id plus free-form parameters (`count`, `amount`, `max_level` and so on). */
export interface CardEffect {
  id: string;
  [parameter: string]: unknown;
}

export interface CardDef {
  id: string;
  name: string;
  type: CardType;
  deck: string;
  set: string;
  // monsters
  level?: number | null;
  level_rule?: string | null;
  genre?: string | null;
  treasure?: number;
  levels_won?: number;
  trait_text?: string | null;
  penalty_text?: string | null;
  abilities?: CardEffect[];
  // curses, events, objectives, gear, boosts, specials
  rules_text?: string | null;
  opened_text?: string | null;
  kind?: string | null;
  // gear and boosts
  bonus?: number;
  slot?: 'gear' | 'trinket' | 'none' | null;
  slots_used?: number;
  only_for?: string | null;
  gold?: number;
  // specials
  subtype?: string | null;
  timing_text?: string | null;
  effects?: CardEffect[];
  // roles
  passive_text?: string | null;
  paid_text?: string | null;
}

export interface CardData {
  version: string;
  source: string;
  roles: string[];
  genres: string[];
  cards: CardDef[];
}

/** The card data keyed by definition id. */
export type CardIndex = ReadonlyMap<string, CardDef>;

// ---- The view ----

/** A card on the table or in a hand: its instance id and its definition id. */
export interface CardRef {
  card: number;
  def: string;
}

export interface GearView extends CardRef {
  /** The definition id of the boost attached to this piece, or null. */
  boost: string | null;
  permit: boolean;
  active: boolean;
  bonus: number;
}

export interface StatusView {
  name: string;
  amount: number;
}

export interface PlayerView {
  seat: number;
  level: number;
  handCount: number;
  /** Null unless the hand is the viewer's own or lies face up. */
  hand: CardRef[] | null;
  gear: GearView[];
  gearBonus: number;
  roles: CardRef[];
  attached: CardRef[];
  statuses: StatusView[];
  objectiveCount: number;
  completed: CardRef[];
}

export interface YouView {
  seat: number;
  level: number;
  hand: CardRef[];
  objectives: CardRef[];
  handLimit: number;
  /** The definition id of the top book, shown to a Librarian in phase 1 of their turn. */
  topBook: string | null;
}

export interface ActiveEventView extends CardRef {
  openedBy: number;
  rule: string;
}

export interface FightHelperView {
  seat: number;
  treasure: number;
  noReward: boolean;
}

export interface FightMonsterView {
  key: number;
  /** The monster's instance id. A Double Booking copy carries the id of the monster it copies. */
  card: number;
  def: string;
  /** Null until the monster's level rule has set it. */
  level: number | null;
  treasure: number;
  enhancers: CardRef[];
  isCopy: boolean;
}

export interface FightModifierView {
  /** Absent, like `def`, for a Critic's paid +1. */
  card?: number | null;
  def?: string | null;
  side: 'FIGHTER' | 'MONSTERS';
  amount: number;
  by: number;
}

export interface FightView {
  fighter: number;
  helpers: FightHelperView[];
  monsters: FightMonsterView[];
  modifiers: FightModifierView[];
  fighters: number;
  monstersTotal: number;
  doubleDown: boolean;
  toAct: number;
  step: string;
  cardsPlayed: Record<string, number>;
  monsterSideSeats: number[];
}

export type Phase = 'SETUP' | 'PREPARE' | 'OPEN_BOOK' | 'PHASE_THREE' | 'END_TURN' | 'OVER';

export interface GameView {
  you: YouView | null;
  players: PlayerView[];
  turn: number;
  activeSeat: number;
  firstSeat: number;
  phase: Phase;
  bookDeckCount: number;
  treasureDeckCount: number;
  bookDiscard: CardRef[];
  treasureDiscard: CardRef[];
  activeEvents: ActiveEventView[];
  fight: FightView | null;
  waitingFor: number | null;
  waitingKind: DecisionKind | null;
  finalRound: boolean;
  result: GameResult | null;
}

// ---- Decisions and actions ----

export type DecisionKind =
  | 'SETUP' | 'PREPARE' | 'OPEN_BOOK' | 'PASS_OR_FIGHT' | 'PAY_TOLL' | 'PHASE_THREE' | 'END_TURN' | 'DOUBLE_DOWN'
  | 'FIGHT_ACTION' | 'ANSWER_HELP' | 'ANSWER_TRADE' | 'RESPOND' | 'RUN_ORDER' | 'RUN_AWAY' | 'CHOOSE_CARDS' | 'CHOOSE_PLAYER'
  | 'CHOOSE_OPTION' | 'CHARITY' | 'SHARE_WIN';

export type ActionType =
  | 'equip' | 'unequip' | 'attach_boost' | 'sell' | 'pay_gold' | 'play_role' | 'open_book' | 'second_draw' | 'pass'
  | 'look_for_trouble' | 'double_down' | 'ask_help' | 'answer_help' | 'play_card' | 'use_ability' | 'choose'
  | 'propose_trade' | 'answer_trade';

export interface ActionTargets {
  seat?: number | null;
  /** `fighter` or `monsters`. */
  side?: string | null;
  /** A monster's `key` inside the fight. */
  monster?: number | null;
  card?: number | null;
}

/** One action. Only the fields its type needs are filled; the server may send the rest as null or leave them out. */
export interface GameAction {
  type: ActionType;
  card?: number | null;
  cards?: number[] | null;
  replaces?: number | null;
  boost?: number | null;
  gear?: number | null;
  doubled?: number | null;
  forCard?: number | null;
  monster?: number | null;
  declare?: boolean | null;
  seat?: number | null;
  deal?: {treasure: number} | null;
  accept?: boolean | null;
  targets?: ActionTargets | null;
  option?: string | null;
  role?: string | null;
  ability?: string | null;
  cost?: number[] | null;
  /** `propose_trade`: the seat the offer goes to, and the gear on the two tables that would change hands. */
  to?: number | null;
  give?: number[] | null;
  take?: number[] | null;
}

/** What a decision is about. Which keys are present depends on the decision's kind. */
export interface DecisionContext {
  for?: string;
  opened?: string;
  monster?: string;
  fighter?: number;
  treasure?: number;
  /** In `RESPOND`, what is being answered (a def, `run_away` or `die`); in `CHOOSE_CARDS`, the seat that receives. */
  to?: string | number;
  card?: number;
  /** `RESPOND` to a card: the seat that played it, and the seat it is aimed at when there is one. */
  by?: number | null;
  target?: number | null;
  runner?: number;
  roller?: number;
  roll?: number;
  bonus?: number;
  /** In `RUN_AWAY`, the face the die must show or beat, every bonus counted. Below 1 is certain, above 6 impossible. */
  need?: number;
  monsters?: number[];
  from?: number;
  count?: number;
  options?: CardEffect[][];
  tied?: number[];
  /** `ANSWER_TRADE`: what the offering seat (`from`) gives and what it asks for. */
  give?: CardRef[];
  take?: CardRef[];
}

export interface Decision {
  id: number;
  kind: DecisionKind;
  legalActions: GameAction[];
  context: DecisionContext;
}

// ---- Events ----

/** Something that happened: a type and a flat payload. A card hidden from the viewer comes without `card` and `def`. */
export interface GameEvent {
  type: string;
  seat?: number | null;
  card?: number | null;
  def?: string | null;
  from?: number | string | null;
  to?: number | string | null;
  by?: number | string | null;
  roll?: number;
  purpose?: string;
  reason?: string;
  [field: string]: unknown;
}

// ---- WebSocket frames ----

export interface SyncFrame {
  type: 'sync';
  gameId: string;
  lastSeq: number;
}

export interface ActionFrame {
  type: 'action';
  gameId: string;
  decisionId: number;
  action: GameAction;
}

export interface InterruptFrame {
  type: 'interrupt';
  gameId: string;
  seq: number;
  action: GameAction;
}

export type ClientFrame = SyncFrame | ActionFrame | InterruptFrame;

export interface RoomFrame {
  type: 'room';
  room: Room;
}

export interface UpdateFrame {
  type: 'update';
  gameId: string;
  seq: number;
  events: GameEvent[];
  view: GameView;
  decision: Decision | null;
  waitingFor: number | null;
  interrupts: GameAction[];
}

export type RejectionReason =
  | 'stale_decision' | 'not_your_decision' | 'illegal_action' | 'not_in_game' | 'game_over' | 'bad_message' | 'server_error';

export interface RejectedFrame {
  type: 'rejected';
  gameId: string;
  /** One of `RejectionReason`; kept open so a reason added on the server still reads. */
  reason: string;
  currentDecisionId?: number | null;
}

export type ServerFrame = RoomFrame | UpdateFrame | RejectedFrame;
