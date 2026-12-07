#!/usr/bin/env node
/*
 * Hockey competitive balance: how far apart do the clubs finish?
 *
 *   node lab/hockey-balance.js [seeds=8] [seasons=6]
 *   LAB_SRC=<folder holding a hockey/ copy> node lab/hockey-balance.js    # measure an older version
 *
 * Plays all-AI leagues (the user club on autoManage) and prints one row per career year, averaged
 * over the seeds. Use it before and after changing roster generation or the match engine.
 *
 * Real full NHL seasons, roughly, 2010-2025: best club about 56 wins on average (51 to 65),
 * 60+ only now and then, worst club 50-60 points, about 3.0 goals per team per game.
 */
const path = require("path");
const { loadGame } = require("./loader");

const SEEDS = +(process.argv[2] || 8);
const SEASONS = +(process.argv[3] || 6);
const ROOT = process.env.LAB_SRC || path.join(__dirname, "..");

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs) => Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)));

/** One season's standings boiled down to the numbers we compare. */
function summarise(A, G) {
  const wins = G.teams.map((t) => t.w).sort((a, b) => b - a);
  const points = G.teams.map((t) => t.pts).sort((a, b) => b - a);
  const goals = G.teams.reduce((s, t) => s + t.gf, 0) / G.teams.reduce((s, t) => s + t.gp, 0);
  return {
    topWins: wins[0],
    secondWins: wins[1],
    topPts: points[0],
    lastPts: points[points.length - 1],
    ptsSd: sd(points),
    goals,
    strSd: sd(G.teams.map((t) => A.teamStrength(G, t.id))),
  };
}

/** Runs the playoffs, draft and market, landing in next October. */
function finishYear(A, G) {
  let guard = 0;
  while (G.phase === "playoffs" && guard++ < 40) A.simPlayoffRound(G);
  while (G.phase === "offseason" && guard++ < 400) A.doOffseasonStep(G);
}

const A = loadGame(path.join(ROOT, "hockey"),
  ["newGame", "simDays", "simPlayoffRound", "doOffseasonStep", "teamStrength"], { quiet: true });

const byYear = Array.from({ length: SEASONS }, () => []);
for (let seed = 1; seed <= SEEDS; seed++) {
  const G = A.newGame(0, { seed, rules: { autoManage: "balanced" } });
  for (let year = 0; year < SEASONS; year++) {
    A.simDays(G, G.schedule.length);
    byYear[year].push(summarise(A, G));
    if (year < SEASONS - 1) finishYear(A, G);
  }
}

const keys = Object.keys(byYear[0][0]);
const show = (label, rows) => {
  const cells = keys.map((k) => mean(rows.map((r) => r[k])).toFixed(k === "goals" ? 2 : 1).padStart(10));
  console.log(label.padEnd(8) + cells.join(""));
};
console.log("year".padEnd(8) + keys.map((k) => k.padStart(10)).join(""));
byYear.forEach((rows, i) => show(String(i + 1), rows));
const all = byYear.flat();
show("all", all);
const top = all.map((r) => r.topWins).sort((a, b) => a - b);
console.log(`best club's wins: ${top[0]}-${top[top.length - 1]}, 60+ in ${top.filter((w) => w >= 60).length} of ${top.length} seasons`);
