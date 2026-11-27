#!/usr/bin/env node
/* The all-time bests across every simulated league, for the showcase page.
 *   node lab/showcase.js            → lab/results-show/showcase.json
 * Team records come from every honest league (no tanking arms) in results, results-v2 and
 * results-show. Player records come from results-show, the runs that captured highlights.
 * A league is named by game, arm and seed: "Gold Plan league 3". */
const fs = require("fs");
const path = require("path");
const DIRS = ["results", "results-v2", "results-show"].map((d) => path.join(__dirname, d));
const HONEST = new Set(["classic", "lottery", "gold", "date"]);
const ARM_NAME = { classic: "Classic", lottery: "Lottery", gold: "Gold Plan", date: "Gold-from-deadline" };
const runs = [];
DIRS.forEach((d) => {
  if (!fs.existsSync(d)) return;
  fs.readdirSync(d).filter((f) => /^(hockey|baseball)-.*\.json$/.test(f)).forEach((f) => {
    const r = JSON.parse(fs.readFileSync(path.join(d, f), "utf8"));
    if (!HONEST.has(r.arm)) return;
    r.src = path.basename(d);
    runs.push(r);
  });
});
// team names: fixed per game (hockey's TEAMS table; baseball generates without shuffling)
const NAMES = {};
runs.forEach((r) => { if (r.highlights && r.highlights.teams.length && !NAMES[r.game]) NAMES[r.game] = r.highlights.teams; });
const tName = (g, id) => (NAMES[g] && NAMES[g][id] ? NAMES[g][id].name : `Club ${id}`);
const lName = (r) => `${ARM_NAME[r.arm] || r.arm} league ${r.seed}${r.src === "results-show" ? "" : r.src === "results-v2" ? "b" : "a"}`;
const yr = (s) => 2026 + s;

