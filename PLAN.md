# Party games build plan

Two party games in one installable website: **Sheeple** and **Wolf in the Wool**. For Shakib and friends, not a public launch.

**How to use this file:** put it in the root of a new, empty project folder, unzip `mockup.zip` beside it, and open the folder in Claude Code. Start with: *"Read PLAN.md, then build milestone 1. Stop when its checks pass."* Do one milestone at a time.

Where the mockup left gaps, Shakib settled them on 31 December 2026. Section 11 lists those decisions.

---

## 1. What we're building

- One app, two separate games. A small home screen picks a game. Each game has its own start screen, rooms, colours and rules.
- Players join with a 4-letter code and a name. No accounts.
- Each game plays **online** (everything on screen) or **in person** (phones support a game played out loud).
- Works on phones and desktops, and can be installed as an app. Installing is optional.

**Not in this build:** accounts, public matchmaking, the end-of-night summary (archived), languages other than English.

## 2. Setup

| Part | Use |
|---|---|
| App | SvelteKit 3, Svelte 5, TypeScript |
| Hosting | Vercel, with `@sveltejs/adapter-vercel` |
| Database on your computer | A plain SQLite file, `local.db` |
| Database when deployed | Turso (hosted SQLite) |
| Live updates | Server-sent events (SSE) |
| Player actions | Ordinary POST requests |
| Installable app | A small service worker (`src/service-worker.ts`) and a manifest |
| Tests | Vitest for rules, Playwright for multi-player runs |

Package versions seen on 31 December 2026: `@sveltejs/kit` 3.7, `svelte` 5.64, `vite` 8.4, `adapter-vercel` 7.0, `@libsql/client` 0.18, `@vite-pwa/sveltekit` 2.0. Use the current ones.

**SvelteKit 3 differs from most examples online.** Check https://svelte.dev/docs/kit before copying older code. In particular:
- `svelte.config.js` is no longer read. Options, including the adapter, go in the `sveltekit()` plugin in `vite.config`.
- `$lib` is now `#lib`, declared under `imports` in `package.json`.
- `$env/...` is deprecated in favour of `$app/env/private` and `$app/env/public`.
- `$app/stores` is gone. Use `$app/state`.
- It needs Node 22.17 or later. Use Node 24.

### Database client

Use `@libsql/client` for both databases, so the same SQL runs in both places:

```ts
// src/lib/server/db.ts
const url = TURSO_DATABASE_URL || 'file:local.db';
const { createClient } = url.startsWith('file:')
  ? await import('@libsql/client')
  : await import('@libsql/client/web'); // no native files; does not support file: URLs
export const db = createClient({ url, authToken: TURSO_AUTH_TOKEN });
```

If Turso offers more than one database type when you create yours, pick one that `@libsql/client` supports (libSQL).

