/**
 * Story 12.6 Part A: the reasons of the registration-sheet parity ledgers, shared by every family of `sheet-*` frames so each
 * accepted or open entry cites one rule or one owner decision (`decisions/s-C6.md`, relayed answers). Not an entry: nothing registers here.
 */

export const R = {
  CHIPS:
    'Per-option price and eligibility chips: `registration_options` holds no price or eligibility and the API serves none. Owner answer 2026-12-23 (decisions/s-C6.md, "Served data only"): no per-row price or eligibility chip; the difference is accepted; per-option price, eligibility and deadline are in the backlog (handoff D3 slice 3).',
  CLOSED_TEXT:
    'The "Pendaftaran ditutup" text on a closed row: owner answer A of 2026-12-23 (decisions/s-C6.md, closed rows are dimmed, say the closed text and keep the link) and the wording of gate item 6 (2026-12-24); the frame shows only the chip.',
  SHADOW:
    'Same hard ink shadow on both sides; the live computed value lists the two empty ring layers of Tailwind\'s box-shadow variables first. A format difference, not a visual one (Who-wins rule 4; the same entry as in event-action-bar-neobrutalism-prototype-parity.ts).',
  DIM:
    'The closed row is dimmed from token pairs (`bg-muted`, `text-muted-foreground`); the prototype fades the whole card with `opacity-55`. Owner decision 2026-12-24, Pre-Coding Approval Gate item 5 (decisions/s-C6.md: token colours, shade differences are accepted ledger entries); EXPERIENCE.md A-2 forbids text faded by opacity.',
  CLOSED_ACTION:
    'A closed row keeps its plain `/go/{id}` link (owner answer A of 2026-12-23, decisions/s-C6.md; AD-57; the same rule as the single Register button of Story 12.5a) and its button reads "Tetap buka tautan" (gate item 6, 2026-12-24). The prototype draws a dead "Ditutup" block (13 px mono, uppercase, no shadow, page fill), so the live action keeps the button skin of the open rows.',
  PAD:
    'The live action has an inner padding of 8 px by 16 px (`min-h-11 px-4 py-2`) and the prototype is a fixed `h-11` flex box without padding; the outer box (height 44 px, full width) matches. The padding keeps a wrapped label (a long translation, 200 % text zoom) off the border and the 44 px target is `min-h-11` (frontend-ui.md target rule). Owner answer 2026-12-24 (decisions/s-C6.md, "Match #2 only": keep this as built; the dashed low-confidence box is the one difference matched).',
  LOWCONF:
    'FIXED, no ledger entry any more: the low-confidence line of a sheet row is the frame\'s dashed ink box (page fill, the mark at the start, the post link at the end), drawn by the `sheet` variant of `RegistrationStatusBlock` (owner answer 2026-12-24, decisions/s-C6.md, "Match #2 only"). Kept as a key for the story notes; no entry cites it.',
  SKELETON:
    'The loading row has the size of a real row (Story 12.6 AC 7; frontend-ui.md "Keep Skeletons in Sync With Their Real Component"): the chip bar is 24 px and the host bar 18 px like the live chip and host line, the prototype\'s skeleton bars are 20 px and 16 px (shorter than its own real row), and it draws two chip bars where the live row has one chip. The bar fill is the token `bg-muted` with `animate-pulse`; the prototype\'s is ink at `opacity: 0.15` driven by a keyframe (the measured value depends on the animation frame): owner decision 2026-12-24, gate item 5 (token colours instead of opacity fades; shade differences accepted).',
  OPACITY:
    'The loading caption is muted from the token `text-muted-foreground`; the prototype fades it with `opacity-80`. Owner decision 2026-12-24, Pre-Coding Approval Gate item 5 (decisions/s-C6.md: token colours, shade differences are accepted); EXPERIENCE.md A-2.',
  DARKTOKEN:
    'In the dark theme the text colour is the project token `foreground` (#f6f4e0, `apps/web/src/app/globals.css`, DESIGN.md "Neobrutalist theme" dark mapping, owner decision 2026-12-20: tokens, never a per-screen value); the frame\'s own dark theme uses #fdfcf0. A token difference (Who-wins rule 2).',
  DARKCHIP:
    'The chip fill is the token `background` in both themes; the frame\'s dark `surface-alt` (#242424) has no token (in light it equals `background`). Tokens only (owner decision 2026-12-20, frontend-ui.md neobrutalist theme tokens; gate item 5 of 2026-12-24).',
  FRAMEMIX:
    'The frame stacks the low-confidence row, a rule and the loading skeleton in one body; the live sheet shows either the rows or the skeleton (the skeleton replaces the rows while the read is pending, Story 12.6 AC 7). The height of the panel differs by the frame\'s own composition (Who-wins rule 4: the prototype\'s markup, not a component difference).',
  BAR_TOKEN:
    'The bar fill is the theme token `--cta-bar` (#902218, `apps/web` globals.css, owner decision 2026-12-20), the prototype hard-codes #8F261E: a 4 to 6 unit channel difference, the token wins (Who-wins rule 2; the same entry as event-action-bar-neobrutalism-prototype-parity.ts).',
  BAR_STACKED:
    'The call to action of the bar is the stacked, full-width button beside the calendar control, with 10 px top and bottom padding on the bar (owner decision 2026-12-23, Story 12.5a, after the one-row layout did not fit a phone; `frontend-ui.md` "Register"). Story 12.6 AC 1: the options button has the same look and place as the Register primary. The frame draws one row (status left, a 40 px button right).',
  BAR_NOSTATUS:
    'The Register bar carries no registration status and no LIVE line (owner decision 2026-12-23, Story 12.5a; `frontend-ui.md` "Register": the status is on the side card and in the title block). The frame draws the caption "STATUS PENDAFTARAN" and the status at the left.',
  BAR_TARGET:
    'The button is 44 px tall (`min-h-11`), the frame draws 40 px: the touch target standard of the project (frontend-ui.md accessibility rule 5, WCAG 2.5.8 minimum 24 px, standard 44 px; Who-wins rule 1).',
  BAR_CASE:
    'Every primary of the action panel is bold uppercase with a slight tracking (owner decision 2026-12-20, prototype `event-detail-timeline.html`, `frontend-ui.md` "Look"); the frame draws the label in sentence case without tracking.',
  BAR_SHADOW:
    'The bar button has the 4 px hard ink shadow of the Register primary (Story 12.6 AC 1: the same look as the Register primary; frame `detail-mobile`, gate `event-action-bar-neobrutalism-prototype-parity.ts`); this frame draws the small 2 px shadow. Two frames of the owner disagree. Owner answer 2026-12-24 (decisions/s-C6.md, "Match #2 only": keep this as built; the dashed low-confidence box is the one difference matched).',
  DARKINK:
    'In the dark theme the hard shadow is drawn in the project token `ink` (#edebd4, `apps/web` globals.css, DESIGN.md "Neobrutalist theme" dark mapping, owner decision 2026-12-20: tokens, never a per-screen value); the frame\'s own dark theme uses #fdfcf0. The live value also lists two empty ring layers of Tailwind\'s box-shadow variables first (format, Who-wins rule 4). Same offset and blur on both sides.',
  FROM_ORDER:
    'The "Mulai dari Rp X" line of the side card (Story 12.6 Part B, the API\'s `fromPrice`) sits at the top of the card, above the button; the frame draws it under the status inside the status block, which is above the button. Here the status block is under the button at 12 px (owner decision 2026-12-23, Story 12.5a, `frontend-ui.md` "Register"), so the line cannot follow the frame\'s order (Who-wins rule 5: it follows from that decision). The text, size and colour are compared.',
  FROM_STYLE:
    'The side card\'s "Mulai dari" line is bold, 12 px (`text-xs`, a 16 px line) in the token `foreground`; the frame draws it regular, 12 px with an 18 px line and faded by `opacity-80` (EXPERIENCE.md A-2: no `opacity-*` on text; Part A gate item 5: token colours). No decision names a winner for the weight and the line height, so the entry stays OPEN and pinned (not decided by the developer).',
  ASIDE_PAD:
    'The side card shipped with Story 12.5 has 16 px padding (the frame draws 20 px). Story 12.6 does not change the card\'s frame; the width of the button and its position follow from it (Who-wins rule 5). Owner answer 2026-12-24 (decisions/s-C6.md, "Match #2 only": keep this as built; the dashed low-confidence box is the one difference matched).',
  ASIDE_HEIGHT:
    'The card is shorter than the frame\'s: the status block sits under the button at 12 px (owner decision 2026-12-23, Story 12.5a, `frontend-ui.md` "Register"), the "Mulai dari" line sits above the button (`FROM_ORDER`), the padding is as built (owner answer 2026-12-24) and the card has one row of three short buttons. It closes with those root causes (Who-wins rule 5) and stays OPEN with them.',
  ASIDE_STATUS_SIZE:
    'The side card\'s status is 12 px bold under the button (owner decision 2026-12-23, Story 12.5a, `frontend-ui.md` "Register": the status is at 12 px, the text floor of the project for small text); the frame draws the caption at 11 px and the status at 16 px above the button.',
  ASIDE_STATUS_STYLE:
    'The caption\'s weight and tracking come from the shared `RegistrationStatusBlock` of Story 12.5a (semibold, `tracking-wide`); the frame draws bold, wider tracking. No other decision aligns them with this frame. Owner answer 2026-12-24 (decisions/s-C6.md, "Match #2 only": keep this as built; the dashed low-confidence box is the one difference matched).',
  ASIDE_THREE:
    'The side card keeps the three short labelled buttons of Story 12.5 (Favorit, Kalender, Bagikan) instead of the frame\'s "Kontak" and "Ingatkan": owner decision 2026-12-24, Pre-Coding Approval Gate item 4 (decisions/s-C6.md: the difference is recorded in the parity ledger).',
  BAR_SM:
    'From 640 px the bar\'s call to action is 14 px (`text-xs sm:text-sm`), the same as the Register primary of the bar (`EventActionRegisterPrimary`; Story 12.6 AC 1: the options button has the same look); the popup frame draws 12 px at every width. The label box height follows from the size (Who-wins rule 5).',
  BAR_ICON:
    'The popup frame draws the button without the arrow that the phone-bar frame of the same file draws (arrow-right, 14 px). The live button keeps the arrow of the phone bar at every width; the two frames of the owner disagree. Owner answer 2026-12-24 (decisions/s-C6.md, "Match #2 only": keep this as built; the dashed low-confidence box is the one difference matched).',
  // Story 12.6 Part C (the contact sheet and the message preview). Owner answers: decisions/s-C6-partc.md (the Part C gate of 2026-12-24).
  C_FONTSTACK:
    'The live mono font is the project token `font-mono`, whose stack lists fallbacks after "JetBrains Mono" (tailwind.config.ts); the first family and the glyph box are the frame\'s. A format difference of the stack, not of the face (Who-wins rule 4).',
  C_MUTED:
    'Secondary text (the masked number, the trust line, the dark-theme subtitle) is the token `text-muted-foreground`; the frame draws it in ink and fades it with `opacity-80` or `opacity-85`. Owner decision 2026-12-24 (Part C gate item 4: token colours, not opacity; Part A gate item 5) and EXPERIENCE.md A-2 (no `opacity-*` on text); the measured colours are the tokens\' in each theme.',
  C_MINT:
    'The main contact icon tile is the token `pastel-mint` (hsl 153 69% 62.2%); the frame hard-codes #5CE1A6. One unit of one channel from the hsl rounding, invisible (Who-wins rule 2: tokens only, owner decision 2026-12-20).',
  C_SECOND:
    'The second action of a row is the text button "Tampilkan nomor" (the number is requested only by a press, kept only in the row, shown only in `RevealedNumberBlock`: Part C gate item 4, owner 2026-12-24; AD-55 rule 3). The frame draws a button that calls or copies at once, icon only on a phone ("Salin nomor" from 640 px), which would need the number without a press. A text button also keeps its accessible name equal to its visible text (WCAG 2.5.3) and is 44 px tall.',
  C_SECOND_DERIVED:
    'Follows from the second action being a text button (root cause: the C_SECOND entry; Who-wins rule 5): the first action takes the remaining width and the second starts where it ends.',
  C_PHONE_ONLY:
    'A phone-only row (no WhatsApp message) has no frame: its one full-width "Tampilkan nomor" is held to the 13 px, weight and line height of the main WhatsApp button of row 1. Its fill is the outline button of a non-main row (`bg-background`), not the yellow of the main row\'s action: only the first registration contact is the main row (Part C gate item 4). Size owner decision 2026-12-24 (slice review of C6: 13 px for a phone-only main row and the preview dialog\'s reveal button; 12 px stays for the second action beside a primary).',
  C_DESKTOP:
    'At 1280 px the frame `sheet-desktop-contacts` is the source\'s own contacts frame, which always opens its bottom-sheet layout (`setFrame("contacts")` calls `openSheet("contacts", "phone")`): a 512 px panel with a drag handle at the bottom of the window. The live sheet is the 480 px centred dialog from `lg` on the shared shell, no handle (Part A gate answer 1, owner 2026-12-24, and Part C gate item 1: "480 px dialog from `lg`"). The box differences follow from that layout (Who-wins rule 2 for the root, rule 5 for the rest).',
} as const;
