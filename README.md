# 3-2-1 Football

A football trivia duel for two players on separate devices, or for one player against the computer.
Nine games share one database of 1,600+ clubs and 120,000+ footballers. Playing needs no account; an optional
account keeps your match history, badges and Elo rating.

**Live:** https://three21-futbol-j61h.onrender.com

## How to play

1. Create a room and share the 4-digit code (or the invite link) with a friend, or press
   **Bilgisayar** and then **Maçı başlat** to play against the computer (easy, medium or hard).
2. The host picks a game and a target score. First to the target wins the match.
3. After a match the host can switch to another game without leaving the room.

| Game | Rules |
|---|---|
| **Klasik** (classic) | Both players secretly pick a club. After the 3-2-1 countdown, name a player who has played for **both clubs**. |
| **Ülke** (country) | One player picks a club, the other a country; roles alternate. Name a player who has played for that club **and is from that country** (the national team they represented if they have one, otherwise their nationality). |
| **XOX** (tic-tac-toe) | A 3×3 board with clubs and countries on its edges. On your turn, claim a cell by naming a player who fits both its row and its column. A wrong answer passes the turn. Three in a row wins; if the board fills up, fewer mistakes wins. |
| **Kariyer** (career) | A hidden player's clubs are revealed one by one, from obscure to famous, then their country. First to name the player scores. |
| **Zincir** (chain) | Take turns naming a player who shares a club with the previous one. The linking club is burned; if that leaves the new player without a usable club (one-club players such as Totti), their clubs reopen. The clock gets shorter as the chain grows. Whoever gets stuck loses the round. |
| **Ortak takım** (common club) | Two players are shown. First to name a club both have played for scores. |
| **Takım bilmecesi** / **Futbolcu bilmecesi** | Wordle-style: both players race to find the same hidden club or footballer surname in six tries. You see your rival's colours, not their letters. |
| **İlk 11** (starting XI) | The starting line-up of a real match (a final, a World Cup or a Euro game) with only the shirt numbers showing. Tap a shirt and work out that player's surname letter by letter (up to six tries each); green letters are in place, yellow ones are elsewhere in the name. You have three minutes and only see how many your rival has found. Whoever finds more takes the round; at the end every name is revealed with who found it. |

Small typos and surname-only answers are accepted (`snejder` → Wesley Sneijder), and so are everyday club
names (`roma`, `fener`, `man city`). A name that isn't in the database never costs a turn; a real but wrong
answer locks you out for a moment in Kariyer and Ortak takım, and passes the turn in XOX.

In Klasik and Ülke:

- Each club and country can be picked only once per match, by either player.
- If a player doesn't pick within 20 seconds, a random popular club (or country) is chosen for them. If both
  pick the same club, or no player matches the picks, the round is void. If nobody answers within 15 seconds,
  the round is passed.
- If a correct answer is rejected because the data is missing a transfer, the opponent can press
  **Doğru say** ("count it") to award the point anyway.

### The computer opponent

It is a simple simulation that runs on the server, with no AI service involved. Whether it "knows" an answer
depends on how famous the footballer is, and the difficulty level sets its knowledge, speed and error rate.
It plays through the same moves as a human and has no access to your secret picks before they are revealed.

## Accounts and Elo

Accounts are optional and only available when a database is configured (see Deployment); without one the
site works exactly as before.

