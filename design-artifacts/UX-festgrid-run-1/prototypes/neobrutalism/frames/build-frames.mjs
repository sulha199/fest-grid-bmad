// Builds the per-frame copies of the two neobrutalism prototypes (../event-grid-2-col.html, ../event-detail-timeline.html).
// Run from this folder:  node build-frames.mjs
//
// A frame = the user-supplied markup, unchanged, plus
//   1. a header comment (frame name, viewport width, state, derived-from),
//   2. box-shadow colours in the prototype's own <style> routed through --frame-ink (light value identical to the source),
//   3. an inert dark-mode override block (active only under html.dark; DERIVED, not user-supplied, mapped from the
//      dark tokens in apps/web/src/app/globals.css),
//   4. a small preset script that puts the page into the frame's state (columns, drawer, category, menu, poster, dark).
// Check the result with `node compare-frames.mjs` (every frame must equal its source prototype in the same state).
// Every frame also honours ?theme=dark so any light frame can be viewed dark without a second file.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SOURCES = {
  grid: join(here, '..', 'event-grid-2-col.html'),
  detail: join(here, '..', 'event-detail-timeline.html'),
  sheet: join(here, '..', 'event-registration-sheet.html'),
};
const SOURCE_FILE = { grid: 'event-grid-2-col.html', detail: 'event-detail-timeline.html', sheet: 'event-registration-sheet.html' };

