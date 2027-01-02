# Working on Party Games

## Run only the tests a change needs

Pick the smallest set below that covers what changed. Don't run everything "to be safe", and don't rerun something that already passed on the same code.

| What changed | Run |
| --- | --- |
| Only documents (`*.md`) | Nothing |
| Only words, questions or wording on screen | `npm test`. Also any browser test that looks for the old wording (search `tests/`) |
| Any code | `npm run check` (types, a few seconds) |
| Rules in `src/lib/game` | `npx vitest run src/lib/game` |
| Database or rooms in `src/lib/server` | `npx vitest run src/lib/server` and the `rooms` browser tests |
| A Sheeple screen | `sheeple` browser tests |
| A Wolf in the Wool screen | `wolf` browser tests |
| The lobby, joining, names, colours, host controls | `rooms` browser tests |
| The TV, sound, changing game | `moving` browser tests |
| Packs, reactions, thumbs down, awards, QR codes | `extras` browser tests |
| Installing, offline, the service worker | `install` browser tests |
| How phones stay connected: `src/lib/server/hub.ts`, `src/lib/client/room.svelte.ts`, the `events` route | `rooms`, and the long test |

Within a file, run just the tests that matter by name:

    npx vite build
    npx playwright test wolf -g "in person" --trace off

- **The long test** (`npm run test:long`) takes over 6 minutes, because it waits for a live connection to restart. Run it only for the connection files in the last row.
- **Before pushing `main`**, which puts the site live, run `npm run check`, `npm test` and `npm run test:e2e` once on the final code (about 5 minutes). Skip any that already passed on that exact code. The long test isn't part of this.
- **When a test fails**, fix it and rerun that test alone, not the whole set.
- **New tests**: add one when a change could break without anyone noticing. Prefer a fast rules test to a browser test.
- Say which tests ran and which were skipped when reporting a change.

Browser tests use the built site, so build first, and don't build again while they run.