const out = {};
for (const game of ["hockey", "baseball"]) {
  const G = runs.filter((r) => r.game === game);
  const T = { leagues: G.length, seasons: G.reduce((a, r) => a + r.seasons, 0) };
  const teamSeasons = [];
  const dyn = [], streaks = [], droughts = [], turns = [], threepeats = [];
  G.forEach((r) => {
    const L = lName(r);
    const ids = [...new Set(r.rows.map((x) => x.id))];
    r.rows.forEach((x) => teamSeasons.push({ league: L, team: tName(game, x.id), year: yr(x.s), pct: x.pct, pts: x.pts, w: x.w, gp: x.gp, champ: x.champ, po: x.po }));
    ids.forEach((id) => {
      const rs = r.rows.filter((x) => x.id === id).sort((a, b) => a.s - b.s);
      const titles = rs.filter((x) => x.champ).map((x) => x.s);
      if (titles.length) dyn.push({ league: L, team: tName(game, id), titles: titles.length, years: titles.map(yr), berths: rs.filter((x) => x.po).length });
      // consecutive titles
      let run = 0, best = 0, bestEnd = 0;
      rs.forEach((x) => { if (x.champ) { run++; if (run > best) { best = run; bestEnd = x.s; } } else run = 0; });
      if (best >= 2) threepeats.push({ league: L, team: tName(game, id), straight: best, from: yr(bestEnd - best + 1), to: yr(bestEnd) });
      // playoff streak / drought
      let p = 0, pb = 0, pe = 0, d = 0, db = 0, de = 0;
      rs.forEach((x) => { if (x.po) { p++; d = 0; if (p > pb) { pb = p; pe = x.s; } } else { d++; p = 0; if (d > db) { db = d; de = x.s; } } });
      streaks.push({ league: L, team: tName(game, id), seasons: pb, from: yr(pe - pb + 1), to: yr(pe) });
      droughts.push({ league: L, team: tName(game, id), seasons: db, from: yr(de - db + 1), to: yr(de) });
      for (let i = 1; i < rs.length; i++) turns.push({ league: L, team: tName(game, id), year: yr(rs[i].s), from: rs[i - 1].pct, to: rs[i].pct, jump: rs[i].pct - rs[i - 1].pct, champ: rs[i].champ });
    });
  });
  const by = (a, k, n, dir = -1) => a.slice().sort((x, y) => dir * (x[k] - y[k])).slice(0, n);
  T.bestSeasons = by(teamSeasons, "pct", 12);
  T.worstSeasons = by(teamSeasons, "pct", 8, 1);
  T.dynasties = by(dyn, "titles", 12);
  T.straightTitles = by(threepeats, "straight", 10);
  T.playoffStreaks = by(streaks, "seasons", 10);
  T.droughts = by(droughts, "seasons", 10);
  T.turnarounds = by(turns, "jump", 10);
  T.collapses = by(turns, "jump", 8, 1);
  // champion with the worst record
  T.cinderellas = by(teamSeasons.filter((x) => x.champ), "pct", 8, 1);
  T.bestNonChamps = by(teamSeasons.filter((x) => !x.champ), "pct", 6);

  // players: only runs with highlights
  const H = G.filter((r) => r.highlights);
  const P = { leagues: H.length };
  const lines = [], careers = [];
  H.forEach((r) => {
    const L = lName(r);
    r.highlights.lines.forEach((x) => lines.push({ ...x, league: L, team: tName(game, x.team), year: yr(x.s) }));
    r.highlights.careers.forEach((c) => careers.push({ ...c, league: L, teams: c.teams.map((t) => tName(game, t)), nAwards: Object.values(c.awards).reduce((a, b) => a + b, 0) }));
  });
  const uniq = (arr, key) => { const seen = new Set(); return arr.filter((x) => { const k = `${x.league}|${x.pid}|${x.year || ""}|${key}`; if (seen.has(k)) return false; seen.add(k); return true; }); };
  const cat = (c) => uniq(lines.filter((x) => x.cat === c), c);
  if (game === "hockey") {
    P.pointsSeasons = by(cat("pts"), "pts", 12);
    P.goalSeasons = by(cat("g"), "g", 12);
    P.goalieWins = by(cat("w"), "w", 8);
    P.goalieSvp = by(cat("svp"), "svp", 8);
    const sk = careers.filter((c) => c.pos !== "G");
    P.careerPoints = by(sk, "pts", 15);
    P.careerGoals = by(sk, "g", 10);
    P.careerGoalies = by(careers.filter((c) => c.pos === "G"), "w", 10);
  } else {
    P.hrSeasons = by(cat("hr"), "hr", 12);
    P.warHitSeasons = by(cat("warH"), "war", 10);
    P.avgSeasons = by(cat("avg"), "avg", 8);
    P.warPitSeasons = by(cat("warP"), "war", 10);
    P.eraSeasons = by(cat("era"), "era", 8, 1);
    P.kSeasons = by(cat("so"), "so", 8);
    P.winSeasons = by(cat("w"), "w", 8);
    const isP = (c) => c.out != null;
    P.careerWarHit = by(careers.filter((c) => !isP(c)), "war", 15);
    P.careerWarPit = by(careers.filter(isP), "war", 12);
    P.careerHR = by(careers.filter((c) => !isP(c)), "hr", 10);
  }
  P.mostDecorated = careers.slice().sort((a, b) => b.nAwards - a.nAwards || b.rings - a.rings).slice(0, 12);
  P.mostRings = by(careers, "rings", 8);
  out[game] = { teams: T, players: P };
}
const dest = path.join(__dirname, "results-show", "showcase.json");
fs.writeFileSync(dest, JSON.stringify(out));
console.log("wrote", dest, (fs.statSync(dest).size / 1024).toFixed(0) + " KB");
for (const g of Object.keys(out)) console.log(g, "team leagues", out[g].teams.leagues, "player leagues", out[g].players.leagues);