Environment variables: `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Leave both unset locally. Never expose them to the browser, and keep `.env` and `local.db` out of git.

## 3. How a room works

```
Phone --POST action--> any server copy --write--> Turso
Phone <---SSE view---- any server copy <--check about once a second-- Turso
```

Vercel can run several copies of the server and stop any of them at any time. **Never keep game state only in server memory.** Everything needed to continue a game is in the database.

### Tables

```sql
CREATE TABLE rooms (
  code TEXT PRIMARY KEY,
  game TEXT NOT NULL,              -- 'sheeple' | 'wolf'
  state TEXT NOT NULL,             -- JSON: phase, settings, order, scores, round data, secrets
  phase_id INTEGER NOT NULL,       -- goes up every time the phase changes
  rev INTEGER NOT NULL,            -- goes up on every write to state
  version INTEGER NOT NULL,        -- goes up on ANY change; streams watch this
  phase_ends_at INTEGER,           -- ms since epoch, or NULL when there is no timer
  last_action_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE players (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL,
  name TEXT NOT NULL,
  colour INTEGER NOT NULL,
  device_hash TEXT NOT NULL,       -- hash of the device's cookie; changes if the seat moves device
  joined_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  left_at INTEGER
);
CREATE INDEX players_by_room ON players(room_code);
CREATE TABLE submissions (          -- answers, clues, votes, guesses, "I'm ready"
  room_code TEXT NOT NULL,
  phase_id INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  item TEXT NOT NULL DEFAULT '',    -- e.g. which match a Sheeple vote is about
  value TEXT NOT NULL,              -- JSON
  PRIMARY KEY (room_code, phase_id, player_id, item)
);
CREATE TABLE messages (             -- Wolf discussion chat
  id INTEGER PRIMARY KEY, room_code TEXT NOT NULL, phase_id INTEGER NOT NULL,
  player_id TEXT NOT NULL, text TEXT NOT NULL
);
CREATE TABLE questions (id INTEGER PRIMARY KEY, text TEXT NOT NULL UNIQUE);
CREATE TABLE words (
  id INTEGER PRIMARY KEY, word TEXT NOT NULL UNIQUE, category TEXT NOT NULL,
  hint TEXT NOT NULL, -- no longer used
  wolf_words TEXT NOT NULL   -- the hints: JSON array, at least 9
);
```

Keep the schema and content in the repo, with `npm run db:setup` to create tables and load content. It must be safe to run twice.

### Two kinds of write

1. **Submissions** (many players at once). Insert or replace a row only if the room is still in the phase the player saw, and raise `version` in the same batch. Twenty players locking in together then never conflict.
2. **State changes** (host actions, moving to the next phase). Read the room, work out the new state, then:
   `UPDATE rooms SET state=?, phase_id=?, phase_ends_at=?, rev=rev+1, version=version+1 WHERE code=? AND rev=?`
   If no row changed, someone else got there first: read again and re-check whether the change is still needed. Retry up to 5 times.

When a phase ends, `advance` copies the submissions the next phases need (such as answers) into `state`, since submissions belong to a single phase.

Because of the `rev` check, two server copies noticing the same expired timer can only advance the game once. Scores live inside `state`, so they can't be added twice. Avoid interactive transactions: Turso limits them to 5 seconds and they block other writes.

### Rules engine

Put the rules in plain TypeScript with no database or Svelte code, so they are easy to test:

- `advance(room, submissions, players, now)` returns the next room state, or nothing if it isn't time.
- `applyHostAction(room, action, now)` returns the new state or a clear error.
- `viewFor(room, submissions, players, viewer)` returns exactly what one screen may see.

`viewer` is a player, or `tv`. **Every byte sent to a browser goes through `viewFor`.**

### Live stream: `GET /api/rooms/[code]/events`

- An ordinary `+server.ts` route returning a `ReadableStream` with `content-type: text/event-stream` and `cache-control: no-store`.
- On connect it sends the full current view. After that, it sends a full new view whenever something changes. Sending whole views (not differences) means a reconnect can never miss anything.
- **One database check per room per server copy, not per player.** Keep a module-level map of open rooms; all streams for a room share one checker, which stops when the last stream closes.
- Check every 1 second during play, and every 3 seconds in lobbies and in-person games. After handling a POST, tell the local checker to look immediately.
- The checker also notices expired timers and players who have dropped, and calls `advance`.
- Set `export const config = { maxDuration: 300 }` on this route. The free plan cuts connections at 300 seconds, so end the stream cleanly at 280 and send `retry: 1000`, letting `EventSource` reconnect. If `EventSource` gives up (for example after an error response), create a new one with increasing delays.
- Only show "You've lost connection" after 5 seconds without a stream, so routine reconnects are invisible.

### Actions: `POST /api/rooms/[code]/action`

The body holds the action and the `phase_id` the player was looking at. The server checks the player's cookie, their role and the phase, applies the action, and **returns that player's fresh view**, so their own tap feels instant. Late or repeated actions are ignored safely.

### Timers

Save the time the phase **ends**, never a countdown. Send the server's current time with each view so phones can correct their own clock. At zero, the phone submits whatever is typed or picked; the server waits 2 extra seconds for those before advancing.

### Staying inside the free plan

The Vercel allowance (360 GB-hours of memory, 4 hours of active CPU and 1 million requests a month) is **shared with Shakib's other Vercel projects**, and going over can pause all of them. An open stream keeps a server copy running, and at 2 GB that is about 180 hours a month for one copy.

- Close the stream when the page is hidden (`visibilitychange`), and reopen it when it returns. A hidden page still says it's here every 15 seconds, for up to 2 hours, so a covered window or another tab never costs anyone their seat or the host role.
- After 15 minutes with no action in a room, end its streams and show "Still playing? Tap to carry on". A TV counts too.
- When someone creates a room, delete rooms with no action for 24 hours, along with their players, submissions and messages.
- Deploy Vercel in `iad1` (Washington, D.C.), its default, and put Turso in the nearest US East location it offers. The two should be close together.

## 4. Rooms and players

- **Codes:** 4 random letters with no vowels, so they can't spell anything. Codes are unique across both games. An invite link (`/join/CODE`) opens the right game by itself.
- **Wrong game:** typing a Wolf code into Sheeple says "That code is for a Wolf in the Wool room" with a button that goes there with the code filled in, and the other way round.
- **Names:** 1 to 16 characters, unique in the room ignoring capitals. Colour is one of 40, and nobody in the room shares one. Leaving frees it; someone who comes back gets another if theirs has gone.
- **Remembering the device:** the first visit sets one random device ID in an `httpOnly`, `SameSite=Lax`, `Secure` cookie that lasts a year and renews on each visit. Store only its hash. (Allow a non-secure cookie on localhost.) Opening a room this device already has a seat in goes straight back to that seat, with no form. Remember the last name and colour on the device to fill in the join form.
- **Changing devices:** joining from a new device with a name already in the room takes over that seat, with its score, role and any submissions for the current phase.
  - Ask first: "Sam is already in this room. Is that you?" with **Yes, that's me** and **Pick another name**. This stops a second Sam from taking the seat by accident.
  - It works whether or not the old device is still connected. The old device's stream closes and it shows "You're playing on another device", with a button to take the seat back.
  - Tell everyone "Sam switched devices", so nobody can quietly look at someone else's card.
  - This also covers iPhones, where the installed app and the browser don't share cookies and count as two devices.
- **Leaving and coming back:** a player who leaves keeps their seat and score while the room exists. Returning on the same device, or with the same name, gives it back.
- **Host:** whoever created the room, and a normal player in every round, including as the wolf. Show their real name with a small "Host" label. The mockup's "You (host)" and "The host" in place of a name are placeholders.
- **Host can:** change settings, start, hand over hosting, skip a question or word, end the game, remove a player, close the room. The last four ask for confirmation.
- **Joining late:** they wait for the next round, then start level with whoever is in last place.
- **Removed players** lose their seat and score. They can join again with the code, as a late joiner.
- **Maximum:** 20 players. Sheeple needs at least 4, Wolf at least 3.

### Dropping out

**The game never pauses.** Timers keep running, and a missing player simply times out like anyone who ran out of time. Phones locking for a moment should go unnoticed.

- A connected stream updates `last_seen` every 15 seconds. A player counts as dropped after 40 seconds. Show "Reconnecting..." by their name.
- **When a timer runs out for them:** in Sheeple, their answer is blank. In Wolf, they miss their turn, only a vote they had already locked in counts, and a missed last guess counts as wrong. A dropped wolf is still the wolf and can still be voted out.
- **When there is no timer** (it's set to Off, or everyone is tapping "I'm ready"), don't wait for dropped players. Move on once everyone still connected has acted.
- **In online games, from the next round,** players who are still dropped sit out, so nobody waits for them again. They aren't given a turn or picked as a wolf. They keep their score, and rejoin at the start of the next round after they return.
- **If a wolf chooses to leave or is removed** mid-round, everyone gets a new word and nobody scores.
- **In-person games ignore drop-outs.** Phones lock constantly while people talk, so everyone stays in the round, can still be the wolf, and sees their card again on waking the phone. The host removes anyone who has really gone home.
- If the host leaves, or is dropped for 60 seconds (5 minutes in person), the connected player who joined first becomes host. The old host doesn't take it back automatically on returning.
- If too few players remain, end the game and return to the lobby with a short explanation.

### Moving between games

"More games" ("Change game" for the host) is in the menu, on Sheeple's winner screens and on Wolf's result screens.

- **Host:** "Bring everyone along?" turns this room into the other game. The code, players and host stay; scores reset and settings start at that game's defaults. It warns that a game in progress will end. This works with any number of players. If the other game needs more, say how many, and the lobby waits for them. They can also go alone, and hosting passes on.
- **Players:** "Leave this room?", then the other game's start screen.

## 5. Sheeple rules

**Settings (host, in the lobby or between questions):**

| Setting | Default | Range |
|---|---|---|
| Mode | Online | Online, In person |
| Most players | 20 | 4 to 20 |
| Wool to win | 8 | 5 to 15 |
| Time to answer | 45s | Off, 15, 20, 30, 45, 60, 90, 120s |
| Time to vote, for each match | 10s | Off, 5, 10, 15, 20, 30, 45, 60s |
| End the vote at 75% | On | On, Off |

Drag or tap matching is a personal preference stored on the device, not a room setting.

### Online round

1. **Answer.** Everyone sees the question. Answers are secret until everyone locks in or time runs out. You can change yours until then. Show who has locked in. "Baa!" nudges the slow ones. One player is named the shepherd each round, in turn, to read the question aloud; it has no other effect. When only some are missing, the host can go on without them.
2. **Match.** Everyone now sees all answers.
   - Answers that are identical, ignoring capitals and extra spaces, merge automatically with no vote.
   - Suggest a possible typo when both are at least 4 letters and exactly one edit apart. The host accepts it or keeps them separate.
   - The host can match any two by drag and drop, or tap and tap. Enter works from the keyboard. On long lists, phones need press-and-hold to drag so the page can still scroll.
   - Any match can be undone until voting closes.
3. **Vote.** Everyone **except the host** votes Same or Different on each proposed match, both typo and manual ones. A match passes with **more than half of the votes cast**; a tie, or no votes, fails. Show the tally live. Votes can change until voting ends: when 75% of the connected voters agree, either way, on every match, when time runs out, or when the host closes it, whichever comes first. The host can pause the vote, and it carries on with the time that was left. Undoing a match deletes its votes. Skip this step if there are no matches.
4. **Black Sheep.** If exactly one answer stands alone, its player becomes the Black Sheep, with a full-screen reveal. With none, or two or more, the current Black Sheep keeps it.
5. **Results.** If one group is the biggest and has at least 2 people, each of them wins 1 wool. If the biggest groups tie, nobody does. Show voted-down matches too.

Matches chain: if A matches B and B matches C, all three are one group. Only matches that passed count.

A blank answer belongs to no group, wins nothing and cannot make someone the Black Sheep.

### Winning

After each round, look at players with enough wool who are **not** the Black Sheep. If one of them is clearly ahead of the others, they win. If the top ones are level, it's a tiebreaker: everyone keeps answering, one question at a time, until one leads. The Black Sheep can keep collecting wool but can't win until someone else takes over.

If the host ends the game early, the clear leader who isn't the Black Sheep wins; otherwise it's a tie. (the mockup ignores the Black Sheep here).

### In person

Phones show the question. Everyone writes on paper and shows it together. The host taps **+1 wool** for each winner, marks the Black Sheep, and starts the next question. Other phones show the question and scores, read-only. Winning works as above. There is no answer timer.

## 6. Wolf in the Wool rules

**Settings (host, in the lobby or between words):**

| Setting | Default | Range |
|---|---|---|
| Mode | Online | Online, In person |
| Most players | 20 | 3 to 20 |
| Wolves | 1 | 1 up to `floor(players / 5)`, and always at least 1 |
| Wolves know each other | **On** | On, Off |
| Wolf help | Category | None, Category, Hint, Category + hint. A hint is a word the wolf can say as a clue. Every player can see which one is on |
| Clue rounds | 2 | 1 to 5 |
| Time per clue (online) | 30s | Off, 10, 15, 20, 30, 45, 60, 90, 120, 180s |
| Time between clue rounds (online) | 10s | Off, 5, 10, 15, 20, 30, 45, 60s; also runs before the talk. Off waits for the host |
| Time to talk (online) | 60s | Same list; Off skips the discussion |
| Time to vote (online) | 60s | Same list |
| Keep score (in person) | On | On, Off |
| Points to win | 8 | Off, 4, 6, 8, 10, 12, 15, 20. Hidden in person when Keep score is off |

- **At most 1 wolf for every 5 players** (changed by Shakib after playing, 2 January 2027). That gives 1 for up to 9 players, 2 for 10 to 14, 3 for 15 to 19 and 4 for 20. The host picks a number up to that, and the suggestion is the most allowed.
  - If the host's number is too high for the players present, the round gets fewer, and the settings say so. The host's number is kept for when there are enough players again.
  - If people leave before the votes are counted and there are too many wolves for who is left, everyone gets a new word with fewer wolves.
- **"Wolves know each other" isn't in the mockup.** Add it under Wolves and show it only with 2 or more. When on, each wolf's card names the others. When off, it says there's more than one wolf but not who.
- Show the longest a round could take, in minutes: `ceil((players × rounds × clue + talk + vote + 30) / 60)`. If the clue or vote timer is off, say there's no limit.

### Online round

1. **Word.** Everyone gets the same secret word and its category, except the wolves. The card starts face down; tap to look or hide. A wolf sees "You're the wolf" plus whatever the setting allows. Nobody is a wolf more than twice in a row, unless there is nobody else. With **Hint**, each wolf gets a different word they can say. Clues begin when everyone taps "I'm ready", or when the host starts them.
2. **Clues.** One player at a time, for the set number of rounds. Everyone sees clues as they come in. Running out of time shows as "Missed turn", which must not look like a clue. The starting player moves along one place each word. Anyone else in the round can "Baa!" at whoever is speaking, up to 15 times a turn: every phone and the TV plays it, and a sheep floats up. A wolf who types the exact word is told in private, so they can pick another clue. The next clue round, or the talk after the last one, starts by itself after "Time between clue rounds" (10 seconds unless changed, or off), or sooner if the host taps.
   - Compare letters only, ignoring capitals and punctuation. A **sheep's** clue may not contain the secret word.
   - Nobody may repeat a word from an earlier clue for this word, their own included. Ignore capitals, punctuation, a plural "s" and small words like "the". Say who said it.
   - **Never show the secret word warning to a wolf.** It would reveal the word. Accept a wolf's clue as typed.
3. **Talk.** A timed chat with all clues in view. The host can go to the vote early.
4. **Vote.** Everyone picks as many people as there are wolves, not themselves. Votes stay hidden until everyone is in. At zero, whatever is picked counts.
5. **Who's out.** The same number of people as there are wolves, by most votes. **Anyone level with the next person down stays in.** So with one wolf, a tie lets the wolf get away.
6. **Last guess (only with "Wolf redemption" on, the default).** Each caught wolf has 30 seconds and one guess, compared by letters only. Everyone else sees the clues and can chat. No wolf gets those messages until every guess is in, because they may hold the word. Skip this if no wolf was caught. Any guess that isn't exactly the word goes to a vote: everyone but the wolf who made it says whether it counts, with the word on show. It needs more than half of the votes cast, runs for 10 seconds a guess, and ends early once 75% agree. The host can pause or close it.
7. **Result.** Show the wolves, the word, all clues and votes, and the points. Everyone in the room can chat until the next word.

**Points:**
- Each sheep: 1 for every wolf caught. With Wolf redemption on, 1 more for every caught wolf who guesses wrong or runs out of time.
- Each wolf: 2 if they got away. If caught, 1 for guessing the word with Wolf redemption on, otherwise 0.

**Winning** (added by Shakib, 2 January 2027): the first to 8 points wins, which takes at least 4 rounds with one wolf. The check comes after each round, once everyone has their points. The most points wins, and people level at the top share it, because sheep nearly always score together and a playoff could go on for a long time. The host opens the winner screen from the result. With Points to win off, the game goes on until the host ends it. Ending early goes back to the lobby with no winner.

### In person

- Phones show only that player's word or wolf card. Clues and votes are spoken. There are no timers.
- **The host controls everything.** Other phones are read-only except for notes and the menu. The host starts each clue round, can hide the word on every phone at once, opens and ends the vote, reveals the wolves, then shows the word, then moves to the next word.
- **Voting:** go around the room, each person saying who they're voting for (as many people as there are wolves). The host taps a name per vote and can undo the last. **Everyone sees the count grow live.** Total votes stop at players × wolves, and nobody can get more than players - 1.
- **Reveal in two steps:** wolves first, word second, so a caught wolf can guess out loud. With scoring and Wolf redemption on, the host taps which caught wolves got it right. Points work as above. If no votes were entered, nobody scores.

### Notes

Private notes for each player, in both modes, from the word until the result. Keep them on the device only and never send them to the server. Clear them when a new word starts. A button on phones, a side panel on desktop.

## 7. What must stay secret

Friends will look in the browser's network tab. The server must never send:

| Secret | Until |
|---|---|
| The word, to a wolf | The result (online), or the host shows the word (in person) |
| Who the wolves are, to a sheep | The result, or the host's reveal. For caught wolves online, from the last guess |
| Who the other wolves are, to a wolf | Same, unless "Wolves know each other" is on |
| Anyone's Sheeple answer | Everyone locks in or time runs out |
| Anyone's Wolf vote (online) | Voting ends. Show only how many are in and who is missing |
| A wolf's hint, to anyone else | With the word, on the result screen |

- The host gets **no** extra information. They may be the wolf.
- The TV sees only what everyone may see.
- Error messages and logs must not leak these either.
- Escape all names, answers and chat (Svelte does this by default; never use `{@html}`). Limit lengths: names 16, answers and clues 40, guesses 40, chat 200.

## 8. Screens and look

`mockup/` holds the source of the main mockup screens. Each file contains the markup, exact colours and sizes, then a script with the sample logic. The full clickable version is at https://claude.ai/artifact/WewexMAomhcgPFjabLz96X (Shakib's account).

**Use the mockup for layout, wording and colours. Use this plan for behaviour.** Where they differ, this plan wins. Ignore dashed "Mockup" buttons, sample players and the `Mockup preview` strip.

| Mockup file | Covers |
|---|---|
| `Start` | Both start screens, create, join, waiting room |
| `Main` | Sheeple lobby and settings |
| `Answer`, `Wait` | Sheeple question, locked in, host is matching |
| `Round`, `DeskRound` | Matching, voting, Black Sheep, results (phone, desktop) |
| `Tie`, `Winner`, `DeskWinner` | Tiebreaker and winner |
| `Live` | Sheeple in person |
| `Wolf` | The whole Wolf game, both modes |
| `Nav` | Top bar, hamburger menu, How to play, More games |
| `HowTo` | Step-by-step guide with examples to try, opened from the lobby by anyone. It follows the room's settings |
| `Trouble` | Lost connection, late, new host, removed. Ignore the "dropped out" and pause screens; games don't pause |
| `TV` | TV view for both games |

**Routes:** `/` home, `/sheeple` and `/wolf` start screens, `/join/[code]`, `/room/[code]` (one page that shows the right screen for the current view), `/tv/[code]`.

**Home screen (new, not in the mockup):** two large cards, one per game, each with its logo, colours and one-line description. "Give the answer most people give." and "Find the player who doesn't know the word." Below them, "Have a code?" goes straight to the right game. If this device is still in a live room, show "Back to room CODE" at the top.

**Style:**
- Fonts: Fredoka for headings and numbers, Nunito for everything else. Host them in the app, not from Google.
- Sheeple: background `#EEF6E6`, text `#232A22`, green `#2F6B3A`, yellow `#FFC93C`, red `#A32A1F`.
- Wolf: background `#1B2140`, bar `#12172E`, cards `#2A3263`, yellow `#FFD86B`, coral `#FF9B7D`.
- Player colours: `#FFC93C` `#A8DDB5` `#B9D0FF` `#FFB9A3` `#E3C4F5` `#9FE3E3`, and 34 more in `src/lib/game/names.ts`.
- Build real responsive components, not separate phone and desktop copies. Above 8 players, phones use tighter columns with the main button pinned at the bottom.
- Touch targets at least 44px, visible keyboard focus, and no motion when the device asks for less.

**Extras:** sound and vibration, off until turned on in the menu, and saved on the device. Vibration probably won't work on iPhones, so never rely on it. Keep the screen awake during a game where the browser allows it.

## 9. Installable app

- Name "Party Games", with icons at 192 and 512, a maskable icon and an Apple touch icon.
- Cache only the app's own files. **Never cache `/api` or room pages' data.**
- Offline, show a friendly "You need a connection to play" page.
- When a new version is available, offer it on the home screen. Never reload during a game.
- On iPhone, show a one-time tip: Share, then "Add to Home Screen".
- Add `noindex`, since this is just for friends.

## 10. Build order

Each milestone ends with something you can play or check. Commit after each one.

**1. Foundations and rooms**
Project, database, home and start screens, creating and joining, lobby with live player list, menu, reconnecting, changing devices, dropping out, host handover and removal. Deploy to Vercel now, with Turso, rather than at the end.
- [ ] Six browsers join one room and see each other within about 2 seconds.
- [ ] Refreshing, or locking a phone for a minute, puts you back in your seat.
- [ ] A room left open for 6 minutes survives the 5-minute cut-off without showing an error.
- [ ] Joining from a second device with the same name asks "Is that you?", then moves the seat and score across. The first device says so.
- [ ] The host closes their tab, and someone else becomes host.
- [ ] It all works on the deployed address, on real phones.

**2. Sheeple online**
Rules engine first with tests, then screens. Use 20 test questions.
- [ ] Tests cover: auto-merge, typo suggestions, chained matches, vote ties, no votes, tied groups, one, none and several lone answers, the Black Sheep blocked from winning, tiebreakers, and a dropped player with the timer on and off.
- [ ] Two server copies handling the same expired timer advance the round once.
- [ ] A full game to 8 works with 4 and with 20 players.
- [ ] **Play it with friends before going on.**

**3. Wolf in the Wool online**
- [ ] Tests cover: suggested and maximum wolves, ties for the last place out, points with 1 and several wolves, right and wrong guesses, a dropped wolf timing out, and a wolf leaving.
- [ ] A test plays a full round as every role and checks each response against section 7.
- [ ] A wolf typing the secret word as a clue gets no warning.
- [ ] Full games work with 3 players, and with 20 players and 4 wolves.

**4. In-person modes** for both games.
- [ ] Phones locking and unlocking never pause or disturb the game.
- [ ] The host can run a full round of each game from one phone.

**5. Moving between games, TV view, sound**
- [ ] "Bring everyone along" moves the whole room both ways and keeps the code.
- [ ] The TV never shows a secret.

**6. Installable app and content**
- [ ] Installs on an iPhone, an Android phone and a computer.
- [ ] 1,000 questions of mixed types and 1,000 words are loaded, and none repeat within a room until all have been used.
- [ ] After a real game night, check the Vercel usage page and note how much it used.

### Content

Write original questions. Don't copy them from the published Herd Mentality game.
- **Questions** need several plausible answers with one or two favourites: "Name something you'd find in a beach bag."
- **Words** need a category, and at least 9 hints: different words a wolf could say (one each, and 9 is the most wolves a room can have). The category is a plain answer to "what kind of thing is it?", narrow enough to help: "Beauty and style" for Hair plaiting, never "Things to do in the Caribbean". A hint mustn't name the answer outright. Example: Umbrella, "Things you carry", with Handle, Fold, Soaked, Forgotten and so on.

### Going live

1. Create a Turso database and token. Use a **separate** database for Vercel preview deployments.
2. Import the project on Vercel. Add the two variables for Production and Preview.
3. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in your terminal and run `npm run db:setup` once for each database.
4. Deploy, then run milestone 1's checks on real phones.

## 11. Decisions made on 31 December 2026

All confirmed by Shakib, except where noted.

1. **Wolves:** the host picks the number, up to 1 for every 5 players.
2. **Devices:** the game remembers each player's device. Using the same name on a new device moves the seat and score there. *(The "Is that you?" check and the notice to the room were added while writing this plan.)*
3. **Dropping out:** online games never pause. A missing player times out. *(Sitting out from the next round until they return was added while writing this plan.)*
4. **Blank Sheeple answers** can't make you the Black Sheep.
5. **Ending Sheeple early:** the Black Sheep can't win that way either.
6. **Wolf clues** start when everyone is ready or the host says so, and a different player goes first each word.
7. **App name:** "Party Games". Sheeple is also the name of a party game on sale, and Wolf in the Wool is close to Big Bad Wool. That's fine among friends; check both before any public launch.

## Sources

- [Vercel WebSockets and shared state](https://vercel.com/docs/functions/websockets)
- [Vercel function limits](https://vercel.com/docs/functions/limitations)
- [Vercel usage and pricing](https://vercel.com/docs/functions/usage-and-pricing)
- [Turso on Vercel](https://docs.turso.tech/integrations/vercel) and [Turso TypeScript reference](https://docs.turso.tech/sdk/ts/reference)
- [Moving to SvelteKit 3](https://svelte.dev/docs/kit/migrating-to-sveltekit-3) and [the Vercel adapter](https://svelte.dev/docs/kit/adapter-vercel)
