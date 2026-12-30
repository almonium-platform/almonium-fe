# The app and the design project, compared

The design project (the "Almonium" design artifact) says how things look; the
app says what exists and how it works. On 27 December 2026 every area of the
web client was compared with it and brought to its look. This file keeps what
that comparison found and did not change: where the drawings are out of date,
and what is drawn and not built. Correct a line here when the drawing or the
app changes.

## Rules the app now follows

- **Two typefaces.** Literata for reading and headings, IBM Plex Sans for the
  interface. No monospace. Taiga UI names a font that is not shipped (Manrope)
  in its own text styles; `--tui-typography-family-*` in
  `src/styles/variables.less` points them at ours.
- **Corners.** `--radius-small` 8px, `--radius-block` 16px, `--radius-sheet`
  24px, pills round. Only a book's cover has `--radius-paper` 4px. A
  Discover entry, a comparison, a review card and a passage from a book are
  round like every other card: 4px was tried on them and dropped on 27 December.
- **Shadows.** `--shadow-sheet`, `--shadow-book-short`, `--shadow-book`,
  `--overlay-shadow`. The design page "Paper and Shadows" shows them; the
  numbers are ours, matched by eye.
- **Success is Pine**, `--success-color` #2F7468.
- **Cards are for objects.** Lists, contents and records lie on the page with
  hairlines between rows.
- **The page ground is ours.** Taiga's root paints white (grey in the dark)
  through a border image; `src/styles.less` takes it off.
- **Less evaluates `min()`.** Write `min(calc(100% - 2rem), 40rem)`; without
  `calc` Less turns the first part into 98%.

## Decided on 27 December 2026