/** name, source, width (the viewport the frame is meant for), state preset, dark, what it shows */
const FRAMES = [
  { name: 'grid-mobile-2col', src: 'grid', width: 390, what: 'Grid, phone, two columns, filter drawer closed (default state).' },
  { name: 'grid-mobile-1col', src: 'grid', width: 390, preset: { cols: 1 }, what: 'Grid, phone, one column (column toggle on).' },
  { name: 'grid-tablet-2col', src: 'grid', width: 768, what: 'Grid, tablet; the sm: breakpoint styles apply, still two columns.' },
  { name: 'grid-desktop-3col', src: 'grid', width: 1280, what: 'Grid, desktop; lg:grid-cols-3.' },
  { name: 'grid-filter-drawer-open', src: 'grid', width: 390, preset: { drawer: true }, what: 'Grid, phone, expandable filter and search drawer open: search, time toggle (Hari ini / 7 hari / Semua), location button, category and type accordions collapsed ("Semua").' },
  { name: 'grid-filter-category-active', src: 'grid', width: 390, preset: { drawer: true, category: 'Musik', temporal: '7days' }, what: 'Grid, phone, drawer open, Musik category and the 7 hari time choice active (accordions collapsed: the preview shows Musik with its clear x): counter, reset button and active-filter badge shown.' },
  { name: 'grid-filter-category-expanded', src: 'grid', width: 390, preset: { drawer: true, category: 'Musik', accordion: 'category' }, what: 'Grid, phone, drawer open with the Kategori accordion expanded (all options, multiline, Musik chosen); the Tipe accordion is collapsed.' },
  { name: 'grid-filter-type-expanded', src: 'grid', width: 390, preset: { drawer: true, type: 'Konser', accordion: 'type' }, what: 'Grid, phone, drawer open with the Tipe accordion expanded (all options, multiline, Konser chosen); the Kategori accordion is collapsed.' },
  { name: 'grid-filter-location-popup', src: 'grid', width: 390, preset: { drawer: true, location: 'Purawisata', popup: true }, what: 'Grid, phone, drawer open with the location popup open (Purawisata chosen): yellow title bar, option list, Reset Lokasi and Tutup.' },
  { name: 'grid-empty-state', src: 'grid', width: 390, preset: { drawer: true, search: 'zzzz' }, what: 'Grid, phone, search with no result: empty state card.' },
  { name: 'grid-favorit-tab', src: 'grid', width: 390, preset: { navTab: 'Favorit' }, what: 'Grid, phone, bottom navigation Favorit tab (only saved events).' },
  { name: 'detail-mobile', src: 'detail', width: 390, what: 'Event detail, phone: floating header, timeline, bottom registration bar.' },
  { name: 'detail-tablet', src: 'detail', width: 768, what: 'Event detail, tablet (the EVENT // 2026 pill shows from sm:).' },
  { name: 'detail-desktop', src: 'detail', width: 1280, what: 'Event detail, desktop (content column max-w-3xl, centred).' },
  { name: 'detail-more-menu-open', src: 'detail', width: 390, preset: { menu: true }, what: 'Event detail, phone, the more-actions dropdown open.' },
  { name: 'detail-poster-expanded', src: 'detail', width: 390, preset: { poster: true }, what: 'Event detail, phone, first source post expanded (the source markup of this block is malformed, see ../README.md).' },
  { name: 'grid-mobile-2col-dark', src: 'grid', width: 390, dark: true, what: 'DERIVED dark twin of grid-mobile-2col.' },
  { name: 'grid-desktop-3col-dark', src: 'grid', width: 1280, dark: true, what: 'DERIVED dark twin of grid-desktop-3col.' },
  { name: 'detail-mobile-dark', src: 'detail', width: 390, dark: true, what: 'DERIVED dark twin of detail-mobile.' },
  { name: 'detail-desktop-dark', src: 'detail', width: 1280, dark: true, what: 'DERIVED dark twin of detail-desktop.' },
  // Registration sheet (owner prototype of 2026-12-23). Its light and dark themes are both the owner's (data-theme), so its dark twins are NOT derived.
  // `frame` is the name the source's own switcher (setFrame) knows.
  { name: 'sheet-phone-bar', src: 'sheet', width: 390, preset: { frame: 'bar' }, what: 'Event detail, phone: the dark-coral bar with the "Pilih pendaftaran (3)" button, no sheet open.' },
  { name: 'sheet-phone-options', src: 'sheet', width: 390, preset: { frame: 'sheet3' }, what: 'Bottom sheet "Pilih pendaftaran", three options: open, shortener caution, closed.' },
  { name: 'sheet-phone-states', src: 'sheet', width: 390, preset: { frame: 'sheetStates' }, what: 'Bottom sheet: a low-confidence option and the loading skeleton.' },
  { name: 'sheet-phone-four-options', src: 'sheet', width: 390, preset: { frame: 'sheet4' }, what: 'Bottom sheet with four options (the list scrolls inside the sheet).' },
  { name: 'sheet-phone-two-options', src: 'sheet', width: 390, preset: { frame: 'sheet2' }, what: 'Bottom sheet with two options.' },
  { name: 'sheet-tablet-options', src: 'sheet', width: 768, preset: { frame: 'sheet3' }, what: 'Tablet: the source has no tablet frame; this is its own responsive rule at 768 px (bar still shown, bottom sheet at max-w-lg). NOT designed by the owner: to be confirmed.' },
  { name: 'sheet-desktop-dialog', src: 'sheet', width: 1280, preset: { frame: 'desktopA' }, what: 'Desktop, option A: a centred dialog 480 px wide over the page with the side card.' },
  { name: 'sheet-desktop-drawer', src: 'sheet', width: 1280, preset: { frame: 'desktopB' }, what: 'Desktop, option B: a right-hand drawer 420 px wide over the page with the side card.' },
  { name: 'sheet-popup', src: 'sheet', width: 1280, preset: { frame: 'popup' }, what: 'The event popup (the detail opened over the list) with the same bar as its last row and the sheet on top; the sheet keeps the source\'s phone layout.' },
  { name: 'sheet-phone-contacts', src: 'sheet', width: 390, preset: { frame: 'contacts' }, what: 'Contact sheet, phone: WhatsApp and phone rows with masked numbers, Kontak 2 and 3, and the trust line.' },
  { name: 'sheet-desktop-contacts', src: 'sheet', width: 1280, preset: { frame: 'contacts' }, what: 'Contact sheet at desktop width ("Salin nomor" instead of "Telepon").' },
  { name: 'sheet-phone-message-preview', src: 'sheet', width: 390, preset: { frame: 'preview' }, what: 'The WhatsApp message preview dialog over the contact sheet, phone.' },
  { name: 'sheet-desktop-message-preview', src: 'sheet', width: 1280, preset: { frame: 'preview' }, what: 'The WhatsApp message preview dialog, desktop.' },
  { name: 'sheet-phone-bar-dark', src: 'sheet', width: 390, dark: true, preset: { frame: 'bar' }, what: 'Dark twin of sheet-phone-bar (the owner\'s own dark theme).' },
  { name: 'sheet-phone-options-dark', src: 'sheet', width: 390, dark: true, preset: { frame: 'sheet3' }, what: 'Dark twin of sheet-phone-options (the owner\'s own dark theme).' },
  { name: 'sheet-phone-states-dark', src: 'sheet', width: 390, dark: true, preset: { frame: 'sheetStates' }, what: 'Dark twin of sheet-phone-states (the owner\'s own dark theme).' },
  { name: 'sheet-desktop-dialog-dark', src: 'sheet', width: 1280, dark: true, preset: { frame: 'desktopA' }, what: 'Dark twin of sheet-desktop-dialog (the owner\'s own dark theme).' },
  { name: 'sheet-desktop-drawer-dark', src: 'sheet', width: 1280, dark: true, preset: { frame: 'desktopB' }, what: 'Dark twin of sheet-desktop-drawer (the owner\'s own dark theme).' },
  { name: 'sheet-phone-contacts-dark', src: 'sheet', width: 390, dark: true, preset: { frame: 'contacts' }, what: 'Dark twin of sheet-phone-contacts (the owner\'s own dark theme).' },
  { name: 'sheet-phone-message-preview-dark', src: 'sheet', width: 390, dark: true, preset: { frame: 'preview' }, what: 'Dark twin of sheet-phone-message-preview (the owner\'s own dark theme).' },
];