- **Sign-up:** username (3-16 letters, digits, `.` or `_`; case and Turkish letters don't make a new name) and a
  password of at least 8 characters. Passwords are stored as salted scrypt hashes (N=2^14, r=8, p=5); the session
  token lives in an HttpOnly, SameSite=Lax cookie and only its SHA-256 is stored.
- **Login limits:** 5 wrong passwords per account and address, 20 per account and 50 per address in 15 minutes;
  at most 5 sign-ups per address per hour.
- **Deleting an account** asks for the password and removes the account, sessions, ratings and badges. Opponents
  keep the match in their history, shown as "Silinmiş hesap".
- **Profile** (`#oyuncu/<name>`): overall and per-game Elo, wins per game, the last 20 matches and badges.
  **Leaderboard** (`#siralama/<game>`): overall and per game.

Elo is computed on the server:

- Everyone starts at 1000 overall and in each game; K=32, and the winner gains what the loser drops.
- Ratings change only when both players are signed in to different accounts. Games against the computer or a
  guest are stored in the history but do not change ratings.
- Leaving a running match loses it; the opponent wins by forfeit. A player who disconnects has 60 seconds to come
  back, otherwise they lose. If both players are gone the match ends without a result.
- Repeated matches between the same two accounts count less: each further rated match between them within 24
  hours halves the rating change.

## Running locally

Requires Node.js 20 or later.

```bash
npm install
npm start
```

The game runs at `http://localhost:3210`. Devices on the same Wi-Fi network can join using your computer's
local IP address (e.g. `http://192.168.0.13:3210`).

To try accounts locally without a database server, use the bundled in-process Postgres (a dev dependency):

```bash
DATABASE_URL=pglite:memory npm start     # forgotten on restart
DATABASE_URL=pglite:./.data npm start    # kept in the .data folder (git-ignored)
```

## Data

Club and player data is built from three open sources and saved to `data/football.json`:

1. **[Wikidata](https://www.wikidata.org)** (CC0): clubs, players, club history, names and
   aliases in Turkish and English, and player countries. A player's country is the
   national team they represented (P1532) when available — so Kaká counts as Brazilian
   despite his Italian passport — and otherwise their legal nationality (P27), so
   players who never played international football still count.
   Historical states are mapped to their modern successors (e.g. Kingdom of the
   Netherlands → Netherlands); meaningful football nations like the USSR,
   Czechoslovakia and the Ottoman Empire are kept as-is.
   Footballers who spent their whole career at one club (Totti, Maldini) are included if
   they are well known, because country mode needs them.
2. **[Transfermarkt transfer history](https://github.com/dcaribou/transfermarkt-datasets)** (CC0):
   historical transfers that Wikidata is missing (dataset up to July 6, 2026). Clubs and
   players are matched through the Transfermarkt IDs stored in Wikidata (P7223, P2446), so
   namesakes such as the two Aaron Ramseys, or Sporting CP and Sporting Gijón, stay apart.
3. **Wikipedia current squads** (CC BY-SA): squad templates from English Wikipedia club pages,
   which pick up new transfers quickly.

The game shows clubs as drawn shirts, not logos. `data/kits.json` holds the colours and pattern of about
1,500 clubs by Wikidata ID (`[colour, colour, pattern]`); clubs without an entry get a grey shirt.

To rebuild the data (intermediate results are cached in `scripts/.cache`; a run with an empty cache can take
long because Wikipedia limits the request rate):

```bash
npm run build-data
```

### Starting line-ups

`data/lineups.json` holds the starting elevens for İlk 11: Champions League and UEFA Cup / Europa League
finals, the 2000 Super Cup, and World Cup (1998-2022) and Euro (2000-2024) matches, read from the line-up tables
on English Wikipedia (CC BY-SA) by `npm run build-lineups`. Players are matched to `football.json` by Wikidata
ID; a line-up is kept only if all eleven match and enough of them are well known (six, fewer for finals and
semi-finals, none for Turkish teams). Older classics (World Cup finals from 1966, Euro finals 1988-1996, European
Cup finals 1960-1992) and 2026 are listed by hand in `scripts/classics.mjs` and merged in. `modes/teams.js` asks
only big matches since 2010: Champions League and Europa League finals, the World Cup from the round of 16, the
Euro from the quarter-finals, and Türkiye's knockout games. Finals come up most; the rest of the file is not asked.
Kits show each team's usual colours, not necessarily the shirt worn that day.

### Manual corrections

Wikidata is sometimes slow to record recent transfers, and occasionally wrong. Club memberships can be
corrected by hand in `data/overrides.json` under `add` and `remove` (keys are player Wikidata IDs, values are
lists of club Wikidata IDs; `_names` is only a reading aid), then applied with `npm run build-data`. Remove an override once Wikidata has
caught up.

## Project structure

| Path | Description |
|---|---|
| `connect.js` | Opens the account service and keeps retrying while the database is unreachable |
| `server.js` | Entry point: loads the data, opens the database if `DATABASE_URL` is set, starts the server |
| `site.js` | HTTP server, static files, security headers, data endpoints and the WebSocket endpoint |
| `api.js` | Account endpoints: `/api/me`, `/api/register`, `/api/login`, `/api/logout`, `/api/account`, `/api/profile/:name`, `/api/leaderboard` |
| `accounts.js` | Accounts, sessions, profiles, leaderboard and match records (Elo, stats, badges) |
| `db.js` | Postgres connection (`pg`, or PGlite for development and tests) and schema migrations |
| `elo.js`, `badges.js`, `limits.js` | Rating maths, badge rules, login attempt limits |
| `game.js` | Rooms, turns, timers and scoring (the server is the source of truth) |
| `modes/` | The rules of each game; every mode implements the interface described in `modes/index.js` |
| `puzzles.js` | Generates questions: careers, player pairs, boards, chain starts and hidden words |
| `bot.js` | The computer opponent's knowledge, speed and error rate per difficulty level |
| `data.js` | Loads the dataset, finds common players and checks answers |
| `public/` | Browser client without a build step: `app.js` (connection, routing, clocks), `start.js` (home and room), `stage.js` (the self-playing sample), `match.js` (score, picks, answers, results), `play.js` and `lineup.js` (the boards), `letters.js` (letter grid and keyboard), `account.js` (sign-in, profile, leaderboard), `shell.js` (game list and toolbar), `art.js` and `badges.js` (drawn shirts, flags, icons), `modes.js` (names and rules), `search.js` (suggestions), `words.js` (word puzzle rules, shared with the server), `site.css` (all styles) |
| `scripts/build-data.mjs`, `scripts/build-lineups.mjs`, `scripts/classics.mjs` | Data build scripts and hand-entered classic line-ups |
| `android/`, `scripts/build-icons.mjs` | Android app, store texts and the icon generator (see Phone app) |
| `test/` | Room and mode rules, forfeits, question generation, computer opponent, answer matching against the real dataset, line-up data, accounts and Elo against an in-process Postgres, and the HTTP / WebSocket server end to end |

## Phone app

The game runs on phones in two ways, both from the same files in `public/`:

- **Installed from the browser** (Android and iPhone): `manifest.webmanifest`, the icons and `sw.js`, which keeps a
  copy of the screens for offline starts. Only the installed version registers the service worker.
- **Android app** (`android/`): one activity with a web view. It opens the site's own address but reads the screens
  from the package, so it starts at once even while the server sleeps; game data and the live connection always
  come from the server.

`public/phone.js` holds what differs on a phone: the back button asks before leaving a room, the invite link goes
to the system share sheet, and the room key survives the system closing the app.

```bash
cd android
./gradlew assembleDebug                                   # test build against the live site
./gradlew assembleDebug -Psite=http://localhost:3210      # against a local server (adb reverse tcp:3210 tcp:3210)
./gradlew bundleRelease                                   # store package, signed if keystore.properties exists
```

`keystore.properties` (git-ignored) holds `storeFile`, `storePassword`, `keyAlias` and `keyPassword`. If OneDrive
locks the build folder, move it with `-PcikisKlasoru=C:/some/folder`.

**When the messages between page and server change**, installed apps still carry the old screens. Raise `minApp` in
`public/app.json` and `EKRAN_SURUMU` in `android/app/build.gradle.kts` together: older apps then load the screens
from the site instead of the package.

Invite links open in the app by themselves only after `/.well-known/assetlinks.json` is served with the signing
fingerprint shown in Play Console. Until then they open in the browser.

The icon is drawn once in `scripts/build-icons.mjs`, which writes every size. Store texts are in `android/store/`.

## Themes

The **Tema** button switches between grey (default) and light. The choice is stored in the browser.

## Tests

```bash
npm test
```

## Deployment

The repository includes a `render.yaml` blueprint for [Render](https://render.com)'s free plan. Every push to
`main` is deployed automatically. Free instances sleep after 15 minutes of inactivity, so the first request
after a break can take about 50 seconds.

Render's free instances have no persistent disk, so accounts need an external database. A free
[Neon](https://neon.tech) Postgres project is enough: create one, copy its connection string and set it as the
`DATABASE_URL` environment variable in the Render dashboard (Environment). Never commit it; the repository is
public. The tables are created on the first start. Without `DATABASE_URL` the site runs without accounts.
If the database is unreachable when the server starts, the site runs without accounts and keeps retrying in the
background (`connect.js`); accounts open by themselves once it answers.
