# Weekly challenge: progress (Dec 7 2026)

Session may be cut off by the weekly Claude limit. Pick up at the first unticked box.

## Design
- `shared/weekly.js` (one file for all four games): ISO week, seed, seeded `Math.random` during
  setup only, result text, and the menu card + in-game banner. `build.js` inlines it into each game.
- Each game adds a `WEEKLY CHALLENGE` section: build the seeded setup, judge the season.
- The challenge is saved under its own key (`pgweekly_*`), never in a save slot or the slot list.
- One season, one goal. The result locks when the season ends; share it as text.

## Steps
- [x] shared/weekly.js + build.js
- [x] soccer: setup, save routing, UI, harness check `weekly`
- [x] baseball
- [x] hockey
- [x] football (edit `football/src/`, then `node football/tools/assemble.js`)
- [x] browser check at http://127.0.0.1:8150/
- [x] all four harnesses pass (soccer 326, baseball 228, hockey 1804, football 215), docs, local commits
- [ ] push to main: waiting for Kyle (public deploy; see ~/SETUP-TODO.md)
