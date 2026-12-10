# Fance GM — Football

College (138 FBS programs, real 2026 conferences) + the real 32-team NFL (AFC / NFC) in one world; players are fictional.
Play as a college head coach or a pro GM. Started Nov 2026.

## Layout — edit `src/`, never `index.html`

`index.html` is generated: `node tools/assemble.js` joins `tools/template.html` + `src/*.js` in
filename order (the game still ships as one file like the other Fance GM games).

| File | What |
| --- | --- |
| `01-data` | teams, conferences, rivalries, bowls, constants |
| `02-world` | players, rosters, `newGame`, depth chart, play-by-play `simGame` |
| `03-season` | schedules, polls, `simWeek`, CFP/bowls, pro playoffs |
| `04-awards` | Heisman, national/conference awards, All-Americans, records |
| `05-offseason` | `advanceOff` steps, FA, draft (+grades, `toProScale`), recruiting, progression |
| `05b-trades` | pro trades: `playerVal`, `teamPicks`, `evalTrade`, `doTrade`, `shopPlayer`, `aiTrades`, `G.pickOwn` (traded next-draft picks), deadline = week 9 |
| `05c-dynasty` | game day (`weatherFor`, `gameOpts`, `planOf`, `coachGame`/`finishCoached` key calls), staff, NIL + `checkCommit`, `jobReview`/`takeJob`, redshirts, facilities, realignment, `deadlineOffers`, all-star game, `whatIf`, `greatestTeams` |
| `06-events` | Legacy Points, shop, pick'em, predictions, story events |
| `06b-scouting` | traits, interviews, recruit priorities/interest, FA interest, combine, `mockDraft`, `teamNeeds` |
| `10b-ui-viz` | big visuals: `CareerArc`, `RadarVs`, `PollRace`, `HeismanRace`, `BracketTree`, `Timeline`, `RecruitMap`, `FieldDepth`, `DraftNight`, `CapCharts`, `TradePanel` |
| `11c-ui-more` | `GameDay`, `LiveCalls`, `StaffTab`, `MedReport`, `RedshirtCard`, `NilBar`, `IncomingOffers`, `CombineBoard`, `AllStarCard`, `WhatIf`, `GreatestTeams`, `CompareCard`, `SeasonCardBtn` |
| `05g-estvalue` | estimated trade-value range (`estValue`, `estApplies`): seen() ratings + per-game Impact form; display only |
| `05i-weekly` | weekly challenge (pro only): `weeklyNewGame`, `weeklyJudge` (called by `simWeek` at the end of the pro regular season), own save key `pgweekly_slot`; UI half in `../shared/weekly.js` |
| `05j-agents` | player agents (pro): `agentOf`, `agentOffer`/`agentRelease`, `agentAskMult`; see the root CLAUDE.md "Player agents" |
| `05k-goldplan` | Gold Plan draft order (pro): `trackGold`, `goldEliminated`, `goldTable`, `goldDraftOrder`; UI card `GoldPlanCard` in `11h-ui-gold.js` |
| `05h-willjoin` | players can say no: `willJoin`/`joinChance` (team level + offer score, hashed dice), checked in `negotiate()` for your talks only |
| `05f-rules` | the rule book (`RULES_DEFAULT`, `capOf`, `deadlineWk`, `draftLottery`) + league rule votes |
| `11e-ui-rules` | `RuleVoteCard`, `RulesPanel`, vote results/history |
| `06c-fmlayer` | Football Manager layer: inbox, team talks, pro Players of the Week |
| `11f-ui-fm` | `InboxTab`, `InboxPeek`, `TeamTalkCard` |
| `07-save` | slots: localStorage `pgfootball_slots` + IndexedDB `pgfootball_db` |
| `08`–`12` | UI: building blocks, pages, tabs, office/stories/history, draft centre, app shell |

## Test

```bash
node tools/simtest.js        # 246 engine checks (assembles first)
node tools/audit.js 10       # long sim; prints per-year numbers + FLAGS to eyeball
```

Run the audit after any balance change. Things it caught once: pro ratings inflating every year,
pro rosters shrinking, prestige pinning at 99, RB-only Heismans.

## Things that are easy to break

