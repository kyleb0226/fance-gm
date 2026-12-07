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
