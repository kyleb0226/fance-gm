# Realism ideas: plan and progress

Kyle, Dec 7 2026: "add all the ideas you said earlier". This file is the list and where it stands,
so any later session can pick up after a usage limit. Tick a box only when the feature is in every
game it belongs to, all affected harnesses pass, and it is committed.

## Rules for every item
- Same names, wording and placement in each game (see "Update the games together" in `CLAUDE.md`).
- Add a harness check per game; run all affected `<game>/tools/simtest.js`.
- Never cut saved data or tests. Hockey's save size is tight (12-season cap 3.6 MB).
- Anything that changes AI clubs changes calibration: measure before and after (football
  `tools/audit.js`, `lab/hockey-balance.js`) and write the numbers in that game's `CLAUDE.md`.
- Commit locally. **Do not push**: a push to `main` publishes the site; Kyle decides.

## Done
- [x] Hockey competitive balance (`lab/hockey-balance.js`)
- [x] Player agents, all four games

## All four games (in this order)
- [ ] **Injury history**: a bad knee or hamstring is likelier to go again; rushing a player back
      raises the risk. Football and hockey already have a little of this: build on it.
- [ ] **Uneven careers**: late bloomers, sudden declines, speed fading before skill.
- [ ] **Rival GMs with memory**: they remember being fleeced; each has habits (hoards picks,
      panics at the deadline). Baseball already has named GMs.
- [ ] **Travel and fatigue**: long road trips, time zones. Hockey already handles back-to-backs.

## Next up: injury history (design, not built yet)
Same shape in all four games, in a `// ===== INJURY HISTORY =====` block (football: a new
`src/05k-injuries.js`).

- **Record:** `p.ih = { <part>: times }`, only on players who have been hurt. Keep it that compact
  and drop it at retirement (hockey's save has about 40 KB to spare: recheck `audit`).
- **Repeat risk:** each past injury raises that player's chance (about +18%, at most 3 counted),
  and a repeat is likely to be the same part. Lower the base rate so the league-wide number of
  injuries stays where it is, and prove it with a before/after count.
- **Rush him back:** your players only. A button on an injured player about halves the time left,
  then his risk is much higher for a few games.
- **Screen:** "Injury history: hamstring ×2, ankle" on the player card.
- **Where the rolls are:** soccer `injure()` and the match roll near it; baseball the daily loop
  that sets `p.injury`; hockey `rollInjuries`; football the `hurt` list in `02-world.js` (it has no
  body parts yet: pick one with a hash, not the RNG).

## Football
- [ ] Practice squads
- [ ] Contract restructures with dead money
- [ ] Real contract holdouts (today only a story event)

## Baseball
- [ ] Pitch counts and tired arms
- [ ] Minor-league options
- [ ] Rule 5 draft
- [ ] Umpire strike zones

## Hockey
- [ ] Offer sheets
- [ ] Salary arbitration
- [ ] Proper entry-level contracts

## Soccer
- [ ] Work permits
- [ ] Strict and lenient referees
- [ ] Weather and heavy pitches
