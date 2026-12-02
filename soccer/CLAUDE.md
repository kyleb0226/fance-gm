# Fance GM — Soccer

Single-file React football-manager game (sibling of `~/baseball-gm`). You manage a club in an
8-nation × 4-division world of real clubs at real league sizes (611 clubs in 2026–27), pick the XI and tactics, sim the league, the national
cup, a continental Champions Cup and international breaks, work the transfer market, develop
youth, and build a dynasty across seasons.

## Run it
- One static file: `index.html`. Serve the folder — `python3 -m http.server 8126 --directory ~/soccer-gm`
  → http://localhost:8126 — or open it directly.
- Registered in `~/.claude/launch.json` as **soccer-gm** (port 8126) for the preview tooling.
- No build step. React 18 + Babel-standalone + Tailwind, all vendored under `vendor/`.

## Architecture
- The app lives in a `<script type="text/babel-src" id="app-src">` block; an inline script at the
  bottom does `Babel.transform(src, {presets:[["react",{runtime:"classic"}]]})` then `eval`s it.
  The **classic** runtime is required — the default preset emits an ESM `import` that breaks in a
  non-module inline script.
- **State:** one `G` object in `App` `useState`, persisted per save-slot (IndexedDB, with a
  localStorage fallback). Shape changes go in `migrate(G)` rather than bumping the save key.
- **World:** `COUNTRIES` (8 nations, each with `divNames`, wealth, style and attribute tilt),
  `NUM_DIVS` tiers, real clubs in `REAL_CLUBS` (see "Real clubs and league sizes"). A club's id is
  its index in `G.clubs`; `c.country` / `c.div` say where it plays. Nothing may assume a fixed
  number of clubs per tier or nation — count with `divCount` / `lgSize`, and skip clubs with
  `c.out` (outside the league) in season loops.
- **Real names only (Nov 2026).** The nations are the real eight (England, Spain, Germany, Italy,
  France, Netherlands, Portugal, Russia) with real flags, real league names (`divNames`) and real
  cups (`C.cup`, read through `cupName`). Clubs are real (Nov 2026); players stay fictional. Domestic nation
  pickers are labelled by league (`leagueLabel(ci)` → "🇪🇸 La Liga"); the country name is for
  national-team contexts. The old stand-in world (Albion, Iberia, Rhineland, Padania, Gallia,
  Batavia, Lusitania, Sarmatia; "Primera Liga", "Liga Lusa", "<Nation> Cup"…) is gone: `realNames`
  (end of `migrate`, guarded by `G.worldNames` = `WORLD_NAMES_V`; `newGame` stamps it) rewrites the
  text old saves stored (honours, news, finals, history rows, international results) via
  `OLD_WORLD`. Bare "Albion" is never rewritten (it is also a club suffix), and "Liga 2" (old
  Portugal AND Russia) only where the string's country is known. Harness: `realNames` check.
- **Calendar:** `divRounds(ids, legs)` builds a round-robin by the circle method;
  `buildSchedule(clubs, legs)` merges every league into shared matchdays; `buildCalendar(G)`
  interleaves DEDICATED cup / continental / international matchdays between the league rounds
  using `SEASON_SPECIALS` (authored for a 38-round campaign, re-anchored by `scaleSpecials`).
- **Match engine:** `simMatch` is xG/Poisson-based; `applyMatch` writes the table, player stats,
  ratings and substitutions. `simRound(G)` plays one matchday; `startNextSeason(G)` is a
  deliberate, separate rollover step (promotion/relegation, finances, ageing, fixtures).

## Competition rules, difficulty & flavour (2026-08 batch)
These mirror the same batch in `~/baseball-gm`, but every rule is written for FOOTBALL rather
than translated knob-for-knob from the other sport.

