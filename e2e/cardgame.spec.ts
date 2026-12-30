import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {expect, Page, test} from '@playwright/test';

// The card game against frames the engine really sent: each fixture is one `update` for seat 0 of a four-player
// game. The REST routes and the socket are mocked, so no backend runs. Set CARDGAME_SHOTS to a directory to also
// save a full-page picture of every screen, at both widths and in both themes.
const FIXTURES = join(process.cwd(), 'e2e/fixtures/cardgame');
const SHOTS = process.env['CARDGAME_SHOTS'];
const read = (name: string) => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8')) as Update;

interface Action { type: string; [field: string]: unknown }
interface Update { gameId: string; seq: number; decision?: {id: number; kind: string; legalActions: Action[]} | null; interrupts?: Action[]; [field: string]: unknown }
interface Sent { type: string; gameId: string; decisionId?: number; seq?: number; lastSeq?: number; action?: Action }
interface AutopilotCall { seat: number; on: boolean }

const GAME = '0198f1c2-0000-7000-8000-000000000001';
const cards = JSON.parse(readFileSync(join(FIXTURES, 'cards.json'), 'utf8')) as object;
const user = {
  id: '01989f47-4c2a-7a10-9e5b-751983624a30', username: 'olena', email: 'olena@example.com', emailVerified: true, hidden: false, uiLang: 'en', avatarUrl: null, background: null,
  fluentLangs: ['UK'], setupStep: 'COMPLETED', tags: [], premium: false, admin: false, interests: [], notifications: {socialEmails: true, bookEmails: true}, streamChatToken: 'token',
  subscription: {name: 'FREE', limits: {MAX_FLUENT_LANGS: 1}, type: 'LIFETIME', autoRenewal: false, startDate: '2026-01-01T00:00:00Z', endDate: null},
  learners: [{id: '01989f47-4c2a-7a10-9e5b-751983624a31', language: 'EN', selfReportedLevel: 'B1', active: true}],
  uiPreferences: {navbar: {discover: true, review: true, play: true, read: true, write: true, notifications: true, social: true}},
};
const players = [
  {seat: 0, userId: user.id, username: 'olena', avatarUrl: null, bot: false},
  {seat: 1, userId: '01989f47-4c2a-7a10-9e5b-751983624a40', username: 'marta', avatarUrl: null, bot: false},
  {seat: 2, userId: null, username: 'Bot 3', avatarUrl: null, bot: true},
  {seat: 3, userId: null, username: 'Bot 4', avatarUrl: null, bot: true},
];
const room = (status: 'LOBBY' | 'ACTIVE' | 'FINISHED', extra: object = {}) =>
  ({id: GAME, status, seats: 4, hostSeat: 0, youSeat: 0, players, createdAt: '2026-12-02T00:10:00Z', result: null, ...extra});

const VIEWPORTS = [{name: 'desktop', width: 1280, height: 800}, {name: 'mobile', width: 390, height: 844}] as const;

/** Mocks the session, the card data, the rooms and the socket. Returns every frame the page sends after its `sync`. */
async function mockGame(page: Page, options: {room?: object; rooms?: object[]; update?: Update; autopilot?: AutopilotCall[]}): Promise<Sent[]> {
  const sent: Sent[] = [];
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.addInitScript(() => {
    localStorage.setItem('current_language', JSON.stringify('EN'));
    if (!localStorage.getItem('app_preferences')) localStorage.setItem('app_preferences', JSON.stringify({appearance: 'light'}));
  });
  await page.route(/(api\.almonium\.com|localhost:9998)\/v1\//, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/users/me')) await route.fulfill({json: user});
    else if (path.endsWith('/public/csrf/token')) await route.fulfill({body: 'token'});
    else if (path.endsWith('/cardgame/cards')) await route.fulfill({json: cards});
    else if (path.endsWith('/cardgame/rooms')) await route.fulfill({json: options.rooms ?? []});
    else if (path.endsWith(`/cardgame/rooms/${GAME}`) && options.room) await route.fulfill({json: options.room});
    else if (path.endsWith('/autopilot') && options.autopilot) {
      const seat = Number(path.split('/').at(-2));
      const {on} = route.request().postDataJSON() as {on: boolean};
      options.autopilot.push({seat, on});
      // The same room with a bot on that member's seat, or off it: what the server answers and then broadcasts.
      await route.fulfill({json: {...options.room, players: players.map(player => (player.seat === seat ? {...player, bot: on} : player))}});
    }
    else await route.fulfill({status: 404, json: {message: `Unexpected ${path}`}});
  });
  await page.routeWebSocket(/\/v1\/cardgame\/ws/, socket => {
    socket.onMessage(message => {
      const frame = JSON.parse(String(message)) as Sent;
      if (frame.type !== 'sync') {
        sent.push(frame);
        return;
      }
      if (options.room) socket.send(JSON.stringify({type: 'room', room: options.room}));
      if (options.update) socket.send(JSON.stringify(options.update));
    });
  });
  return sent;
}

