import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {NgTemplateOutlet} from '@angular/common';
import {ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, effect, inject, input, output, signal, untracked} from '@angular/core';
import {AvatarComponent} from '../../shared/avatar/avatar.component';
import {CardgameCardComponent} from './cardgame-card.component';
import {
  CardDef, CardIndex, CardRef, FightModifierView, GameAction, GearView, PlayerView, RejectedFrame, Room, RoomPlayer, UpdateFrame,
} from './cardgame.models';
import {
  canProposeTrade, cardName, describeAction, describeDecision, describeEvent, describeRejection, describeStatus, describeWaiting,
  eventTone, groupActionList, playerPower, primaryAction, rotateSeats, seatName,
} from './cardgame-rules';
import {LoggedEvent} from './cardgame-socket.service';

interface LabelledAction {
  label: string;
  action: GameAction;
}

/** One of the viewer's own cards, with what may be done with it right now. */
interface Slot {
  ref: CardRef;
  def: CardDef | null;
  actions: LabelledAction[];
  /** The card's name, which heads its menu. */
  name: string;
  /** The name with how many actions wait on it, for a screen reader. */
  label: string;
}

interface GearSlot extends Slot {
  gear: GearView;
  note: string;
}

interface BarButton {
  key: string;
  label: string;
  actions: LabelledAction[];
  primary: boolean;
}

interface Menu {
  title: string;
  actions: LabelledAction[];
  left: number;
  top: number;
}

interface Seat {
  player: PlayerView;
  who: RoomPlayer | null;
  name: string;
  power: number;
  levelLabel: string;
  active: boolean;
  waiting: boolean;
  inFight: string;
  statuses: string[];
  backs: number[];
  /** A member's seat that a bot is playing for now. */
  autopilot: boolean;
  /** A person's seat, whoever is playing it: the host may put a bot on it or hand it back. */
  member: boolean;
  /** The viewer is the host and this is a person's seat, so a bot may be put on it or taken off. */
  hostMay: boolean;
  /** Whether there is anything behind "Gear and more" on a phone. */
  hasMore: boolean;
}

/** A bot put on a member's seat, or taken off it. */
export interface AutopilotChange {
  seat: number;
  on: boolean;
}

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const MENU_WIDTH_PX = 288;
const MENU_ROW_PX = 48;
const MENU_CHROME_PX = 48;
const LOG_SHOWN = 80;

/**
 * The table of a running game: the other players across the top, the decks and the fight in the middle, the viewer's
 * own cards at the bottom, and one bar that says what is being asked and holds the buttons. It shows what the server
 * sent and hands back one of the server's legal actions; it works out no rule itself.
 */
