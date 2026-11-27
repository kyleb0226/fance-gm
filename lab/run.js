#!/usr/bin/env node
/* Run every arm × seed for one or both games in parallel child processes.
 *   node lab/run.js [hockey|baseball|both] [leagues=8] [seasons=20] [workers=7]
 * Results land in lab/results/<game>-<arm>-<seed>.json; existing files are skipped, so an
 * interrupted run picks up where it left off. */
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const [, , which = "both", L = "8", S = "20", W = "7", only] = process.argv;   // only = comma list of arms
const ARMS = {
  hockey: ["classic", "gold", "classic-tank", "gold-tank", "gold-game", "date", "date-tank", "date-game"],
  baseball: ["classic", "lottery", "gold", "classic-tank", "lottery-tank", "gold-tank", "gold-game", "date", "date-tank", "date-game"],
};
const out = process.env.LAB_OUT || path.join(__dirname, "results");
fs.mkdirSync(out, { recursive: true });
const jobs = [];
for (const game of which === "both" ? ["hockey", "baseball"] : [which])
  for (let seed = 1; seed <= +L; seed++)
    for (const arm of ARMS[game].filter((a) => !only || only.split(",").includes(a))) {
      const f = path.join(out, `${game}-${arm}-${seed}.json`);
      if (!fs.existsSync(f)) jobs.push({ game, arm, seed, f });
    }
console.log(`${jobs.length} jobs, ${W} at a time`);
let running = 0, done = 0, failed = 0; const t0 = Date.now();
function next() {
  while (running < +W && jobs.length) {
    const j = jobs.shift(); running++;
    const c = spawn(process.execPath, [path.join(__dirname, "sim.js"), j.game, j.arm, String(j.seed), S, j.f], { stdio: ["ignore", "ignore", "pipe"] });
    let err = ""; c.stderr.on("data", (d) => { err += d; });
    c.on("exit", (code) => {
      running--; done++;
      if (code !== 0) { failed++; console.log(`FAIL ${j.game} ${j.arm} ${j.seed}: ${err.split("\n").filter((l) => !/BABEL/.test(l)).slice(0, 6).join(" | ")}`); }
      else console.log(`ok ${done} ${j.game} ${j.arm} seed ${j.seed} (${((Date.now() - t0) / 60000).toFixed(1)} min)`);
      if (!jobs.length && !running) console.log(`finished: ${done - failed} ok, ${failed} failed`);
      next();
    });
  }
}
next();
