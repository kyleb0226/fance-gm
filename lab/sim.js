#!/usr/bin/env node
/*
 * Draft-order lab: one simulated league under one draft system, many seasons.
 *
 *   node lab/sim.js <hockey|baseball> <arm> <seed> <seasons> <outfile>
 *
 * Arms (draft order × AI behaviour):
 *   classic        the game's own order (hockey: lottery; baseball: strict reverse), honest AI
 *   lottery        baseball only: its optional draft lottery, honest AI
 *   gold           Gold Plan draft order, honest AI
 *   classic-tank   classic order; the bottom clubs at the 40% mark shut down their stars for the
 *                  rest of the year (the tank the classic order rewards)
 *   lottery-tank   baseball only: same tank under its lottery
 *   gold-tank      Gold Plan; the same clubs tank the same way, all year (a tank that ignores the rule)
 *   gold-game      Gold Plan; the same clubs tank only UNTIL they are mathematically eliminated,
 *                  then bring everyone back to rack up Gold points (the way to game the Gold Plan)
 *   date           Gold Plan counted from the trade deadline for every club (goldFrom "deadline")
 *   date-tank      that, with the same clubs tanking all year
 *   date-game      that, with the clubs tanking from the 40% mark until the deadline, then playing
 *                  to win (the closest thing to gaming the deadline version)
 *
 * Every club is AI-run (hockey: the user club on autoManage; baseball: a phantom user club so all
 * thirty real clubs run themselves). A "shut down" star is marked hurt for the rest of the regular
 * season and handed back at its end, so he is a normal player again next year.
 *
 * Output: one JSON object with a row per club per season.
 */
const path = require("path");
const fs = require("fs");
const { loadGame } = require("./loader");

const [, , game, arm, seedArg, seasonsArg, outfile] = process.argv;
const SEED = +seedArg, SEASONS = +seasonsArg;
// LAB_SRC points at a frozen copy of the game folders (lab/snapshot) so a run is not affected by
// someone editing the live game halfway through it.
const ROOT = process.env.LAB_SRC || path.join(__dirname, "..");
const GOLD = /^(gold|date)/.test(arm);
const GOLD_FROM = /^date/.test(arm) ? "deadline" : "elim";
const LOTTERY = /^lottery/.test(arm);
const TANK = /-tank$/.test(arm) ? "all" : arm === "gold-game" ? "until-out" : arm === "date-game" ? "until-deadline" : null;
const TANK_AT = 0.4;          // decide who tanks 40% of the way into the season
const TANKERS = 6;            // the bottom six clubs by record at that point
const rows = [];
const picks = [];             // #1..#5 picks each year: who, and where they finished
/* Highlights for the showcase: each season's best individual lines, award winners and the champion,
   plus running career totals per player (kept here because the game prunes retired players). */
const HL = { teams: [], seasons: [], lines: [], careers: {} };
const top = (arr, key, n, dir = -1) => arr.slice().sort((a, b) => dir * (a[key] - b[key])).slice(0, n);
function careerOf(pid, base) { return HL.careers[pid] || (HL.careers[pid] = { pid, ...base, seasons: 0, awards: {}, rings: 0, teams: [] }); }
function addAward(pid, name, award) { if (pid == null || !HL.careers[pid]) return; const c = HL.careers[pid]; c.awards[award] = (c.awards[award] || 0) + 1; }