- **Rules (`G.rules`, `RULES_DEFAULT`, `rules(G)`):** read through `rules(G)` so a save that
  predates a knob still sees a complete object. `setRule(G,k,v)` routes **structural** knobs
  (`STRUCTURAL_RULES`: `legs` and the five league-format rules) into `G.pendingRules`;
  `applyPendingRules(G)` promotes them at the top of `startNextSeason` **before** the calendar is
  rebuilt. `ruleValue(G,k)` reads staged-then-live (what the UI shows). Edited from **📋 Rules**
  in the header (`LeagueRulesModal`; tabs Match / League / Money / Difficulty), with the common
  ones also offered on `Splash`.
  - **`legs` (2 or 1)** — the football-native "season length". 2 = full double round-robin (38
    games); 1 = single round-robin (19). `scaleSpecials` re-anchors every cup/continental round
    proportionally and nudges collisions apart, so a short season still gives each competition
    its own week instead of stranding the finals past the end of the calendar.
  - **`pointsForWin` (3 or 2)** — applied to the DOMESTIC league table only (`applyMatch` and
    `liveFinish`). Continental group stages and international qualifying stay at 3, which is what
    the two-point era actually looked like.
  - **League formats** — see "Real league formats" below (`promoReleg`, `promoPlayoff`,
    `relegPlayoff`, `split`, `tiebreak`, all "real" by default, per league as `key@nation`).
  - **`subs` (3 or 5)** — the allowance in `credit()`, +2 more in extra time. Subs beyond the
    normal allowance only appear in ET minutes.
  - **`var`** — a small symmetric share of goals is chalked off in `simMatch` (`box.varOff`), so
    the league's goal environment drops slightly without tilting results either way.
  - **`windows`** — transfer windows on/off. When on, `transferWindowOpen` anchors the January
    window proportionally (`0.41`–`0.48` of the calendar) so it still lands mid-season in a
    one-leg campaign; the AI free-agent sweep and `deadlineDay` use the same anchors.
  - **`ffp` / `wageCeilPct`** — `wageCeiling`, `ffpCheck` (a HARD ceiling blocks a signing in
    `buyPlayer`) and `ffpSettle` (a SOFT ceiling is fined at the rollover).
- **Difficulty (`G.difficulty`, `DIFFICULTIES`, `diff(G)`):** Casual / Normal / Cutthroat scale
  the user's annual budget, transfer asking prices (`rivalBid` inflates `feeFor`), injury
  frequency, and how sharply the board reacts to a bad verdict (`boardPatience` divides a
  negative confidence swing and multiplies a positive one). Pressure on the manager only — the
  AI never gets better information.
- **Squad shuffle (`shuffleSquads`):** football has no draft, so the honest translation of
  "blow up the established order" is a one-off redistribution — every senior player is pooled and
  dealt back out at random, keepers first (two per club where supply allows) then the rest
  round-robin so squad sizes stay level. Academy players and active loans stay put. Opt-in on
  `Splash`.
- **Personalities (`PERSONALITIES`, `personalityOf(p)`):** talisman / maverick / model pro /
  hothead / joker / workhorse, derived deterministically from the player id so old saves get one
  without reshuffling anyone. Pure flavour — never touches ratings or the engine — shown on the
  player card and scaling how hard a press conference moves that player.
- **Press conferences (`PRESSERS`, `pickPresser`, `answerPresser`):** the most natural fit of the
  batch. Fires in `simRound` off `club.form5` (a rolling **"W"/"D"/"L"** list, newest last) — a
  3-game losing run, a 4-game unbeaten run, **derby week** (a fixture against `c.rivalId` this
  matchday), or an unsettled star. One question, three answers, each a real trade-off between
  dressing-room morale, `G.fanConfidence` and `G.boardConfidence`. Cooldown `PRESSER_COOLDOWN`
  matchdays; toggle under Rules → Match.
- **Navigation:** `navGroups(G)` splits the old flat 19–21-tab strip into four sections
  (Club / Competitions / Market / History) plus Offseason when it applies; `groupOf(tab)` keeps
  the section row in sync when something else navigates. `CommandPalette` (⌘K / Ctrl-K / `?`) is a
  fuzzy jump-to whose key handler ignores events from inputs.

## Award voting & Compare (2026-11, ported from football)

