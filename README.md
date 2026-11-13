# TinDeck

Commander discovery with a persistent Scryfall catalog and browser-local shortlist.

## Development

- `npm run dev` — Vite frontend.
- `npm run start` (or `npm start`) — alias for `npm run dev`.
- `npm run lint` — TypeScript check.
- `npx tsx --test src\utils\commanderLogic.test.ts src\utils\catalog.test.ts` — targeted tests.
- `npm run build` — production build.

## Resuming discovery

TinDeck restores IndexedDB before showing your discovery queue. It automatically downloads the first Scryfall page and prefetches when fewer than 12 eligible cached cards remain. **Download all commanders** continues sequentially in the background while the app is open; an interruption resumes from the last committed page. Pausing download-all still permits normal queue prefetch.

The 12 Scryfall result sorts and Auto/Ascending/Descending directions have separate persistent checkpoints and ordered queues. Default: **EDHREC Rank, Ascending**. Local discovery modes are explicit overrides over cached cards, not alternative API checkpoints. Switching sorts never clears decisions. Filters stay local; results are partial until that ordering finishes downloading.

Open **Settings** in the utility bar for result sorting, direction, local discovery modes, catalog downloads, and the mute/unmute toggle. These controls are kept off the main browsing view; save status and errors remain visible there. Close settings with Escape or the close button.

The light/dark appearance toggle is also inside **Settings** and is remembered on this browser. The app uses shared semantic color tokens: soft paper and warm slate in light mode, deep charcoal and desaturated slate in dark mode, with blue interface accents. MTG color identities and pass/favorite/super-like colors remain distinct.

**Check for new commanders** starts a fresh traversal for the selected order, preserving decisions, annotations and saved details. Scryfall rankings/page boundaries can change between visits; finish a fresh traversal to reconcile additions. Imported custom datasets stay separate from live discovery.

Likes, passes, undo, notes and tags are committed transactionally before being reported as saved. A failed page write does not advance its checkpoint. Errors provide retry guidance; a stale second tab is prevented from overwriting newer saved progress and must be reloaded.

## Data safety

Use **Stats & Data → Export Backup** regularly. Version 2 backups include progress, full normalized card details, filters, source, sorting and pagination sequences. Version 1 progress backups remain supported. Invalid imports do not replace saved data; checkpoints without their cached card sequence restart at page one.

Existing localStorage progress is migrated without deleting or overwriting its original safety copy. Seed names and printing IDs resolve to Scryfall oracle identities; unresolved records remain visible and are retried rather than discarded. Shortlist/history details remain available independently of live discovery or custom-source changes.

Server restarts do not erase browser data. Clearing site storage, private browsing, a different origin, or changing devices can make it unavailable. Persistent-storage requests are browser-controlled, not a backup guarantee. There is no multi-device sync. Metadata and image URLs are cached, not image binaries; offline images and loading the app shell while the hosting server is unavailable are not guaranteed.