/**
 * Generates tools/disabled-states-harness.html: a static page for clicking through every control that greys
 * out on a condition, with the line that says why.
 *
 * The app itself needs a signed-in account and live backend state to reach these screens, so this mirrors their
 * markup instead. The CSS is not mirrored — it is compiled from the real .less files at generation time, so a
 * style change shows up here the next time this runs:
 *
 *   node scripts/disabled-states-harness.mjs
 *
 * Stubbed, and therefore not evidence: Taiga textfields and switches, Font Awesome glyphs, and the shipping
 * fonts. Everything else — class names, copy, DOM order — is copied from the templates named on each card.
 */
import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import less from 'less';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const SCOPES = {
  'language-setup': 'src/app/onboarding/language-setup/language-setup.component.less',
  'onboarding': 'src/app/onboarding/onboarding.component.less',
  'interests-setup': 'src/app/onboarding/interests-setup/interests-setup.component.less',
  'book-import': 'src/app/sections/read/book-import/book-import.component.less',
  'rights-report': 'src/app/sections/read/rights/rights-report.component.less',
  'entry-report': 'src/app/sections/discover/report/entry-report.component.less',
  'landing-feedback': 'src/app/sections/landing/feedback/landing-feedback.component.less',
  'auth-settings': 'src/app/sections/settings/auth/auth-settings.component.less',
  'lang-settings': 'src/app/sections/settings/lang/lang-settings.component.less',
  'word-card': 'src/app/sections/read/word-card/word-card.component.less',
  'speaker': 'src/app/sections/discover/speaker.less',
  'discover': 'src/app/sections/discover/discover.component.less',
  'ops': 'src/app/ops/ops.component.less',
  'ops-demand': 'src/app/ops/demand/ops-demand.component.less',
  'cardgame-room': 'src/app/games/cardgame/cardgame-room.component.less',
};

async function appCss() {
  const source = [
    '@import "src/styles/variables.less";',
    '@import "src/styles/shared-styles.less";',
    ...Object.entries(SCOPES).map(([scope, path]) => `.scope-${scope} { @import "${path}"; }`),
  ].join('\n');
  const {css} = await less.render(source, {paths: [root], filename: 'harness.less'});
  return css;
}