- A window opened from a table row must not be owned by the row: signing, tagging or releasing removes the row. Contract talks are held by `App` (`ui.openTalks`), rendered before the page stack so a player page opens on top.
- AI pro clubs are held to `PRO_ROSTER_MAX` (60) by `trimToLimit` after the per-position trim; anything new that adds AI players after `fillProRosters` must respect it. The user's roster is never trimmed.
- `moveConf` changes `t.conf` at once, but the move starts next season: during the offseason, last season's record belongs to `G.realign`'s `from` (see `recConf` in `App`).
- In the pro playoffs only the top seed has a bye; first-round games are `G.pp.rounds[0]`.
- College ratings are on a college scale. `toProScale` re-rates a player the day he turns pro
  (draft or undrafted FA). Show `proProj(ovr)` wherever a prospect is compared with pros.
- Back-filled history (`buildProRoster`, `newGame`) must give starter stat lines only to players
  at the top of the depth chart, and keep each pro on one contiguous team path.
- `G.rec` / `G.portal` / `G.draft` don't exist until the first offseason — guard in UI.
- Traits/priorities/combine are hashed from player id (`hsh`), not saved.
- `G.dc[pos]` is the user's manual depth order (set by tapping the field in Team → Depth chart); `depthChart` honours it for `G.uid` only and still drops injured players.
- `G.hwHist` weeks are `[id, score]` pairs (old saves: bare ids — `HeismanRace` handles both). Draft log rows carry the board rank at index 6 for the steal/reach meter.
- Trades are pro-only (college uses the portal). Picks trade as live draft slots during the draft, otherwise through `G.pickOwn`, which `beginOffseason` applies and clears.
- `hsh(id, k)` needs a NUMBER key; a string key silently returns 0 for everyone. Use `hk(id, "name")` in `05c` for string keys.
- A rookie is found with `isRookie(G, p)` (draft year), never `p.exp === 0`: drafted players are already exp 1 in their first season.
- Key calls: `coachGame` replays the user's game from `g._seed` with the answers in `g._calls`; `playGame` finishes a half-coached game from the same seed. Modals opened from inside a tab must go through `ReactDOM.createPortal` — `.page-in` has a transform, which traps `position: fixed`.
- Recruits commit (`p.commit`) once the user leads by 4 pull; signing day honours it. `nilToLead` is the exact Lock price shown in the UI.
- Award ballots live in `G.awards.{pro,col}.votes`; `backfillVotes` / `redoRookies` (one-time, `rkFix`) repair older saves in `migrate`.
- After `node build.js` the preview server on :8150 must be restarted (build deletes `dist/`).
- Prestige is anchored: `t.pr0` is a program's historical level (`basePrestige`), and `finishCollegeSeason` pulls prestige back toward it while judging the record against the schedule's prestige. Don't remove the pull — without it small-conference schools reach the 90s in 20 years. `audit.js` prints the drift.
- Championship rings are derived (`ringsOf`), not saved, except `p.rg` for pros with no games that year.
- Pro talent is held steady by `toProScale` (`PRO_SCALE` in 05-offseason): a college star becomes a mid-70s rookie and gets a fresh pro ceiling (QBs lower and more boom-or-bust). College potential runs 90+ for most prospects, so never carry it straight over — that made the league better every year (30 of 32 starting QBs 85+ by year 8). World-gen starting QBs are wider than other starters (80 ± 6.5). Check any change with a 15–20 year sim: starting QBs at 85+ should stay roughly 5–15.
- `rerateProLeague` (one-time, `G.proFix`) re-rated older saves onto `PRO_REF` (per-position percentiles of a fresh league). If world gen changes, regenerate `PRO_REF` from new worlds.

## League rule votes (2026-11, all four games)