// Surfaces that keep their colour in dark mode and therefore keep ink text.
const SURFACES = ['#ffde59', '#ffd42a', '#ff8a5c', '#ff5a43', '#e04a3f', '#ff9ec7', '#cbb6ff', '#ffbe5c', '#5ce1a6'];
const onSurface = () => SURFACES.map((c) => `        .dark [class~="bg-[${c}]"]:not([class*="text-white"])`).join(',\n');

const DARK_CSS = `
    <style id="frame-base">
        /* frames freeze state: the transient toast is never shown */
        #toastBox { display: none !important; }
    </style>
    <style id="frame-dark">
        /* DERIVED dark mapping (not user-supplied). Values = dark tokens of apps/web/src/app/globals.css:
           page #121212, card #1c1c1c, text cream #f6f4e0, outline/shadow --ink #edebd4, muted #b8b8b8.
           Yellow, coral and pastel surfaces keep their colour and ink text. */
        :root { --frame-ink: #111111; }
        html.dark { color-scheme: dark; --frame-ink: #edebd4; }
        .dark body { background-color: #121212; color: #f6f4e0;
            background-image: radial-gradient(#edebd422 1px, transparent 1px); }
        .dark [class~="bg-white"] { background-color: #1c1c1c; }
        .dark [class~="bg-white/95"] { background-color: rgba(28, 28, 28, 0.95); }
        .dark [class~="bg-[#fdfcf0]"] { background-color: #121212; }
        .dark [class~="text-[#111111]"] { color: #f6f4e0; }
        .dark [class~="text-[#111111]/80"] { color: rgba(246, 244, 224, 0.8); }
        .dark [class*="text-neutral-"] { color: #b8b8b8; }
        .dark [class~="border-[#111111]"], .dark [class~="border-[#000000]"] { border-color: #edebd4; }
        .dark [class~="border-[#111111]/15"] { border-color: rgba(237, 235, 212, 0.15); }
        .dark [class~="border-neutral-200"] { border-color: #3d3d3d; }
        .dark [class~="bg-[#111111]/25"] { background-color: rgba(237, 235, 212, 0.25); }
        .dark [class~="ring-[#000000]"] { --tw-ring-color: #edebd4; }
        .dark [class~="bg-[#ffde59]/35"] { background-color: rgba(255, 222, 89, 0.22); }
        .dark nav > div { background-color: #1c1c1c; }
${onSurface()} { color: #111111; }
${SURFACES.map((c) => `        .dark [class~="bg-[${c}]"] [class~="text-[#111111]"]`).join(',\n')},
${SURFACES.map((c) => `        .dark [class~="bg-[${c}]"] [class*="text-neutral-"]`).join(',\n')},
        .dark [class~="bg-[#ffde59]"] [class~="text-[#111111]/80"] { color: #111111; }
        .dark [class~="bg-[#111111]"][class~="text-[#ffde59]"] { background-color: #121212; color: #ffde59; }
    </style>`;

const presetScript = (frame) => `
    <script id="frame-preset">
        /* Frame preset: puts the page into the state named in the header comment. */
        (function () {
            var preset = ${JSON.stringify(frame.preset || {})};
            window.addEventListener('load', function () {
                if (preset.cols === 1 && typeof toggleGridColumns === 'function') toggleGridColumns();
                if (preset.drawer && typeof toggleFilterDrawer === 'function') toggleFilterDrawer();
                if (preset.category && typeof setCategory === 'function') setCategory(preset.category);
                if (preset.type && typeof setType === 'function') setType(preset.type);
                if (preset.temporal && typeof setTemporal === 'function') {
                    var seg = document.querySelector('.temporal-btn[data-temporal="' + preset.temporal + '"]');
                    if (seg) setTemporal(preset.temporal, seg);
                }
                if (preset.accordion && typeof toggleAccordion === 'function') toggleAccordion(preset.accordion);
                if (preset.location && typeof selectLocation === 'function') selectLocation(preset.location);
                if (preset.popup && typeof openLocationModal === 'function') openLocationModal();
                if (preset.search && typeof filterEvents === 'function') {
                    document.getElementById('searchInput').value = preset.search;
                    filterEvents();
                }
                if (preset.navTab) {
                    var tab = Array.prototype.find.call(document.querySelectorAll('.nav-tab'), function (b) {
                        return b.getAttribute('title') === preset.navTab;
                    });
                    if (tab) setNavTab(tab, preset.navTab);
                }
                if (preset.menu && typeof toggleDropdown === 'function') toggleDropdown();
                if (preset.poster && typeof toggleIgEmbed === 'function') {
                    var btn = document.querySelector('button[onclick*="toggleIgEmbed(\\'ig-embed-1\\'"]');
                    if (btn) toggleIgEmbed('ig-embed-1', btn);
                }
                var toast = document.getElementById('toastBox');
                if (toast) toast.classList.add('hidden');
            });
        })();
    </script>`;

