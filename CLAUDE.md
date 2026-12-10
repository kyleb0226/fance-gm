# Fance GM — context

> **Renamed Nov 28 2026: Pocket GM → Fance GM.** "Pocket GM" is another developer's iPhone series, so every
> name players see (titles, menus, share cards, iOS display name, links) now says Fance GM, and the repo is
> `kyleb0226/fance-gm` (Pages: https://kyleb0226.github.io/fance-gm/). **Deliberately unchanged** so saves survive:
> localStorage/IndexedDB keys (`pocketgm_*`, `pgmh:` …), the backup format name `pocketgm-saves`, the hockey save
> field `pocketgm`, the iOS bundle id `com.kyle.PocketGM` and the Xcode target/folder names, plus `[pocketgm]` log tags.
> The local folder is still `~/pocket-gm-hub`. The baseball notes keep their honest "inspired by Pocket GM" credit.

**One app, four games.** Soccer, baseball, hockey and football GM sims live together in this repo, with
a menu page in front of them. The same build ships as a website (Vercel) and as one iOS app.

| Folder | What | Started life as |
| --- | --- | --- |
| `soccer/` | Fance GM — Soccer | `kyleb0226/soccer-gm` (now `soccer-gm-OBS`) |
| `baseball/` | Fance GM — Baseball | `kyleb0226/baseball-gm` (now `baseball-gm-OBS`) |
| `hockey/` | Fance GM — Hockey | `kyleb0226/hockey-gm` (now `hockey-gm-OBS`) |
| `football/` | Fance GM — Football (college + pro) | built here, Nov 2026 — edit `football/src/`, see its CLAUDE.md |
| `site/` | menu page, `saves.js`, hub worker, icons | — |
| `ios/` | the one iOS app (WKWebView) | replaced three single-game wrappers |

Each game folder came in with `git subtree add`, so its full commit history is here. The old
repos and the old `~/soccer-gm`, `~/baseball-gm`, `~/hockey-gm` checkouts are **obsolete — never
edit them**. Each game folder still has its own `CLAUDE.md` describing its engine; read it before
touching that game.

## Update the games together

Kyle's rule (Oct 2026): **a feature change goes to every game that has that feature, in the same
change**, and a new idea is carried to the other games wherever it translates. The games share a
skeleton — single-file React, `G` state, save slots, a season loop, draft/FA/trades, awards,
history — so most systems have an analogue:

- Do it in every one in the same piece of work, adapted to each sport (a soccer transfer window
  is a hockey trade deadline; a baseball rotation is a hockey goalie tandem).
- If it genuinely doesn't fit a game, say so in the commit message rather than skipping silently.
- Prefer the same names, UI placement and wording across games, so they feel like one app.
- Football-only screens (contract talks, selection show, realignment) have no twin; a fix there stays there.
- Run every game's harness before committing: `node soccer/tools/simtest.js`,
  `node baseball/tools/simtest.js`, `node hockey/tools/simtest.js`, `node football/tools/simtest.js`.
  Soccer takes about 24 minutes and hockey about 9, longer than a foreground command allows: run them
  in the background (all four can run at once). Seasons use unseeded randomness in places, so before
  trusting a lone failure, rerun that one check (`node <game>/tools/simtest.js <check>`) several times.

## Football Manager layer (Dec 2026)

Kyle asked for the soccer game to play more like Football Manager; all 18 ideas went into soccer
(see `soccer/CLAUDE.md`). The pieces that translate went to the other three with the same names,
wording and placement: an **Inbox** tab next to Home/Hub (decisions hold the sim buttons, with a
"Stop for decisions" checkbox), **team talks** before your next game, and **monthly / weekly
awards** (hockey: monthly; baseball: its existing Player/Pitcher of the Month now report to the
inbox; football pro: Players of the Week). Not yet ported: staff as people (hockey and football
already have staff), scouting network, squad status (hockey has demands/promises), transfer talks,
club vision, training and roles. In every game the FM effects touch only the user's club and draw
no RNG, so AI calibration and seeded harness runs are unchanged.

## Player Finder (Dec 2026)

Kyle: player lists only showed the top players unless you knew a name — useless for a bad team.
Same feature, same wording in all four games ("Stats from", "Hide ratings", "Min apps/games"):

| Game | Where | Notes |
| --- | --- | --- |
| soccer | `PlayerFinder` — Market → Players, and Transfers → Buy (with fee + Buy/⇄ buttons) | position group, age, league (all / my division / my tier or lower / nation / any division), competition (League / Cup / Continental), season, sort by rating·G·A·KP·Tkl·Int·Sv·CS. Leaders tab got "One division / Whole country / 🌍 All leagues" + competition buttons. History rows now keep a compact per-competition split (`comp`, `compactCompStats`) so past seasons can be filtered by competition from Dec 2026 on. |
| baseball | `PlayersBrowser` (Market → Players) | season/career via `finderStats`, WAR column + sort (`finderWar`), league/division, min games. Leaders: league/division picker. New `PlayerMoves` card (salary per season — `sal`/`yrs` stamped on history rows — plus `G.tradeLog` trades). |
| hockey | `StatsTab` (League → Stats) + `FinderBar` | season/career via `finderLine` (career rows), conference/division/club/free agents, position, age, min GP, OVR column. `p.moves` (`logPlayerMove` in `doTrade`, three-way trades, `signPlayer`; compact tuples, last 6, dropped at retirement) + `cap` on a career row only when it changed → `PlayerMoves` card. Save size is tight here: the hockey harness caps a 12-season save at 3.6 MB, and a text-string version broke it. |
| football | `src/11g-ui-finder.js` — College and Pro → "Find players" | conference / pro division / free agents, position group, age, season/career from `p.hist`, sort by Impact (`lineValue`) or any stat. Already had `p.tx` transactions on the player page. |

**Estimated value (all four games, Dec 2026). Soccer, the original:**
`estValue(G, p)` → `{lo, mid, hi, scout, perf}`: `playerValue` run on the SCOUTED rating, blended
with a "plays like" rating from match ratings (`perfFits`: per-division mean OVR/rating + one
pooled slope, ~6.6 OVR per rating point). Form weighs up to half at 40+ apps. Constants
`EST_SCOUT_K` etc. were tuned on a 14k-player save: the true value falls inside ~80% of ranges,
and a typical range spans ~2.9×. Shown as an "Est. value" column + sort, "Bargains (value ÷ fee)" in the
Buy tab (fee green under the range, red over it), and a 📊 line on other clubs' player cards.
With "Hide ratings" on, the card's true "Value" is hidden too, so the estimate is all you see.

Ported the same way (scouted rating blended with a per-group "plays like" rating, form up to half
at a full season, display only, no RNG). Each game has a simtest `estValue` check that plays a
season and asserts ≥60% coverage and a usable width:

| Game | Value scale | Form measure (groups) | Measured | Where shown |
| --- | --- | --- | --- | --- |
| baseball | `playerValue` (trade value) | MLB WAR per 600 PA / 180 IP / 65 IP (H, SP, RP) | 86% inside, 2.1× | Players → Val column (+ "Est. value" sort), 📊 line on PlayerModal |
| hockey | `marketValue` ($M/yr) | point shares per 82 GP (F, D, G) | 90%, 1.3× | Stats → "Est $" column, 📊 line on PlayerModal |
| football | `playerVal` (trade value) | Impact per game, starts for OL (QB…DB; no K/P) | 89%, 1.7× | Pro → Find players "Est. value" column + sort, PlayerPage line (`src/05g-estvalue.js`) |

Your own players always show the exact figure. Baseball's Val column used to show the true value
of every player even with "Hide ratings" on; it now shows the range, and the compare card drops
OVR/POT/rating rows when hidden. Football's `playerVal` pays young players for room to grow, so
the range's ends are sorted (a lower rating can be worth more).

"Hide ratings" is a device preference in localStorage, never in a save: `pgsoccer_finder_hide`,
`pgbaseball_finder_hide`, `pgmh:finder_hide`, `pgfootball_finder_hide`. It hides OVR/POT and the
attribute panels of OTHER clubs' players (your own always show); each player card has a "show
ratings" tap. Nothing here draws RNG or changes the sim.

## Build

```bash
node build.js          # → dist/                (website; what Vercel runs)
node build.js --ios    # → ios/PocketGM/Web/    (bundled into the iOS app)
```

`build.js` copies `site/` plus each game folder, prunes dev files (`tools/`, `CLAUDE.md`, …), and
adds a ⌂ "all games" button bottom-left in every game (the one corner none of them use; z-index 30
keeps it under their modals). The `--ios` build also points menu links at `<game>/index.html`
(file:// won't resolve a folder), drops the hub service worker and the "add to home screen" panel.
Both outputs are generated and gitignored.

Local preview: `node build.js && python3 -m http.server 8150 --directory dist` — registered in
`~/.claude/launch.json` as `pocket-gm-hub` on port 8150.

## One look across the games (`theme/`)

Football's look is the house style. Soccer, baseball and hockey get it from `theme/pgm-theme.css`
+ `theme/pgm-theme.js`, which `build.js` inlines into their `index.html` at build time (football
already has it natively). The games' sources are untouched: the stylesheet restyles their existing
Tailwind classes (`[class~="bg-[#101a30]"]` etc.), and the script sets `data-game` and lifts the
club colour out of each game's header into `--team` (dark colours are brightened to a floor so the tint
shows; black ones keep the accent). If a game changes its header/nav markup or
its hex colours, update the selectors there. It only shows in a build (`dist/`), not when a game's
`index.html` is opened on its own.
Never let a theme rule put `filter`/`backdrop-filter`/`transform` on `body` (hockey's body has
`bg-[#0b1220]`): it turns every `position: fixed` modal into page-relative.

## iOS app

`ios/PocketGM.xcodeproj`, bundle id `com.kyle.PocketGM`, display name "Fance GM". One WKWebView
loads `Web/index.html` (the menu); everything is bundled, so it runs offline.

```bash
node build.js --ios
cd ios && DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild \
  -project PocketGM.xcodeproj -scheme PocketGM -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath build build
```

The web view stays inside the safe area (baseball has no `env(safe-area-inset-*)` padding of its
own). Swipe-back is on, so an edge swipe returns to the menu.

## Saves: one origin, keys must not collide

All four games share localStorage and IndexedDB (one domain on the web, one file:// origin in the
app). Their keys don't collide:

| Game | localStorage | IndexedDB (store `saves`) |
| --- | --- | --- |
| soccer | `pgsoccer_slots`, `pgsoccer_slot_*` | `pgsoccer_db` |
| baseball | `pocketgm_slots`, `pocketgm_slot_*`, `pocketgm_baseball_v2` | `pgbaseball_db` |
| hockey | `pgmh:meta0-2`, `pgmh:slot0-2` (`pgmh:build:*` is a Babel cache) | `pgmh` |
| football | `pgfootball_slots` | `pgfootball_db` (`pgfootball_slot_*`) |

The menu's career panel (`site/career.js`) keeps one key of its own, `pgmhub_career` — a cache of
seasons/titles per save, safe to delete. It never writes a game's keys.

**Before adding a fourth game, check its keys against this table**, and teach `site/saves.js` about
it. A collision reads as "my franchise disappeared".

## Moving saves (`site/saves.js`)

`PGMSaves.exportAll()` → one JSON backup of every game's slots; `PGMSaves.importBackup(b)` merges
it in and **never overwrites**: soccer/baseball slot ids are unique so entries are added; hockey has
three numbered slots, so an imported career moves to a free one (skipped and reported if full;
de-duplicated by its `at` timestamp).

- **Menu → "Your saves"**: Back up (download on web, share sheet in the app via the `pgmSaves`
  message handler) and Restore (file picker).
- **iOS auto-import**: any `.json` dropped in the app's Documents/Import (Files app → On My iPhone →
  Fance GM → Import) is merged when the menu loads, then moved to Documents/Imported.