/** Saves the page as it stands in the light theme and again in the dark one. `ready` waits for the screen to be back. */
async function shoot(page: Page, screen: string, viewport: string, ready: () => Promise<void>): Promise<void> {
  if (!SHOTS) return;
  // A full-page picture draws the sticky action bar across the middle; these show it where it really sits.
  if (IN_WINDOW.includes(screen)) await page.screenshot({path: join(SHOTS, `${screen}-${viewport}-light-window.png`)});
  await page.screenshot({path: join(SHOTS, `${screen}-${viewport}-light.png`), fullPage: true});
  await page.evaluate(() => localStorage.setItem('app_preferences', JSON.stringify({appearance: 'dark'})));
  await page.reload();
  await ready();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({path: join(SHOTS, `${screen}-${viewport}-dark.png`), fullPage: true});
}

const IN_WINDOW = ['prepare', 'fight', 'big_fight', 'trade'];

/** Nothing may stick out past the right edge of the window. */
async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'the page scrolls sideways').toBeLessThanOrEqual(1);
}

const TABLES: {fixture: string; prompt: string | RegExp; primary: string | null; buttons?: string[]}[] = [
  {fixture: 'prepare', prompt: 'Phase 1: prepare, then open a book', primary: 'Open a book'},
  {fixture: 'phase_three', prompt: 'Phase 3: look for trouble or draw a second book', primary: null, buttons: ['Draw a second book', 'Take the top of the book discard instead (Editor)']},
  {fixture: 'fight', prompt: 'Your fight: play a card or pass', primary: 'Pass', buttons: ['Pass', 'Ask marta for help', 'Ask Bot 3 for help', 'Ask Bot 4 for help']},
  {fixture: 'fight_other', prompt: 'Bot 3’s fight: play a card or pass', primary: 'Pass'},
  {fixture: 'help', prompt: 'Bot 3 asks for your help for 1 treasure', primary: null, buttons: ['Help Bot 3', 'Refuse']},
  {fixture: 'run_away', prompt: 'Run from Seven-Part Trilogy: no roll can get you away', primary: 'Roll the die'},
  {fixture: 'choose_cards', prompt: 'Choose a card to discard (2 left)', primary: null},
  {fixture: 'charity', prompt: 'You hold too many cards: give one away (2 left)', primary: null},
  {fixture: 'waiting', prompt: 'Waiting for Bot 4…', primary: null, buttons: []},
  {fixture: 'big_fight', prompt: 'marta’s fight: play a card or pass', primary: 'Pass', buttons: ['Pass']},
  {fixture: 'interrupt', prompt: 'Waiting for marta… It is not your turn, but you may play a raised card.', primary: null, buttons: []},
  {fixture: 'trade', prompt: 'marta offers Ray Gun for your Jetpack', primary: 'Accept', buttons: ['Accept', 'Decline']},
  {fixture: 'trade_start', prompt: 'Phase 1: prepare, then open a book', primary: 'Open a book'},
  {fixture: 'respond', prompt: 'marta plays Spoiler on you: answer it or let it happen', primary: 'Let it happen', buttons: ['Let it happen']},
  {fixture: 'setup_objective', prompt: 'Before the game: return one of your three objectives', primary: null, buttons: []},
  {fixture: 'setup_table', prompt: 'Before the game: put gear and a role on the table, then say you are ready', primary: 'Ready', buttons: ['Ready']},
  {fixture: 'run_order', prompt: 'Choose which monster to run from first', primary: null, buttons: ['Run from Unpronounceable Name first', 'Run from Nemesis first']},
  {fixture: 'choose_option', prompt: 'Choose one', primary: null, buttons: ['Go up a level', 'Draw 2 treasures']},
  {
    fixture: 'before_fight', prompt: 'Space Bureaucrat is out: decide before the fight starts, or play Tame from your hand', primary: 'Fight Space Bureaucrat',
    buttons: ['Fight Space Bureaucrat', 'Pay Space Bureaucrat’s toll of 500 gold with Fainting Couch', 'Try the Saucer of Milk'],
  },
  {
    fixture: 'double_down', prompt: 'Double down? One more level if you win, one more lost if you fail to escape', primary: 'Fight without doubling',
    buttons: ['Fight without doubling', 'Double down'],
  },
];

