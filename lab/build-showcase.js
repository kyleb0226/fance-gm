#!/usr/bin/env node
/* Fill lab/showcase-template.html with lab/results-show/showcase.json and the draft-experiment
 * numbers, and write lab/showcase.html (the page that gets published).
 *   node lab/showcase.js && node lab/build-showcase.js */
const fs = require("fs"), path = require("path");
const L = (p) => JSON.parse(fs.readFileSync(path.join(__dirname, p), "utf8"));
const data = L("results-show/showcase.json");
const sum = { hockey: L("results/summary.json").summary.hockey, baseball: L("results-v2/summary.json").summary.baseball };
const ARMS = [
  ["classic-tank", (g) => (g === "hockey" ? "Lottery (today)" : "Worst record first (today)")],
  ["gold-tank", () => "Gold Plan, tank all year"],
  ["gold-game", () => "Gold Plan, tank until eliminated"],
  ["date-tank", () => "Gold from deadline, tank all year"],
  ["date-game", () => "Gold from deadline, tank until deadline"],
];
const draft = {};
for (const g of ["hockey", "baseball"]) draft[g] = ARMS.filter(([a]) => sum[g][a] && sum[g][a].firstPickToTanker)
  .map(([a, label]) => ({ label: label(g), v: +sum[g][a].firstPickToTanker.mean.toFixed(3) }));
const tpl = fs.readFileSync(path.join(__dirname, "showcase-template.html"), "utf8");
const html = tpl.replace("/*DATA*/null", JSON.stringify(data)).replace("/*DRAFT*/null", JSON.stringify(draft));
fs.writeFileSync(path.join(__dirname, "showcase.html"), html);
console.log("wrote lab/showcase.html", (html.length / 1024).toFixed(0) + " KB", JSON.stringify(draft));
