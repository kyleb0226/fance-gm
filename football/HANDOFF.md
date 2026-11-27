# Football — handoff (Nov 27 2026)

Read `football/CLAUDE.md` first for the file map and the easy-to-break list. Kyle plays a real save
on the local hub port, so batch rebuilds and never touch saves.

## Where things stand

Everything is committed and pushed. Kyle approved the push of the Nov 17–23 work and the Nov 27
fixes on Nov 27, and `0af93ad` is live at https://kyleb0226.github.io/pocket-gm-hub/ (live files
matched the local build; all four games reach their start screens). Every push to `main` publishes
that public site, and the repo is public too.

- The earlier "Done Nov 16, not committed" list was stale: its items 1, 2, 5 and football's half of
  3 went out in `a4a3216` (Nov 18). Items 4, 6 and soccer's half of 3 were committed Nov 27.
- Also committed Nov 27, built Nov 17–23 and never listed here: league rule votes with lobbying and
  the League office (all four games), real clubs and league names (all four), real soccer league
  formats, expansion (baseball, hockey, pro football), the Gold Plan draft (hockey, baseball) and
  `lab/`. The games were built together in one file each, so there is one commit per game.

Checks on Nov 27: football 184/184, soccer 235/235, baseball 201/201, hockey 1771/1771,
`node build.js` clean. **Soccer's harness takes about 24 minutes**; run it in the background.
Hockey takes about 9, baseball 2–3, football under 1.

## Fixed Nov 27

- AI pro rosters could reach 61–62 (the position trim allows up to 66 in total). `trimToLimit`
  holds them to `PRO_ROSTER_MAX` = 60. 20-year audits flagged it in 6 of 8 runs before, 0 of 8 after.
  Harness: `rosterLimit`.
- Contract talks closed itself on a signing. The window now lives in `App` (`ui.openTalks`).
- Selection night told every pro playoff team it had a week off; only the top seed does.
- After accepting a new conference the header showed last season's record under the new name.
- Dark club colours barely tinted the other three games' headers (`theme/pgm-theme.js` lifts them).
- Two flaky baseball expansion checks (test thresholds and counting, not the engine).

## Clicked through in a browser (Nov 27)

Accepting a deadline offer, hiring a coordinator, order reveal, contract talks (re-sign and free
agent), franchise tag, trade-down on the clock, being fired (then taking a college job), realignment
invitation, selection show (Selection Sunday and pro selection night). Chance events (firing,
invitation) were set up with engine calls on a throwaway save, then played through the real buttons.

## Still open

- The position trim in `fillProRosters` adds its +6 "rookie" bonus to `draft.y === G.year`, but it
  runs before `G.year++`, so it protects second-year players; this offseason's picks carry
  `G.year + 1`. In one test offseason 17 of 224 new picks were cut. Changing it moves balance: run
  `audit.js` before and after.
- `audit.js` still flags one-year A→B→A hops (4–13 pro per 20 years, sometimes 1 college). Earlier
  notes read these as genuine returns; the count is higher than the 1–2 noted then and has not been
  traced.
- A player page shows an expiring contract as "× 0 yr".
- iOS app not rebuilt since football was added (`node build.js --ios`, then the Xcode build in the
  hub CLAUDE.md).

## Decided

- Keep the remote branch `claude/game-content-review-lt2s7e` (Kyle, Nov 27 2026). It has 2 commits
  that `main` doesn't, including a "Data & storage" menu panel that is **not** on `main`. It is far
  behind `main`.

## Ideas, not built

The football-only extras that weren't carried to the other games: a Heisman-style award ceremony, a
weekly award race, and a season-wide luck Monte Carlo.