const darkBoot = (frame) => `
    <script>
        /* Frame dark switch: this file is ${frame.dark ? 'dark by default' : 'light by default'}; ?theme=dark / ?theme=light overrides. */
        (function () {
            var q = new URLSearchParams(location.search).get('theme');
            var dark = q ? q === 'dark' : ${frame.dark ? 'true' : 'false'};
            if (dark) document.documentElement.classList.add('dark');
        })();
    </script>`;

// The registration sheet source carries its own light and dark themes (data-theme), so a sheet frame gets no derived dark block:
// only the source's utility switcher bar (a prototype-tool control, not part of the design) is hidden, as the toast is in the other frames.
const SHEET_BASE_CSS = `
    <style id="frame-base">
        /* frames freeze state: the source's frame-switcher bar is a prototype-tool control and is never part of a frame */
        body > div.sticky.top-0 { display: none !important; }
    </style>`;

const sheetDarkBoot = (frame) => `
    <script>
        /* Frame dark switch: this file is ${frame.dark ? 'dark by default' : 'light by default'}; ?theme=dark / ?theme=light overrides. Both themes are the owner's (data-theme in the source). */
        (function () {
            var q = new URLSearchParams(location.search).get('theme');
            var dark = q ? q === 'dark' : ${frame.dark ? 'true' : 'false'};
            document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
        })();
    </script>`;

const sheetPresetScript = (frame) => `
    <script id="frame-preset">
        /* Frame preset: puts the page into the state named in the header comment (the source's own setFrame). */
        (function () {
            var preset = ${JSON.stringify(frame.preset || {})};
            window.addEventListener('load', function () {
                if (typeof setFrame === 'function') setFrame(preset.frame);
            });
        })();
    </script>`;

const header = (frame) => `<!-- FRAME: ${frame.name}
     Viewport: ${frame.width} px wide (open in a window or device frame of this width; the file itself does not force it).
     Shows: ${frame.what}
     Derived from: neobrutalism/${SOURCE_FILE[frame.src]} (markup, classes, colours and behaviour unchanged).
     ${frame.src === 'sheet' ? 'Added by the frame build (frames/build-frames.mjs): this comment, a theme switch (data-theme, ?theme=dark; both themes are the owner\'s own), a preset script that calls the source\'s own setFrame, and a hidden frame-switcher bar.' : 'Added by the frame build (frames/build-frames.mjs): this comment, box-shadow colours via --frame-ink (light value identical), an inert dark override block (html.dark / ?theme=dark; DERIVED, not user-supplied), a preset script, a hidden toast.'}
     Documentation only: no parity manifest yet. Checked against the source prototype (pixels and geometry) by frames/compare-frames.mjs. Rules outrank it where they conflict (text floor, 44 px targets, contrast): see ../README.md. -->
`;

for (const frame of FRAMES) {
  let html = readFileSync(SOURCES[frame.src], 'utf8');
  // 2. shadows through --frame-ink, inside the prototype's own <style> only
  html = html.replace(/<style>([\s\S]*?)<\/style>/, (_m, css) =>
    `<style>${css.replace(/(box-shadow:[^;]*?)#(?:111111|000000)/gi, '$1var(--frame-ink)')}</style>`,
  );
  // 1. header comment (before <html>) and a frame-tagged title
  html = html.replace(/<html lang="id"[^>]*>/, (tag) => `${header(frame)}${tag}`);
  html = html.replace(/<title>([^<]*)<\/title>/, `<title>$1 [frame: ${frame.name}]</title>`);
  // 3. dark block + early switch in <head>
  html = html.replace('</head>', `${frame.src === 'sheet' ? SHEET_BASE_CSS + sheetDarkBoot(frame) : DARK_CSS + darkBoot(frame)}\n</head>`);
  // 4. preset
  html = html.replace(/<\/body>/, `${frame.src === 'sheet' ? sheetPresetScript(frame) : presetScript(frame)}\n</body>`);
  writeFileSync(join(here, `${frame.name}.html`), html);
  console.log(frame.name, `${(html.length / 1024).toFixed(1)} KB`);
}