/** Each card names the template it mirrors, so a reader can check the copy against the source. */
const CARDS = [
  {
    id: 'language-grid',
    title: 'Onboarding — the language grid at its pick limit',
    source: 'language-setup.component.html:11,25',
    rule: 'Policy block, so the grid says what would free a card up.',
    control: {label: 'atTargetLimit', type: 'checkbox', checked: true},
    body: `
      <div class="scope-language-setup harness-frame">
        <div class="card step language-step">
          <div class="language-grid">
            <button type="button" class="language-card selected">
              <span class="language-card-top"><span class="language-code">FR</span></span>
              <span class="language-name">French</span>
              <span class="language-features">Conjugation drills</span>
            </button>
            <button type="button" class="language-card" data-blocked>
              <span class="language-card-top"><span class="language-code">DE</span></span>
              <span class="language-name">German</span>
              <span class="language-features">Case tables</span>
            </button>
            <button type="button" class="language-card" data-blocked>
              <span class="language-card-top"><span class="language-code">ES</span></span>
              <span class="language-name">Spanish</span>
              <span class="language-features">Conjugation drills</span>
            </button>
          </div>
          <p class="limit-note" data-note>One language to start. Deselect it to pick a different one.</p>
        </div>
      </div>`,
  },
  {
    id: 'continue-button',
    title: 'Onboarding — Continue on an incomplete form',
    source: 'language-setup.component.html:83,104',
    rule: 'Form validity, so the button stays live and the click surfaces the field errors.',
    control: {label: 'languageForm.valid', type: 'checkbox', checked: false},
    body: `
      <div class="scope-language-setup harness-frame">
        <div class="harness-split">
          <div>
            <p class="harness-caption">Shipped — <code>[satisfiable]</code></p>
            <button type="button" class="solid-button" data-satisfiable>Continue</button>
          </div>
          <div>
            <p class="harness-caption">Before — <code>[disabled]</code>, no way in and nothing said</p>
            <button type="button" class="solid-button" disabled>Continue</button>
          </div>
        </div>
      </div>`,
  },
  {
    id: 'interests-floor',
    title: 'Onboarding — Continue under the soft floor of three interests',
    source: 'interests-setup.component.html:12,16',
    rule: 'Soft floor: outline until three are picked, then solid. Never blocks, and the line under it says the floor is advice.',
    control: {label: 'atFloor (three or more picked)', type: 'checkbox', checked: false},
    body: `
      <div class="scope-interests-setup harness-frame">
        <div class="card step">
          <div class="tui-header header-row">What do you like to read?</div>
          <section class="content">
            <span class="harness-chip selected">Travel</span>
            <span class="harness-chip selected">History</span>
            <span class="harness-chip">Space</span>
            <span class="harness-chip">Philosophy</span>
            <span class="harness-chip">Food &amp; Cooking</span>
          </section>
          <div class="step-actions">
            <button type="button" class="solid-button" data-satisfiable>Continue</button>
            <button type="button" class="back-link">Back</button>
          </div>
          <p class="floor-note" data-note>Pick three or more so Almo has something to go on. Fewer works too.</p>
        </div>
      </div>`,
  },
  {
    id: 'stepper',
    title: 'Onboarding — steps you have not reached yet',
    source: 'onboarding.component.html:9',
    rule: 'State block with no line: the grey numbers plus a live Continue already say it, and clicking a future step does nothing.',
    control: {label: 'a later step is still locked', type: 'checkbox', checked: true},
    body: `
      <div class="scope-onboarding harness-frame">
        <div class="stepper-container card">
          <nav class="setup-progress" aria-label="Profile setup progress">
            <button type="button" class="progress-step complete"><span class="progress-marker">✓</span><span>Languages</span></button>
            <span class="progress-separator">·</span>
            <button type="button" class="progress-step active"><span class="progress-marker">2</span><span>Interests</span></button>
            <span class="progress-separator">·</span>
            <button type="button" class="progress-step" data-blocked><span class="progress-marker">3</span><span>Welcome</span></button>
          </nav>
        </div>
      </div>`,
  },
  {
    id: 'book-import',
    title: 'Read — Import book against the shelf cap',
    source: 'book-import.component.html:58',
    rule: 'A full shelf, restated where the greyed button is rather than only in the card above it.',
    control: {
      label: 'quota',
      type: 'select',
      options: [
        {value: 'left', label: '2 of 10 places on the shelf', note: '', blocked: false},
        {value: 'none', label: 'shelf full', note: 'Your shelf is full. Delete a book to make room for this one.', blocked: true},
        {value: 'premium', label: 'Premium-only (limit 0)', note: 'Importing books is a Premium feature.', blocked: true},
      ],
    },
    body: `
      <div class="scope-book-import harness-frame">
        <div class="quota-card" data-quota-card>
          <div>
            <span class="quota-label">Your shelf</span>
            <strong data-quota-message>2 of 10 places on your shelf</strong>
            <span>Deleting a book frees its place.</span>
          </div>
          <button type="button" class="secondary-action" data-premium-cta hidden>See Premium</button>
        </div>
        <form onsubmit="return false">
          <label>Title<input value="Madame Bovary"></label>
          <button class="primary-action" type="submit" data-blocked>Import book</button>
          <p class="blocked-note" data-note>Your shelf is full. Delete a book to make room for this one.</p>
        </form>
      </div>`,
  },
  {
    id: 'suggest-library',
    title: 'Read — Suggest for the library on an import that is not ready for it',
    source: 'book-import.component.html:139,141',
    rule: 'The library takes a finished, named book; the line under the button names the half that is missing.',
    control: {
      label: 'bookImport',
      type: 'select',
      options: [
        {value: 'ready', label: 'READY, details confirmed', note: '', blocked: false},
        {value: 'processing', label: 'still PROCESSING', note: 'Available once the book is ready.', blocked: true},
        {value: 'unconfirmed', label: 'READY, details not confirmed', note: 'Confirm the title, author and language first.', blocked: true},
      ],
    },
    body: `
      <div class="scope-book-import harness-frame">
        <article class="book-card">
          <section class="parallel">
            <h2 class="eyebrow">Parallel text</h2>
            <p class="parallel__copy">Not offered for imports. Almonium only aligns books it can publish. If this one is in the public domain, suggest it for the library and it becomes eligible.</p>
            <div class="parallel__actions">
              <button type="button" class="suggest-action" data-blocked>Suggest for the library</button>
            </div>
            <p class="owner-note" data-note>Available once the book is ready.</p>
          </section>
        </article>
      </div>`,
  },
  {
    id: 'rights-report',
    title: 'Book — the rights report before it says enough to send',
    source: 'rights-report.component.html: Send',
    rule: 'A report needs who is writing, ten characters about the problem, and, from a guest, an email; the line under Send names the first one still missing.',
    control: {
      label: 'draft',
      type: 'select',
      options: [
        {value: 'ready', label: 'role, message and email given', note: '', blocked: false},
        {value: 'role', label: 'nothing picked yet', note: 'Say who you are.', blocked: true},
        {value: 'message', label: 'message "Wrong"', note: 'Describe the problem: 5 more characters at least.', blocked: true},
        {value: 'email', label: 'guest, no email', note: 'Leave your email so we can answer.', blocked: true},
        {value: 'bad-email', label: 'guest, email "holder@"', note: 'Check the email address.', blocked: true},
      ],
    },
    body: `
      <div class="scope-rights-report harness-frame">
        <div class="sheet">
          <h2 class="sheet__title">Report a problem with this book’s rights</h2>
          <fieldset class="field"><legend>Who are you?</legend>
            <label class="radio"><input type="radio" name="harness-role" checked /><span>I hold or represent the rights</span></label>
            <label class="radio"><input type="radio" name="harness-role" /><span>I’m a reader</span></label>
            <label class="radio"><input type="radio" name="harness-role" /><span>Other</span></label>
          </fieldset>
          <label class="field"><span>Email</span><input type="email" placeholder="you@example.com" /></label>
          <label class="field"><span>Which country is it about?</span><select><option>Everywhere</option></select></label>
          <label class="field"><span>What is wrong?</span><textarea rows="3"></textarea></label>
          <div class="sheet__actions">
            <button type="button" class="sheet__primary" data-blocked>Send</button>
            <button type="button" class="sheet__quiet">Cancel</button>
          </div>
          <p class="sheet__hint" data-note>Say who you are.</p>
        </div>
      </div>`,
  },
  {
    id: 'entry-report',
    title: 'Discover and reader — a dictionary report before a reason is picked',
    source: 'entry-report.component.html: Send report',
    rule: 'A report needs one of the reasons; the note is optional. Until a reason is picked, the line under Send report says to pick one.',
    control: {
      label: 'draft',
      type: 'select',
      options: [
        {value: 'ready', label: 'a reason picked', note: '', blocked: false},
        {value: 'none', label: 'no reason yet', note: 'Pick what is wrong to send it.', blocked: true},
      ],
    },
    body: `
      <div class="scope-entry-report harness-frame" style="max-width:520px">
        <form class="report">
          <fieldset>
            <legend class="report__title">What is wrong with sense 2 of “bank”?</legend>
            <div class="report__reasons">
              <label class="report__reason"><input type="radio" name="harness-reason" />Doesn’t fit this sentence</label>
              <label class="report__reason"><input type="radio" name="harness-reason" />Wrong definition</label>
              <label class="report__reason"><input type="radio" name="harness-reason" />Wrong form or grammar</label>
              <label class="report__reason"><input type="radio" name="harness-reason" />Wrong sound</label>
              <label class="report__reason"><input type="radio" name="harness-reason" />Bad example</label>
            </div>
          </fieldset>
          <textarea class="report__comment" rows="2" placeholder="Add a note (optional)"></textarea>
          <div class="report__actions">
            <button type="button" class="report__cancel">Cancel</button>
            <button type="button" class="report__send" data-blocked>Send report</button>
          </div>
          <p class="report__hint" data-note>Pick what is wrong to send it.</p>
        </form>
      </div>`,
  },
  {
    id: 'landing-feedback',
    title: 'Landing — the founder question before it says enough to send',
    source: 'landing-feedback.component.html: Send',
    rule: 'An answer needs ten characters; the email is optional, but a typed one must look like an address. The line under Send names what is still missing.',
    control: {
      label: 'draft',
      type: 'select',
      options: [
        {value: 'ready', label: 'an answer, no email', note: '', blocked: false},
        {value: 'empty', label: 'nothing typed yet', note: 'Write a sentence or two to send.', blocked: true},
        {value: 'short', label: 'answer "Flashcard"', note: '1 more characters to send.', blocked: true},
        {value: 'bad-email', label: 'email "marta@"', note: 'Check the email address, or leave it empty.', blocked: true},
      ],
    },
    body: `
      <div class="scope-landing-feedback harness-frame" style="--ground:#f9f6f5;--ink:#2c2530;--copy:#5f5560;--muted:#a99aa8;--plum:#5a1a74;--berry:#872657;--line:#edebe8;background:#fff;padding:24px">
        <form class="feedback-form">
          <textarea placeholder="I always wanted a tool that…"></textarea>
          <div class="send-row">
            <input type="email" placeholder="Your email, if you’d like a reply">
            <button type="button" class="button button-primary send" data-blocked>Send</button>
          </div>
          <p class="note" data-note>Write a sentence or two to send.</p>
        </form>
      </div>`,
  },
  {
    id: 're-upload',
    title: 'Read — Re-upload while the processor is still reading the file',
    source: 'book-import.component.html:74,77',
    rule: 'A file in flight cannot be swapped; the owner row says when the action comes back.',
    control: {label: 'status is QUEUED or PROCESSING', type: 'checkbox', checked: true},
    body: `
      <div class="scope-book-import harness-frame">
        <article class="book-card">
          <div class="owner-row">
            <button type="button" class="owner-action">Edit details</button>
            <button type="button" class="owner-action" data-blocked>Re-upload</button>
            <button type="button" class="owner-action owner-action--quiet">Delete</button>
          </div>
          <p class="owner-note" data-note>Re-upload opens once this file has been read.</p>
        </article>
      </div>`,
  },
  {
    id: 'ops-approve',
    title: '/ops — Approve at the month\'s translation ceiling',
    source: 'ops.component.html (translation requests)',
    rule: 'The spend bar is a hard ceiling: Approve greys and one line above the queue says so, while the queue keeps collecting.',
    control: {label: 'budgetExhausted', type: 'checkbox', checked: true},
    body: `
      <div class="scope-ops harness-frame">
        <div class="ops-page" style="padding:0">
          <p class="ops-books__ceiling" data-note>The month's ceiling is reached, so Approve is off until the month turns. Requests keep collecting.</p>
          <div class="ops-queue ops-queue--translations">
            <div class="ops-queue__head"><span>Book</span><span>Pair</span><span>Asks</span><span>Who</span><span>Est.</span><span></span></div>
            <div class="ops-queue__row">
              <span class="ops-queue__book"><strong>Effi Briest</strong><small>Theodor Fontane</small></span>
              <code>de → uk</code>
              <code>3</code>
              <small>2 prem, 1 free</small>
              <code>$1.80</code>
              <span class="ops-queue__actions">
                <button class="ops-button ops-button--primary ops-button--tiny" type="button" data-blocked>Approve</button>
                <button class="ops-button ops-button--quiet ops-button--tiny" type="button">Decline</button>
              </span>
            </div>
          </div>
        </div>
      </div>`,
  },
  {
    id: 'ops-demand-source',
    title: '/ops · Demand — Start with this text before a text is picked',
    source: 'ops-demand.component.html (Start, source picker)',
    rule: 'A protected text is greyed and says until when; Start with this text waits for a free or unknown one, and the foot says so. Start without a text is always open.',
    control: {label: 'chosenSource === null', type: 'checkbox', checked: true},
    body: `
      <div class="scope-ops harness-frame">
        <!-- Less imports ops.component.less once, under the ops scope, so the demand sheet's own rules sit inside it. -->
        <div class="scope-ops-demand ops-page" style="padding:0">
        <div class="ops-queue ops-queue--demand-wanted">
          <div class="ops-queue__job ops-demand__picker" style="margin:0">
            <fieldset class="ops-demand__sources">
              <legend>Text to prepare de from</legend>
              <label class="ops-demand__source">
                <input type="radio" name="harness-source" />
                <span class="ops-queue__book"><strong>Gutenberg · en · Dracula</strong><small>original · <a href="#">page</a></small></span>
                <code class="ops-demand__status ops-demand__status--free">free</code>
              </label>
              <label class="ops-demand__source">
                <input type="radio" name="harness-source" />
                <span class="ops-queue__book"><strong>Wikisource · de · Dracula (Übersetzung)</strong><small>translator unknown · <a href="#">page</a></small></span>
                <code class="ops-demand__status ops-demand__status--unknown">unknown</code>
              </label>
              <label class="ops-demand__source ops-demand__source--blocked">
                <input type="radio" name="harness-source" disabled />
                <span class="ops-queue__book"><strong>Gutenberg · de · Dracula. Ein Vampyr-Roman</strong><small>translation by Heinz Widtmann (d. 1985) · <a href="#">page</a></small><small class="ops-demand__reason">Under copyright where we make books until 1 January 2056.</small></span>
                <code class="ops-demand__status ops-demand__status--protected">under copyright</code>
              </label>
            </fieldset>
            <div class="ops-queue__job-foot">
              <code class="ops-demand__hint" data-note>Pick a free or unknown text to start with it.</code>
              <span class="ops-queue__actions">
                <button class="ops-button ops-button--primary ops-button--tiny" type="button" data-blocked>Start with this text</button>
                <button class="ops-button ops-button--quiet ops-button--tiny" type="button">Start without a text</button>
              </span>
            </div>
          </div>
        </div>
        </div>
      </div>`,
  },
  {
    id: 'cardgame-start',
    title: '/play/cardgame/:id — Start the game before every seat is taken',
    source: 'cardgame-room.component.html (lobby actions, host)',
    rule: 'The host cannot start a table with an empty seat, so the line under the button says how many are left and the two ways to fill them.',
    control: {label: 'emptySeats() > 0', type: 'checkbox', checked: true},
    body: `
      <div class="scope-cardgame-room harness-frame">
        <ul class="seats" style="margin-bottom:1.5rem">
          <li class="seat"><div class="seat-name"><span class="username">olena</span><span class="seat-facts"><span>You</span><span>Host</span></span></div></li>
          <li class="seat"><div class="seat-name"><span class="username">Bot 1</span><span class="seat-facts"><span>Bot</span></span></div><button type="button" class="text-action">Remove bot</button></li>
          <li class="seat empty"><span class="seat-mark" aria-hidden="true">+</span><span class="seat-empty">Empty seat</span></li>
        </ul>
        <section class="lobby-actions">
          <button type="button" class="primary-action" data-blocked>Start the game</button>
          <button type="button" class="secondary-action">Add a bot</button>
          <p class="note under" data-note>One seat is still empty. Invite a player or add a bot.</p>
        </section>
      </div>`,
  },
  {
    id: 'email-save',
    title: 'Settings · Account — Save on an unchanged address',
    source: 'auth-settings.component.html:46,72',
    rule: 'No validator fires on "unchanged", so the row says it. The note sits under the row, not inside it.',
    control: {label: 'emailUnchanged()', type: 'checkbox', checked: true},
    body: `
      <div class="scope-auth-settings harness-frame">
        <div class="harness-split harness-stack">
          <main class="account-layout">
            <p class="harness-caption">Shipped — note under the row, Save stays on the field's centreline</p>
            <section class="account-card card">
              <div class="eyebrow">Email</div>
              <div class="email-row">
                <div class="email-content">
                  <div class="harness-stub-field"><span>kuzanoleg@gmail.com</span><span class="harness-stub-clear">×</span></div>
                </div>
                <button type="button" class="settings-action committing" disabled><span>Save</span></button>
              </div>
              <p class="field-note row-note" data-note>Enter a different address to save.</p>
            </section>
          </main>
          <main class="account-layout">
            <p class="harness-caption">Before — note inside the row, Save drags below the field</p>
            <section class="account-card card">
              <div class="eyebrow">Email</div>
              <div class="email-row">
                <div class="email-content">
                  <div class="harness-stub-field"><span>kuzanoleg@gmail.com</span><span class="harness-stub-clear">×</span></div>
                  <span class="field-note" data-note>Enter a different address to save.</span>
                </div>
                <button type="button" class="settings-action committing" disabled><span>Save</span></button>
              </div>
            </section>
          </main>
        </div>
      </div>`,
  },
  {
    id: 'last-provider',
    title: 'Settings · Account — disconnecting your only sign-in method',
    source: 'auth-settings.component.html:84',
    rule: 'Was a title attribute, which says nothing on touch. Now a visible line.',
    control: {label: 'isLastLinkedProvider("google")', type: 'checkbox', checked: true},
    body: `
      <div class="scope-auth-settings harness-frame">
        <main class="account-layout">
        <section class="account-card card">
          <div class="eyebrow">How you sign in</div>
          <div class="method-list">
            <div class="method-row">
              <span class="method-icon">G</span>
              <div class="method-copy">
                <strong>Google</strong>
                <span>kuzanoleg@gmail.com</span>
                <span class="field-note" data-note>Your only sign-in method. Add another before disconnecting it.</span>
              </div>
              <button type="button" class="settings-action" data-blocked>Disconnect</button>
            </div>
            <div class="method-row">
              <span class="method-icon">A</span>
              <div class="method-copy"><strong>Apple</strong><span>Not connected</span></div>
              <button type="button" class="settings-action">Connect</button>
            </div>
          </div>
        </section>
        </main>
      </div>`,
  },
  {
    id: 'learner-lock',
    title: 'Settings · Languages — a locked learner row',
    source: 'lang-settings.component.html:82,172',
    rule: 'One line per row, whichever rule applies. A set-aside row keeps the same six slots as an active one — the variety freezes with the level — so the two align down the right edge; a one-variety language keeps that slot as an empty spacer.',
    control: {
      label: 'row state',
      type: 'select',
      options: [
        {value: 'only-active', label: 'the only active language', note: 'This is your only active language. Make another one active to turn it off.', blocked: true},
        {value: 'cooldown', label: 'set aside, switch on cooldown', note: 'Read-only. 214 words kept. Next switch 4 October.', blocked: true},
        {value: 'record', label: 'set aside, switch available', note: 'Read-only. 214 words kept. Make it active from its record.', blocked: true},
        {value: 'free', label: 'nothing blocked', note: '', blocked: false},
      ],
    },
    body: `
      <div class="scope-lang-settings harness-frame">
        <div class="learning-card card">
          <div class="learning-head"><div class="eyebrow">I'm Learning</div><span class="allowance-count">1 of 2 active</span></div>
          <div class="learner-list">
            <div class="learner-record" data-aside-row>
              <div class="learner-row">
                <button type="button" class="colour-trigger" style="background:#7A6BB8"></button>
                <div class="language-copy">
                  <strong class="language-name">French</strong>
                  <span class="aside-tag" data-aside-tag hidden>Set aside</span>
                </div>
                <div class="learner-controls">
                  <div class="level-select variety-select"><button type="button" class="level-trigger variety-trigger" data-variety>France</button></div>
                  <div class="level-select"><button type="button" class="level-trigger" data-level>B1</button></div>
                  <span class="active-switch"><span class="harness-stub-switch" data-blocked data-on></span></span>
                  <a class="row-action open-record" href="#learner-lock" data-open-record hidden>›</a>
                  <span class="row-action empty-action" data-empty-action></span>
                </div>
              </div>
              <p class="row-note" data-note>This is your only active language. Make another one active to turn it off.</p>
            </div>
            <div class="learner-record">
              <div class="learner-row">
                <button type="button" class="colour-trigger" style="background:#a08a3c"></button>
                <div class="language-copy"><strong class="language-name">English</strong></div>
                <div class="learner-controls">
                  <div class="level-select variety-select"><button type="button" class="level-trigger variety-trigger">American</button></div>
                  <div class="level-select"><button type="button" class="level-trigger">B2</button></div>
                  <span class="active-switch"><span class="harness-stub-switch" data-on></span></span>
                  <span class="row-action empty-action"></span>
                </div>
              </div>
            </div>
            <div class="learner-record">
              <div class="learner-row">
                <button type="button" class="colour-trigger" style="background:#5E8C6A"></button>
                <div class="language-copy"><strong class="language-name">Italian</strong></div>
                <div class="learner-controls">
                  <span class="variety-spacer" aria-hidden="true"></span>
                  <div class="level-select"><button type="button" class="level-trigger">A2</button></div>
                  <span class="active-switch"><span class="harness-stub-switch" data-on></span></span>
                  <span class="row-action empty-action"></span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>`,
  },
  {
    id: 'reader-alternative-speaker',
    title: 'Reader — a pronunciation without a recording',
    source: 'word-card.component.html, pronunciation-speaker.component.ts',
    rule: 'A weak form needs its own recording. The browser voice can only read the main form.',
    control: {label: 'weak form has no clip', type: 'checkbox', checked: true},
    body: `
      <div class="scope-word-card scope-speaker harness-frame">
        <div class="plate__line plate__pronunciation">
          <span class="plate__ipa">/de/</span>
          <span class="plate__accent"><small>Spain</small>
            <button type="button" class="speaker" data-blocked aria-label="Play the Spain pronunciation"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"></path><path d="M15.5 8.5a5 5 0 0 1 0 7"></path><path d="M18.5 5.5a9 9 0 0 1 0 13"></path></svg></button>
          </span>
          <small class="plate__note">forma débil, habitual en el habla seguida</small>
        </div>
        <p class="plate__note" data-note>The greyed one has no recording yet.</p>
      </div>`,
  },
  {
    id: 'discover-alternative-speaker',
    title: 'Discover — the speaker of an alternative with no recording',
    source: 'discover.component.html, pronunciation-speaker.component.ts',
    rule: 'Synthesis can only say the spelling, so past the first an alternative plays only from its own clip; until then it is greyed and the row says why.',
    control: {label: 'second alternative has no clip', type: 'checkbox', checked: true},
    body: `
      <div class="scope-discover harness-frame">
        <ul class="pronunciations" aria-label="Pronunciations">
          <li>
            <span class="variety">British</span>
            <span class="voices">
              <span class="voice-line">
                <span class="voice">
                  <span class="transcription"><span>/ˈn</span><span class="differs">iːʃ</span><span>/</span></span>
                  <button type="button" class="speaker" aria-label="Play the British pronunciation"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"></path><path d="M15.5 8.5a5 5 0 0 1 0 7"></path><path d="M18.5 5.5a9 9 0 0 1 0 13"></path></svg></button>
                </span>
                <span class="or">or</span>
                <span class="voice">
                  <span class="transcription"><span>/ˈn</span><span class="differs">ɪtʃ</span><span>/</span></span>
                  <button type="button" class="speaker" data-blocked aria-label="Play the British pronunciation"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"></path><path d="M15.5 8.5a5 5 0 0 1 0 7"></path><path d="M18.5 5.5a9 9 0 0 1 0 13"></path></svg></button>
                </span>
              </span>
            </span>
          </li>
        </ul>
        <p class="pending" data-note>The greyed one has no recording yet.</p>
      </div>`,
  },
];

