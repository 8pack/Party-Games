# Party Games

Sheeple and Wolf in the Wool, as one website. [PLAN.md](PLAN.md) has the rules, the design and the build order.

**Done so far:** milestones 1 to 6: rooms, Sheeple and Wolf in the Wool, each online and in person, moving a room between games, a TV view (`/tv/CODE`) and sound. The site can also be installed as an app, with 1,000 questions and 1,000 words (6).

## Run it

Needs Node 24.

    npm install
    npm run dev

It keeps its data in `local.db`, which it creates by itself. Phones on the same Wi-Fi can use the "Network" address it prints. Open that address on your computer too before you copy the invite link or show the QR code, because a localhost link only works on the computer itself.

## Check it

    npm run check       types
    npm test            rules and database
    npm run test:e2e    several browsers in one room (uses Edge on Windows)
    npm run test:long   a room left open past the 5-minute cut-off

### Playing alone

With `npm run dev`, the host's lobby has an "Add test players" button, and the X beside each one removes them without asking. They join, answer, give clues, chat and vote by themselves, so one person can try a whole game. You still run the game as host. They aren't part of the live site.

## Put it online

See "Going live" in PLAN.md. The app creates any missing tables and loads new questions when it starts. `npm run db:setup` does the same by hand, in whichever database `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` point at.

## Where this differs from the plan

- Each open screen sends a small "still here" every 15 seconds, and that is what keeps a player connected. The plan had the live stream do it, but Vercel doesn't tell the server when a browser goes away, so a closed tab would have looked connected for minutes.
- Lobbies are checked every 2 seconds instead of 3, so people appear within about 2 seconds even when they are on different server copies.
- All routes share one Vercel function (`maxDuration` is set once, in `vite.config.ts`), so an action can wake the live streams straight away.

## Theme packs

The host picks one or more in the settings, and each round is as likely to come from any of them (`PACKS` in `src/lib/game/settings.ts`), and `src/lib/server/packs.ts` says what is in each. Every pack has at least 250 questions and 250 words. Family picks from the main 1,000 of each. Food and drink, and Films and stories, do too, and add some of their own. Caribbean and Adults only are all their own. What was written for a pack never comes up in the others, except in A bit of everything, which every new room starts on: that has everything from every pack, Adults only included.

Players can give a question or word a thumbs down once it has been revealed. `/thumbs-down` lists the most disliked, and anything taken out of the lists drops off it. That page isn't linked from anywhere, but anyone who has the address can open it. It only shows the questions and how many people disliked them.

## Awards and reactions

A room counts what happens in both games until it closes (`src/lib/game/awards.ts`), and the host can show the awards from the lobby or after a game. Reactions (`src/lib/game/reactions.ts`) are wiped when the game moves on, and each player can send 15 of each per screen.

## Sounds

The game sounds are made in the browser (`src/lib/client/sounds.ts`), apart from two recordings:

- The wolf's laugh, `src/lib/assets/wolf-laugh.mp3`, used with its owner's permission.
- The page turn: "Paper/Next Page" by [OxidVideos](https://pixabay.com/sound-effects/papernext-page-videogame-sfx-449926/), used under the Pixabay Content License.

The first 2.6 seconds of the laugh play when a wolf gets away, and all of it when the wolf wins. To change it, replace the file. Without one, the browser makes a laugh of its own.