- **The old single-game apps** (`~/PocketGM-{Soccer,Baseball,Hockey}-iOS`) were updated one last
  time to inject `saves.js`: they write `pocket-gm-<game>-saves.json` to their own Documents on
  every launch and show a "Move saves to Fance GM" button. Verified Oct 2026 in the simulator:
  a hockey career and a baseball franchise both came across and loaded.

Web saves on the Vercel domain need nothing — the URL and keys didn't change.

**Testing in a browser:** use `http://127.0.0.1:8150/`, not `localhost`. It is a separate origin with
its own storage, so test careers can't touch real saves. Loading an old save runs one-way `migrate`
repairs (real club names, baseball's team-id layout), so back saves up before a release that adds one.

## Service workers

Each game registers its own worker at `/<game>/sw.js`, scoped to its folder. `site/sw.js` is
scoped to `/` and passes through anything under `/soccer/`, `/baseball/`, `/hockey/` — keep that
list in sync with `GAMES` in `build.js`. soccer's worker used to hardcode `/soccer-gm/`; it is
relative now, like hockey's.

## Hockey's daily autopilot

`.github/workflows/daily.yml` (moved here from hockey-gm) builds one roadmap item a day in
`hockey/`, gated on `hockey/tools/simtest.js`. **Its schedule is paused** — it had failed every
morning before the move, and it only knows hockey while features should now land in all three.
Manual runs still work from the Actions tab.

## Deploy

**GitHub Pages** — `.github/workflows/pages.yml` builds and publishes on every push to `main`, to
https://kyleb0226.github.io/fance-gm/. That is the same origin the old game repos were served
from (`kyleb0226.github.io/soccer-gm/` etc., which broke when they were renamed -OBS), so every save
made on those pages appears here automatically — storage is per origin, not per path. Everything in
`site/` is path-relative so the build works at a domain root or under a subpath.

If the `deploy-pages` step fails with `No artifacts named "github-pages"` although the upload step
passed (seen once, Nov 27 2026), start a fresh run with `gh workflow run pages.yml --ref main`.

`vercel.json` is still here for a Vercel deploy, but no Vercel project existed as of Oct 2026.

## Draft lab (`lab/`)
Headless experiments comparing draft systems over whole careers. `lab/loader.js` loads a game's
engine the same way each `tools/simtest.js` does. `lab/sim.js <game> <arm> <seed> <seasons> <out>`
plays one all-AI league. `lab/run.js` fans out arms × seeds across child processes (skipping
finished files), and `lab/analyze.js` prints the comparison and writes `lab/results/summary.json`.
Arms: `classic` (the game's own order), `lottery` (baseball's optional lottery), `gold` (Gold Plan),
plus `-tank` variants where the bottom six at the 40% mark shut down their stars, and `gold-game`
(tank until eliminated, then play to win), plus `date`/`date-tank`/`date-game` for the Gold Plan
counted from the trade deadline (`goldFrom: "deadline"`; `date-game` tanks until the deadline).
`LAB_SRC=lab/snapshot` runs against a frozen copy of the games (so a session editing the live game
mid-run can't skew the comparison), and `LAB_OUT` picks the results folder. `run.js` takes an optional
comma list of arms. `lab/` is not copied by `build.js`. `lab/results/` is
gitignored data. Keep it locally (it's the record of every run).

The Gold Plan itself is in hockey, baseball and (Dec 2026) pro football, as an experiment. Soccer has
no draft, and relegation already gives bad clubs a reason to win. Football's version is in
`football/src/05k-goldplan.js` (wins after elimination, same two rules `goldPlan` / `goldFrom`);
`lab/` cannot run football yet, so its tank-vs-gold comparison is still hockey/baseball only.

## Players can say no (Dec 2026)

Kyle: players should sometimes refuse, above all a club in a weak league or low tier, or one that
only pays the asking wage. Every signing the USER makes passes `willJoin(G, p, teamId, payRatio,
own)` once his money is met; AI clubs never do, so league calibration is untouched. Same block,
names and wording in all four games (`// ===== WILL HE JOIN? =====`; football `src/05h-willjoin.js`):

- chance = 0.93 − min(0.75, 0.055 × (his OVR − club level − 3)) + 1.2 × (pay ÷ ask − 1)
  (+0.08 for your own player re-signing), clamped 2–98%. So a good fit still says no ~7% of the
  time, and +10% pay adds 12 points.
- **Club level** (OVR units): soccer = `clubStrength` − 2 per division below the top, +1 top
  flight, + league wealth, + trophies. Baseball = best-13 strength + record + market. Hockey =
  best-18 strength + points share + Cup. Football (pro only; recruiting has its own model) =
  `teamOvrCached` + win share.
- The dice are an FNV hash of player + season + club, not the RNG. Asking again the same season
  gives the same answer, only more money changes it, and seeded runs are unchanged.
- **UI:** an "Interest: High / Medium / Low / Not interested · reason" line, and a refusal toast
  that says whether more money could help.
  - Soccer: Transfers talks (terms stage), Free Agents (column + "Pay over his ask"), release
    clauses, renewals.
  - Baseball: ContractModal (sign and extend; the salary box is the lever).
  - Hockey: FA negotiation, plus a re-signing "Pay over his ask" row.
  - Football: contract talks (the offer score is the pay ratio).
- **Tests:** `node <game>/tools/simtest.js joinRefusals`. A strong club is refused now and then,
  the same good players turn a weak or low-tier club down far more, 35% over the ask wins most
  back, and the answer is fixed.

## Player agents (Dec 2026, all four games)

Every player has a named agent, each agent has many clients, and agents remember how the USER's
club treats them. Engine block `// ===== PLAYER AGENTS =====` is the same in all four games
(football: `src/05j-agents.js`, pro careers only); change all four together.

- **Who:** 36 invented names; `agentOf(p)` hashes the player id. Nothing is stored on players.
- **Styles** scale reactions only (a neutral relationship changes no price): Hard bargainer
  (takes lowballs harder, moves price more), Loyal (moves the signing chance more, fades slowest),
  Money first (cares less about history; money itself moves their client 25% more).
- **Saved:** only `G.agentRel = {club, season, v: {agent: -100…100}, done: {playerId: [worst, best]}}`.
  A manager who moves club starts neutral. Old saves have none, so they load neutral.
- **Events:** an offer under 92% of the ask −10 to −35; signing at 98%+ +10 to +25; release,
  buyout or termination −25 (×style). A player counts once each way per season, so re-signing him
  repeatedly can't farm goodwill. His own deals this season never change HIS price or chance.
- **Effect:** `joinChance` ± up to 25 points, asking money ± up to 10%, then fades each season.
- **User only:** no RNG draws, AI clubs unaffected, weekly challenge worlds unchanged.
- **UI:** "🤝 Agent: name · style · Relationship: word" on the player card and contract screens.
- **To make a lowball possible** (new with this feature): soccer's and hockey's "Your offer vs his
  ask" picker has −20% / −10%, and baseball's offer button stays pressable when the money is short.
- **Test:** `node <game>/tools/simtest.js agents`.

## Weekly challenge (Dec 2026, all four games)

Same club, same problem and one clear goal for everyone in a given week, seeded from the ISO week
(UTC), with no server. Menu card "🏆 Weekly Challenge", banner while playing, copyable result text.

- **Shared half:** `shared/weekly.js` (week, seed, `withSeed`, score, result code, card + banner).
  `build.js` inlines it into each game, so the card only appears in a build (`dist/`, iOS).
- **Game half:** a `WEEKLY CHALLENGE` section in each game (football: `src/05i-weekly.js`):
  `weeklyBrief`, `weeklyNewGame`, `weeklyHandicap`, `weeklyTarget`, `weeklyJudge`.
- **Setup is seeded, the season is not.** Replays are allowed; the share text shows the attempt number.
- **Saves:** its own key, never a slot: `pgweekly_slot` (soccer, baseball, football IndexedDB) and
  `pgmh:weekly` (hockey). This device's attempts and best score: `pgweekly_record_<sport>`.
  Saves backup/restore does not carry a challenge across devices.
- **Score:** 500 for meeting the goal + up to 500 for the finish.

| Game | Club | Problems | Goal, judged at |
| --- | --- | --- | --- |
| soccer | weaker half of a top-5 nation's top two tiers | −9 points, injuries, fire sale | league place, `finalizeSeason` |
| baseball | weaker half of MLB | suspensions, injuries, fire sale | record rank, `enterPlayoffs` |
| hockey | weaker half of the NHL | −10 points, injuries, fire sale | points rank, `endRegularSeason` |
| football | weaker half of the NFL (pro only) | quarterback crisis, injuries, fire sale | wins, end of week 17 |

- **Changing a problem list, a generator or a club list changes the current week's setup**, so people
  on different versions would compare different challenges. Ship such changes between weeks if it matters.
- **Test:** `node <game>/tools/simtest.js weekly` (same week twice = identical world; slots untouched).
