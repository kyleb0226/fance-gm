#!/usr/bin/env node
/* Summarise lab/results into one table per game and lab/results/summary.json.
 *   node lab/analyze.js
 * Every number is computed per league and then averaged across leagues; ± is the standard error
 * across leagues, so it says how much the number would move with a different set of leagues. */
const fs = require("fs");
const path = require("path");
const dir = process.env.LAB_OUT || path.join(__dirname, "results");   // LAB_OUT=lab/results-v2 for the snapshot runs
const files = fs.readdirSync(dir).filter((f) => /^(hockey|baseball)-.*\.json$/.test(f));
const runs = files.map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
const ARM_ORDER = ["classic", "lottery", "gold", "classic-tank", "lottery-tank", "gold-tank", "gold-game", "date", "date-tank", "date-game"];
const by = {};
runs.forEach((r) => { ((by[r.game] = by[r.game] || {})[r.arm] = by[r.game][r.arm] || []).push(r); });

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const se = (a) => (a.length > 1 ? sd(a) / Math.sqrt(a.length - 1) : 0);
const corr = (xs, ys) => {
  const mx = mean(xs), my = mean(ys);
  let n = 0, dx = 0, dy = 0;
  xs.forEach((x, i) => { n += (x - mx) * (ys[i] - my); dx += (x - mx) ** 2; dy += (ys[i] - my) ** 2; });
  return n / Math.sqrt(dx * dy);
};

// Metrics for ONE league run. Seasons before WARM are skipped for the league-shape measures so
// the starting rosters wash out and the draft system has had time to matter.
const WARM = 4;
function leagueMetrics(r) {
  const S = r.seasons, rows = r.rows;
  const season = (s) => rows.filter((x) => x.s === s);
  const teams = [...new Set(rows.map((x) => x.id))];
  const m = {};
  // --- who the top picks go to
  const rankOf = (s, id) => season(s).slice().sort((a, b) => a.pct - b.pct).findIndex((x) => x.id === id) + 1; // 1 = worst
  const firsts = [], top3tank = [], firstTank = [], firstElimEarly = [];
  for (let s = 0; s < S; s++) {
    const rs = season(s).filter((x) => x.slot != null);
    const one = rs.find((x) => x.slot === 1);
    if (!one) continue;
    firsts.push(rankOf(s, one.id));
    if (rs.some((x) => x.tank)) {
      firstTank.push(one.tank ? 1 : 0);
      top3tank.push(rs.filter((x) => x.slot <= 3 && x.tank).length / 3);
    }
  }
  m.firstPickRecordRank = mean(firsts);
  m.firstPickToWorst3 = mean(firsts.map((k) => (k <= 3 ? 1 : 0)));
  m.firstPickToTanker = firstTank.length ? mean(firstTank) : null;
  m.top3ToTankers = top3tank.length ? mean(top3tank) : null;
  // --- tankers: what it cost and what it bought
  const tk = rows.filter((x) => x.tank);
  m.tankerPct = tk.length ? mean(tk.map((x) => x.pct)) : null;
  m.tankerSlot = tk.length ? mean(tk.filter((x) => x.slot).map((x) => x.slot)) : null;
  // the same-sized group of non-tanking clubs nearest the bottom, for comparison
  const nt = [];
  for (let s = 0; s < S; s++) {
    const rs = season(s); const nTank = rs.filter((x) => x.tank).length;
    if (!nTank) continue;
    rs.filter((x) => !x.tank && !x.po).sort((a, b) => a.pct - b.pct).slice(0, nTank).forEach((x) => nt.push(x));
  }
  m.bottomNonTankerSlot = nt.length ? mean(nt.filter((x) => x.slot).map((x) => x.slot)) : null;
  // --- effort once eliminated: win rate in games played after the night a club went out
  const out = rows.filter((x) => x.elim != null && x.aoGp > 0);
  const sum = (a, k) => a.reduce((t, x) => t + x[k], 0);
  m.postElimWinPct = out.length ? sum(out, "aoW") / sum(out, "aoGp") : null;
  const outT = out.filter((x) => x.tank), outN = out.filter((x) => !x.tank);
  m.postElimWinPctTankers = outT.length ? sum(outT, "aoW") / sum(outT, "aoGp") : null;
  m.postElimWinPctOthers = outN.length ? sum(outN, "aoW") / sum(outN, "aoGp") : null;
  m.elimFrac = out.length ? mean(out.map((x) => x.elim)) : null;
  // --- league shape (after warm-up)
  const late = rows.filter((x) => x.s >= WARM);
  m.paritySD = mean([...new Set(late.map((x) => x.s))].map((s) => sd(season(s).map((x) => x.pct))));
  const xs = [], ys = [];
  rows.forEach((x) => { if (x.s < WARM) return; const nx = rows.find((y) => y.id === x.id && y.s === x.s + 1); if (nx) { xs.push(x.pct); ys.push(nx.pct); } });
  m.yearToYearCorr = corr(xs, ys);
  // bottom-five escape: a bottom-five club in year y makes the playoffs within 3 years
  const esc = [];
  for (let s = WARM; s <= S - 4; s++) {
    season(s).slice().sort((a, b) => a.pct - b.pct).slice(0, 5).forEach((x) => {
      esc.push(rows.some((y) => y.id === x.id && y.s > s && y.s <= s + 3 && y.po) ? 1 : 0);
    });
  }
  m.bottom5Escape3y = mean(esc);
  // droughts: longest run of seasons without a playoff berth, per club (whole run)
  const droughts = teams.map((id) => { let best = 0, cur = 0; for (let s = 0; s < S; s++) { const x = rows.find((y) => y.id === id && y.s === s); if (x && x.po) cur = 0; else { cur++; best = Math.max(best, cur); } } return best; });
  m.longestDroughtAvg = mean(droughts);
  m.clubsWith10yrDrought = droughts.filter((d) => d >= 10).length;
  // champions
  const champs = rows.filter((x) => x.champ).map((x) => x.id);
  m.distinctChamps = new Set(champs).size;
  const cnt = {}; champs.forEach((c) => { cnt[c] = (cnt[c] || 0) + 1; });
  m.maxTitlesOneClub = Math.max(0, ...Object.values(cnt));
  // playoff concentration: share of all berths held by the top quarter of clubs
  const berths = teams.map((id) => late.filter((x) => x.id === id && x.po).length).sort((a, b) => b - a);
  m.top25pctBerthShare = berths.slice(0, Math.round(teams.length / 4)).reduce((a, b) => a + b, 0) / Math.max(1, berths.reduce((a, b) => a + b, 0));
  // --- the top-five picks: how good they became (picks old enough to have developed)
  const pk = r.picks.filter((p) => p.s <= S - 6 && p.best);
  m.top5PickBestOvr = mean(pk.map((p) => p.best));
  m.firstPickBestOvr = mean(pk.filter((p) => p.n === 1).map((p) => p.best));
  return m;
}