function renderControl(card) {
  const {control, id} = card;
  if (control.type === 'checkbox') {
    return `<label class="harness-toggle">
        <input type="checkbox" data-card="${id}"${control.checked ? ' checked' : ''}>
        <code>${control.label}</code>
      </label>`;
  }
  const options = control.options
    .map((option, index) => `<option value="${option.value}"${index === 0 ? ' selected' : ''}>${option.label}</option>`)
    .join('');
  return `<label class="harness-toggle">
      <code>${control.label}</code>
      <select data-card="${id}">${options}</select>
    </label>`;
}

function renderCard(card) {
  return `<section class="harness-card" id="${card.id}">
    <header>
      <h2>${card.title}</h2>
      <p class="harness-source">${card.source}</p>
      <p class="harness-rule">${card.rule}</p>
      ${renderControl(card)}
    </header>
    ${card.body}
  </section>`;
}

const CHROME_CSS = `
  [hidden] { display: none !important; } /* component rules set display on some of the elements we toggle */
  body { margin: 0; background: #f4f1ef; color: #2C2530; font: 15px/1.5 'IBM Plex Sans', system-ui, sans-serif; }
  .harness-page { max-width: 62rem; margin: 0 auto; padding: 2.5rem 1.25rem 5rem; }
  .harness-lede { max-width: 44rem; }
  .harness-lede h1 { margin: 0 0 .35rem; font-size: 1.6rem; font-weight: 600; }
  .harness-lede p { margin: .5rem 0; color: #5f5560; font-size: .9rem; }
  .harness-lede code { background: #e9e4e7; border-radius: .25rem; padding: .05rem .3rem; font-size: .85em; }
  .harness-card { margin-top: 2.5rem; padding: 1.25rem 1.25rem 1.5rem; background: #fff; border: 1px solid #e6e0e4; border-radius: 1rem; }
  .harness-card h2 { margin: 0; font-size: 1.05rem; font-weight: 600; }
  .harness-source { margin: .2rem 0 0; color: #a99aa8; font-family: var(--font-family-ui); font-size: .72rem; }
  .harness-rule { margin: .45rem 0 .75rem; color: #5f5560; font-size: .85rem; }
  .harness-toggle { display: inline-flex; align-items: center; gap: .5rem; margin-bottom: 1.25rem; padding: .35rem .7rem; background: #f4f1ef; border: 1px solid #e6e0e4; border-radius: 999px; cursor: pointer; font-size: .8rem; }
  .harness-toggle code { font-family: var(--font-family-ui); font-size: .75rem; }
  .harness-toggle select { font: inherit; }
  .harness-frame { padding: 1.25rem; background: var(--page-ground, #F9F6F5); border-radius: .75rem; }
  .harness-split { display: grid; grid-template-columns: repeat(auto-fit, minmax(19rem, 1fr)); gap: 1.5rem; align-items: start; }
  .harness-split.harness-stack { grid-template-columns: 1fr; gap: 2rem; }
  .harness-caption { margin: 0 0 .6rem; color: #5f5560; font-size: .78rem; }
  .harness-caption code { font-family: var(--font-family-ui); }
  /* Stand-ins for the Taiga controls, sized to the real ones so the alignment case still means something. */
  .harness-chip { display: inline-flex; align-items: center; height: 1.75rem; padding: 0 .75rem; border: 1px solid var(--hairline-color); border-radius: 999px; font-size: .8rem; }
  .harness-chip.selected { background: color-mix(in srgb, #C66AA0 18%, var(--card-color)); color: color-mix(in srgb, #C66AA0 72%, var(--text-color)); border-color: color-mix(in srgb, #C66AA0 45%, var(--hairline-color)); }
  .harness-stub-field { display: flex; align-items: center; justify-content: space-between; gap: .5rem; width: 100%; height: 2.75rem; padding: 0 1rem; background: #fff; border: 1px solid var(--control-border-color); border-radius: 999px; font-size: 1rem; }
  .harness-stub-clear { color: var(--metadata-color); }
  .harness-stub-switch { display: inline-block; width: 2.5rem; height: 1.4rem; background: var(--brand-primary); border-radius: 999px; }
  .harness-stub-switch:not([data-on]) { background: var(--control-border-color); }
  .harness-stub-switch.harness-off { opacity: .45; }
`;