@Component({
  selector: 'app-cardgame-table',
  imports: [EmblemComponent, AvatarComponent, CardgameCardComponent, NgTemplateOutlet],
  templateUrl: './cardgame-table.component.html',
  styleUrl: './cardgame-table.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardgameTableComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly update = input.required<UpdateFrame>();
  readonly room = input<Room | null>(null);
  readonly cards = input.required<CardIndex>();
  readonly log = input<LoggedEvent[]>([]);
  /** True while an action is on its way to the server: every control waits. */
  readonly busy = input(false);
  readonly connected = input(true);
  readonly rejection = input<RejectedFrame | null>(null);

  /** An answer to the pending decision. */
  readonly act = output<GameAction>();
  /** A card played out of turn. */
  readonly interrupt = output<GameAction>();
  /** A bot asked to play a member's seat, or to give it back. */
  readonly autopilot = output<AutopilotChange>();

  protected readonly levels = LEVELS;
  protected readonly menu = signal<Menu | null>(null);
  protected readonly pile = signal<'book' | 'treasure' | null>(null);
  protected readonly logOpen = signal(false);
  /** The seats whose gear and statuses are unfolded on a phone. */
  protected readonly openSeats = signal<ReadonlySet<number>>(new Set());
  protected readonly tradeOpen = signal(false);
  private readonly tradeWith = signal<number | null>(null);
  private readonly tradeGive = signal<readonly number[]>([]);
  private readonly tradeTake = signal<readonly number[]>([]);
  private menuOpener: HTMLElement | null = null;

  protected readonly view = computed(() => this.update().view);
  protected readonly decision = computed(() => this.update().decision);
  protected readonly youSeat = computed(() => this.view().you?.seat ?? null);
  /** True when the viewer is not being asked but holds a card that may be played now. */
  protected readonly interrupting = computed(() => !this.decision() && (this.update().interrupts?.length ?? 0) > 0);
  private readonly waitingFor = computed(() => this.update().waitingFor ?? this.view().waitingFor);

  private readonly groups = computed(() => {
    const decision = this.decision();
    const actions = decision ? decision.legalActions : (this.update().interrupts ?? []);
    return groupActionList(actions, this.view(), this.cards(), this.room());
  });

  private readonly seats = computed<Seat[]>(() => {
    const view = this.view();
    const room = this.room();
    const fight = view.result ? null : view.fight;
    return rotateSeats(view.players, this.youSeat()).map(player => {
      const who = room?.players.find(candidate => candidate.seat === player.seat) ?? null;
      const hostMay = !!who?.userId && !view.result && this.youSeat() !== null && room?.hostSeat === this.youSeat() && player.seat !== this.youSeat();
      const helper = fight?.helpers.some(candidate => candidate.seat === player.seat);
      let inFight = '';
      if (fight?.fighter === player.seat) inFight = $localize`Fighting`;
      else if (helper) inFight = $localize`Helping`;
      else if (fight?.monsterSideSeats.includes(player.seat)) inFight = $localize`Backing the monsters`;
      return {
        player,
        who,
        autopilot: !!who?.bot && !!who.userId,
        member: !!who?.userId,
        hostMay,
        hasMore: hostMay || player.gear.length + player.attached.length + player.statuses.length > 0,
        name: seatName(room, player.seat),
        power: playerPower(player),
        levelLabel: $localize`Level ${player.level}:level: of 10`,
        active: !view.result && view.activeSeat === player.seat,
        waiting: this.waitingFor() === player.seat,
        inFight,
        statuses: player.statuses.map(status => describeStatus(status.name, status.amount)),
        backs: Array.from({length: Math.min(player.handCount, 8)}, (_, index) => index),
      };
    });
  });
  protected readonly me = computed(() => (this.youSeat() === null ? null : this.seats()[0] ?? null));
  protected readonly opponents = computed(() => (this.youSeat() === null ? this.seats() : this.seats().slice(1)));

  protected readonly hand = computed(() => (this.view().you?.hand ?? []).map(ref => this.slot(ref)));
  protected readonly objectives = computed(() => (this.view().you?.objectives ?? []).map(ref => this.slot(ref)));
  protected readonly roles = computed(() => (this.me()?.player.roles ?? []).map(ref => this.slot(ref)));
  protected readonly attached = computed(() => (this.me()?.player.attached ?? []).map(ref => this.slot(ref)));
  protected readonly gear = computed<GearSlot[]>(() => (this.me()?.player.gear ?? []).map(gear => ({
    ...this.slot(gear),
    gear,
    note: this.gearNote(gear),
  })));

  protected readonly buttons = computed<BarButton[]>(() => {
    const primary = primaryAction(this.decision());
    const buttons = this.groups().table.map(entry => ({
      key: entry.key,
      label: entry.title ?? this.describe(entry.actions[0]),
      actions: entry.actions.map(action => ({label: this.describe(action), action})),
      primary: entry.actions.length === 1 && entry.actions[0] === primary,
    }));
    // The primary button comes first, for the eye and for the Tab key alike.
    return [...buttons.filter(button => button.primary), ...buttons.filter(button => !button.primary)];
  });

  protected readonly prompt = computed(() => {
    const decision = this.decision();
    if (decision) return describeDecision(decision, this.view(), this.cards(), this.room(), this.update().events);
    const waiting = describeWaiting(this.view(), this.room(), this.waitingFor());
    return this.interrupting() ? $localize`${waiting}:waiting: It is not your turn, but you may play a raised card.` : waiting;
  });
  protected readonly rejectionText = computed(() => {
    const rejection = this.rejection();
    return rejection ? describeRejection(rejection.reason) : '';
  });

  protected readonly phaseLine = computed(() => {
    const view = this.view();
    const turn = $localize`Turn ${view.turn}:turn:`;
    const whose = view.activeSeat === this.youSeat() ? $localize`your turn` : $localize`${seatName(this.room(), view.activeSeat)}:name:’s turn`;
    switch (view.phase) {
      case 'SETUP':
        return $localize`Before the first turn`;
      case 'PREPARE':
        return `${turn} · ${whose} · ${$localize`phase 1`}`;
      case 'OPEN_BOOK':
        return `${turn} · ${whose} · ${$localize`phase 2`}`;
      case 'PHASE_THREE':
        return `${turn} · ${whose} · ${$localize`phase 3`}`;
      case 'END_TURN':
        return `${turn} · ${whose} · ${$localize`phase 4`}`;
      default:
        return $localize`The game is over`;
    }
  });

  protected readonly gameOver = computed(() => !!this.view().result);

  // ---- Trading ----

  /** Why a trade cannot be offered right now; empty when it can. */
  protected readonly tradeBlock = computed(() => {
    if (!canProposeTrade(this.view())) return $localize`A trade waits for a quiet moment in a turn: no fight, and nobody in the middle of answering.`;
    const gear = this.view().players.some(player => player.gear.length > 0);
    return gear ? '' : $localize`Nobody has gear on the table to trade.`;
  });
  /** Who a trade may be offered to: players with gear, or anyone once the viewer has gear to give away. */
  protected readonly tradePartners = computed(() => {
    const giver = (this.me()?.player.gear.length ?? 0) > 0;
    return this.opponents().filter(seat => giver || seat.player.gear.length > 0);
  });
  protected readonly tradePartner = computed(() => {
    const others = this.tradePartners();
    return others.find(seat => seat.player.seat === this.tradeWith())
      ?? others.find(seat => seat.player.gear.length > 0)
      ?? others[0]
      ?? null;
  });
  /** The ticked pieces that are still on the two tables. */
  protected readonly giving = computed(() => this.tradeGive().filter(card => this.me()?.player.gear.some(gear => gear.card === card)));
  protected readonly taking = computed(() => this.tradeTake().filter(card => this.tradePartner()?.player.gear.some(gear => gear.card === card)));
  protected readonly tradeOffer = computed<GameAction | null>(() => {
    const partner = this.tradePartner();
    if (!partner || this.tradeBlock() || this.giving().length + this.taking().length === 0) return null;
    return {type: 'propose_trade', to: partner.player.seat, give: this.giving(), take: this.taking()};
  });
  protected readonly tradeLine = computed(() => {
    const offer = this.tradeOffer();
    return offer ? this.describe(offer) : $localize`Tick at least one piece of gear, yours or theirs.`;
  });

  protected readonly bookTop = computed(() => this.top(this.view().bookDiscard));
  protected readonly treasureTop = computed(() => this.top(this.view().treasureDiscard));
  protected readonly topBook = computed(() => this.def(this.view().you?.topBook));
  protected readonly events = computed(() => this.view().activeEvents.map(event => ({
    ref: event,
    def: this.def(event.def),
    by: seatName(this.room(), event.openedBy),
  })));
  protected readonly pileCards = computed(() => {
    const pile = this.pile();
    if (!pile) return [];
    const refs = pile === 'book' ? this.view().bookDiscard : this.view().treasureDiscard;
    return [...refs].reverse().map(ref => ({ref, def: this.def(ref.def)}));
  });

  protected readonly fight = computed(() => {
    const fight = this.view().fight;
    // A finished game may still carry its last fight; the result is what matters then.
    if (!fight || this.view().result) return null;
    const room = this.room();
    const side = (wanted: FightModifierView['side']) => fight.modifiers.filter(modifier => modifier.side === wanted).map(modifier => ({
      name: modifier.def ? cardName(this.cards(), modifier.def) : $localize`A card discarded by the Critic`,
      amount: modifier.amount > 0 ? `+${modifier.amount}` : `${modifier.amount}`.replace('-', '−'),
      by: seatName(room, modifier.by),
    }));
    return {
      fighter: seatName(room, fight.fighter),
      helpers: fight.helpers.map(helper => ({
        name: seatName(room, helper.seat),
        deal: helper.noReward || helper.treasure <= 0
          ? $localize`for nothing`
          : helper.treasure === 1 ? $localize`for 1 treasure` : $localize`for ${helper.treasure}:count: treasures`,
      })),
      monsters: fight.monsters.map(monster => ({
        monster,
        def: this.def(monster.def),
        note: [
          monster.isCopy ? $localize`A copy` : '',
          ...monster.enhancers.map(enhancer => cardName(this.cards(), enhancer.def)),
        ].filter(Boolean).join(' · '),
      })),
      fighterSide: side('FIGHTER'),
      monsterSide: side('MONSTERS'),
      backers: fight.monsterSideSeats.map(seat => seatName(room, seat)).join(', '),
      fighters: fight.fighters,
      monstersTotal: fight.monstersTotal,
      totalsKey: `${fight.fighters}:${fight.monstersTotal}`,
      totalsLabel: $localize`${fight.fighters}:fighters: against ${fight.monstersTotal}:monsters:`,
      doubleDown: fight.doubleDown,
      toAct: fight.step === 'actions' ? $localize`${seatName(room, fight.toAct)}:name: to act` : '',
    };
  });

  protected readonly lines = computed(() => this.log().slice(-LOG_SHOWN).reverse().map(line => ({
    id: line.id,
    text: describeEvent(line.event, this.cards(), this.room()),
    tone: eventTone(line.event),
  })));
  protected readonly latestLine = computed(() => this.lines()[0] ?? null);

  constructor() {
    // A menu belongs to the question that was on the table when it opened.
    effect(() => {
      this.update();
      untracked(() => this.closeMenu(false));
    });
  }

  /** A card or a button was pressed: list what it can do. Even a single action is shown, never played on the click. */
  protected openMenu(title: string, actions: LabelledAction[], opener: EventTarget | null): void {
    if (!actions.length || this.busy()) return;
    const element = opener instanceof HTMLElement ? opener : null;
    if (this.menuOpener === element && this.menu()) {
      this.closeMenu(true);
      return;
    }
    this.menuOpener = element;
    this.placeMenu(title, actions);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('.action-menu button')?.focus({preventScroll: false}));
  }

  /** Lays the menu on the table itself, not on the window, so it stays by its card when the page scrolls. */
  private placeMenu(title: string, actions: LabelledAction[]): void {
    const table = this.host.nativeElement.getBoundingClientRect();
    const rect = this.menuOpener?.getBoundingClientRect() ?? table;
    const width = Math.min(MENU_WIDTH_PX, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8));
    // One row per action, the title and "Not now": above the card when there is room in the window, else below it.
    const height = (actions.length + 1) * MENU_ROW_PX + MENU_CHROME_PX;
    const top = rect.top - height - 8 >= 8 ? rect.top - height - 8 : rect.bottom + 8;
    this.menu.set({title, actions, left: left - table.left, top: top - table.top});
  }

  /** A row of cards was scrolled sideways: the menu follows its card, and goes once the card has left the row. */
  protected onRowScroll(event: Event): void {
    const menu = this.menu();
    const opener = this.menuOpener;
    const row = event.currentTarget;
    if (!menu || !opener || !(row instanceof HTMLElement) || !row.contains(opener)) return;
    const card = opener.getBoundingClientRect();
    const frame = row.getBoundingClientRect();
    const centre = card.left + card.width / 2;
    if (centre < frame.left || centre > frame.right) this.closeMenu(false);
    else this.placeMenu(menu.title, menu.actions);
  }

  protected toggleSeat(seat: number): void {
    this.openSeats.update(open => {
      const next = new Set(open);
      if (!next.delete(seat)) next.add(seat);
      return next;
    });
  }

  protected toggleTrade(): void {
    this.closeMenu(false);
    this.tradeOpen.update(open => !open);
  }

  protected chooseTradePartner(seat: number): void {
    this.tradeWith.set(seat);
    this.tradeTake.set([]);
  }

  protected tickGive(card: number): void {
    this.tradeGive.update(cards => (cards.includes(card) ? cards.filter(other => other !== card) : [...cards, card]));
  }

  protected tickTake(card: number): void {
    this.tradeTake.update(cards => (cards.includes(card) ? cards.filter(other => other !== card) : [...cards, card]));
  }

  /** A trade is never in the legal list: the offer is built here and goes out like any other move. */
  protected offerTrade(): void {
    const offer = this.tradeOffer();
    if (!offer || this.busy()) return;
    this.send(offer);
    this.tradeOpen.set(false);
    this.tradeGive.set([]);
    this.tradeTake.set([]);
  }

  protected press(button: BarButton, event: Event): void {
    if (button.actions.length === 1) this.send(button.actions[0].action);
    else this.openMenu(button.label, button.actions, event.currentTarget);
  }

  protected send(action: GameAction): void {
    if (this.busy()) return;
    this.closeMenu(false);
    if (this.decision()) this.act.emit(action);
    else this.interrupt.emit(action);
  }

  protected closeMenu(refocus: boolean): void {
    if (!this.menu()) return;
    this.menu.set(null);
    if (refocus) this.menuOpener?.focus();
    this.menuOpener = null;
  }

  protected openPile(pile: 'book' | 'treasure'): void {
    this.closeMenu(false);
    this.pile.set(pile);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('.pile-dialog .close')?.focus());
  }

  protected toggleLog(): void {
    this.logOpen.update(open => !open);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.menu()) this.closeMenu(true);
    else this.pile.set(null);
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: Event): void {
    const target = event.target as Node | null;
    if (!this.menu() || !target) return;
    const insideMenu = this.host.nativeElement.querySelector('.action-menu')?.contains(target);
    if (!insideMenu && !this.menuOpener?.contains(target)) this.closeMenu(false);
  }

  /** The menu was placed for the window as it was. */
  @HostListener('window:resize')
  protected onViewportResized(): void {
    this.closeMenu(false);
  }

  private describe(action: GameAction): string {
    return describeAction(action, this.view(), this.cards(), this.decision(), this.room());
  }

  private def(id: string | null | undefined): CardDef | null {
    return id ? this.cards().get(id) ?? null : null;
  }

  private top(refs: CardRef[]): CardDef | null {
    return refs.length ? this.def(refs[refs.length - 1].def) : null;
  }

  private slot(ref: CardRef): Slot {
    const actions = (this.groups().byCard.get(ref.card) ?? []).map(action => ({label: this.describe(action), action}));
    const name = cardName(this.cards(), ref.def);
    let label = name;
    if (actions.length === 1) label = $localize`${name}:card:: 1 action available`;
    else if (actions.length > 1) label = $localize`${name}:card:: ${actions.length}:count: actions available`;
    return {ref, def: this.def(ref.def), actions, name, label};
  }

  private gearNote(gear: GearView): string {
    const notes: string[] = [];
    if (gear.boost) notes.push($localize`with ${cardName(this.cards(), gear.boost)}:boost:`);
    if (gear.permit) notes.push($localize`with a permit`);
    if (!gear.active) notes.push($localize`not counting`);
    return notes.join(' · ');
  }

  protected gearChip(gear: GearView): string {
    const name = cardName(this.cards(), gear.def);
    return gear.bonus ? `${name} +${gear.bonus}` : name;
  }

  protected gearTitle(gear: GearView): string {
    return [cardName(this.cards(), gear.def), this.gearNote(gear)].filter(Boolean).join(', ');
  }

  protected name(def: string | null | undefined): string {
    return cardName(this.cards(), def);
  }

  protected rules(def: string | null | undefined): string {
    const card = this.def(def);
    return card?.rules_text ?? card?.passive_text ?? '';
  }

  protected defOf(def: string): CardDef | null {
    return this.def(def);
  }
}
