import {
  CardEffect, CardIndex, Decision, GameAction, GameEvent, GameResult, GameView, PlayerView, Room,
} from './cardgame.models';

/**
 * Words for what the server sends. Nothing here decides what a player may do: the server lists the legal actions,
 * and these functions name them, sort them onto cards and buttons, and write the log.
 */

// ---- Names ----

export function seatName(room: Room | null, seat: number | null | undefined): string {
  if (seat === null || seat === undefined) return $localize`someone`;
  return room?.players.find(player => player.seat === seat)?.username ?? $localize`Seat ${seat + 1}:seat:`;
}

function readable(id: string): string {
  const words = id.replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A card's name from the card data. A definition the data does not hold reads as its id in plain words. */
export function cardName(cards: CardIndex, def: string | null | undefined): string {
  if (!def) return $localize`a card`;
  const name = cards.get(def)?.name ?? readable(def);
  // An objective is named by its sentence; inside a label the full stop would end the label early.
  return name.replace(/\.$/, '');
}

/** The definition id of every card instance the viewer can see, by instance id. */
export function visibleCards(view: GameView): Map<number, string> {
  const seen = new Map<number, string>();
  const add = (refs: readonly {card: number; def: string}[] | null | undefined) => refs?.forEach(ref => seen.set(ref.card, ref.def));
  add(view.you?.hand);
  add(view.you?.objectives);
  for (const player of view.players) {
    add(player.hand);
    add(player.gear);
    add(player.roles);
    add(player.attached);
    add(player.completed);
  }
  add(view.bookDiscard);
  add(view.treasureDiscard);
  add(view.activeEvents);
  for (const monster of view.fight?.monsters ?? []) {
    seen.set(monster.card, monster.def);
    add(monster.enhancers);
  }
  for (const modifier of view.fight?.modifiers ?? []) {
    if (typeof modifier.card === 'number' && modifier.def) seen.set(modifier.card, modifier.def);
  }
  return seen;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return $localize`${names[0]}:first: and ${names[1]}:second:`;
  return $localize`${names.slice(0, -1).join(', ')}:list: and ${names[names.length - 1]}:last:`;
}

function treasures(count: number): string {
  if (count <= 0) return $localize`nothing`;
  return count === 1 ? $localize`1 treasure` : $localize`${count}:count: treasures`;
}

// ---- Effects (the options of a "choose one") ----

function describeEffect(effect: CardEffect): string {
  const count = typeof effect['count'] === 'number' ? effect['count'] : 1;
  switch (effect.id) {
    case 'gain_levels':
      return count === 1 ? $localize`Go up a level` : $localize`Go up ${count}:count: levels`;
    case 'lose_levels':
      return count === 1 ? $localize`Lose a level` : $localize`Lose ${count}:count: levels`;
    case 'draw_treasure':
      return count === 1 ? $localize`Draw 1 treasure` : $localize`Draw ${count}:count: treasures`;
    case 'lose_gear':
      return count === 1 ? $localize`Lose a piece of gear` : $localize`Lose ${count}:count: pieces of gear`;
    case 'discard':
      return count === 1 ? $localize`Discard a card` : $localize`Discard ${count}:count: cards`;
    case 'discard_hand':
      return $localize`Discard your hand`;
    case 'lose_role':
      return $localize`Lose your role`;
    case 'fall_to_checkpoint':
      return $localize`Fall back to the checkpoint`;
    case 'reveal_hand':
      return $localize`Show your hand`;
    default:
      return readable(effect.id);
  }
}

/** One option of a choice, from its effect records: "Lose 2 levels", "Draw 2 treasures". */
export function describeEffects(effects: readonly CardEffect[] | null | undefined): string {
  if (!effects?.length) return $localize`Nothing`;
  const [first, ...rest] = effects.map(describeEffect);
  return joinNames([first, ...rest.map(text => text.charAt(0).toLowerCase() + text.slice(1))]);
}

/** The same option, said about another player: "olena loses a level". */
function describeEffectsOn(effects: readonly CardEffect[] | null | undefined, name: string): string {
  const first = effects?.[0];
  const count = typeof first?.['count'] === 'number' ? first['count'] : 1;
  switch (first?.id) {
    case 'lose_levels':
      return count === 1 ? $localize`${name}:name: loses a level` : $localize`${name}:name: loses ${count}:count: levels`;
    case 'gain_levels':
      return count === 1 ? $localize`${name}:name: goes up a level` : $localize`${name}:name: goes up ${count}:count: levels`;
    default:
      return $localize`${describeEffects(effects)}:effect:, on ${name}:name:`;
  }
}

// ---- Actions ----

interface Telling {
  view: GameView;
  cards: CardIndex;
  decision: Decision | null;
  room: Room | null;
  instances: Map<number, string>;
}

function instanceName(telling: Telling, card: number | null | undefined): string | null {
  if (card === null || card === undefined) return null;
  const def = telling.instances.get(card);
  return def ? cardName(telling.cards, def) : null;
}

function monsterName(telling: Telling, key: number | null | undefined): string {
  const monster = telling.view.fight?.monsters.find(candidate => candidate.key === key);
  return monster ? cardName(telling.cards, monster.def) : $localize`the monster`;
}

function roleName(telling: Telling, role: string | null | undefined): string {
  return role ? cardName(telling.cards, role) : '';
}

/** The base purpose of a pick: `give_gear:fantasy,scifi` is still `give_gear`. */
function purposeOf(decision: Decision | null): string {
  return (decision?.context.for ?? '').split(':')[0];
}

function describePass(telling: Telling): string {
  switch (telling.decision?.kind) {
    case 'SETUP':
      return $localize`Ready`;
    case 'PREPARE':
      return $localize`Go on without a book`;
    case 'OPEN_BOOK':
      return $localize`Keep the book`;
    case 'PHASE_THREE':
      return $localize`Go on`;
    case 'END_TURN':
      return $localize`End turn`;
    case 'RESPOND':
      return $localize`Let it happen`;
    case 'RUN_AWAY':
      return $localize`Accept the roll`;
    case 'CHOOSE_OPTION':
      return telling.decision.context.for === 'payback' ? $localize`Keep Payback` : $localize`Pass`;
    default:
      return $localize`Pass`;
  }
}

function describeSell(action: GameAction, telling: Telling): string {
  const names = (action.cards ?? []).map(card => instanceName(telling, card) ?? $localize`a card`);
  const doubled = instanceName(telling, action.doubled);
  return doubled
    ? $localize`Sell ${joinNames(names)}:cards: for a level, ${doubled}:doubled: at double value`
    : $localize`Sell ${joinNames(names)}:cards: for a level`;
}

function describePayGold(action: GameAction, telling: Telling): string {
  const names = joinNames((action.cards ?? []).map(card => instanceName(telling, card) ?? $localize`a card`));
  const kind = telling.decision?.kind;
  const paidFor = action.forCard === null || action.forCard === undefined ? undefined : telling.instances.get(action.forCard);
  const card = paidFor ? telling.cards.get(paidFor) : undefined;
  if (card?.type === 'monster' || kind === 'PAY_TOLL' || kind === 'PASS_OR_FIGHT') {
    const monster = card?.type === 'monster' ? card : telling.cards.get(telling.decision?.context.monster ?? '');
    if (!monster) return $localize`Pay the toll with ${names}:cards:`;
    const gold = monster.abilities?.find(ability => ability.id === 'toll')?.['gold'];
    return typeof gold === 'number'
      ? $localize`Pay ${monster.name}:monster:’s toll of ${gold}:gold: gold with ${names}:cards:`
      : $localize`Pay ${monster.name}:monster:’s toll with ${names}:cards:`;
  }
  if (!card) return $localize`Pay with ${names}:cards:`;
  const price = card.effects?.find(effect => effect.id === 'junk')?.['remove_cost_gold'];
  return typeof price === 'number'
    ? $localize`Pay ${price}:gold: gold with ${names}:cards: to get rid of ${card.name}:card:`
    : $localize`Pay with ${names}:cards: to get rid of ${card.name}:card:`;
}

function describePlayCard(action: GameAction, telling: Telling): string {
  const {cards, decision, room, view} = telling;
  const def = action.card === null || action.card === undefined ? undefined : telling.instances.get(action.card);
  const card = def ? cards.get(def) : undefined;
  const name = cardName(cards, def);
  const targets = action.targets ?? {};
  const seat = targets.seat;
  const hasSeat = seat !== null && seat !== undefined;
  const hasMonster = targets.monster !== null && targets.monster !== undefined;

  if (card?.type === 'monster') {
    if (action.option === 'defend') return $localize`Throw ${name}:card: at ${monsterName(telling, targets.monster)}:monster:`;
    return $localize`Add ${name}:card: to the fight`;
  }
  if (card?.type === 'curse' && hasSeat) return $localize`Curse ${seatName(room, seat)}:name: with ${name}:card:`;

  if (decision?.kind === 'RESPOND') {
    const answered = typeof decision.context.to === 'string' ? decision.context.to : undefined;
    const against = answered && answered !== 'run_away' && answered !== 'die' ? cardName(cards, answered) : null;
    if (def === 'nullifier') {
      return against ? $localize`Cancel ${against}:target: with ${name}:card:` : $localize`Cancel it with ${name}:card:`;
    }
    if (def === 'reflect') {
      return against ? $localize`Send ${against}:target: back with ${name}:card:` : $localize`Send it back with ${name}:card:`;
    }
    if (answered === 'die' && action.option) return $localize`Set the die to ${action.option}:roll: (${name}:card:)`;
    if (answered === 'run_away' && hasSeat) return $localize`Make ${seatName(room, seat)}:name: fail the roll with ${name}:card:`;
  }

  if (action.option === 'cards' && def === 'payback') return $localize`${name}:card:: take a hand card from each of them`;
  if (action.option === 'gear' && hasSeat) {
    const gear = instanceName(telling, targets.card) ?? $localize`a piece of gear`;
    return $localize`${name}:card:: take ${gear}:gear: from ${seatName(room, seat)}:name:`;
  }

  // A numbered option picks one branch of the card's own "choose one".
  const branches = card?.effects?.find(effect => effect.id === 'choose_one')?.['options'] as CardEffect[][] | undefined;
  const branch = action.option !== null && action.option !== undefined ? branches?.[Number(action.option)] : undefined;
  if (branch) {
    const what = hasSeat ? describeEffectsOn(branch, seatName(room, seat)) : describeEffects(branch).toLowerCase();
    return $localize`${name}:card:: ${what}:effect:`;
  }

  if (targets.side === 'monsters') return $localize`Play ${name}:card: for the monsters`;
  if (targets.side === 'fighter') {
    return view.you && view.fight?.fighter === view.you.seat
      ? $localize`Play ${name}:card: for yourself`
      : $localize`Play ${name}:card: for the fighter`;
  }
  if (hasMonster) return $localize`Play ${name}:card: on ${monsterName(telling, targets.monster)}:monster:`;
  if (hasSeat) return $localize`Play ${name}:card: on ${seatName(room, seat)}:name:`;
  const onCard = instanceName(telling, targets.card);
  if (onCard) {
    return telling.cards.get(telling.instances.get(targets.card!) ?? '')?.type === 'monster'
      ? $localize`Add ${onCard}:monster: to the fight with ${name}:card:`
      : $localize`Play ${name}:card: on ${onCard}:target:`;
  }
  return $localize`Play ${name}:card:`;
}

function describeAbility(action: GameAction, telling: Telling): string {
  const {room} = telling;
  const role = roleName(telling, action.role);
  const cost = joinNames((action.cost ?? []).map(card => instanceName(telling, card) ?? $localize`a card`));
  const targets = action.targets ?? {};
  switch (action.ability) {
    case 'bonus':
      return $localize`Discard ${cost}:cost:: +1 (${role}:role:)`;
    case 'run_bonus':
      return $localize`Discard ${cost}:cost:: +1 to run away (${role}:role:)`;
    case 'charm':
      return $localize`Discard your hand to charm ${monsterName(telling, targets.monster)}:monster: (${role}:role:)`;
    case 'cancel': {
      const enhancer = instanceName(telling, targets.card) ?? $localize`an enhancer`;
      return $localize`Discard ${cost}:cost:: cancel ${enhancer}:enhancer: (${role}:role:)`;
    }
    case 'take_discard':
      return $localize`Take the top of the book discard instead (${role}:role:)`;
    case 'peek':
      return $localize`Discard ${cost}:cost:: look at ${seatName(room, targets.seat)}:name:’s hand (${role}:role:)`;
    case 'exempt': {
      const gear = instanceName(telling, targets.card) ?? $localize`a piece of gear`;
      return $localize`Discard ${cost}:cost:: ${gear}:gear: ignores its role (${role}:role:)`;
    }
    case 'reroll':
      return $localize`Discard ${cost}:cost:: roll again (${role}:role:)`;
    case 'key_cancel':
      return $localize`Discard the Fire Exit Key to cancel it`;
    case 'fire_exit':
      return $localize`Use the Fire Exit Key: escape and lose a level`;
    case 'saucer':
      return $localize`Try the Saucer of Milk`;
    default:
      return role
        ? $localize`Use ${readable(action.ability ?? 'ability').toLowerCase()}:ability: (${role}:role:)`
        : $localize`Use ${readable(action.ability ?? 'ability').toLowerCase()}:ability:`;
  }
}

function describeChoose(action: GameAction, telling: Telling): string {
  const {cards, decision, room, view} = telling;
  const context = decision?.context ?? {};
  const picked = action.cards?.length ? joinNames(action.cards.map(card => instanceName(telling, card) ?? $localize`a card`)) : null;
  const hasSeat = action.seat !== null && action.seat !== undefined;

  if (picked) {
    if (decision?.kind === 'SETUP') return $localize`Return “${picked}:card:”`;
    if (decision?.kind === 'CHARITY') {
      return hasSeat ? $localize`Give ${picked}:card: to ${seatName(room, action.seat)}:name:` : $localize`Give ${picked}:card: away`;
    }
    const theirs = context.from !== undefined && view.you !== null && context.from !== view.you.seat;
    const taker = typeof context.to === 'number' && context.to !== view.you?.seat ? seatName(room, context.to) : null;
    switch (purposeOf(decision)) {
      case 'discard':
        return $localize`Discard ${picked}:card:`;
      case 'give_card':
      case 'give_gear':
        return taker ? $localize`Give ${picked}:card: to ${taker}:name:` : $localize`Give ${picked}:card: away`;
      case 'lose_gear':
        return theirs ? $localize`${seatName(room, context.from)}:name: loses ${picked}:card:` : $localize`Lose ${picked}:card:`;
      case 'fit_gear':
        return $localize`Give up ${picked}:card:`;
      case 'steal_gear':
        return taker ? $localize`${taker}:name: takes ${picked}:card:` : $localize`Take ${picked}:card:`;
      case 'lose_role':
        return $localize`Give up ${picked}:card:`;
      default:
        return $localize`Choose ${picked}:card:`;
    }
  }

  if (hasSeat && (action.option === null || action.option === undefined)) {
    return context.for === 'chain_letter'
      ? $localize`Pass the Chain Letter to ${seatName(room, action.seat)}:name:`
      : $localize`Choose ${seatName(room, action.seat)}:name:`;
  }

  const monster = context.monster ? cardName(cards, context.monster) : $localize`the monster`;
  switch (decision?.kind) {
    case 'PASS_OR_FIGHT':
    case 'PAY_TOLL':
      if (action.option === 'fight') return $localize`Fight ${monster}:monster:`;
      if (action.option === 'pass') return $localize`Walk past ${monster}:monster:`;
      break;
    case 'RUN_ORDER':
      return $localize`Run from ${monsterName(telling, Number(action.option))}:monster: first`;
    case 'RUN_AWAY':
      if (action.option === 'roll') return $localize`Roll the die`;
      break;
    case 'SHARE_WIN':
      if (action.option === 'share') return $localize`Share the win`;
      if (action.option === 'duel') return $localize`Settle it with a duel`;
      break;
    case 'CHOOSE_OPTION':
      if (action.option === 'steal') return $localize`Roll to take a treasure`;
      if (action.option === 'skip') return $localize`Leave it`;
      if (context.options && action.option !== null && action.option !== undefined) {
        return describeEffects(context.options[Number(action.option)]);
      }
      break;
  }
  if (action.option === 'roll') return $localize`Roll the die`;
  if (action.option === 'fight') return $localize`Fight`;
  if (action.option && /^\d+$/.test(action.option)) return $localize`Option ${Number(action.option) + 1}:number:`;
  return action.option ? readable(action.option) : $localize`Choose`;
}

/**
 * A short label for one legal action: card names from the card data, seat names from the room, monsters from the
 * fight by `key`, and the decision's kind and context for what the action means here.
 */
export function describeAction(
  action: GameAction, view: GameView, cards: CardIndex, decision: Decision | null, room: Room | null = null,
): string {
  const telling: Telling = {view, cards, decision, room, instances: visibleCards(view)};
  const name = (card: number | null | undefined) => instanceName(telling, card) ?? $localize`a card`;
  switch (action.type) {
    case 'equip': {
      const replaced = instanceName(telling, action.replaces);
      return replaced
        ? $localize`Equip ${name(action.card)}:card:, replacing ${replaced}:replaced:`
        : $localize`Equip ${name(action.card)}:card:`;
    }
    case 'unequip':
      return $localize`Take ${name(action.card)}:card: back into your hand`;
    case 'attach_boost':
      return $localize`Attach ${name(action.boost)}:boost: to ${name(action.gear)}:gear:`;
    case 'sell':
      return describeSell(action, telling);
    case 'pay_gold':
      return describePayGold(action, telling);
    case 'play_role': {
      const replaced = instanceName(telling, action.replaces);
      return replaced
        ? $localize`Become the ${name(action.card)}:role: in place of the ${replaced}:replaced:`
        : $localize`Become the ${name(action.card)}:role:`;
    }
    case 'open_book':
      return $localize`Open a book`;
    case 'second_draw':
      return $localize`Draw a second book`;
    case 'pass':
      return describePass(telling);
    case 'look_for_trouble':
      return $localize`Look for trouble with ${name(action.monster)}:monster:`;
    case 'double_down':
      return action.declare ? $localize`Double down` : $localize`Fight without doubling`;
    case 'ask_help':
      return $localize`Ask ${seatName(room, action.seat)}:name: for help for ${treasures(action.deal?.treasure ?? 0)}:treasure:`;
    case 'answer_help': {
      const fighter = seatName(room, decision?.context.fighter ?? view.fight?.fighter);
      return action.accept ? $localize`Help ${fighter}:name:` : $localize`Refuse`;
    }
    case 'answer_trade':
      return action.accept ? $localize`Accept` : $localize`Decline`;
    case 'propose_trade': {
      const give = joinNames((action.give ?? []).map(name));
      const take = joinNames((action.take ?? []).map(name));
      const who = seatName(room, action.to);
      if (!take) return $localize`Give ${give}:give: to ${who}:name:`;
      if (!give) return $localize`Ask ${who}:name: for ${take}:take:`;
      return $localize`Offer ${who}:name: ${give}:give: for ${take}:take:`;
    }
    case 'play_card':
      return describePlayCard(action, telling);
    case 'use_ability':
      return describeAbility(action, telling);
    case 'choose':
      return describeChoose(action, telling);
    default:
      return readable(String((action as {type: unknown}).type));
  }
}

// ---- Sorting actions onto cards and buttons ----

/** One button of the action bar. With several actions it opens a list of them under `title`. */
export interface TableEntry {
  key: string;
  /** Null for a single action, which is labelled by `describeAction`. */
  title: string | null;
  actions: GameAction[];
}

export interface ActionGroups {
  /** Actions tied to one of the viewer's own cards, by instance id. */
  byCard: Map<number, GameAction[]>;
  /** Everything else, in the server's order. */
  table: TableEntry[];
}

/** The instance ids of the cards in the viewer's hand and in front of them. */
export function ownCards(view: GameView): Set<number> {
  const own = new Set<number>();
  if (!view.you) return own;
  const me = view.players.find(player => player.seat === view.you?.seat);
  for (const ref of [...view.you.hand, ...view.you.objectives, ...(me?.gear ?? []), ...(me?.roles ?? []), ...(me?.attached ?? [])]) {
    own.add(ref.card);
  }
  return own;
}

/** The card an action hangs on, when it hangs on one. */
function anchorCard(action: GameAction): number | null {
  switch (action.type) {
    case 'equip':
    case 'unequip':
    case 'play_role':
    case 'play_card':
      return action.card ?? null;
    case 'attach_boost':
      return action.boost ?? null;
    case 'look_for_trouble':
      return action.monster ?? null;
    case 'choose':
      return action.cards?.length === 1 ? action.cards[0] : null;
    default:
      return null;
  }
}

function abilityTitle(action: GameAction, cards: CardIndex | null): string {
  const role = action.role ? (cards ? cardName(cards, action.role) : readable(action.role)) : '';
  switch (action.ability) {
    case 'bonus':
      return $localize`${role}:role:: discard a card for +1`;
    case 'run_bonus':
      return $localize`${role}:role:: discard a card for +1 to run away`;
    case 'charm':
      return $localize`${role}:role:: charm a monster`;
    case 'cancel':
      return $localize`${role}:role:: cancel an enhancer`;
    case 'peek':
      return $localize`${role}:role:: look at a hand`;
    case 'exempt':
      return $localize`${role}:role:: free a piece of gear`;
    case 'reroll':
      return $localize`${role}:role:: discard a card to roll again`;
    default:
      return role || readable(action.ability ?? 'ability');
  }
}

/**
 * Splits a list of legal actions into those that belong to one of the viewer's own cards (so the card is raised and
 * clicked) and the rest, which become buttons. A paid ability is one button per role and ability, and a request for
 * help is one button per player, each listing its variants.
 */
export function groupActionList(actions: readonly GameAction[], view: GameView, cards: CardIndex | null = null, room: Room | null = null): ActionGroups {
  const own = ownCards(view);
  const byCard = new Map<number, GameAction[]>();
  const table: TableEntry[] = [];
  const entries = new Map<string, TableEntry>();
  const grouped = (key: string, title: string, action: GameAction) => {
    let entry = entries.get(key);
    if (!entry) {
      entry = {key, title, actions: []};
      entries.set(key, entry);
      table.push(entry);
    }
    entry.actions.push(action);
  };

  actions.forEach((action, index) => {
    const anchor = anchorCard(action);
    if (anchor !== null && own.has(anchor)) {
      byCard.set(anchor, [...(byCard.get(anchor) ?? []), action]);
    } else if (action.type === 'use_ability') {
      grouped(`ability:${action.role ?? ''}:${action.ability ?? ''}`, abilityTitle(action, cards), action);
    } else if (action.type === 'ask_help') {
      grouped(`help:${action.seat}`, $localize`Ask ${seatName(room, action.seat)}:name: for help`, action);
    } else {
      table.push({key: `${action.type}:${index}`, title: null, actions: [action]});
    }
  });
  // A group of one is an ordinary button.
  for (const entry of table) if (entry.actions.length === 1) entry.title = null;
  return {byCard, table};
}

export function groupActions(decision: Decision | null, view: GameView, cards: CardIndex | null = null, room: Room | null = null): ActionGroups {
  return groupActionList(decision?.legalActions ?? [], view, cards, room);
}

/** The one action that moves the game on, shown as the primary button: open a book, pass, roll, or fight. */
export function primaryAction(decision: Decision | null): GameAction | null {
  const actions = decision?.legalActions ?? [];
  return actions.find(action => action.type === 'open_book')
    ?? actions.find(action => action.type === 'pass')
    ?? actions.find(action => action.type === 'choose' && action.option === 'roll')
    ?? actions.find(action => action.type === 'choose' && action.option === 'fight')
    ?? actions.find(action => action.type === 'double_down' && action.declare === false)
    ?? actions.find(action => action.type === 'answer_trade' && action.accept === true)
    ?? null;
}

// ---- The prompt ----

function left(count: number | undefined): string {
  return count !== undefined && count > 1 ? $localize` (${count}:count: left)` : '';
}

/** A die face to reach: "a 6", or "5 or more". Faces outside the die are said plainly by the caller. */
function describeNeed(need: number): string {
  if (need > 6) return $localize`more than a die can show`;
  if (need >= 6) return $localize`a 6`;
  return $localize`${Math.max(1, need)}:need: or more`;
}

/** The question the viewer is being asked, in plain words. */
export function describeDecision(
  decision: Decision, view: GameView, cards: CardIndex, room: Room | null = null, events: readonly GameEvent[] = [],
): string {
  const context = decision.context ?? {};
  const monster = context.monster ? cardName(cards, context.monster) : $localize`the monster`;
  switch (decision.kind) {
    case 'SETUP':
      return context.for === 'return_objective'
        ? $localize`Before the game: return one of your three objectives`
        : $localize`Before the game: put gear and a role on the table, then say you are ready`;
    case 'PREPARE':
      return $localize`Phase 1: prepare, then open a book`;
    case 'OPEN_BOOK':
      return $localize`You opened ${cardName(cards, context.opened)}:card:: keep it or turn the page`;
    case 'PASS_OR_FIGHT':
    case 'PAY_TOLL': {
      const question = decision.kind === 'PAY_TOLL'
        ? $localize`${monster}:monster: asks for a toll: pay it or fight`
        : $localize`${monster}:monster: is out: decide before the fight starts`;
      // A way out that lies in the hand is easy to miss among the buttons, so the question names it.
      const instances = visibleCards(view);
      const held = decision.legalActions.find(action => action.type === 'play_card' && typeof action.card === 'number' && instances.has(action.card));
      return held ? $localize`${question}:question:, or play ${cardName(cards, instances.get(held.card!))}:card: from your hand` : question;
    }
    case 'PHASE_THREE':
      return $localize`Phase 3: look for trouble or draw a second book`;
    case 'END_TURN':
      return $localize`Phase 4: set your table, then end your turn`;
    case 'DOUBLE_DOWN':
      return $localize`Double down? One more level if you win, one more lost if you fail to escape`;
    case 'FIGHT_ACTION': {
      const fighter = view.fight?.fighter;
      return view.you && fighter === view.you.seat
        ? $localize`Your fight: play a card or pass`
        : $localize`${seatName(room, fighter)}:name:’s fight: play a card or pass`;
    }
    case 'ANSWER_HELP':
      return $localize`${seatName(room, context.fighter)}:name: asks for your help for ${treasures(context.treasure ?? 0)}:treasure:`;
    case 'ANSWER_TRADE': {
      const who = seatName(room, context.from);
      const give = joinNames((context.give ?? []).map(ref => cardName(cards, ref.def)));
      const take = joinNames((context.take ?? []).map(ref => cardName(cards, ref.def)));
      if (!take) return $localize`${who}:name: offers you ${give}:give: for nothing`;
      if (!give) return $localize`${who}:name: asks for your ${take}:take: for nothing`;
      return $localize`${who}:name: offers ${give}:give: for your ${take}:take:`;
    }
    case 'RESPOND':
      if (context.to === 'run_away') return $localize`${seatName(room, context.runner)}:name: is about to roll to run away`;
      if (context.to === 'die') return $localize`${seatName(room, context.roller)}:name: rolled ${context.roll ?? 0}:roll:: change it or let it stand`;
    {
      const played = cardName(cards, typeof context.to === 'string' ? context.to : null);
      // The context says who played it and on whom; a server that does not is read from the event that came along.
      const play = [...events].reverse().find(event => event.type === 'card_played' && event.card === context.card);
      const caster = context.by ?? play?.seat;
      if (typeof caster !== 'number') return $localize`${played}:card: is being played: answer it or let it happen`;
      const by = seatName(room, caster);
      const target = context.by === null || context.by === undefined ? play?.['targetSeat'] : context.target;
      if (typeof target !== 'number') return $localize`${by}:name: plays ${played}:card:: answer it or let it happen`;
      return target === view.you?.seat
        ? $localize`${by}:name: plays ${played}:card: on you: answer it or let it happen`
        : $localize`${by}:name: plays ${played}:card: on ${seatName(room, target)}:target:: answer it or let it happen`;
    }
    case 'RUN_ORDER':
      return $localize`Choose which monster to run from first`;
    case 'RUN_AWAY': {
      const need = context.need;
      if (context.roll !== undefined) {
        return need === undefined
          ? $localize`You rolled ${context.roll}:roll: and ${monster}:monster: has you: roll again or accept it`
          : $localize`You rolled ${context.roll}:roll: and needed ${describeNeed(need)}:need:: roll again or let ${monster}:monster: have you`;
      }
      if (need === undefined) return $localize`Run from ${monster}:monster:: roll the die`;
      if (need <= 1) return $localize`Run from ${monster}:monster:: any roll gets you away`;
      if (need > 6) return $localize`Run from ${monster}:monster:: no roll can get you away`;
      return $localize`Run from ${monster}:monster:: you need ${describeNeed(need)}:need:`;
    }
    case 'CHOOSE_CARDS': {
      const other = context.from !== undefined && view.you !== null && context.from !== view.you.seat;
      const taker = typeof context.to === 'number' && context.to !== view.you?.seat ? seatName(room, context.to) : null;
      switch (purposeOf(decision)) {
        case 'discard':
          return $localize`Choose a card to discard${left(context.count)}:left:`;
        case 'fit_gear':
          return $localize`Your gear no longer fits: give up a piece`;
        case 'give_card':
          return taker
            ? $localize`Choose a card to give to ${taker}:name:${left(context.count)}:left:`
            : $localize`Choose a card to give away${left(context.count)}:left:`;
        case 'lose_gear':
          return other
            ? $localize`Choose a piece of ${seatName(room, context.from)}:name:’s gear for them to lose${left(context.count)}:left:`
            : $localize`Choose a piece of gear to lose${left(context.count)}:left:`;
        case 'give_gear':
          return taker
            ? $localize`Choose a piece of gear to give to ${taker}:name:${left(context.count)}:left:`
            : $localize`Choose a piece of gear to give away${left(context.count)}:left:`;
        case 'steal_gear':
          return taker
            ? $localize`Choose a piece of gear for ${taker}:name: to take${left(context.count)}:left:`
            : $localize`Choose a piece of gear to take${left(context.count)}:left:`;
        case 'lose_role':
          return $localize`Choose a role to give up`;
        default:
          return $localize`Choose a card${left(context.count)}:left:`;
      }
    }
    case 'CHARITY':
      return $localize`You hold too many cards: give one away${left(context.count)}:left:`;
    case 'CHOOSE_PLAYER':
      return context.for === 'chain_letter' ? $localize`Choose who gets the Chain Letter` : $localize`Choose a player`;
    case 'CHOOSE_OPTION':
      if (context.for === 'light_fingers') return $localize`Light Fingers: roll to take one of the treasures, or leave it`;
      if (context.for === 'payback') return $localize`Payback: take cards or a piece of gear, or keep it`;
      return $localize`Choose one`;
    case 'SHARE_WIN':
      return $localize`The game ends level: share the win or settle it with a duel`;
    default:
      return $localize`Your move`;
  }
}

/** The pending decisions during which a trade may be offered, as long as nobody is fighting. */
const TRADE_MOMENTS: readonly (string | null)[] = ['PREPARE', 'PHASE_THREE', 'END_TURN'];

/** Whether a seated viewer may offer a trade right now: a quiet moment of somebody's turn, with no fight on. */
export function canProposeTrade(view: GameView): boolean {
  return view.you !== null && !view.result && !view.fight && TRADE_MOMENTS.includes(view.waitingKind);
}

/** The line shown to everyone who is not being asked. */
export function describeWaiting(view: GameView, room: Room | null, waitingFor: number | null): string {
  if (view.result) return $localize`The game is over`;
  if (waitingFor === null || waitingFor === undefined) return $localize`Waiting…`;
  return $localize`Waiting for ${seatName(room, waitingFor)}:name:…`;
}

/** Why an action came back, for the line under the action bar. */
export function describeRejection(reason: string): string {
  switch (reason) {
    case 'stale_decision':
      return $localize`The table moved on before that reached it. Choose again.`;
    case 'not_your_decision':
      return $localize`It is not your move.`;
    case 'illegal_action':
      return $localize`That move is not allowed right now.`;
    case 'not_in_game':
      return $localize`You are not seated at this table.`;
    case 'game_over':
      return $localize`The game is over.`;
    case 'server_error':
      return $localize`That did not go through. Try again in a moment.`;
    default:
      return $localize`The table did not understand that. Try again.`;
  }
}

// ---- The table ----

/** A player's power in a fight before any card is played: level plus gear. */
export function playerPower(player: Pick<PlayerView, 'level' | 'gearBonus'>): number {
  return player.level + player.gearBonus;
}

/**
 * The seats in playing order, turned so the viewer comes first (drawn at the bottom of the table) and the others
 * follow clockwise. A spectator sees the seats from seat 0.
 */
export function rotateSeats<T extends {seat: number}>(players: readonly T[], youSeat: number | null | undefined): T[] {
  const sorted = [...players].sort((a, b) => a.seat - b.seat);
  const at = sorted.findIndex(player => player.seat === youSeat);
  return at <= 0 ? sorted : [...sorted.slice(at), ...sorted.slice(0, at)];
}

/** How the game ended, in plain words: "olena wins on the clock". */
export function describeResult(result: GameResult, room: Room | null): string {
  const names = joinNames(result.winners.map(seat => seatName(room, seat)));
  if (!result.winners.length) return $localize`The game was stopped with no winner`;
  const several = result.winners.length > 1;
  switch (result.reason) {
    case 'level_10':
      return several ? $localize`${names}:names: reach level 10` : $localize`${names}:names: reaches level 10`;
    case 'clock':
      return several ? $localize`${names}:names: win on the clock` : $localize`${names}:names: wins on the clock`;
    case 'duel':
      return several ? $localize`${names}:names: win the final duel` : $localize`${names}:names: wins the final duel`;
    case 'shared':
      return several ? $localize`${names}:names: share the win` : $localize`${names}:names: wins`;
    case 'gold':
      return several ? $localize`${names}:names: win on gold` : $localize`${names}:names: wins on gold`;
    case 'stopped':
      return $localize`The game was stopped`;
    default:
      return several ? $localize`${names}:names: win` : $localize`${names}:names: wins`;
  }
}

/** A lingering marker on a player, as a chip. */
export function describeStatus(name: string, amount: number): string {
  const signed = amount > 0 ? `+${amount}` : `${amount}`.replace('-', '−');
  switch (name) {
    case 'no_help':
      return $localize`No helper next fight`;
    case 'may_not_open_book':
      return $localize`May not open a book`;
    case 'fight_modifier':
      return $localize`${signed}:amount: next fight`;
    case 'run_away_modifier':
      return $localize`${signed}:amount: next run-away roll`;
    case 'no_one_shots':
      return $localize`No one-shots next fight`;
    case 'hand_revealed':
      return $localize`Hand face up`;
    case 'must_help':
      return $localize`Must help for nothing`;
    default:
      return amount ? `${readable(name)} ${signed}` : readable(name);
  }
}

// ---- The log ----

export type EventTone = 'roll' | 'level' | 'fight' | 'plain';

/** Die rolls, level changes and fight results stand out a little in the log. */
export function eventTone(event: GameEvent): EventTone {
  switch (event.type) {
    case 'die_rolled':
    case 'die_set':
      return 'roll';
    case 'level_changed':
    case 'checkpoint_fall':
    case 'game_over':
      return 'level';
    case 'fight_won':
    case 'fight_lost':
      return 'fight';
    default:
      return 'plain';
  }
}

function place(room: Room | null, where: number | string | null | undefined): string {
  if (typeof where === 'number') return seatName(room, where);
  switch (where) {
    case 'book':
    case 'book_deck':
      return $localize`the book deck`;
    case 'book_deck_top':
      return $localize`the top of the book deck`;
    case 'book_discard':
      return $localize`the book discard`;
    case 'treasure':
    case 'treasure_deck':
      return $localize`the treasure deck`;
    case 'treasure_discard':
      return $localize`the treasure discard`;
    default:
      return where ? readable(where).toLowerCase() : $localize`the table`;
  }
}

/** Why a level changed, where the reason adds something the neighbouring lines do not already say. */
function levelReason(reason: string | undefined): string {
  switch (reason) {
    case 'sell':
      return $localize` by selling`;
    case 'objective':
      return $localize` for an objective`;
    case 'underdog':
      return $localize` as the lowest helper`;
    case 'shared_glory':
      return $localize` for helping to win`;
    case 'fire_exit_key':
      return $localize` for the Fire Exit Key`;
    default:
      return '';
  }
}

function rollPurpose(purpose: string | undefined): string {
  switch (purpose) {
    case 'run_away':
      return $localize` to run away`;
    case 'rough_draft':
      return $localize` for the monster’s level`;
    case 'penalty':
      return $localize` for the penalty`;
    case 'saucer':
      return $localize` for the Saucer of Milk`;
    case 'light_fingers':
      return $localize` for Light Fingers`;
    default:
      return '';
  }
}

/** One line of the log for an event. A card the viewer may not see reads as "a card". */
export function describeEvent(event: GameEvent, cards: CardIndex, room: Room | null): string {
  const who = seatName(room, event.seat);
  const card = cardName(cards, event.def);
  const number = (field: string) => (typeof event[field] === 'number' ? event[field] : 0);
  const text = (field: string) => (typeof event[field] === 'string' ? event[field] : '');
  switch (event.type) {
    case 'game_started':
      return $localize`The game begins. ${seatName(room, number('firstSeat'))}:name: goes first.`;
    case 'turn_started':
      return $localize`Turn ${number('turn')}:turn:: ${who}:name:.`;
    case 'phase_changed':
      switch (event['phase']) {
        case 'OPEN_BOOK':
          return $localize`Phase 2: a book is opened.`;
        case 'PHASE_THREE':
          return $localize`Phase 3: trouble or a second book.`;
        case 'END_TURN':
          return $localize`Phase 4: the turn winds down.`;
        default:
          return $localize`The phase changes.`;
      }
    case 'game_over':
      return `${describeResult({winners: (event['winners'] as number[] | undefined) ?? [], reason: event.reason ?? ''}, room)}.`;
    case 'card_drawn':
      return $localize`${who}:name: draws ${card}:card: from ${place(room, (event['deck'] as string | undefined) ?? 'the deck')}:deck:.`;
    case 'book_opened':
      return $localize`${who}:name: opens a book: ${card}:card:.`;
    case 'card_played': {
      if (typeof event['against'] === 'string') {
        return $localize`${who}:name: plays ${card}:card: against ${cardName(cards, event['against'])}:target:.`;
      }
      if (event['side'] === 'monsters') return $localize`${who}:name: plays ${card}:card: for the monsters.`;
      if (event['side'] === 'fighter') return $localize`${who}:name: plays ${card}:card: for the fighter.`;
      if (typeof event['targetSeat'] === 'number') {
        return $localize`${who}:name: plays ${card}:card: on ${seatName(room, event['targetSeat'])}:target:.`;
      }
      return $localize`${who}:name: plays ${card}:card:.`;
    }
    case 'card_cancelled':
      if (event.by === 'dust_jacket') return $localize`The Dust Jacket stops ${card}:card:.`;
      return event.def ? $localize`${card}:card: is cancelled.` : $localize`A card is cancelled.`;
    case 'card_discarded':
      return $localize`${who}:name: discards ${card}:card:.`;
    case 'card_moved': {
      const what = event.def ? card : $localize`A card`;
      if (event.from === null || event.from === undefined) return $localize`${what}:card: goes to ${place(room, event.to)}:to:.`;
      if (event.reason === 'charity') {
        return $localize`${what}:card: goes from ${place(room, event.from)}:from: to ${place(room, event.to)}:to:, over the hand limit.`;
      }
      return $localize`${what}:card: goes from ${place(room, event.from)}:from: to ${place(room, event.to)}:to:.`;
    }
    case 'hand_revealed':
      return typeof event.to === 'number'
        ? $localize`${seatName(room, event.to)}:looker: looks at ${who}:name:’s hand.`
        : $localize`${who}:name:’s hand is looked at.`;
    case 'curse_applied':
      return $localize`${card}:card: hits ${who}:name:.`;
    case 'level_changed': {
      const from = number('from');
      const to = number('to');
      const why = levelReason(event.reason);
      return to >= from
        ? $localize`${who}:name: goes up to level ${to}:level:${why}:reason:.`
        : $localize`${who}:name: drops to level ${to}:level:${why}:reason:.`;
    }
    case 'gear_changed':
      if (event.def && typeof event['attachedTo'] === 'string') {
        return $localize`${who}:name: attaches ${card}:card: to ${cardName(cards, event['attachedTo'])}:gear:.`;
      }
      return event.def ? $localize`${who}:name: puts ${card}:card: on the table.` : $localize`${who}:name:’s gear changes.`;
    case 'role_changed': {
      const roles = ((event['roles'] as string[] | undefined) ?? []).map(role => cardName(cards, role));
      return roles.length ? $localize`${who}:name: is now the ${joinNames(roles)}:roles:.` : $localize`${who}:name: has no role now.`;
    }
    case 'status_added':
      return $localize`${who}:name:: ${describeStatus(text('name'), number('amount')).toLowerCase()}:status:.`;
    case 'status_removed':
      return $localize`${who}:name:: “${describeStatus(text('name'), number('amount')).toLowerCase()}:status:” is over.`;
    case 'objective_completed':
      return $localize`${who}:name: completes an objective: ${card}:card:.`;
    case 'checkpoint_fall':
      return $localize`${who}:name: falls back to the checkpoint.`;
    case 'fight_started':
      return $localize`${seatName(room, number('fighter'))}:name: fights ${card}:monster:.`;
    case 'monster_added':
      return event['copy'] ? $localize`A copy of ${card}:monster: joins the fight.` : $localize`${card}:monster: joins the fight.`;
    case 'monster_removed':
      if (event.reason === 'defended') return $localize`${card}:monster: is driven out of the fight.`;
      if (event.reason === 'charmed') return $localize`${card}:monster: is charmed and leaves the fight.`;
      return $localize`${card}:monster: leaves the fight.`;
    case 'help_asked':
      return $localize`${seatName(room, number('fighter'))}:fighter: asks ${who}:name: for help for ${treasures(number('treasure'))}:treasure:.`;
    case 'help_answered':
      return event['accept'] ? $localize`${who}:name: joins the fight.` : $localize`${who}:name: refuses to help.`;
    case 'helper_left':
      return $localize`${who}:name: leaves the fight.`;
    case 'fighter_changed':
      return $localize`${who}:name: takes over the fight.`;
    case 'double_down':
      return $localize`${who}:name: doubles down.`;
    case 'totals_changed':
      return $localize`${number('fighters')}:fighters: against ${number('monsters')}:monsters:.`;
    case 'fight_won':
      return $localize`${seatName(room, number('fighter'))}:name: wins the fight, ${number('fighters')}:fighters: against ${number('monsters')}:monsters:.`;
    case 'fight_lost':
      return $localize`${seatName(room, number('fighter'))}:name: loses the fight, ${number('fighters')}:fighters: against ${number('monsters')}:monsters:.`;
    case 'fight_ended':
      switch (event['outcome']) {
        case 'tamed':
          return $localize`The monster is tamed. No fight.`;
        case 'passed':
          return $localize`The monster lets them pass. No fight.`;
        case 'toll':
          return $localize`The toll is paid. No fight.`;
        case 'empty':
          return $localize`No monster is left. The fight is over.`;
        default:
          return $localize`The fight is over.`;
      }
    case 'die_rolled':
      return $localize`${who}:name: rolls ${event.roll ?? 0}:roll:${rollPurpose(event.purpose)}:purpose:.`;
    case 'die_set':
      return $localize`${who}:name: sets the die to ${event.roll ?? 0}:roll:.`;
    case 'escaped':
      if (event['how'] === 'no_roll') return $localize`${who}:name: slips away from ${card}:monster: without a roll.`;
      return event['how'] === 'reroll'
        ? $localize`${who}:name: escapes from ${card}:monster: on the second roll.`
        : $localize`${who}:name: escapes from ${card}:monster:.`;
    case 'caught':
      return $localize`${card}:monster: catches ${who}:name:.`;
    case 'trade_proposed':
    case 'trade_done': {
      const from = seatName(room, typeof event.from === 'number' ? event.from : null);
      const to = seatName(room, typeof event.to === 'number' ? event.to : null);
      const defs = (field: string) => joinNames(((event[field] as string[] | undefined) ?? []).map(def => cardName(cards, def)));
      const give = defs('give') || $localize`nothing`;
      const take = defs('take') || $localize`nothing`;
      return event.type === 'trade_proposed'
        ? $localize`${from}:from: offers ${to}:to: ${give}:give: for ${take}:take:.`
        : $localize`${from}:from: and ${to}:to: trade: ${give}:give: for ${take}:take:.`;
    }
    case 'trade_declined':
      return typeof event.to === 'number'
        ? $localize`${seatName(room, event.to)}:name: turns the trade down.`
        : $localize`The trade is turned down.`;
    case 'event_started':
      return $localize`${card}:card: begins.`;
    case 'event_ended':
      return $localize`${card}:card: is over.`;
    default:
      return `${readable(event.type)}.`;
  }
}
