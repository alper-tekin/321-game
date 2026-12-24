# 3-2-1 Football

A football trivia duel for two players on separate devices, or for one player against the computer.
Eight games share one database of 1,600+ clubs and 120,000+ footballers.

**Live:** https://three21-futbol-j61h.onrender.com

## How to play

1. Create a room and share the 4-digit code (or the invite link) with a friend, or press
   **Bilgisayara karşı oyna** to play against the computer (easy, medium or hard).
2. The host picks a game and a target score. First to the target wins the match.
3. After a match the host can switch to another game without leaving the room.

| Game | Rules |
|---|---|
| **Klasik** (classic) | Both players secretly pick a club. After the 3-2-1 countdown, name a player who has played for **both clubs**. |
| **Ülke** (country) | One player picks a club, the other a country; roles alternate. Name a player who has played for that club **and is from that country** (the national team they represented if they have one, otherwise their nationality). |
| **XOX** (tic-tac-toe) | A 3×3 board with clubs and countries on its edges. On your turn, claim a cell by naming a player who fits both its row and its column. A wrong answer passes the turn. Three in a row wins; if the board fills up, fewer mistakes wins. |
| **Kariyer** (career) | A hidden player's clubs are revealed one by one, from obscure to famous, then their country. First to name the player scores. |
| **Zincir** (chain) | Take turns naming a player who shares a club with the previous one. The linking club is burned, and the clock gets shorter as the chain grows. Whoever gets stuck loses the round. |
| **Ortak takım** (common club) | Two players are shown. First to name a club both have played for scores. |
| **Takım bilmecesi** / **Futbolcu bilmecesi** | Wordle-style: both players race to find the same hidden club or footballer surname in six tries. You see your rival's colours, not their letters. |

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

## Running locally

Requires Node.js 20 or later.

```bash
npm install
npm start
```

The game runs at `http://localhost:3210`. Devices on the same Wi-Fi network can join using your computer's
local IP address (e.g. `http://192.168.0.13:3210`).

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

Club logos are also fetched at build time as small (144 px) thumbnail URLs from the clubs' English
Wikipedia page images; clubs without an image simply have no logo in the game.

To rebuild the data (intermediate results are cached in `scripts/.cache`; a run with an empty cache can take
long because Wikipedia limits the request rate):

```bash
npm run build-data
```

### Manual corrections

Wikidata is sometimes slow to record recent transfers, and occasionally wrong. Club memberships can be
corrected by hand in `data/overrides.json` under `add` and `remove` (keys are player Wikidata IDs, values are
lists of club Wikidata IDs; `_names` is only a reading aid), then applied with `npm run build-data`. Remove an override once Wikidata has
caught up.

## Project structure

| Path | Description |
|---|---|
| `server.js` | HTTP server, static files, `/api/clubs`, `/api/players` and the WebSocket endpoint |
| `game.js` | Rooms, turns, timers and scoring (the server is the source of truth) |
| `modes/` | The rules of each game; every mode implements the interface described in `modes/index.js` |
| `puzzles.js` | Generates questions: careers, player pairs, boards, chain starts and hidden words |
| `bot.js` | The computer opponent's knowledge, speed and error rate per difficulty level |
| `data.js` | Loads the dataset, finds common players and checks answers |
| `public/` | Mobile-first browser client: `app.js` (connection, lobby, classic screens), `play.js` (the other games), `modes.js` (names and rules), `search.js` (suggestions), `words.js` (word puzzle rules, shared with the server) |
| `scripts/build-data.mjs` | Data build script |
| `test/` | Room and mode rules, question generation, computer opponent and answer matching against the real dataset |

## Themes

Four selectable themes are available via the 🎨 button in the top-right corner: **Night Match**
(default), **Retro Poster**, **Light** and **Neon**. The choice is stored in the browser.

## Tests

```bash
npm test
```

## Deployment

The repository includes a `render.yaml` blueprint for [Render](https://render.com)'s free plan. Every push to
`main` is deployed automatically. Free instances sleep after 15 minutes of inactivity, so the first request
after a break can take about 50 seconds.