- **Raspberry is for buttons, plum is for links.** Every main button is filled with `--action-color` (#872657, dark
  #D98BA8) and outlined asks such as "I want this" and a switch that is on use it too (as E5, E6 and D10 draw it). Links, small
  labels, levels, progress and whatever is already chosen take plum (`--link-color`, `--brand-primary`). A picked segment is a white
  thumb with plum words, never a filled pill. A tooltip is an ink plate. The keyboard ring is plum, never the browser's black. Red is only for what cannot be undone; the
  gradient is only for Premium. Still raspberry without being buttons: your own chat bubble, unread counts, warnings,
  and the highlight on a word or passage. The drawings that show plum buttons or raspberry links are out of date.
- **Small grey text** is `--metadata-color` #766a75 on light grounds (4.8:1), not the drawings' #a99aa8 (2.5:1).
- **Filters on a phone** are a sheet behind one button (N6); the sheet also holds the language, story, spelling and length.
- **"Machine translation"** is the word everywhere: shelf card, filter, tooltip, book page, reader. Not "AI", not "LLM".
- **Cancelling a subscription** keeps "Cancel subscription" as the filled button, against H6.
- **Imported books** make no promise of a level.
- **Paragraphs in the reader** have a gap and no indent.
- **A menu that floats outside the reader** wears the page's theme (`data-reader-theme` on the menu).

## The phone app, brought to the website on 29 December 2026

The iPhone and Android app (`almonium-mobile`) follows the rules above; its own version of them is in its
`AGENTS.md`, "Visual system". The design's Mobile page has the app's present screens at the top, in
section 6a, taken from the released app. Everything below them (5a to 1a) is older and kept for history: tall solid
covers, capital labels, bright green, three stacked buttons on a book. Section 6a has the reader, the cards inside a
review session and the chat as well. The "Understand it / Say it too" choice was taken out of the app the same day.
A word is no longer asked what it is being learned for on any client.

The app has no shelf of series or of summaries. A series opens from its author or its book.

## Pages with no drawing

These were designed in code on 27 December 2026 and are the source for a drawing:

- **Book page** (`sections/read/book`): cover beside title and actions, one
  Edition list that also says how many words each edition needs, one note
  under Parallel text, contents on the page ground.
- **Book summaries** (`sections/read/summaries`): the shelf with search,
  language and order; a guide with a nutshell card, folded sections and the
  chapters.
  Under each chapter of a book with adapted levels the reader chooses the text:
  "Original (C1) · B2 · B1", the original first for everybody. A tinted pill points
  out the level they came from, or else the one closest to the level they told us.
- **Authors** (`sections/read/directory/authors`): the frame of Book summaries
  (`shelf-page.less`, one file for both) with a portrait where that one has a
  cover, in greys so photographs and engravings make one shelf. A tile says the
  years and the number of books, or the title when there is one. A chosen language
  splits the shelf into who wrote in it and who is translated into it. The library's
  heading, like both shelves, has the tabs Books, Authors, Series and Summaries.
- **Series** (`sections/read/directory/series`): the same frame. A tile is up to
  four covers, the first on top, then the name, the author, how many of its books
  are here and whether the order matters. No search or chips while there are so few.
  The library's filters no longer list the series.
- **Series and author pages** (`sections/read/directory`): one language is
  chosen at the top for the whole shelf, a row a book with its year, length,
  hook and one plum chip a level; a book the language lacks keeps its row,
  dimmed. Books carry a number only in a series meant to be read in order.
- **Word parts** (`sections/discover/affix-guide`): the word sheet's
  card and headline, a numbered block for each thing the affix does, and rows that
  go from the base to the made word with the affix itself in plum. "Watch out" is a
  tinted panel. Variants show their spelling conditions above the patterns.
  Published examples are underlined links. The index groups prefixes, suffixes
  and circumfixes. It opens under a guide and folds on the empty page.
- Sharing from Discover: a round button beside the flag, on the word and on the
  open meaning. A phone opens its share sheet; a computer copies the link and says
  "Link copied" under the button. The sign is three joined dots; only the iPhone app
  uses Apple's box and arrow, which reads as "upload" anywhere else. The public dictionary page opens at that meaning and
  has the same button on the word and, without its ring, on every meaning.
- **Public dictionary** (`almonium-be`, `dictionary/page.html`): served
  without the client. It repeats the colours, the public bar and the footer
  by hand and reads its fonts from `/fonts/`, which `angular.json` fills.
- **Book not found** (`public/book-not-found.html`): nginx answers with it for a
  book, chapter or summary that does not exist. It repeats the same bar.
- **Book not found** (`public/book-not-found.html`): nginx answers with it for a
  book, chapter or summary that does not exist. It repeats the same bar.
- **A word that is a piece of an expression** (`sections/landing/context`): a section on
  the landing page after the dictionary, added 30 December 2026. One sentence, every word
  a button; the pieces of the tapped word's expression are tinted and the tapped one is
  underlined in raspberry. Under it, the word looked up alone (grey, left) beside what the
  resolver read in the sentence (right), or one answer when the word stands by itself.
  The three sentences and their answers are the resolver's own, copied in.
- **A separated expression in the reader** (30 December 2026): tapping one piece of an
  expression other words come between ("turned the job down") tints every piece in the
  page (`.is-expression-piece`, the tint of a lit sentence) while its card is open, and the
  card's quoted sentence marks every piece.
- **The browser extension**: a section on the landing page after that one, a
  line in its last call, one on the empty Discover page and one on dictionary
  pages. The landing page links directly to the Chrome Web Store. Discover uses
  `showExtensionInDiscover` and dictionary pages use `app.chrome-store-url`
  (backend). All are hidden on touch screens. When enabled, Discover checks
  for the extension's public icon on entry and when the window regains focus.
  It hides the offer for the Web Store build and, locally, the unpacked build
  identified by `unpackedExtensionId`. Loading a different folder in Chrome
  gives it a different ID.

## Library, wanted books, import: the drawing is behind

- **Reading G23, G24, filters.** The library searches by title, author or a word about the book, and filters by reading language (visitors), genre, theme, place, period, kind of text, spelling, length and parallel text. There is no level filter.
- **Reading G23, grid.** Covers are at least 164 px wide, six to a row at 1280.
- **Reading G14, G17, G23, captions.** A card says level chip, type, pages on one line, then "Also in …", then one line that sells the book when it has one.
- **Reading G24, list.** Columns are Title, Language, Level, Length, Parallel text; the last says "Available" or a dash.
- **Reading G23, Continue.** Books in progress are covers with a progress line under them (Book Covers 3a), not horizontal cards.
- **Reading G23, heading.** A member sees "Library · 42"; a visitor sees "42 books".
- **Reading G23, foot.** A line credits Thema for the subject codes, as its licence asks.
- **Reading G22.** Import is a page of its own, not a sheet, and takes EPUB or TEI XML up to 50 MB.
- **Wanted W15, W17.** "EPUB or plain text, up to 20 MB" should read "EPUB or TEI XML, up to 50 MB".
- **Wanted W1, W2.** Search results also fold a series into one row and name the source of the text with "Other editions".
- **Wanted W2, W15.** "You might like instead" is "By the same author, on the shelf", and only on the work page.
- **Wanted W6, W17.** The line under the countdown gives the date and the countries where the book is already free, not the author's year of death.
- **Wanted W8.** The rail is plain rows on the page ground with a sentence and reader counts, not a white card.
- **Wanted W15.** "First of 4" reads "Book 1 of 4 in the … series".
- **Wanted W19.** The finished state is headed "It's on the shelf", and a problem is reported from the book's page.
- **Wanted W3.** Numbers are in IBM Plex Sans; Plex Mono left the app on 8 December.
- **Reading G8.** The notice says "The whole book is aligned".

### Drawn, not built

- Printed Editions P1–P14: all of it.
- G22 "Your shelf is full" with a list to remove from (the app says so in one line).
- G10 level on an imported book.
- Co-creation C4, C5, C6: credits.
- W2 alternatives inside search.
- W19 typographic cover and the chapter and word counts when the book is ready.
- N5 Genre column in the shelf list.
- N4 genre as one select (the app has chips and "More genres").

## Reader: the drawing is behind

- **Chapters J2, J3, J8; Parallel Text L1** - the app counts sections and names parts. Should say: "The line above the title reads '11 of 30 - Estimated B2', with 'Part 1 of 2' when a chapter is split."
- **Chapters J5** - no rows for the parts of a long chapter, and the list is drawn in a white card. Should say: "The contents lie on the page ground; only the current chapter is a card, and a split chapter opens its parts under it."
- **Chapters J7, J8** - phone text drawn at 19px. Should say: "Text on a phone starts at 17px" (as G26 says).
- **Chapters J2** - 568px column. Should say: "The text column is 680px by default" (as G25 says).
- **Chapters J4, Parallel Text L10** - percent, codes and forms in mono. Should say: "No mono in the reader; numbers and codes use the interface or reading face."
- **Chapters J4, J10** - "Saved" as plain 10px text. Should say: "Saved is a small pill at the right."
- **Chapters J6** - one empty state. Should say: "The card also says when an entry is not written yet and when it is being written now."
- **Chapter Ornament 1b, 1d** - ornament centred. Should say: "The ornament starts at the left edge, like the chapter head."
- **Characters N1** - says names are not marked in the text. Should say: "A character's name is underlined in the text and opens a short note."
- **Parallel Text L5, L7** - picker lacks two existing controls. Should say: "The picker has 'Read in {language}' and 'Include translations of other editions'."
- **Parallel Text L7** - "Companion" as a small label, against Eyebrow Fixes section 3. Should say: "Companion is a card title."
- **Parallel Text L9** - sync rows were built and removed on 28 November. Should say: "There are no sync rows; the columns follow the measured width of the text."
- **Parallel Text L10** - bar lacks the own-language link. Should say: "When no edition exists in the reader's language, the bar shows '+ {language}'."
- **All reader pages** - half-pixel type sizes and grey #7e7e7e are outside the Constitution. Should say: "Whole pixels only; secondary text is #5f5560."

### Drawn, not built

- "Save with sentence" in the selection pill (N7)
- Chapter name in the word card's source line (J6)
- Three-word preview on a phone (J11; the app shows five)
- Account panel pinned on a phone, with "Continue to Chapter VI" (J8)
- Contents sheet header "30 chapters - B1-C1", scrolling to the current row, tap twice to open (J9)
- Bar hiding on scroll; grey rows for front matter
- "Reader notes" on/off row (J13)
- On a character's card: aliases, first appearance, "Look up"; a first-chapter column with a jump (N1, N2)
- "Seen 4x"; saved words coloured in the text (G25, G27)
- Dragging a sheet by its grip (contents, words, card)

## Discover, Review, Home, Play: the drawing is behind

| Page, frame | Draws | App does | The design should say |
|---|---|---|---|
| Home 2b | "Nothing here yet" as a plum uppercase eyebrow | plain section label | Page bodies use section labels, not eyebrows. |
| Home 2b | regions as cards; "Each one has Ukrainian beside it, and a B1 edition" | one card; "Pick one and the words you keep start collecting."; Almo is named in the intro | Only the first block is a card, and Almo speaks in the empty state. |
| Home 3a | chapter blurb, "about 18 minutes of reading left" | author, level, "section 5 of 24" | The continue card shows author, level and section. |
| Home 3a | "mixed up with überlassen", "Six of them", "About nine minutes", "untouched since June" | one short note once a word has come back ("seen 6 times"), no estimates | Word notes are one short phrase and no time is estimated. |
| Review 2a | no eyebrow, minutes estimate, counts of Understand, Produce and Tell apart, one "Meet them again", the crossed pair named | the number due, one line, Start under it, then the stuck words with a button each; no minutes, no split (dropped 29 December 2026) | The start page says how many are due and offers Start. Each stuck word has its own "Meet it another way". |
| Review 1c | history of the crossing | one line with a count; no example for the asked word | The confusion screen gives a count, not a history. |
| Review 1d | "Dessert", a story written this minute | "A short re-encounter" from saved sentences | The closing card reuses the reader's saved sentences. |
| Play 1a | Deep end; four games; due counts in the copy | Ladder; also Spell the sound and Forbidden Library; "Best run" | Play lists six games and Deep end is called Ladder. |
| Discover 8a | popover, toast after sending | panel opens under the sense, thank-you in place, five reasons | A report opens and ends in place. |
| Discover 8b, 8c | footer link, a flag per accent | one flag on the headline | The whole word has one flag, beside its headline. |
| Entry Shape 1a, 1f | facts only on the selected sense, a Forms toggle | facts always shown; collocations capped at three until selected; links under Related | Every sense shows its facts at rest. |
| Compare 1a | no AI, frequency bars in suggestions | "Explain the difference" with a daily cap; suggestions show availability | The comparison can be explained by AI on request. |
| Variety V0, V3 | mono tags BrE, AmE, CH | words: "British", "mainly Ireland" | Regions are named in words. |
| Variety V1 | "Sets the voice you hear, the spelling you see, and which meaning comes first" | "Saves the variety you are learning. Pronunciation uses this choice where audio is available." | The variety sets pronunciation where audio exists. |

### Drawn, not built

- Bookish Details: ribbon for Keep, guide words, margin notes, date-due slip, thumb index.
- Home: shelf commentary.
- Review: "This week" bars, "Why they cross", paraphrase, dessert story with translation and meter, "Intents are set when you save", Almo on "nothing due".
- Discover: palette 3a to 3f, triangulation 2a to 2e, glosses in several languages 10a to 10e, translated definitions 11a to 11c, roots and family, encounter history, "From the chapter", "Looked up, not kept", Almonium entry 6a, slot reading on hover, pitch accent drawing, origin block.
- Compare 1b.
- Variety V3 context strip ("Here it means", "you would say", "Watch for it") and V7 "Right, that is the British form".
- Games G1 to G10; the Crossword, Duel and Deep End screens (the routes show the "not ready" page).

## Navigation, public pages, sign-in, dialogs: the drawing is behind

- Chrome C1, C3, Discover: draw Read and Books as two links. Should say: one place, and the signed-out link says Books.
- Chrome C1 and all drawings: small wordmark, about 98px. Should say: 176px wide (commit 460b3f84).
- Landing v3, Lexicon API, Legal, Refund, Delete Account: 70px bar with a blue rail and ramp emblem. Should say: C1's bar with a hairline.
- Chapters J2/J8, Shared Link, Mobile guest bars: "Read free" pill. Should say: Sign in.
- Footer frames: fewer links. Should add Book summaries, Dictionary, Refunds, Delete account, the Almonium LLC line and DB-IP.
- Chrome C2: serif links in the order Discover, Review, Read, Play. The drawing is right, and the app has them again (27 December 2026).
- Home, Review, Play and other pages draw the bar with small sans links (13.5 to 15px). Dropped: draw the bar as C2 does, Literata 18px.
- Chrome C3: "Nine books, four language pairs" and the byline. Should say: "No account is needed to start reading." and @wanderbild.
- Chrome C5: shortcut Cmd+L. Should say: L, and 1 to 9.
- Pricing H1/H3: older plan lines, imports (3 a month) and founding wording. Should copy the live plan list: 2 imports a month, "20 founding memberships".
- Pricing H1: tiers of unequal height. Should say: equal height.
- Landing v3 dictionary: "50,000+ entries" and Russian examples. Should say: "200,000+" and the current six languages.
- Lexicon API: old copy and coverage numbers. Should say: numbers are counted live.
- Legal, Refund, Delete Account: older text and dates. Should copy the live text.
- Mono type on several pages. Should say: UI font (commit 8136623d).
- Landing hero: a recording. Should say: a reader to try, one Frankenstein passage in three modes (since 29 December 2026).
- Auth B1: square-ended Continue button. Should say: pill, outlined until the field is valid (Foundations).

### Drawn, not built

- Home link in the desktop bar (the logo and phone menu lead home)
- Streak in the bar (C2); look-up field in the bar (Home v2, Review v2); 3px language rail
- "As a paperback" link on the landing page
- "Where your subscription goes" and "What we use" (H1, H19, H20)
- "Signing in as an existing account." line (B1)
- "I'm not sure" eight-sentence test (D6)
- Losses listed before account deletion (B4)

## Settings, membership, social, shared links: the drawing is behind

| Page, frame | It draws | The app does | The design should say |
|---|---|---|---|
| All pages | IBM Plex Mono for small data | UI font | Small data uses the UI font. |
| Languages and Settings D/E | `/profile/language/en`, `/settings/languages` | `/settings/me/language/de`, `/settings/lang` | Settings are me, auth, lang and app. |
| D10 | Variety column in the learning row | No such column there | A learning row has no variety column. |
| D3 | "Translated definitions" | "Lead each sense with" (Discover 5b) | The setting is "Lead each sense with". |
| 11a | One switch covers email and push; daily nudge as switch plus time; a switch per navbar utility | Its own notification and navbar rows, including Books | Draw the app's present rows. |
| App settings | Shorter "Reduce motion" copy, no theme shortcut line | Fuller copy, shortcut shown | Use the app's copy. |
| 24a, E6 | "+ Add" and its own helper line for interests | "Edit" once chips exist | The button is "Edit" once interests are chosen. |
| E5, E6, F1, F9, F10; Social 08 | Gradient letters and rings for members | One disc plus the star | Avatars v3.1 applies everywhere: no ring, no gradient. |
| Identity and Avatars | 28px corner star | 16px | The corner star is 16px. |
| Pricing 13a, 13b, H17 | Other plan contents, prices, usage rows, tenure flag, and button split | The live plans | Take contents and prices from the app. |
| Auth B4 | Six-digit code, Google re-verify button | Password or existing provider flow | Draw the app's present re-authentication. |
| Social 04 | One people button | Menu plus new-chat button, as 01, 07 and 08 draw | Follow 01/07/08. |
| Shared Link | IPA, near and root rows; About in the footer | Neither | Remove them from the frame. |

### Drawn, not built

- "I know" as an ordered list with handle, Primary and Make primary
- Third-language padlock row
- "Always sent" email row for account and billing
- Export my words
- Offline books
- Sign out everywhere else
- Password "changed" date; provider "since" date
- Deletion panel counts, emailed code, streak (B4)
- Presence dot, mutual friends, bio, and the Message + Add pair on the public card (I4/I5)
- Tap a word in a human chat; a pack as a message; their-language line (09); posts with a leading image (I1)
- Finished-book spines on the profile (12e)
- IPA, first-met and near/root rows on shared cards; Send in a chat; Edit the deck