const summary = {};
const LABEL = {
  firstPickRecordRank: "#1 pick: holder's record rank (1 = worst)",
  firstPickToWorst3: "#1 pick goes to a bottom-3 record",
  firstPickToTanker: "#1 pick goes to a tanking club",
  top3ToTankers: "Top-3 picks held by tanking clubs",
  tankerPct: "Tanking clubs' win %",
  tankerSlot: "Tanking clubs' avg draft slot",
  bottomNonTankerSlot: "Honest bottom clubs' avg draft slot",
  postElimWinPct: "Win % after elimination (all out clubs)",
  postElimWinPctTankers: "  …tanking clubs",
  postElimWinPctOthers: "  …everyone else",
  elimFrac: "When clubs are eliminated (share of season)",
  paritySD: "Spread of win % (lower = more parity)",
  yearToYearCorr: "Year-to-year record correlation (lower = more churn)",
  bottom5Escape3y: "Bottom-5 club makes playoffs within 3 yrs",
  longestDroughtAvg: "Avg club's longest playoff drought (yrs)",
  clubsWith10yrDrought: "Clubs with a 10+ yr drought (per league)",
  distinctChamps: "Different champions in 20 yrs",
  maxTitlesOneClub: "Most titles by one club",
  top25pctBerthShare: "Playoff berths held by the top quarter",
  top5PickBestOvr: "Top-5 picks: best rating reached",
  firstPickBestOvr: "#1 picks: best rating reached",
};
const PCT = new Set(["firstPickToWorst3", "firstPickToTanker", "top3ToTankers", "tankerPct", "postElimWinPct", "postElimWinPctTankers", "postElimWinPctOthers", "bottom5Escape3y", "top25pctBerthShare", "elimFrac"]);
for (const game of Object.keys(by)) {
  const arms = Object.keys(by[game]).sort((a, b) => ARM_ORDER.indexOf(a) - ARM_ORDER.indexOf(b));
  summary[game] = {};
  for (const arm of arms) {
    const per = by[game][arm].map(leagueMetrics);
    const agg = {};
    Object.keys(LABEL).forEach((k) => {
      const v = per.map((p) => p[k]).filter((x) => x != null && !Number.isNaN(x));
      agg[k] = v.length ? { mean: mean(v), se: se(v), n: v.length } : null;
    });
    summary[game][arm] = { leagues: per.length, seasons: by[game][arm][0].seasons, ...agg };
  }
  // print
  console.log(`\n=== ${game.toUpperCase()} (${arms.map((a) => `${a} ×${summary[game][a].leagues}`).join(", ")})`);
  const w = 46;
  console.log("".padEnd(w) + arms.map((a) => a.padStart(14)).join(""));
  Object.keys(LABEL).forEach((k) => {
    const cells = arms.map((a) => {
      const c = summary[game][a][k]; if (!c) return "—".padStart(14);
      const f = PCT.has(k) ? `${(c.mean * 100).toFixed(1)}%` : c.mean.toFixed(k === "yearToYearCorr" || k === "paritySD" ? 3 : 1);
      return f.padStart(14);
    });
    console.log(LABEL[k].padEnd(w).slice(0, w) + cells.join(""));
  });
}
fs.writeFileSync(path.join(dir, "summary.json"), JSON.stringify({ labels: LABEL, pct: [...PCT], summary }, null, 1));