for (const viewport of VIEWPORTS) {
  test.describe(`card game at ${viewport.width}px`, () => {
    test.use({viewport: {width: viewport.width, height: viewport.height}});

    for (const screen of TABLES) {
      test(`the table shows ${screen.fixture}`, async ({page}) => {
        const update = read(screen.fixture);
        await mockGame(page, {room: room('ACTIVE'), update});
        await page.goto(`/play/cardgame/${GAME}`);
        const ready = async () => {
          // The reload into the dark theme starts the whole app again; on a busy machine that can pass five seconds.
          await expect(page.locator('.action-bar .prompt')).toHaveText(screen.prompt, {timeout: 20_000});
          await expect(page.locator('app-cardgame-table .opponent')).toHaveCount(3);
          // Every drawing that is asked for has arrived before the picture is taken.
          for (const art of await page.locator('img.art').all()) await expect(art).toHaveJSProperty('complete', true);
        };
        await ready();

        await expect(page.locator('.opponent .username')).toHaveText(['marta', 'Bot 3', 'Bot 4']);
        await expect(page.locator('.bar-buttons .primary-action')).toHaveCount(screen.primary ? 1 : 0);
        if (screen.primary) await expect(page.locator('.bar-buttons .primary-action')).toHaveText(screen.primary);
        if (screen.buttons) await expect(page.locator('.bar-buttons button')).toHaveText(screen.buttons);
        // No label fell back to a raw id or an unnamed card.
        await expect(page.locator('app-cardgame-table')).not.toContainText(/undefined|\[object|[a-z]+_[a-z]+/);
        // Every card on the table is known to the card data: nothing visible is drawn as a blank back by mistake.
        await expect(page.locator('.hand app-cardgame-card .back')).toHaveCount(0);
        // No card name is cut in the middle of a word: every name fits the width its card gives it.
        const cut = await page.locator('app-cardgame-card .name').evaluateAll(names => names.filter(name => {
          const style = getComputedStyle(name);
          const pen = document.createElement('canvas').getContext('2d')!;
          pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          return (name.textContent ?? '').split(/[\s-]+/).some(word => pen.measureText(word).width > name.clientWidth + 0.5);
        }).map(name => name.textContent));
        expect(cut, 'names wider than their card').toEqual([]);
        await expectNoSidewaysScroll(page);
        await shoot(page, screen.fixture, viewport.name, ready);
      });
    }

    test('a hand card opens a menu of its actions and sends the chosen one unchanged', async ({page}) => {
      const update = read('prepare');
      const sent = await mockGame(page, {room: room('ACTIVE'), update});
      await page.goto(`/play/cardgame/${GAME}`);

      const playable = page.locator('.hand .slot.playable');
      await expect(playable).toHaveCount(2);
      await expect(playable.first()).toHaveAttribute('aria-label', 'Poet: 1 action available');
      await playable.first().click();

      const items = page.locator('.action-menu .menu-item');
      await expect(items).toHaveText(['Become the Poet in place of the Collector', 'Not now']);
      await expect(page.locator('.action-menu .menu-title')).toHaveText('Poet');
      expect(sent).toEqual([]);
      if (SHOTS) await page.screenshot({path: join(SHOTS, `menu-${viewport.name}-light.png`)});
      // The menu sits inside the window, whichever card opened it.
      const box = await page.locator('.action-menu').boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
      expect(box!.y).toBeGreaterThanOrEqual(0);

      await items.first().click();
      const role = update.decision!.legalActions.find(action => action.type === 'play_role')!;
      await expect.poll(() => sent).toEqual([{type: 'action', gameId: GAME, decisionId: update.decision!.id, action: role}]);
      await expect(page.locator('.action-menu')).toHaveCount(0);
      // Until the server answers, nothing else can be sent.
      await expect(page.locator('.bar-buttons .primary-action')).toBeDisabled();
    });

    test('the primary button answers the decision with the server’s own action', async ({page}) => {
      const update = read('prepare');
      const sent = await mockGame(page, {room: room('ACTIVE'), update});
      await page.goto(`/play/cardgame/${GAME}`);

      await page.locator('.bar-buttons .primary-action').click();
      const open = update.decision!.legalActions.find(action => action.type === 'open_book')!;
      await expect.poll(() => sent).toEqual([{type: 'action', gameId: GAME, decisionId: update.decision!.id, action: open}]);
    });

    test('a request for help lists its prices and sends the one picked', async ({page}) => {
      const update = read('fight');
      const sent = await mockGame(page, {room: room('ACTIVE'), update});
      await page.goto(`/play/cardgame/${GAME}`);

      await expect(page.locator('.fight .total')).toHaveText(['4', '15']);
      await page.getByRole('button', {name: 'Ask marta for help'}).click();
      const items = page.locator('.action-menu .menu-item');
      await expect(items).toHaveText([
        'Ask marta for help for nothing', 'Ask marta for help for 1 treasure', 'Ask marta for help for 2 treasures',
        'Ask marta for help for 4 treasures', 'Not now',
      ]);
      await items.nth(1).click();
      const ask = update.decision!.legalActions.find(action => action.type === 'ask_help' && action['seat'] === 1 && (action['deal'] as {treasure: number}).treasure === 1)!;
      await expect.poll(() => sent).toEqual([{type: 'action', gameId: GAME, decisionId: update.decision!.id, action: ask}]);
    });

    test('a crowded fight shows both monsters, the helper’s share, the bonus and the fighter’s open hand', async ({page}) => {
      await mockGame(page, {room: room('ACTIVE'), update: read('big_fight')});
      await page.goto(`/play/cardgame/${GAME}`);
      const fight = page.locator('section.fight');
      await expect(fight.locator('.total')).toHaveText(['21', '8']);
      await expect(fight.locator('.fight-monsters .name')).toHaveText(['The Butler', 'Silverfish']);
      await expect(fight.locator('.side').first()).toContainText('Bot 3 helps for 1 treasure');
      await expect(fight.locator('.side').first()).toContainText('+2 Dramatic Pause · marta');
      await expect(fight.locator('.monsters-side')).toContainText('Backed by olena');
      const marta = page.locator('.opponent').first();
      await expect(marta.locator('.shown-hand')).toContainText('Nullifier');
      // A card with several targets lists each of them by name.
      await page.locator('.hand .slot.playable').filter({hasText: 'Annotated Edition'}).click();
      await expect(page.locator('.action-menu .menu-item')).toHaveText(['Play Annotated Edition on The Butler', 'Play Annotated Edition on Silverfish', 'Not now']);
    });

    test('a card played out of turn goes out as an interrupt with the current seq', async ({page}) => {
      const update = read('interrupt');
      const sent = await mockGame(page, {room: room('ACTIVE'), update});
      await page.goto(`/play/cardgame/${GAME}`);
      await expect(page.locator('.hand .slot.playable')).toHaveCount(4);
      await page.locator('.hand .slot.playable').filter({hasText: 'Spoiler'}).click();
      const items = page.locator('.action-menu .menu-item');
      await expect(items).toHaveText(['Curse marta with Spoiler', 'Curse Bot 3 with Spoiler', 'Curse Bot 4 with Spoiler', 'Not now']);
      await items.first().click();
      const curse = update.interrupts!.find(action => action.type === 'play_card' && action['card'] === 40)!;
      await expect.poll(() => sent).toEqual([{type: 'interrupt', gameId: GAME, seq: update.seq, action: curse}]);
    });

    test('a trade is built from ticked gear and sent as the answer to your own decision', async ({page}) => {
      const update = read('trade_start');
      const sent = await mockGame(page, {room: room('ACTIVE'), update});
      await page.goto(`/play/cardgame/${GAME}`);
      await page.getByRole('button', {name: 'Propose a trade'}).click();
      const panel = page.locator('.trade');
      await expect(panel.getByRole('radio', {checked: true})).toHaveText('marta');
      await expect(panel.getByRole('button', {name: 'Offer'})).toBeDisabled();
      await expect(panel.locator('.trade-foot .own-note')).toHaveText('Tick at least one piece of gear, yours or theirs.');
      await panel.getByLabel('Jetpack').check();
      await panel.getByLabel('Ray Gun').check();
      await expect(panel.locator('.trade-foot .own-note')).toHaveText('Offer marta Jetpack for Ray Gun');
      if (SHOTS) await page.screenshot({path: join(SHOTS, `trade-panel-${viewport.name}-light.png`), fullPage: true});
      // Another partner starts the asking side afresh.
      await panel.getByRole('radio', {name: 'Bot 3'}).click();
      await expect(panel.getByLabel('Fainting Couch')).not.toBeChecked();
      await panel.getByRole('radio', {name: 'marta'}).click();
      await panel.getByLabel('Ray Gun').check();
      await panel.getByRole('button', {name: 'Offer'}).click();
      await expect.poll(() => sent).toEqual([
        {type: 'action', gameId: GAME, decisionId: update.decision!.id, action: {type: 'propose_trade', to: 1, give: [90], take: [88]}},
      ]);
      await expect(panel).toHaveCount(0);
    });

    test('a trade offered on somebody else’s turn goes out as an interrupt', async ({page}) => {
      const update = read('interrupt');
      const sent = await mockGame(page, {room: room('ACTIVE'), update});
      await page.goto(`/play/cardgame/${GAME}`);
      await page.getByRole('button', {name: 'Propose a trade'}).click();
      await page.locator('.trade').getByLabel('Jetpack').check();
      await page.locator('.trade').getByRole('button', {name: 'Offer'}).click();
      await expect.poll(() => sent).toEqual([{type: 'interrupt', gameId: GAME, seq: update.seq, action: {type: 'propose_trade', to: 1, give: [], take: [90]}}]);
    });

    test('a trade cannot be offered during a fight, and the control says why', async ({page}) => {
      await mockGame(page, {room: room('ACTIVE'), update: read('big_fight')});
      await page.goto(`/play/cardgame/${GAME}`);
      await expect(page.getByRole('button', {name: 'Propose a trade'})).toBeDisabled();
      await expect(page.locator('.own-head > .own-note')).toHaveText('A trade waits for a quiet moment in a turn: no fight, and nobody in the middle of answering.');
    });

    test('stepping away puts a bot on your seat and says so until you come back', async ({page}) => {
      const autopilot: AutopilotCall[] = [];
      await mockGame(page, {room: room('ACTIVE'), update: read('prepare'), autopilot});
      await page.goto(`/play/cardgame/${GAME}`);
      await expect(page.locator('.autopilot-banner')).toHaveCount(0);
      await page.getByRole('button', {name: 'Step away'}).click();
      await expect(page.locator('.autopilot-banner')).toContainText('A bot is playing your seat');
      expect(autopilot).toEqual([{seat: 0, on: true}]);
      await expect(page.getByRole('button', {name: 'Step away'})).toHaveCount(0);
      if (SHOTS) await page.screenshot({path: join(SHOTS, `autopilot-${viewport.name}-light.png`)});
      await page.getByRole('button', {name: 'I am back'}).click();
      await expect(page.locator('.autopilot-banner')).toHaveCount(0);
      expect(autopilot).toEqual([{seat: 0, on: true}, {seat: 0, on: false}]);
    });

    test('the host can let a bot play for a member and hand the seat back, but not for a bot', async ({page}) => {
      const autopilot: AutopilotCall[] = [];
      await mockGame(page, {room: room('ACTIVE'), update: read('prepare'), autopilot});
      await page.goto(`/play/cardgame/${GAME}`);
      // On a phone the host's control sits with the seat's gear, one tap away.
      const more = page.locator('.opponent').first().locator('.more-toggle');
      if (viewport.name === 'mobile') await more.click();
      await expect(page.locator('.seat-control')).toHaveText(['Let a bot play for marta']);
      await page.getByRole('button', {name: 'Let a bot play for marta'}).click();
      await expect(page.locator('.opponent').first().locator('.markers')).toContainText('Bot playing');
      await page.getByRole('button', {name: 'Hand the seat back'}).click();
      await expect(page.getByRole('button', {name: 'Let a bot play for marta'})).toBeVisible();
      expect(autopilot).toEqual([{seat: 1, on: true}, {seat: 1, on: false}]);
    });

    test('a monster with a drawing shows it', async ({page}) => {
      await mockGame(page, {room: room('ACTIVE'), update: read('fight_other')});
      await page.goto(`/play/cardgame/${GAME}`);
      const art = page.locator('.fight img.art');
      await expect(art).toHaveAttribute('src', 'assets/img/cardgame/seven_part_trilogy.webp');
      await expect.poll(() => art.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    });

    test('a discard pile opens to look through', async ({page}) => {
      await mockGame(page, {room: room('ACTIVE'), update: read('charity')});
      await page.goto(`/play/cardgame/${GAME}`);
      await page.getByRole('button', {name: 'Look through the book discard'}).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('heading')).toHaveText('Book discard');
      expect(await dialog.locator('app-cardgame-card').count()).toBeGreaterThan(0);
      if (SHOTS) await page.screenshot({path: join(SHOTS, `pile-${viewport.name}-light.png`)});
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    });

    test('a finished game says who won', async ({page}) => {
      const result = {winners: [1], reason: 'level_10'};
      await mockGame(page, {room: room('FINISHED', {result}), update: read('over')});
      await page.goto(`/play/cardgame/${GAME}`);
      const ready = async () => {
        await expect(page.locator('.result h1')).toHaveText('marta reaches level 10');
        await expect(page.locator('app-cardgame-table .opponent')).toHaveCount(3);
      };
      await ready();
      await expect(page.locator('.result').getByRole('link', {name: 'Back to the tables'})).toBeVisible();
      // The result stands alone: no question, and the last fight is cleared away.
      await expect(page.locator('.action-bar')).toHaveCount(0);
      await expect(page.locator('section.fight')).toHaveCount(0);
      await expect(page.locator('.opponent').first()).toContainText('2 objectives done');
      await expectNoSidewaysScroll(page);
      await shoot(page, 'over', viewport.name, ready);
    });

    test('a room in the lobby shows its seats and why the game cannot start yet', async ({page}) => {
      await mockGame(page, {room: room('LOBBY', {players: players.slice(0, 2)})});
      await page.goto(`/play/cardgame/${GAME}`);
      const ready = () => expect(page.locator('.seat')).toHaveCount(4);
      await ready();
      await expect(page.locator('.seat.empty')).toHaveCount(2);
      await expect(page.getByRole('button', {name: 'Start the game'})).toBeDisabled();
      await expect(page.locator('.lobby-actions .note.under')).toHaveText('2 seats are still empty. Invite players or add bots.');
      await expect(page.getByRole('button', {name: 'Add a bot'})).toBeEnabled();
      await expect(page.locator('.invite-link')).toContainText(`/play/cardgame/${GAME}`);
      await expectNoSidewaysScroll(page);
      await shoot(page, 'room-lobby', viewport.name, ready);
    });

    test('the lobby lists an open table', async ({page}) => {
      await mockGame(page, {rooms: [room('ACTIVE')]});
      await page.goto('/play');
      await expect(page.getByRole('heading', {name: 'Forbidden Library'})).toBeVisible();
      await page.getByRole('link', {name: 'Open a table'}).click();
      await expect(page).toHaveURL(/\/play\/cardgame$/);
      const ready = () => expect(page.locator('.room-row')).toHaveCount(1);
      await ready();
      await expect(page.getByRole('heading', {level: 1})).toHaveText('Forbidden Library');
      await expect(page.locator('.room-names')).toHaveText('olena, marta, Bot 3, Bot 4');
      await expect(page.locator('.room-line')).toHaveText('4 seats · 4 taken · in play');
      await expect(page.locator('.primary-action')).toHaveCount(1);
      await expect(page.getByRole('radio', {checked: true})).toHaveText('4');
      await expectNoSidewaysScroll(page);
      await shoot(page, 'lobby', viewport.name, ready);
    });

    test('the lobby says so when no table is open', async ({page}) => {
      await mockGame(page, {rooms: []});
      await page.goto('/play/cardgame');
      const ready = () => expect(page.locator('.open-rooms .note')).toHaveText('No table is waiting for you.');
      await ready();
      await expectNoSidewaysScroll(page);
      await shoot(page, 'lobby-empty', viewport.name, ready);
    });
  });
}

test('shares a finished scorecard and creates a same-size rematch only on request', async ({page}) => {
  const result = {winners: [1], reason: 'level_10', levels: [7, 10, 6, 4]};
  await mockGame(page, {room: room('FINISHED', {result}), update: read('over')});
  const rematchId = '01989f47-4c2a-7a10-9e5b-751983624a44';
  const created: unknown[] = [];
  await page.route(/\/v1\/cardgame\/rooms$/, route => {
    created.push(route.request().postDataJSON());
    return route.fulfill({json: room('LOBBY', {id: rematchId, players: players.slice(0, 1)})});
  });
  await page.goto(`/play/cardgame/${GAME}`);
  await page.getByRole('button', {name: 'Share result'}).click();
  const preview = page.locator('dialog app-chat-embed');
  await expect(preview.locator('a')).toHaveAttribute('href', new RegExp(GAME + '\\?result=1$'));
  await expect(preview.locator('.winner')).toContainText('marta');
  await expect(preview.locator('.winner')).toContainText('Level 10');
  await expect(preview.getByRole('button')).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(created).toEqual([]);
  await page.getByRole('button', {name: 'Rematch'}).click();
  await expect(page).toHaveURL(new RegExp(rematchId + '$'));
  expect(created).toEqual([{seats: 4}]);
});

test('invite friends sends separate captioned Stream messages without leaving the lobby', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await mockGame(page, {room: room('LOBBY', {players: players.slice(0, 2)})});
  const messages: {path: string; text: string}[] = [];
  const friends = ['marta', 'ivan'].map(username => ({
    username, id: username, relationshipId: username + '-friendship', relationshipStatus: 'FRIENDS',
    avatarUrl: null, premium: false, learning: [],
  }));
  await page.route(/\/v1\/users\/me(?:\?|$)/, route => route.fulfill({json: {
    ...user, streamChatToken: 'test.' + Buffer.from(JSON.stringify({user_id: user.id})).toString('base64url') + '.test',
  }}));
  await page.route(/\/v1\/relationships(?:\?|$)/, route => route.fulfill({json: friends}));
  await page.routeWebSocket(/stream-io-api\.com/, ws => {
    ws.send(JSON.stringify({type: 'health.check', connection_id: 'test', me: {id: user.id, name: user.username}}));
  });
  await page.route(/stream-io-api\.com/, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/message')) {
      const {message} = route.request().postDataJSON() as {message: {text: string}};
      messages.push({path, text: message.text});
      await route.fulfill({json: {message}});
    } else if (path.endsWith('/query')) {
      await route.fulfill({json: {channel: {id: path.split('/').at(-2), type: 'private'}, members: [], messages: []}});
    } else {
      await route.fulfill({json: {channels: []}});
    }
  });
  await page.goto(`/play/cardgame/${GAME}`);
  await page.getByRole('button', {name: 'Invite friends'}).click();
  const sheet = page.getByRole('dialog', {name: 'Invite friends'});
  await expect(sheet).toContainText('2 of 4 seats taken');
  await expect(sheet).toContainText('Saved Messages');
  await sheet.getByText('marta', {exact: true}).click();
  await sheet.getByRole('searchbox').fill('iv');
  await sheet.getByText('ivan', {exact: true}).click();
  await sheet.getByLabel('Caption', {exact: true}).fill('Join me');
  await expect(sheet.locator('.names')).toHaveText('marta, ivan');
  if (SHOTS) await page.screenshot({path: join(SHOTS, 'invite.png')});
  await sheet.getByRole('button', {name: 'Send to 2'}).click();
  await expect(page.getByRole('button', {name: /Open chat/})).toHaveCount(2);
  expect(messages.map(m => m.path).sort()).toEqual(friends.map(f => '/channels/private/private_' + f.relationshipId + '/message').sort());
  for (const m of messages) expect(m.text).toContain('Join me\n');
  for (const m of messages) expect(m.text).toContain('/play/cardgame/' + GAME);
  await page.getByRole('button', {name: 'Close', exact: true}).click();
  await expect(page.locator('.seat')).toHaveCount(4);
});