- **Award voting** (`ballot`, `voteAward`, `leagueBallots`, `awardPool`, `backfillVotes`, just above
  `computeAwards`; UI `AwardVoting` + `VoteTable`). Player of the Season and Young Player (50 voters
  per top flight) and the Ballon d'Or (100 voters) are decided by a 5-3-1 ballot — **the vote
  leader IS the winner**, so never pick the winner separately from the ballot. Golden Boot / Golden
  Glove are objective and get a top-five leaderboard (`set.lead`), not votes. Stored with the
  season's awards: `G.awardHistory[i].countries[j].votes = {pots, young}` / `.lead = {boot, glove}`
  and `G.awardHistory[i].bdVotes`; rows are `{id,name,pos,team,tid,line,pts,f:[1st,2nd,3rd]}`.
  Shown as "How the voting went" inside each season card on the Awards tab and the offseason
  "Season awards" card; a player's top-five finishes are permanent in `p.av = [season, award,
  place, pts]` ("Award voting" in the player modal).
  - Easy to break: full ballots are kept for the newest `VOTE_KEEP` (3) seasons only — the UI must
    keep tolerating sets with no `votes`/`lead`. `av` is in `RETIRED_KEEP`; drop it and retired
    players lose their finishes. Ratings sit in a narrow band, so `voteCands` scores the margin
    over the median candidate — feeding raw ratings to `ballot` gives a coin-flip vote.
  - `awardPool(G, season)` reads the archived `p.history` row once the season has rolled over and
    live `p.stats` before that, which is what lets `backfillVotes` (called from `migrate`, guarded
    by `entry.vb`) rebuild the latest season's ballots in an old save with every announced winner
    forced to the top. `computeAwards` now draws from `_rng`.
- **Compare two players** (`CompareCard`, `CompareBar`, `careerWithLive`, `awardLines`,
  `honourLines`, `brightOf`, just above `PlayerModal`). A "Compare" card at the bottom of the
  player modal (the header's Compare button scrolls to it): name search or four suggestions at his
  position, then header, overlay radar + paired bars, This season, Career totals, Honours
  (`playerHonours`) and Awards. No saved state — nothing to migrate.
  - Easy to break: keepers and outfielders have different axes (`CMP_AXES`, `cmpGroup`) and are
    never radar-compared; the card (and its button) is hidden unless `scoutConf(p) >= 0.85`, and
    a fogged second player shows `scoutedOvr` and no ratings, so true ratings never leak.
    `p.career` only gains the current season at the rollover — always total through
    `careerWithLive`. The card is keyed by `p.id` because the modal instance is reused when the
    user clicks through to the other player.

## Season card & What-if replay (2026-11, ported from football)

- **Season card** (`seasonCardData`, `seasonCardFile` next to the what-if engine; UI `SeasonCardBtn`,
  `SeasonCardModal`, `drawSeasonCard` just after `BoxScore`). "📸 Season card" on the offseason
  "{season} season review" card, and a 📸 column on every row of a club's "season by season" table
  (ClubBrowser; the live row only once the season is over). Draws a 1080×1350 poster in the club's
  `clubColors` / `brightOf` ink: league + position, W–D–L, points, cup and continental runs,
  goals, top scorer / assists / best rated, trophies (`club.honours`) and awards
  (`G.awardHistory`: Ballon d'Or, POTS, Young Player, Boot, Glove, Team of the Season). "Save or share
  the image" = `toBlob` → Web Share with a file → `<a download>` fallback. Nothing is saved.
  - Easy to break: the modal is a `ReactDOM.createPortal` into `document.body` (z 80) — keep it,
    tabs animate with transforms that trap `position: fixed`. The live season reads the table and
    `p.stats`; archived seasons read `club.history` and `p.history` rows by `teamId`. AI clubs'
    players keep only 3 history rows, so old AI seasons can show "—" leaders. No emoji in canvas
    text (★ instead of 🏆; honour labels have their leading emoji stripped).
  - Archived lines read `G.players` AND `G.retired` (retirements run later in the same rollover
    that writes the history row) — drop `G.retired` and a retiring star's goals, rating and awards
    vanish from his last season's card while the Awards tab (`awardPool`) still shows them.
- **What-if replay** (`whatIfCtx`, `whatIfReplay`, `whatIfSide`, `whatIfSquad`, `whatIfRearrange`,
  `whatIfSeed`, `WHATIF_N` = 200, just after `recordUserBox`; UI `WhatIfBtn` + `WhatIfModal` after
  `BoxScore`). "🔁 What if?" at the bottom of any of the user's match reports (this matchday's results,
  finals archive). Change one decision — mentality, formation (same eleven re-arranged by
  `pickXIFrom`, familiarity dropped to 52 like a real switch) or one player in the XI — and see the
  W/D/L split, average score and likeliest scores for the original setup vs the change.
  - It is labelled **a re-roll with your change**, not an exact rewind: the engine uses the ambient
    RNG and the day's fitness/form/availability are gone, so the real score cannot be reproduced.
    Both setups run on the same `mulberry32(whatIfSeed(m))` stream (common random numbers), so "no
    change" gives identical splits and the same question always gives the same answer.
  - Must stay pure: `simMatch`/`applyMatch` mutate players, clubs and G, so every replay runs on
    shallow player copies with fresh `stats`/`compStats`, club copies with fresh table/records/
    setPieces, and a sandbox G (`userTeamId:-1`, own `news`/`h2h`); `_rng`, `MORALE_ON` and
    `TEAM_IDX` are restored in a `finally`. If `applyMatch` ever starts mutating a NESTED player or
    club object (not a top-level assignment), copy it in `whatIfReplay` too — the `whatif` harness
    check diffs the whole save and the RNG stream.
  - Context is `box.wi` (stored match-day XIs, benches, shapes, mentalities, cup/neutral/must-decide
    flags), written by `simMatch` for the user's matches only (`opts.noWhatIf` suppresses it) and kept
    by `serializeBox` / the live-match `G.lastMatch`. Matches saved before this have no `wi` → no
    button. International matches never get one.
  - `wi` also stores each side's match-day `formFam` (`hfam`/`afam`) and `instr` (`hin`/`ain`);
    the sandbox clubs use those, not today's (old matches: familiarity 100, today's instructions).
    A changed shape plays at `min(stored fam, 52)`.
  - Starters can leave the world (retire) while their final stays in `G.finalsArchive`: before a
    formation re-arrangement `whatIfFill` fills missing XI ids like `fieldedXI` would. If
    `whatIfRearrange` still can't make eleven, the result carries `failed:"formation"` and the
    modal says so instead of a "Barely matters" verdict on an unchanged replay.

## Gotchas
- **The service worker caches the bundle.** `sw.js` is network-first but a plain reload can still
  hand you a STALE `index.html` — you'll edit the file, reload, and see nothing change. When
  verifying in a browser, load `index.html?v=N` with a fresh N, or unregister the SW and clear
  caches. The headless harness reads the file directly and is unaffected.
- `applyMatch` takes `G` via `opts.G` (`const G = opts.G`), which can be undefined for some
  callers — `rules(undefined)` deliberately returns defaults so that's safe.
- `startNextSeason` is NOT part of `simRound`; the rollover only happens when the user (or a
  test) calls it.

## `tools/simtest.js`
Headless harness: extracts the `app-src` block, transpiles it with the vendored Babel, runs it in
a Node `vm` with minimal shims, and publishes the functions listed in `EXPORTS` (top-level
`const` doesn't become a vm global, hence the explicit epilogue). Checks run full simulated
seasons over the 640-club world: fixture counts and calendar integrity for both `legs` shapes,
W/L and goal reconciliation, the points system, the promotion ladder at every setting, VAR and
substitutions, transfer windows, rule staging, save serializability, personalities/pressers, and
the squad shuffle.

```bash
node tools/simtest.js          # all checks
node tools/simtest.js ladder   # one check
```

Add a case to `CHECKS` (and any new function to `EXPORTS`) when you add a rule.

## League rule votes (2026-11, all four games)

Once per offseason the league puts one to three proposed rule changes to a vote of the clubs
(Kyle remembered this from FIFA 13/14 mobile's manager mode). Same names, wording and placement in
all four games.

- **Engine** (`openRuleVote`, `castRuleVote`, `resolveRuleVote`, `ballotCandidates`, `voteCtx`,
  `RULE_BALLOT`, `VOTE_PASS` = 2/3). The end of `finalizeSeason` opens the ballot; the top of `startNextSeason` resolves it if the user
  never voted (user = abstain). Each `RULE_BALLOT` item is a REAL rule the engine honours, with
  `propose(from, G)` → `{to, title, blurb}` and `lean(club, to, from)`. `voteCtx` gives each club
  `str` (last season's record, 0–1 percentile), `rich` (money percentile) and `trad` (a fixed
  per-club traditionalist streak); a club votes yes when `lean + mood + noise - 0.08 > 0`, `mood`
  being one league-wide swing per item. Two-thirds of ALL voting clubs passes.
- **A pass is staged, never live**: `voteStage` writes `G.pendingRules`, and the game's own
  `applyPendingRules` promotes it when the next season starts — for every rule, structural or not.
- An item isn't proposed if it was on last offseason's ballot or the commissioner already staged it.
- Votes use their own hash-seeded stream (`voteRand(voteHash(G.voteSalt, season, n))`), never the
  main RNG.
- **State**: `G.ruleVote` (open ballot), `G.voteHistory` (every result; club-by-club `votes` kept for
  the newest `VOTE_KEEP_DETAIL` = 12 seasons), `G.ruleVotes` (true = on; null = an old save that
  never chose = off, and the offseason card offers "Turn on / No thanks"). `newGame` defaults it OFF
  so harness/lab callers keep their baselines; the new-career screen passes `ruleVotes: true`.
- **UI**: `RuleVoteCard` at the top of the offseason screen (ballot with Yes/No/Abstain → "Cast your
  ballot", then results with a two-thirds tally bar and "How the clubs voted" roll call, plus "Past
  votes"); the switch and past votes sit at the top of 📋 Rules → League.
- **Ballot here**: the voters are the 80 clubs of the user's nation (all four tiers). League-format items (`lg:true`: `promoReleg`, `promoPlayoff`, `relegPlayoff`, `split`, `tiebreak`) change only that nation's league — stored as `key@nation` via `ballotKey` / `ballotFrom` / `ballotDef`; everything else covers every nation. Items: `ffp` (small budgets for), `subs` (rich for), `var`, `promoReleg` (top flight against more movement, bottom tier for — `voteClubs` passes `div` through), `promoPlayoff`, `pointsForWin`, `windows`. `squadCap` and `homegrownMin` are in `RULES_DEFAULT` but nothing in the engine reads them, so they are deliberately NOT on the ballot. A staged `promoReleg` is applied after this rollover's promotion block, so it governs the NEXT season's ladder.
- Harness: `ruleVote` check.

### Lobbying, campaigns and the League office (Nov 2026)

- **Influence** (`G.voteInf`, start 3, max 10): +2 every offseason, +1 more after a strong season
  (`voteGainInfluence`, inside `openRuleVote`). **Money** is the second currency; each game says what a
  push costs through `voteCashPrice` / `voteCashHave` / `voteCashPay` / `voteCashText` (£6M of club budget a push).
- **Lobby** an open ballot item (`lobbyBallot(G, j, dir, how)`): each push moves every AI club's lean by
  `VOTE_PUSH` = 0.10 toward yes (dir 1) or no (dir -1), up to `VOTE_PUSH_MAX` = 4 pushes, one direction per
  item. Stored in `item.lobby`; `voteLobbyBias(it)` is added in `resolveRuleVote`. UI: `LobbyRow` inside
  `RuleVoteCard`.
- **Campaign** (`startCampaign(G, k, how)`, costs `VOTE_CAMPAIGN_COST` = 2 pushes): the rule goes FIRST on the
  next offseason's ballot (`G.voteCampaign`, taken by `voteTakeCampaign` in `openRuleVote`) with the user's yes
  pre-cast. If it can't be proposed by then (already staged, or it was on the previous ballot) the cost is
  refunded. `withdrawCampaign` refunds too. One campaign at a time.
- **League office** (📋 Rules → League office tab): every ballot rule with what it changes, how many other clubs lean yes today
  (`voteOfficeRows`, no noise), a "Would pass / Close / Uphill / Long shot" verdict, the push buttons, and past votes.
- None of this touches the main RNG or exists unless the user uses it.
- **New ballot items this round**: `wageCeilPct` (only with FFP), `legs` (home & away ↔ single round-robin), and `revShare` (`applyRevShare` in `startNextSeason`, pooled per nation).
- **Expansion** (a ballot item) is in hockey (`leagueSize`), pro football (`proTeams`) and baseball (`leagueSize`,
  30 → 32 with a realignment into 8 divisions of 4; needed the team-id layout 2 migration). Soccer has none: its
  pyramids are fixed real-league sizes.
- **Not done**: hockey 3-points-for-a-regulation-win, playoff-field-size votes in hockey/pro
  football, baseball shift/pitch-clock rules, soccer squad-cap/homegrown quotas (nothing in the engine reads them),
  vote memory in trade talks.

## Real league formats (Nov 2026)

Each nation's pyramid moves clubs the way the real league does, at the real league sizes. Upper-tier
places count from the bottom (`upper:3` = the Bundesliga's 16th of 18), so a league resized by the
`size` rule keeps its shape.

- **Data**: `LEAGUE_FORMATS[nation]` = `{tb, spareggio?, bounds:[3 boundaries]}`; each boundary has
  `down`, `up`, and optionally `po` (promotion play-off: seeds, winners, legs per round, `byes`,
  `ladder`, `neutralFinal`, `skip`), `rel` (relegation play-off ties, upper v lower or v the play-off
  winner), `mixed` (Dutch: period champions' play-off with the Eredivisie club in the final),
  `playout` (Italy, with the 5-point rule), `tie` ("pens" or "seed" = better-placed club through).
  England 3/3/4 with 3rd–6th play-offs (one-off final at a neutral ground); Spain head-to-head and
  seed-wins-ties, two play-off places from the 3rd tier; Germany and Portugal 18th v 3rd; Italy's
  Serie B play-off (prelim round, 14-point rule), play-out and spareggio; France's ladder play-off
  then v Ligue 1's 18th; Netherlands period champions and no promotion from the Tweede Divisie;
  Russia two relegation ties (17th v 4th, 18th v 3rd).
- **Rules**: `lgRule(G, ci, k, staged)` reads `k@ci`, then the all-leagues `k`, else "real".
  `leagueFormat(G, ci)` applies overrides without unbalancing a boundary (`fmtDropRel` / `fmtDropPO` /
  `fmtAddPO` / `fmtAddRel`). Edited in 📋 Rules → League → League formats (`LeagueFormatRules`).
  A changed ladder from an old save (2/4 places, play-off off) stays as an all-leagues override;
  the old defaults (3, play-off on) became "real" (`G.formatsV`).
- **Season end**: `runSpareggi` (before champions are decided) then `runLeaguePlayoffs` writes
  `G.leagueMoves` (who goes up/down, always balanced) and `G.playoffs.results` (`rounds` with legs,
  aggregate, pens / "higher seed through", `notes`). `startNextSeason` applies `G.leagueMoves`; a save
  caught in the offseason with an old-shape play-off result finishes that season the old way.
  `isRelegated` / `isPromoted` feed the board; `safeLine` / `promoLine` set the board's targets.
- **Tables**: `tableFor` sorts by split group, points, `tb` (spareggio win), then goal difference or
  head-to-head (`sortH2H` / `h2hMini`, from this season's fixtures). `divZones` / `formatNotes` drive
  the table colours, key and notes, the Prize Money markers and the Rules summary. `PlayoffBlock`
  shows the play-offs on the offseason screen (old `{semis, final}` results still render).
- **Split season** (rule only; none of the 8 real leagues splits): `buildSchedule` gives a split
  league one round-robin plus empty rounds; `applySplits` (after each matchday) fills them with
  top-half and bottom-half fixtures once the round-robin is done, halving points for "halve"
  (`c.preSplitPts`). `G.leagueMD` maps league rounds to calendar matchdays.
- Harness: `formats` check.

## Real clubs and league sizes (Nov 2026)

- **Data**: `REAL_CLUBS_SRC` → `REAL_CLUBS[nation]` = `{tiers:[4 lists], reserve, markets}`. Tiers
  are the real 2026–27 leagues (checked against Wikipedia's 2026–27 season pages for the top two or
  three tiers), strongest club first; the order sets `c.prestige` (1…0), which scales the starting
  squad (±4 OVR), budget and stadium. Real 4th tiers are regional groups, so those tables are real
  clubs from that level. `reserve` = real clubs just below the pyramid; `markets` = cities with no
  league club (relocation / expansion). Abbreviations are unique world-wide. France's 3rd tier is
  "Ligue 3" (renamed from National in 2026–27).
- **Sizes**: England 20/24/24/24, Spain 20/22/20/18, Germany 18/18/20/18, Italy 20/20/20/18, France
  18/18/18/16, Netherlands 18/20/18/18, Portugal 18/18/20/18, Russia 16/18/17/18 (odd sizes work:
  one club rests each round). `buildSchedule` spreads every league over the longest league's rounds
  so all finish on the same weekend (46 rounds home & away with a 24-club league); `scaleSpecials`
  re-anchors the cup/continental/intl weeks to that length. Cups: the weakest 2×(N−64) clubs play the
  preliminary round. `leaguePrize(div, pos, n)` scales merit money to the league size.
- **`size` rule** (per league, structural, votable): the top flight's size, "real" or 16–24.
  `targetSizes` → `resizeMoves(G, moves)` adds the extra promotions/relegations that reach next
  season's sizes (called at the season's end, for the 🎢 card's 📏 notes in `G.leagueMoves.resize`,
  and again at the rollover, where it finds nothing new unless a rule changed in the summer), and
  returns who drops out of / joins the bottom tier; `applyResize` runs `leaveLeague` (players
  released, `c.out = season`, `c.div = -1` — never the user's club) and `joinLeague` (a former club
  first, then unused real names, then reserve).
- **`relocation` rule** (per league, votable): "real" = clubs never move. On: `relocationOptions` /
  `relocateClub` (Finances → 🚚 Moving the club, close season, board confidence 45+; new name unless
  kept, new stadium sized by the market, derby gone, `c.movedFrom`, `G.relocations`), `aiRelocations`
  (a broke AI club may move at the rollover), and a growing league founds one expansion club in a
  market city (`c.founded`). Mirrors hockey's relocation.
- **Old saves**: `realClubs` (in `migrate`, guarded by `G.clubsV` = `CLUBS_V`) renames each nation's
  clubs in order — save clubs top tier first, strongest first, against the real names in the same
  order, then the reserve — and rewrites old names kept as text (names anywhere, abbreviations under
  team/abbr-like keys). Sizes stay 20 until the season's end, when resizeMoves grows/shrinks every
  tier into its real size. `generateLeague(…, {legacy:true})` builds the old invented world (harness).
- Harness: `realClubs` check.

## Football Manager layer (Dec 2026)

Kyle asked for the soccer game to play more like Football Manager; all 18 ideas were built.
Engine sections sit together after the news logger, under the banner `FOOTBALL MANAGER LAYER`;
screens are near the other UI (search `// ===== NAME (UI) =====`). The table of contents at the
top of the code lists every section. Harness checks: `inbox`, `matchday`, `squad`, `staff`,
`career`, `extras`.