Once per offseason the league puts one to three proposed rule changes to a vote of the clubs
(Kyle remembered this from FIFA 13/14 mobile's manager mode). Same names, wording and placement in
all four games.

- **Engine** (`openRuleVote`, `castRuleVote`, `resolveRuleVote`, `ballotCandidates`, `voteCtx`,
  `RULE_BALLOT`, `VOTE_PASS` = 2/3). The top of `beginOffseason` opens the ballot; `advanceOff` step 5 (before `G.year++`) resolves it if the user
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
  votes"); Office → Rules (`RulesPanel`) shows the rule book, anything staged, the switch and past votes.
- **Ballot here**: football had no rule book, so `05f-rules.js` adds one (`RULES_DEFAULT`, `rules`, `ruleValue`, `setRule` = always staged, `applyPendingRules` at the top of `startSeason`; defaults = the old behaviour). Pro careers: the 32 clubs vote on `capAmount` (was `CAP`; read via `capOf(G)`), `deadline` (was `TRADE_DEADLINE`; read via `deadlineWk(G)`), `draftLottery` (round 1 only, via `applyPickOwn`'s new `r1` argument). College careers: the 138 FBS programs vote on `confTitle` (off = `crownByStandings`), `cfpAuto` (auto bids for conference champions) and `bowlWins`. UI in `11e-ui-rules.js`.
- Harness: `ruleVote` check.

### Lobbying, campaigns and the League office (Nov 2026)

- **Influence** (`G.voteInf`, start 3, max 10): +2 every offseason, +1 more after a strong season
  (`voteGainInfluence`, inside `openRuleVote`). **Money** is the second currency; each game says what a
  push costs through `voteCashPrice` / `voteCashHave` / `voteCashPay` / `voteCashText` (pro clubs have no spare money so pushes there cost influence only; a college career spends its NIL collective, $100K a push).
- **Lobby** an open ballot item (`lobbyBallot(G, j, dir, how)`): each push moves every AI club's lean by
  `VOTE_PUSH` = 0.10 toward yes (dir 1) or no (dir -1), up to `VOTE_PUSH_MAX` = 4 pushes, one direction per
  item. Stored in `item.lobby`; `voteLobbyBias(it)` is added in `resolveRuleVote`. UI: `LobbyRow` inside
  `RuleVoteCard`.
- **Campaign** (`startCampaign(G, k, how)`, costs `VOTE_CAMPAIGN_COST` = 2 pushes): the rule goes FIRST on the
  next offseason's ballot (`G.voteCampaign`, taken by `voteTakeCampaign` in `openRuleVote`) with the user's yes
  pre-cast. If it can't be proposed by then (already staged, or it was on the previous ballot) the cost is
  refunded. `withdrawCampaign` refunds too. One campaign at a time.
- **League office** (Office → Rules, under the rule book): every ballot rule with what it changes, how many other clubs lean yes today
  (`voteOfficeRows`, no noise), a "Would pass / Close / Uphill / Long shot" verdict, the push buttons, and past votes.
- None of this touches the main RNG or exists unless the user uses it.
- **New ballot items this round**: college `nilCap` (NIL collective budget × 0.6; `nilReset` reads `rules(G).nilCap`), both modes `ot` (classic / first score wins, in `simGame`) and `safety` (injury rate × 0.6, in `simGame`). Football has no club budgets, so no revenue sharing.
- **Expansion** (a ballot item) is in hockey (`leagueSize`), pro football (`proTeams`) and baseball (`leagueSize`,
  30 → 32 with a realignment into 8 divisions of 4; needed the team-id layout 2 migration). Soccer has none: its
  pyramids are fixed real-league sizes.
- **Not done**: hockey 3-points-for-a-regulation-win, playoff-field-size votes in hockey/pro
  football (football already had a franchise tag, `tagPlayer`), baseball shift/pitch-clock rules, soccer squad-cap/homegrown quotas (nothing in the engine reads them),
  vote memory in trade talks.

### Expansion (`proTeams`, Nov 2026)
Pro careers only (a ballot item; 32 → 34 → 36, `PRO_EXP_MAX`). `expandPro(G)` runs in `startSeason` right after
`applyPendingRules`. Two clubs from `PRO_EXPANSION` (St. Louis, San Diego, …), one per conference, into the
smallest division, so divisions become 4 and 5.
- **Expansion draft**: each club keeps its best `PRO_EXP_KEEP` (40) by `playerVal`, rookies and injured exempt, loses at
  most one. Then free agents at short positions, then `makePlayer` fill to `PRO_NEED`, sized to the league's 20th-percentile
  top-22 (`lvl`) so the new clubs land near the bottom (measured 3-14 to 8-9 in year one), then trimmed under `capOf`.
- **Schedule**: 32 clubs in divisions of four keep the old code path exactly; anything else uses `proDivRounds` (circle
  method per division, a double round robin, free clubs that round get a cross-division game) and then the old filler.
- **`PN(G)`** replaced every hard-coded 32 in draft-round maths (`draftAssign`, `draftAI`, `teamPicks`, `pickRound(i, n)`,
  comp-pick boundary `7 * PN(G)`, mock draft, draft UI labels). `PN(G, y)` reads `G.proExp` so an old draft's rounds
  still divide by the size that year.
- Harness: `expansion` check.

## Real pro teams (Nov 2026)
- `PRO_DEFS` are the real NFL clubs with real colours; `PRO_CONFS` = AFC / NFC (also the keys of
  `G.pp.seeds` and the Pro Bowl). The title game is the "Fance Bowl" (the "Pocket Bowl" until Dec 2026; `fanceBowl` rewrites old saves once). `PRO_EXPANSION` cities have
  no NFL club (St. Louis, San Antonio, San Diego, Orlando, Portland, Sacramento) under real spring-league
  / historic names.
- Old saves: `realProTeams` (start of `migrate`, guarded by `G.proV` = `PRO_V`) gives each original slot
  its real club, renames the Liberty / Frontier keys and conference phrases (not the Liberty Flames or
  the Liberty Bowl), and rewrites old names kept as text. Harness: `realPro` check.

## Football Manager layer (Dec 2026)

The soccer game got a Football Manager layer; per Kyle's rule the pieces that translate came here
(`06c-fmlayer.js`, `11f-ui-fm.js`). Harness: `fmInbox`, `fmTalks`, `fmWeekly`.

- **Inbox** (`G.inbox`, `inboxAdd/Reply/Sync/Blocking`, `INBOX_KINDS`): story events (`spawnEvent`
  files them; `chooseEvent` underneath) and deadline trade calls (`deadlineOffers` files them;
  `acceptOffer` underneath) are decisions that hold the Play button (`advance`, `simTo`); `news()`
  mirrors your injuries, awards and recruiting in (`inboxFromNews`). `G.inboxStops === false`
  turns the hold off. `chooseEvent` and `acceptOffer` call `inboxSync`.
- **Team talks** (`TEAM_TALKS`, `giveTeamTalk`, Home card above GameDay): lands by matchup
  (`talkStrength`, home field 1.6) and character (`p.chr`); `talkBonus` goes into `lineup`'s new
  4th argument `bonus` for your side this week only (up to ±0.8, half a home-field edge) — not into
  `edge`, which would switch on the home stadium bonus. 0 for every other team, no RNG draws.
- **Pro Players of the Week** (`proWeeklyHonors`, from `G._wkPro`, filled in `applyGame` for pro
  regular-season games): college already had `weeklyHonors`.

## Gold Plan draft order (Dec 2026, ported from hockey and baseball)

Pro careers only (college has no draft; soccer has none either). Behind two ballot rules, both
staged for next season like every football rule: `goldPlan` (default off) and `goldFrom`
(`"elim"` | `"deadline"`, only offered while the Gold Plan is on). Engine: `05k-goldplan.js`.

- **Elimination** (`goldEliminated`): a club is out when a division rival's *worst* win % already
  beats its *best* possible, AND at least 7 conference clubs (4 division winners + 3 wild cards) are
  guaranteed above it. Ties never count as out. Percentages, not raw wins, so an expanded league with
  uneven schedules stays right. Measured on a seed: clubs go out in weeks 11–17 of 17, mostly 14–16,
  so the "after elimination" window is only 1–3 games. That is why `goldFrom: "deadline"` (every club
  stamped in the deadline week, 9 by default) is the version with room to matter.
- **Stamping** (`trackGold`, called from `simWeek` right after `resolvePicks`): `t.gold = {y, wk, w}`,
  the club's win total when it went out. Wins since = `t.w - t.gold.w`. No RNG, no per-game hook.
- **Order** (`goldDraftOrder`, called in `beginOffseason` in place of the lottery): non-playoff clubs by
  wins after elimination, then eliminated earlier, then worse record; playoff clubs keep their old
  order after them. All seven rounds use it. Keeps `G.goldResult = {y, from, table}` for `GoldPlanCard`
  (Draft centre, top). The `draftLottery` vote is not proposed while the Gold Plan is on.
- Pre-draft projections (`teamPicks`, `draftOrderNow`, mock draft) still read record order until the
  season ends, as in hockey and baseball.
- Not done: `lab/` can't run football yet (`lab/loader.js` knows only the other three), so there is no
  tank-vs-gold comparison for football, and the only toggles are the rule vote and (Dec 10 2026) a "Gold Plan draft order" checkbox on the
  new-career screen for pro careers (`NewCareer` in 12-ui-app.js → `newGame({goldPlan, goldFrom})`).
- Harness: `goldPlan` check (seeded `Math.random` swap proves a season plays identically with the rule
  on or off).