/* ------------------------------------------------------------------ hockey */
function runHockey() {
  const A = loadGame(path.join(ROOT, "hockey"), [
    "newGame", "simDay", "simPlayoffRound", "autoDraft", "aiFreeAgency", "startNextSeason",
    "clinchState", "inPlayoffs", "teamStrength", "rosterOf", "ovrOf", "deadlineDay", "TEAMS",
  ], { quiet: true });
  const G = A.newGame(0, { seed: SEED, rules: { autoManage: "balanced", goldPlan: GOLD, goldFrom: GOLD_FROM } });
  for (let s = 0; s < SEASONS; s++) {
    const year = G.year;
    const strength = G.teams.map((t) => A.teamStrength(G, t.id));
    const elimDay = {}, afterOut = {}, tankers = new Set(), shut = [];
    const len = G.schedule.length;
    let guard = 0;
    while (G.phase === "regular" && guard++ < 400) {
      // the tank decision
      if (TANK && G.day === Math.floor(len * TANK_AT)) {
        const pp = (t) => t.pts / Math.max(1, 2 * t.gp);
        G.teams.slice().sort((a, b) => pp(a) - pp(b)).slice(0, TANKERS).forEach((t) => {
          tankers.add(t.id);
          const roster = A.rosterOf(G, t.id).filter((p) => !(p.inj > 0) && !p.farm);
          const sk = roster.filter((p) => p.pos !== "G").sort((a, b) => A.ovrOf(b) - A.ovrOf(a)).slice(0, 3);
          const gl = roster.filter((p) => p.pos === "G").sort((a, b) => A.ovrOf(b) - A.ovrOf(a)).slice(0, 1);
          [...sk, ...gl].forEach((p) => { p.inj = 999; p.injDesc = "shut down"; p.injGames = 0; p._tankTeam = t.id; shut.push(p); });
          t.lines = null;
        });
      }
      if (TANK === "until-deadline" && G.day === A.deadlineDay(G)) unshutHockey(G, shut, null);
      const before = G.teams.map((t) => ({ w: t.w, gp: t.gp }));
      A.simDay(G);
      if (G.phase !== "regular") break;
      const cs = A.clinchState(G);
      G.teams.forEach((t) => {
        const b = before[t.id];
        if (elimDay[t.id] != null) {             // games played AFTER the night he went out
          const a = afterOut[t.id];
          a.gp += t.gp - b.gp; a.w += t.w - b.w;
        } else if (cs[t.id] && cs[t.id].eliminated) {
          elimDay[t.id] = G.day; afterOut[t.id] = { gp: 0, w: 0, frac: G.day / len };
          if (TANK === "until-out" && tankers.has(t.id)) unshutHockey(G, shut, t.id);
        }
      });
    }
    unshutHockey(G, shut, null);
    if (!HL.teams.length) HL.teams = A.TEAMS.map((t, i) => ({ id: i, name: `${t.city} ${t.name}`, abbr: t.abbr }));
    {
      const nm = (p) => `${p.fn} ${p.ln}`;
      const sk = [], gk = [];
      Object.values(G.players).forEach((p) => {
        const z = p.season; if (!z || !z.gp || p.teamId == null || p.farm) return;
        if (p.pos === "G") {
          if ((z.starts || z.gp) < 25) { /* backup */ } else gk.push({ s, pid: p.id, name: nm(p), team: p.teamId, age: p.age, gp: z.gp, w: z.w || 0, so: z.so || 0, svp: z.sa ? z.sv / z.sa : 0, gaa: z.toi ? (z.ga * 60) / z.toi : 0 });
          const c = careerOf(p.id, { name: nm(p), pos: "G", gp: 0, w: 0, so: 0, sa: 0, sv: 0, first: year });
          c.seasons++; c.gp += z.gp; c.w += z.w || 0; c.so += z.so || 0; c.sa += z.sa || 0; c.sv += z.sv || 0; c.last = year; c.age = p.age;
          if (!c.teams.includes(p.teamId)) c.teams.push(p.teamId);
        } else {
          sk.push({ s, pid: p.id, name: nm(p), pos: p.pos, team: p.teamId, age: p.age, gp: z.gp, g: z.g || 0, a: z.a || 0, pts: (z.g || 0) + (z.a || 0), pm: z.pm || 0 });
          const c = careerOf(p.id, { name: nm(p), pos: p.pos, gp: 0, g: 0, a: 0, pts: 0, first: year });
          c.seasons++; c.gp += z.gp; c.g += z.g || 0; c.a += z.a || 0; c.pts += (z.g || 0) + (z.a || 0); c.last = year; c.age = p.age;
          if (!c.teams.includes(p.teamId)) c.teams.push(p.teamId);
        }
      });
      HL.lines.push(...top(sk, "pts", 5).map((x) => ({ ...x, cat: "pts" })), ...top(sk, "g", 5).map((x) => ({ ...x, cat: "g" })),
        ...top(gk, "w", 3).map((x) => ({ ...x, cat: "w" })), ...top(gk, "svp", 3).map((x) => ({ ...x, cat: "svp" })));
      const aw = G.awards && G.awards.year === year ? G.awards : {};
      const AW = { mvp: "MVP", scoring: "Scoring title", goals: "Goal title", defence: "Best defenceman", goalie: "Best goalie", rookie: "Rookie of the Year" };
      Object.entries(AW).forEach(([k, label]) => addAward(aw[k], null, label));
      HL.seasons.push({ s, year, awards: Object.fromEntries(Object.keys(AW).map((k) => [k, aw[k] != null && HL.careers[aw[k]] ? { pid: aw[k], name: HL.careers[aw[k]].name } : null])) });
    }
    guard = 0;
    while (G.phase === "playoffs" && guard++ < 12) A.simPlayoffRound(G);
    {
      const h = (G.history || []).find((x) => x.year === year);
      const champ = h ? h.champion : null;
      HL.seasons[HL.seasons.length - 1].champ = champ;
      if (champ != null) Object.values(G.players).forEach((p) => { if (p.teamId === champ && HL.careers[p.id]) HL.careers[p.id].rings++; });
    }
    // draft order is set by now (buildDraftClass runs at the end of the postseason)
    const order = G.draftYear === year ? G.draftOrder.slice() : null;
    G.teams.forEach((t) => {
      const sz = t.seasons[t.seasons.length - 1] || {};
      rows.push({
        s, id: t.id, pct: t.pts / Math.max(1, 2 * t.gp), pts: t.pts, gp: t.gp,
        po: !!sz.playoffs, champ: !!sz.cup, str: +strength[t.id].toFixed(2),
        tank: tankers.has(t.id), elim: elimDay[t.id] != null ? +afterOut[t.id].frac.toFixed(3) : null,
        aoGp: afterOut[t.id] ? afterOut[t.id].gp : 0, aoW: afterOut[t.id] ? afterOut[t.id].w : 0,
        slot: order ? order.indexOf(t.id) + 1 : null,
      });
    });
    A.autoDraft(G, false);
    // the top five draftees: who took them (by original slot) — read back from the draft log
    (G.draftLog || []).filter((d) => d.round === 1 && d.pick <= 5).forEach((d) => {
      const p = G.players[d.pid];
      picks.push({ s, n: d.pick, team: order ? order[d.pick - 1] : null, pid: d.pid, pot: p ? p.pot : null });
    });
    A.aiFreeAgency(G);
    A.startNextSeason(G);
    picks.forEach((pk) => { const p = G.players[pk.pid]; if (p) pk.best = Math.max(pk.best || 0, A.ovrOf(p)); });
  }
  // how the top picks turned out: their best overall rating by the end of the run
  picks.forEach((pk) => { const p = G.players[pk.pid]; pk.endOvr = p ? A.ovrOf(p) : null; pk.endAge = p ? p.age : null; });
}
function unshutHockey(G, shut, teamId) {
  shut.forEach((p) => {
    if (p.injDesc !== "shut down") return;
    if (teamId != null && p._tankTeam !== teamId) return;
    p.inj = 0; p.injDesc = ""; p.injGames = 0; p.rust = 0; p.rustFrom = 0; p.ltir = false; delete p._tankTeam;
    if (p.teamId != null && G.teams[p.teamId]) G.teams[p.teamId].lines = null;
  });
}