**The one rule that keeps the league calibrated:** everything that changes match numbers goes
through `fmMods(club, opp, players)`, which `tacticMods(club, opp, players)` multiplies in. It
returns exactly 1 for any club that isn't `userControlled`, and nothing here draws from `_rng`
(flavour uses `fmNoise`, a hash). The `matchday` and `staff` checks pin that AI clubs are
unchanged. A new FM effect on matches belongs in `fmMods`, nowhere else.

- **Inbox** (`G.inbox`, `inboxAdd/Reply/Sync/Blocking`, `INBOX_KINDS`). Decisions (`needs`) hold
  the Hub's Play buttons and "Skip 7 weeks"; `simToNextUserMatch` stops when one lands. Settings →
  "Stop for decisions" (`inboxStops`) and the Inbox's own checkbox turn that off; a bulk auto-sim
  (`AUTO_MANAGE`) files nothing. Anything settled elsewhere closes via `kind.stale` in `inboxSync`.
  Bids share `acceptTransferOffer`/`rejectTransferOffer` with the Transfers screen.
- **Match day.** Team talks (`TEAM_TALKS`, `applyTeamTalk`: pre/HT/FT, ±5% xG for the half,
  morale), touchline `SHOUTS`, the live match in 15-minute spans (`livePlaySpan`, `LIVE_STOPS`;
  `livePlayHalf` is a 45-minute wrapper), 2D highlights (`HighlightPitch`, canvas), the
  opposition report (`oppReport`, filed by `inboxOppReport`) and opposition instructions
  (`user.oppInstr`, for one fixture only).