const SCRIPT = `
  const NOTES = ${JSON.stringify(
    Object.fromEntries(
      CARDS.filter(card => card.control.type === 'select')
        .map(card => [card.id, Object.fromEntries(card.control.options.map(o => [o.value, o]))]),
    ),
  )};

  /** note === null leaves the line's own text alone; '' means this state has nothing to say. */
  function paint(card, blocked, note) {
    card.querySelectorAll('[data-blocked]').forEach(el => {
      if ('disabled' in el) el.disabled = blocked;
      el.classList.toggle('harness-off', blocked);
    });
    const line = card.querySelector('[data-note]');
    if (!line) return;
    if (note !== null) line.textContent = note;
    line.hidden = !blocked || note === '';
  }

  document.querySelectorAll('.harness-toggle input[type=checkbox]').forEach(input => {
    const card = document.getElementById(input.dataset.card);
    const apply = () => {
      // The satisfiable card reads the other way round: checked means the form is valid, so nothing is blocked.
      const satisfiable = card.querySelector('[data-satisfiable]');
      if (satisfiable) {
        satisfiable.classList.toggle('incomplete-button', !input.checked);
        paint(card, !input.checked, null);
        return;
      }
      paint(card, input.checked, null);
    };
    input.addEventListener('change', apply);
    apply();
  });

  document.querySelectorAll('.harness-toggle select').forEach(select => {
    const card = document.getElementById(select.dataset.card);
    const apply = () => {
      const option = NOTES[select.dataset.card][select.value];
      paint(card, option.blocked, option.note);
      if (select.dataset.card === 'book-import') {
        card.querySelector('[data-quota-card]').classList.toggle('exhausted', option.blocked);
        card.querySelector('[data-quota-message]').textContent =
          select.value === 'left' ? '2 of 10 places on your shelf'
          : select.value === 'none' ? '0 of 10 places on your shelf'
          : 'Private import is part of Premium.';
        card.querySelector('[data-premium-cta]').hidden = select.value !== 'premium';
      }
      if (select.dataset.card === 'learner-lock') {
        const setAside = select.value === 'cooldown' || select.value === 'record';
        card.querySelector('[data-aside-row]').classList.toggle('aside', setAside);
        card.querySelector('[data-aside-tag]').hidden = !setAside;
        card.querySelector('[data-open-record]').hidden = !setAside;
        card.querySelector('[data-empty-action]').hidden = setAside;
        for (const control of card.querySelectorAll('[data-level], [data-variety]')) {
          control.classList.toggle('frozen', setAside);
          control.disabled = setAside;
        }
        card.querySelector('[data-blocked].harness-stub-switch').toggleAttribute('data-on', !setAside);
      }
    };
    select.addEventListener('change', apply);
    apply();
  });
`;