/* ---------------------------------------------------------------- baseball */
function runBaseball() {
  const A = loadGame(path.join(ROOT, "baseball"), [
    "newGame", "simDay", "activeSeriesList", "seriesLenFor", "playoffSeriesGame", "buildNextRound",
    "processOffseason", "autoDraftAll", "startNewSeason", "goldEliminated", "pct", "playoffSeeds", "warOf", "leagueWarCtx", "isMlbId",
  ], { quiet: true });
  const G = A.newGame(0, { seed: SEED, rules: { goldPlan: GOLD, goldFrom: GOLD_FROM, draftLottery: LOTTERY } });
  // A phantom user club: G.teams[-1] is reachable by index but invisible to every loop over the
  // league, so all thirty real clubs are run by the AI (the user club otherwise lets its own
  // players walk every winter and finishes last for ever).
  const ghost = JSON.parse(JSON.stringify(G.teams[0]));
  Object.assign(ghost, { id: -1, abbr: "---", name: "Nobody", lineup: [], rotation: [], bullpen: [], pos: {},
    history: [], w: 0, l: 0, academy: null });
  G.teams[-1] = ghost; G.userTeamId = -1;
  const ovr = (p) => p.ovr || 0;
  for (let s = 0; s < SEASONS; s++) {
    const season = G.season;
    const strength = G.teams.map((t) => {
      const r = Object.values(G.players).filter((p) => p.teamId === t.id).map(ovr).sort((a, b) => b - a).slice(0, 26);
      return r.reduce((a, b) => a + b, 0) / Math.max(1, r.length);
    });
    const elimDay = {}, afterOut = {}, tankers = new Set(), shut = [];
    const len = G.schedule.length;
    let guard = 0;
    while (G.phase === "regular" && guard++ < 400) {
      if (TANK && G.day === Math.floor(len * TANK_AT)) {
        G.teams.slice().sort((a, b) => A.pct(a) - A.pct(b)).slice(0, TANKERS).forEach((t) => {
          tankers.add(t.id);
          const roster = Object.values(G.players).filter((p) => p.teamId === t.id && !p.injury);
          const hit = roster.filter((p) => !p.isP).sort((a, b) => ovr(b) - ovr(a)).slice(0, 3);
          const sp = roster.filter((p) => p.isP && p.pos === "SP").sort((a, b) => ovr(b) - ovr(a)).slice(0, 2);
          [...hit, ...sp].forEach((p) => { p.injury = { days: 999, desc: "shut down", season: G.season }; p._tankTeam = t.id; shut.push(p); });
        });
      }
      if (TANK === "until-deadline" && G.day === G.tradeDeadline) unshutBaseball(shut, null);
      const before = G.teams.map((t) => ({ w: t.w, g: t.w + t.l }));
      A.simDay(G);
      if (G.phase !== "regular") break;
      if (G.day < 20) continue;
      const out = A.goldEliminated(G);
      G.teams.forEach((t) => {
        const b = before[t.id];
        if (elimDay[t.id] != null) { const a = afterOut[t.id]; a.gp += (t.w + t.l) - b.g; a.w += t.w - b.w; }
        else if (out[t.id]) {
          elimDay[t.id] = G.day; afterOut[t.id] = { gp: 0, w: 0, frac: G.day / len };
          if (TANK === "until-out" && tankers.has(t.id)) unshutBaseball(shut, t.id);
        }
      });
    }
    unshutBaseball(shut, null);
    if (!HL.teams.length) HL.teams = G.teams.map((t) => ({ id: t.id, name: t.name, abbr: t.abbr }));
    {
      const ctx = A.leagueWarCtx(G, "MLB");
      const hit = [], pit = [];
      const sc = (G.schedule.length ? 1 : 1) * ((G.rules && G.rules.seasonLen) || 162) / 162;
      Object.values(G.players).forEach((p) => {
        if (!A.isMlbId(p.teamId)) return;
        const z = p.stats; if (!z || !z.G) return;
        let war = 0; try { war = +A.warOf(p, ctx, z).toFixed(1); } catch (e) {}
        if (!p.isP) {
          if (z.PA >= 300 * sc) hit.push({ s, pid: p.id, name: p.name, pos: p.pos, team: p.teamId, age: p.age, hr: z.HR, rbi: z.RBI, sb: z.SB, h: z.H, avg: z.AB ? z.H / z.AB : 0, war });
          const c = careerOf(p.id, { name: p.name, pos: p.pos, g: 0, h: 0, ab: 0, hr: 0, rbi: 0, sb: 0, war: 0, first: season });
          c.seasons++; c.g += z.G; c.h += z.H; c.ab += z.AB; c.hr += z.HR; c.rbi += z.RBI; c.sb += z.SB || 0; c.war = +(c.war + war).toFixed(1); c.last = season; c.age = p.age;
          if (!c.teams.includes(p.teamId)) c.teams.push(p.teamId);
        } else {
          if (z.OUT >= 300 * sc) pit.push({ s, pid: p.id, name: p.name, pos: p.pos, team: p.teamId, age: p.age, w: z.W, so: z.SO, sv: z.SV || 0, era: z.OUT ? (z.ER * 27) / z.OUT : 99, ip: z.OUT / 3, war });
          const c = careerOf(p.id, { name: p.name, pos: p.pos, g: 0, w: 0, l: 0, so: 0, sv: 0, out: 0, er: 0, war: 0, first: season });
          c.seasons++; c.g += z.G; c.w += z.W; c.l += z.L || 0; c.so += z.SO; c.sv += z.SV || 0; c.out += z.OUT; c.er += z.ER; c.war = +(c.war + war).toFixed(1); c.last = season; c.age = p.age;
          if (!c.teams.includes(p.teamId)) c.teams.push(p.teamId);
        }
      });
      HL.lines.push(...top(hit, "hr", 5).map((x) => ({ ...x, cat: "hr" })), ...top(hit, "war", 5).map((x) => ({ ...x, cat: "warH" })), ...top(hit, "avg", 3).map((x) => ({ ...x, cat: "avg" })),
        ...top(pit, "w", 3).map((x) => ({ ...x, cat: "w" })), ...top(pit.filter((x) => x.ip >= 150 * sc), "era", 3, 1).map((x) => ({ ...x, cat: "era" })),
        ...top(pit, "so", 3).map((x) => ({ ...x, cat: "so" })), ...top(pit, "war", 5).map((x) => ({ ...x, cat: "warP" })));
      const A2 = { awards: {} };
      ["Empire", "Pioneer"].forEach((lg) => {
        const L = G.awards && G.awards.season === season && G.awards.leagues ? G.awards.leagues[lg] : null; if (!L) return;
        [["mvp", "MVP"], ["cy", "Cy Young"], ["roy", "Rookie of the Year"]].forEach(([k, label]) => {
          if (L[k] && L[k].id != null) { addAward(L[k].id, L[k].name, label); A2.awards[`${k}-${lg}`] = { pid: L[k].id, name: L[k].name }; }
        });
      });
      HL.seasons.push({ s, year: season, awards: A2.awards });
    }
    guard = 0;
    while (G.phase === "playoffs" && guard++ < 300) {
      const act = A.activeSeriesList(G.playoffs); if (!act.length) break;
      const bo = A.seriesLenFor(G, G.playoffs.round);
      act.forEach((x) => { if (!x.done) A.playoffSeriesGame(G, x, bo); });
      if (act.every((x) => x.done)) A.buildNextRound(G);
    }
    const field = G.rules && G.rules.playoffTeams || 5;
    const inField = new Set([...A.playoffSeeds(G.teams, "Empire", field), ...A.playoffSeeds(G.teams, "Pioneer", field)].map((t) => t.id));
    const champ = G.champion ? G.champion.id : null;
    HL.seasons[HL.seasons.length - 1].champ = champ;
    if (champ != null) Object.values(G.players).forEach((p) => { if (p.teamId === champ && HL.careers[p.id]) HL.careers[p.id].rings++; });
    const snap = G.teams.map((t) => ({ w: t.w, l: t.l }));
    A.processOffseason(G);
    const order = (G.draftPicks || []).filter((p) => p.round === 1).map((p) => p.orig);
    G.teams.forEach((t) => {
      const r = snap[t.id];
      rows.push({
        s, id: t.id, pct: r.w / Math.max(1, r.w + r.l), w: r.w, gp: r.w + r.l,
        po: inField.has(t.id), champ: t.id === champ, str: +strength[t.id].toFixed(2),
        tank: tankers.has(t.id), elim: elimDay[t.id] != null ? +afterOut[t.id].frac.toFixed(3) : null,
        aoGp: afterOut[t.id] ? afterOut[t.id].gp : 0, aoW: afterOut[t.id] ? afterOut[t.id].w : 0,
        slot: order.indexOf(t.id) + 1 || null,
      });
    });
    const firstFive = (G.draftPicks || []).slice(0, 5).map((p) => p.orig);
    const before = new Set(Object.keys(G.players));
    const classIds = G.draftClass.slice();
    A.autoDraftAll(G);
    // who each of the first five picks took: the draftee stamped with that overall number
    classIds.map((id) => G.players[id]).filter((p) => p && p.draftInfo && p.draftInfo.overall <= 5).forEach((p) => {
      picks.push({ s, n: p.draftInfo.overall, team: firstFive[p.draftInfo.overall - 1], pid: p.id, pot: p.pot });
    });
    A.startNewSeason(G);
    if (season === G.season) throw new Error("season did not roll over");
    picks.forEach((pk) => { const p = G.players[pk.pid]; if (p) pk.best = Math.max(pk.best || 0, p.ovr || 0); });
  }
  picks.forEach((pk) => { const p = G.players[pk.pid]; pk.endOvr = p ? p.ovr : null; pk.endAge = p ? p.age : null; pk.peak = p ? p.peakOvr || null : null; });
}
function unshutBaseball(shut, teamId) {
  shut.forEach((p) => {
    if (!p.injury || p.injury.desc !== "shut down") return;
    if (teamId != null && p._tankTeam !== teamId) return;
    delete p.injury; delete p._tankTeam;
  });
}

const t0 = Date.now();
if (game === "hockey") runHockey(); else if (game === "baseball") runBaseball();
else throw new Error("game must be hockey or baseball");
const careers = Object.values(HL.careers).filter((c) => c.seasons >= 3);
const keep = new Set();
const score = game === "hockey" ? [(c) => c.pts || 0, (c) => c.g || 0, (c) => c.w || 0, (c) => Object.values(c.awards).reduce((a, b) => a + b, 0) * 10 + c.rings]
  : [(c) => (c.pos && /P$/.test(c.pos) ? -1 : c.war), (c) => (c.pos && /P$/.test(c.pos) ? c.war : -1), (c) => c.hr || 0, (c) => c.w || 0, (c) => Object.values(c.awards).reduce((a, b) => a + b, 0) * 10 + c.rings];
score.forEach((f) => careers.slice().sort((a, b) => f(b) - f(a)).slice(0, 25).forEach((c) => keep.add(c)));
const highlights = { teams: HL.teams, seasons: HL.seasons, lines: HL.lines, careers: [...keep] };
fs.writeFileSync(outfile, JSON.stringify({ game, arm, seed: SEED, seasons: SEASONS, ms: Date.now() - t0, rows, picks, highlights }));