- **The squad.** `SQUAD_STATUS` (defaults from the XI), playing-time checks every 4 matchdays
  (`statusCheck`), promises (`G.promises`, `judgePromises`), one-to-one chats (`chatWithPlayer`),
  the dressing room (`teamLeaders`, `xiCohesion` → `club.cohesion`), training (`club.training`,
  `TRAINING_FOCUS`/`TRAINING_INTENSITY`, `p.trainFocus` = attribute or `pos:XX`), roles and
  duties (`club.roles[slot]`, `ROLES`, `DUTIES`), and FM 1–20 attributes (`fm20`, `mentalOf`:
  derived from id/personality/traits, never stored).
- **Club and career.** Staff as people (`club.staff[role]`, `staffMarket` derived per season; the
  coaching roles still set `club.coaches[role]` tiers so the engine is unchanged), scouting
  (`G.scouting`: assignments, country knowledge → `scoutKnowFloor` → `scoutConf`; reports; the
  shortlist), reputation and badges (`G.manager`), the national job (`G.natJob`,
  `natPicked` → `eligibleNationals`), club vision (`G.vision`, judged in `visionSeasonEnd`),
  board requests (`askBoard`, once a season each), job interviews (`interviewAndTakeJob`),
  transfer talks (`answerBid`, `termsDemand`, `completeSigning`; `G.instalments`/`G.addOns`
  paid by `settleTransferDebts` at the top of `startNextSeason`).
- **Extras.** Monthly awards (`monthlyAwards`, your league only, every 4 matchdays; the first
  month counts from zero), mind games (`inboxMindGames`, `user.mindGame`), the intake preview
  (`intakeQuality`/`intakeStandout` decide the summer intake ahead), reserves (`p.resApps`,
  `reserveGrowth`), loan reports, and the Data hub (`G.matchLog`, capped at 120).

Easy to break:
- `fmMods` must stay 1 for AI clubs (gate on `club.userControlled`); a club you leave keeps its
  `training`/`roles`/`cohesion` fields, which is why the gate matters.
- The intake keeps its `pick(ALL_POS)` draw even when the previewed standout replaces it, so the
  RNG stream is the same for every club.
- Budgets round to £0.1M, so any new cost must be a multiple of 0.1 or it vanishes in rounding.
- Fixed on the way: a new career's board target used a made-up 12th place (Liverpool was told to
  avoid relegation); the live match capped subs at 3 under the 5-sub rule; the live box score
  showed xG 0–0.