const css = await appCss();
const head = `<title>Greyed Controls Harness</title>
<style>${CHROME_CSS}</style>
<style>/* Compiled from the real component .less files — regenerate with scripts/disabled-states-harness.mjs */
${css}</style>`;
const body = `<div class="harness-page">
  <div class="harness-lede">
    <h1>Greyed controls, and the line that says why</h1>
    <p>Every control in the app that greys out on a condition rather than on a request in flight. Flip each
      toggle to see the blocked state and the line under it.</p>
    <p>The CSS here is compiled from the real component <code>.less</code> files, and the markup and copy are
      copied from the templates named on each card. Taiga textfields and switches, Font Awesome glyphs and the
      shipping fonts are stand-ins, so treat spacing as indicative and wording as exact.</p>
  </div>
  ${CARDS.map(renderCard).join('\n  ')}
</div>
<script>${SCRIPT}</script>`;

// Two outputs from one source: the page to open locally, and the head+body fragment the Artifact publisher wraps.
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head}
</head>
<body>
${body}
</body>
</html>`;

await writeFile(join(root, 'tools/disabled-states-harness.html'), page, 'utf8');
await writeFile(join(root, 'tools/disabled-states-harness.artifact.html'), `${head}\n${body}`, 'utf8');
console.log(`tools/disabled-states-harness.html — ${CARDS.length} cards, ${Math.round(page.length / 1024)} kB`);
console.log('tools/disabled-states-harness.artifact.html — the same page, for publishing as an Artifact');
