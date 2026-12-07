#!/usr/bin/env node
/*
 * Headless sim harness for Fance GM — Soccer.
 *
 * The whole game is one <script type="text/babel-src"> block inside index.html.
 * This pulls that block out, transpiles it with the vendored Babel, and runs it in
 * a Node vm context with just enough browser shim (localStorage / IndexedDB /
 * document / React) that the module-level code can execute. The UI components are
 * never rendered — we only reach in and call the simulation functions.
 *
 * Usage:
 *   node tools/simtest.js            # run every check
 *   node tools/simtest.js season     # just the full-season invariants
 *
 * Add a case to CHECKS to cover a new rule.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");

// Everything the checks below need to reach inside the app bundle. Top-level
// `const`/`let` don't become vm globals, so these are published via an epilogue.
const EXPORTS = [
  "weeklyNewGame", "weeklyBrief", "weeklyProgress", "saveGame", "listSlots",
  "joinChance", "willJoin", "joinClubLevel", "joinRoll", "clubStrength",
  "agentOf", "agentRelation", "agentOffer", "agentRelease", "agentsSeasonDrift", "agentAskMult",
  "agentChanceShift", "signFreeAgent",
  "playerHonours",
  "newGame", "migrate", "simRound", "buildCalendar", "buildSchedule", "divRounds", "scaleSpecials",
  "rules", "setRule", "ruleValue", "applyPendingRules", "RULES_DEFAULT", "STRUCTURAL_RULES",
  "DIFFICULTIES", "diff", "tableFor", "leaguePos", "transferWindowOpen",
  "COUNTRIES", "NUM_DIVS", "personalityOf", "PERSONALITIES", "answerPresser", "pickPresser",
  "shuffleSquads", "wageBill", "startNextSeason",
  "simMatch",
  "computeAwards", "ballot", "voteAward", "backfillVotes", "awardPool", "leagueBallots",
  "careerWithLive", "awardLines", "honourLines", "cmpGroup", "CMP_AXES", "brightOf",
  "whatIfReplay", "whatIfCtx", "whatIfSide", "whatIfSquad", "whatIfSeed", "whatIfRearrange", "whatIfFill", "WHATIF_N",
  "seasonCardData", "seasonCardFile", "setRng", "mulberry32", "rint",
  "openRuleVote", "resolveRuleVote", "castRuleVote", "RULE_BALLOT",
  "runLeaguePlayoffs", "runSpareggi", "leagueFormat", "divZones", "formatNotes", "LEAGUE_FORMATS", "isRelegated", "lgRule", "setRule",
  "targetSizes", "resizeMoves", "relocationOptions", "relocateClub", "realClubs", "REAL_CLUBS", "realSize", "ALL_CLUB_DEFS", "CLUBS_V", "divCount", "initCups",
  "lobbyBallot", "applyRevShare", "startCampaign", "withdrawCampaign", "voteInfluence", "voteOfficeRows", "voteCashPrice", "voteCanPay",
  // Football Manager layer (Dec 2026)
  "inboxList", "inboxAdd", "inboxReply", "inboxSync", "inboxBlocking", "inboxWaiting", "inboxUnread",
  "inboxRequest", "inboxPresser", "offerById", "generateTransferOffers", "INBOX_MAX",
  "fmMods", "tacticMods", "fmNoise", "liveInit", "livePlaySpan", "liveFinish", "applyTeamTalk", "liveBoosts",
  "talkContext", "setOppInstr", "nextUserFixture", "dangerMan", "markedShare", "oppReport", "inboxOppReport",
  "SHOUTS", "TEAM_TALKS", "LIVE_STOPS", "ensureXI", "liveMomentsBetween",
  "assignStatuses", "statusCheck", "answerPlaytime", "judgePromises", "chatWithPlayer", "teamLeaders",
  "dressingRoomWeek", "xiCohesion", "trainingWeek", "fmDevMult", "fmInjuryMult", "learnablePositions",
  "fmFocusGrowth", "setSlotRole", "rolesEffect", "roleFit", "ROLES", "roleGroup", "mentalOf", "fm20",
  "userSeniors", "startShare", "SQUAD_STATUS", "setStatus", "FORMATIONS",
  "staffMarket", "hireStaff", "releaseStaff", "staffOf", "coachWageBill", "coachLvl", "COACH_WAGE", "ensureStaffPeople",
  "staffWeek", "youthIntake", "scoutingOf", "scoutCount", "toggleScoutAssign", "requestScoutReport", "scoutingWeek",
  "scoutConf", "syncScoutKnow", "toggleShortlist", "scoutReport", "injure",
  "managerOf", "repLabel", "startCourse", "courseWeek", "badgeRespect", "repSeasonEnd", "natPicked", "toggleNatPick",
  "eligibleNationals", "visionOf", "visionCheck", "visionSeasonEnd", "askBoard", "interviewAndTakeJob", "clubAsk",
  "bidWorth", "answerBid", "termsDemand", "completeSigning", "settleTransferDebts", "deadlineJustPassed", "clubStrength",
  "monthlyAwards", "inboxMindGames", "answerMindGame", "intakeQuality", "intakeStandout", "youthWeek", "reserveGrowth",
  "logUserMatch", "positionAverages", "MONTH_MDS",
];

/* ------------------------------- load the app ---------------------------- */
function loadGame() {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const m = html.match(/<script type="text\/babel-src" id="app-src">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("couldn't find the app-src block in index.html");

  const babelSandbox = { window: {}, self: {}, console, process, setTimeout, clearTimeout };
  babelSandbox.global = babelSandbox;
  vm.createContext(babelSandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "vendor/babel.min.js"), "utf8"), babelSandbox);
  const Babel = babelSandbox.Babel || babelSandbox.window.Babel;
  if (!Babel) throw new Error("vendored Babel didn't expose a Babel global");

  let code = Babel.transform(m[1], { presets: [["react", { runtime: "classic" }]] }).code;
  code += `\n;globalThis.__APP__ = {${EXPORTS.map(n => `${n}: typeof ${n} !== "undefined" ? ${n} : undefined`).join(", ")}};`;

  const noop = () => {};
  const store = new Map();
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, Math, Date, JSON,
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
      key: i => Array.from(store.keys())[i] ?? null,
      get length() { return store.size; },
    },
    indexedDB: undefined,
    document: { getElementById: () => ({}), addEventListener: noop, removeEventListener: noop, visibilityState: "visible" },
    navigator: { userAgent: "node" },
    React: {
      createElement: (...a) => ({ _el: a }),
      useState: v => [typeof v === "function" ? v() : v, noop],
      useEffect: noop, useRef: v => ({ current: v }), useMemo: (f) => f(),
      useCallback: f => f, useContext: () => noop,
      createContext: () => ({ Provider: noop, Consumer: noop }),
      Fragment: "fragment",
      // The error boundary is a real class component, so `extends
      // React.Component` has to resolve to something constructible even
      // though no component is ever rendered here.
      Component: class { constructor(props){ this.props = props; this.state = null; } setState(){} },
    },
    ReactDOM: { createRoot: () => ({ render: noop }) },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  // The weekly challenge's shared half, which build.js inlines into the page.
  vm.runInContext(fs.readFileSync(path.join(ROOT, "..", "shared", "weekly.js"), "utf8"), sandbox);
  vm.runInContext(code, sandbox, { filename: "app-src.js" });
  const A = sandbox.__APP__;
  A.PGMWeekly = sandbox.PGMWeekly;
  A.localStorage = sandbox.localStorage;
  const missing = EXPORTS.filter(n => A[n] === undefined);
  if (missing.length) console.log(`  \x1b[33m! not exported: ${missing.join(", ")}\x1b[0m`);
  return A;
}

/* --------------------------------- helpers ------------------------------- */
let failures = 0;
let checksRun = 0;
function ok(cond, label, detail) {
  checksRun++;
  if (cond) console.log(`  \x1b[32m✓\x1b[0m ${label}`);
  else { failures++; console.log(`  \x1b[31m✗ ${label}\x1b[0m${detail ? `\n      ${detail}` : ""}`); }
}
function section(name) { console.log(`\n\x1b[1m${name}\x1b[0m`); }

// Play a campaign from matchday 1 to the end of the regular season.
function simSeason(A, G) {
  let guard = 0;
  while (G.phase === "regular" && G.day < G.schedule.length && guard++ < 200) A.simRound(G);
  return G;
}
const divClubs = (G, ci, d) => G.clubs.filter(c => c.div === d && (c.country || 0) === ci);
const seniorsOf = (G, clubId) => Object.values(G.players).filter(p => p.teamId === clubId && !p.youth);

/* --------------------------------- checks -------------------------------- */
const CHECKS = {
  // Weekly challenge (Dec 2026): one week = one setup, kept apart from the save slots.
  weekly(A) {
    section("Weekly challenge");
    const W = A.PGMWeekly;
    ok(W.weekId(new Date("2026-12-07T12:00:00Z")) === "2026-W50", "ISO week of 7 Dec 2026 is 2026-W50");
    ok(W.weekId(new Date("2027-01-01T12:00:00Z")) === "2026-W53", "1 Jan 2027 still belongs to 2026-W53");
    const fingerprint = week => JSON.stringify(A.weeklyNewGame(week, 1));
    const first = fingerprint("2026-W50");
    A.newGame(5);   // unrelated play in between must not change the week's setup
    ok(fingerprint("2026-W50") === first, "the same week gives exactly the same world, twice");
    ok(fingerprint("2026-W51") !== first, "another week gives another world");
    const weeks = Array.from({ length: 52 }, (_, i) => A.weeklyBrief("2027-W" + String(i + 1).padStart(2, "0")));
    ok(new Set(weeks.map(b => b.team)).size > 20, "a year of weeks rotates through many clubs");
    ok(new Set(weeks.map(b => b.problemId)).size === 3, "every problem comes up in a year");
    const G = A.weeklyNewGame("2026-W50", 2);
    A.localStorage.setItem("pgsoccer_slots", "[]");
    A.saveGame(G);
    ok(A.listSlots().length === 0, "saving a challenge adds nothing to the save slots");
    simSeason(A, G);
    const r = G.weekly.result;
    ok(!!r && r.score >= 0 && r.score <= 1000, `the season ends with a locked result (${r && r.line})`);
    ok(r && r.met === r.score >= 500, "500 or more points means the goal was met");
    const text = W.shareText(G.weekly);
    ok(text.includes("2026-W50") && text.includes(W.resultCode(G.weekly)), "the share text carries week and code");
    console.log(text.replace(/^/gm, "    "));
  },

  // Player agents (Dec 2026): how you treat one client moves the agent's other clients, within
  // bounds, for your club only; AI results and old saves are untouched.
  agents(A) {
    section("Player agents (relationship, price, AI untouched)");
    const G = A.newGame(0, { seed: 41 });
    const me = G.userTeamId, other = me + 1;
    // clients of one agent whose chance is mid-range, so a nudge in either direction can show
    const byAgent = {};
    Object.values(G.players).filter(p => p.teamId !== me).forEach(p => {
      const c = A.joinChance(G, p, me, 1);
      if (c > 0.2 && c < 0.75) (byAgent[A.agentOf(p).i] = byAgent[A.agentOf(p).i] || []).push(p);
    });
    const group = Object.values(byAgent).sort((x, y) => y.length - x.length)[0] || [];
    ok(group.length >= 3, `one agent has several clients to test with (${group.length})`);
    const [a, b] = group;
    const base = A.joinChance(G, b, me, 1), elsewhere = A.joinChance(G, b, other, 1);
    ok(A.agentRelation(G, b) === 0 && A.agentAskMult(G, b) === 1, "a new career starts neutral");

    A.agentOffer(G, a, 0.8, false);
    const sour = A.joinChance(G, b, me, 1);
    ok(A.agentRelation(G, b) < 0 && sour < base,
      `lowballing one client lowers another's chance (${base.toFixed(2)} → ${sour.toFixed(2)})`);
    ok(A.agentAskMult(G, b) > 1, "and he asks a little more");
    ok(A.agentAskMult(G, a) === 1, "the lowballed player's own price doesn't move mid-talks");
    const once = A.agentRelation(G, b);
    A.agentOffer(G, a, 0.8, false);
    ok(A.agentRelation(G, b) === once, "repeating the same lowball doesn't stack");
    ok(A.joinChance(G, b, other, 1) === elsewhere, "other clubs are unaffected");

    delete G.agentRel;
    A.agentOffer(G, a, 1, true);
    const warm = A.joinChance(G, b, me, 1);
    ok(warm > base && A.agentAskMult(G, b) < 1, `a fair deal raises it (${base.toFixed(2)} → ${warm.toFixed(2)})`);

    delete G.agentRel;
    Object.values(G.players).filter(p => A.agentOf(p).i === A.agentOf(a).i).slice(0, 60)
      .forEach(p => A.agentRelease(G, p));
    ok(A.agentRelation(G, a) >= -100, `the relationship is bounded (${A.agentRelation(G, a)})`);
    ok(Math.abs(A.agentChanceShift(G, a, me)) <= 0.25 && A.agentAskMult(G, a) <= 1.1,
      `so are its effects (chance ${A.agentChanceShift(G, a, me).toFixed(2)}, ask x${A.agentAskMult(G, a).toFixed(3)})`);
    const before = A.agentRelation(G, a);
    A.agentsSeasonDrift(G);
    ok(A.agentRelation(G, a) > before && A.agentRelation(G, a) < 0, "it fades toward neutral each season");

    // a real lowball through the free-agent screen's own function
    delete G.agentRel;
    const fa = G.freeAgents[0];
    A.signFreeAgent(G, fa, -0.2);
    ok(A.agentRelation(G, fa) < 0, "a lowball free-agent offer is remembered");

    // AI results: the same seed plays the same league with or without a sour book
    const play = book => {
      A.setRng(A.mulberry32(777));
      const W = A.newGame(0, { seed: 8 });
      if (book) W.agentRel = { club: W.userTeamId, season: W.season, v: book, done: {} };
      A.setRng(A.mulberry32(778));
      for (let i = 0; i < 6; i++) A.simRound(W);
      A.setRng(null);
      return W.clubs.map(c => `${c.pts}:${c.gf}:${c.ga}`).join(",");
    };
    const sourBook = {};
    for (let i = 0; i < 36; i++) sourBook[i] = -100;
    ok(play(null) === play(sourBook), "AI results are unchanged by your relationships");

    // an old save has no book at all
    const old = JSON.parse(JSON.stringify(A.newGame(0, { seed: 5 })));
    delete old.agentRel;
    A.migrate(old);
    const p = Object.values(old.players)[0];
    ok(!old.agentRel && A.agentRelation(old, p) === 0 && A.joinChance(old, p, old.userTeamId, 1) > 0,
      "an old save loads with neutral relationships");
  },

  // Players can say no (Dec 2026): a low-tier club is turned down far more often than a top
  // club, money over the ask wins players back, and asking twice gives the same answer.
  joinRefusals(A) {
    section("Players can say no (club level + money)");
    const G = A.newGame(0, { seed: 41 });
    const clubs = G.clubs.filter(c => !c.out && (c.country || 0) === 0);
    const top = clubs.filter(c => c.div === 0).sort((a, b) => b.prestige - a.prestige)[0];
    const low = clubs.filter(c => c.div === 3).sort((a, b) => a.prestige - b.prestige)[0];
    // Players a few points better than each club's own squad: the signings a club would chase.
    const near = club => {
      const s = A.clubStrength(club, G.players);
      return Object.values(G.players).filter(p => p.teamId !== club.id && p.ovr >= s + 2 && p.ovr <= s + 8);
    };
    const noRate = (club, pay) => {
      const ps = near(club);
      return ps.filter(p => !A.willJoin(G, p, club.id, pay).ok).length / ps.length;
    };
    const pct = x => Math.round(x * 100) + "%";
    const topNo = noRate(top, 1), lowNo = noRate(low, 1), lowPaid = noRate(low, 1.35);
    const level = c => A.joinClubLevel(G, c.id).toFixed(1) + " (squad " + A.clubStrength(c, G.players) + ")";
    console.log(`    levels: top ${level(top)}, 4th tier ${level(low)}`);
    ok(topNo > 0.03 && topNo < 0.45, `a top club is turned down now and then by better players (${pct(topNo)})`);
    ok(lowNo > topNo + 0.15, `a 4th-tier club is refused more by the same kind of player (${pct(lowNo)})`);
    ok(lowPaid < lowNo - 0.1, `paying 35% over the ask wins some back (${pct(lowPaid)})`);
    // Kyle's case: the SAME good players (top-flight level) asked by a top club and a 4th-tier one.
    const ts = A.clubStrength(top, G.players);
    const good = Object.values(G.players).filter(p => p.teamId !== top.id && p.teamId !== low.id
      && p.ovr >= ts - 2 && p.ovr <= ts + 6);
    const goodNo = c => good.filter(p => !A.willJoin(G, p, c.id, 1).ok).length / good.length;
    ok(goodNo(low) > 0.6 && goodNo(top) < 0.3,
      `top-flight players turn a 4th-tier club down (${pct(goodNo(low))} vs ${pct(goodNo(top))} for the top club)`);
    const pool = near(low);
    const p = pool[0], a1 = A.willJoin(G, p, low.id, 1).ok, a2 = A.willJoin(G, p, low.id, 1).ok;
    ok(a1 === a2, "asking twice in a season gives the same answer");
  },
  // A double round-robin is 38 fixtures; one leg is 19. The calendar must also keep
  // every cup and continental round on its own matchday in BOTH shapes.
  fixtures(A) {
    section("Fixture-count rule (legs)");
    [[2, 38], [1, 19]].forEach(([legs, want]) => {
      const G = A.newGame(0, { seed: 3, rules: { legs } });
      const club = G.clubs[0];
      let n = 0;
      G.schedule.forEach(rd => rd.forEach(g => { if (g.home === club.id || g.away === club.id) n++; }));
      ok(n === want, `legs=${legs} → ${want} league fixtures per club (got ${n})`);
      const cupRounds = Object.values(G.cupMD || {});
      const contRounds = Object.values(G.contMD || {});
      ok(cupRounds.includes("Final"), `legs=${legs} → cup final has a matchday`);
      ok(contRounds.includes("Final"), `legs=${legs} → continental final has a matchday`);
      const mds = Object.keys(G.cupMD || {}).concat(Object.keys(G.contMD || {}));
      ok(new Set(mds).size === mds.length, `legs=${legs} → no two competitions share a matchday`);
    });
  },

  // A full season: every club plays its whole slate and the table adds up.
  season(A) {
    section("Full-season invariants (one-leg campaign)");
    const G = A.newGame(0, { seed: 9, rules: { legs: 1 } });
    simSeason(A, G);
    // one leg: n−1 games in an n-club league (real sizes: 15 in Russia's 16 … 23 in England's 24)
    const bad = G.clubs.filter(c => c.pld !== divClubs(G, c.country || 0, c.div).length - 1);
    ok(bad.length === 0, `every club played everyone in its league once (${bad.length} short)`,
      bad.length ? `${bad.length} clubs short` : "");
    const d0 = divClubs(G, 0, 0);
    const w = d0.reduce((s, c) => s + c.w, 0), l = d0.reduce((s, c) => s + c.l, 0);
    ok(w === l, `division wins === losses (${w}/${l})`);
    const gf = d0.reduce((s, c) => s + c.gf, 0), ga = d0.reduce((s, c) => s + c.ga, 0);
    ok(gf === ga, `goals for === goals against (${gf}/${ga})`);
    ok(d0.every(c => c.pts === c.w * 3 + c.d), "points reconcile with W/D at 3 points a win");
    // winner's medals on player pages: derived from season history x club honours
    const yr = G.season; let g2 = 0; while (G.season === yr && g2++ < 400) { if (G.phase === "regular" && G.day < G.schedule.length) A.simRound(G); else A.startNextSeason(G); }
    const champs = G.clubs.filter(c => (c.honours || []).some(h => h.season === yr && h.type === "league"));
    const medals = Object.values(G.players).filter(p => A.playerHonours(G, p).some(h => h.season === yr && h.type === "league"));
    ok(G.season === yr + 1 && champs.length > 0 && medals.length >= champs.length * 11 && medals.every(p => p.history.some(h => h.season === yr && champs.some(c => c.id === h.teamId))),
      `winner's medals: ${medals.length} players hold a ${yr} league medal across ${champs.length} champions`);
  },

  // Two points for a win must actually change the table arithmetic.
  points(A) {
    section("Points-for-a-win rule");
    const G = A.newGame(0, { seed: 4, rules: { legs: 1, pointsForWin: 2 } });
    simSeason(A, G);
    const d0 = divClubs(G, 0, 0);
    ok(d0.every(c => c.pts === c.w * 2 + c.d), "every club's points = 2×W + D");
    ok(d0.some(c => c.w > 0), "clubs actually won matches (the check isn't vacuous)");
  },

  // The ladder: how many go up and down each season.
  ladder(A) {
    section("Promotion & relegation rule");
    [2, 3, 4].forEach(n => {
      // relegation play-offs off: with them a tie the upper club wins means one fewer move
      const G = A.newGame(0, { seed: 12, rules: { legs: 1, promoReleg: n, relegPlayoff: false } });
      const before = new Map(G.clubs.map(c => [c.id, c.div]));
      simSeason(A, G);
      A.startNextSeason(G);          // the rollover is a deliberate step, not part of simRound
      const down = G.clubs.filter(c => c.div === before.get(c.id) + 1).length;
      const up = G.clubs.filter(c => c.div === before.get(c.id) - 1).length;
      const want = n * A.COUNTRIES.length * (A.NUM_DIVS - 1);
      ok(down === want, `promoReleg=${n} → ${want} relegated (got ${down})`);
      ok(up === want, `promoReleg=${n} → ${want} promoted (got ${up})`);
    });
  },

  // Substitutions and VAR must move the numbers they claim to.
  matchRules(A) {
    section("Match-day rules (subs, VAR)");
    // This used to sim two whole seasons and assert the VAR one scored fewer
    // goals in one division. VAR only chalks off ~3.5% of goals (≈18 over a
    // ~509-goal division) while season-to-season goal variance is roughly
    // ±32 — so the signal sat inside the noise and the check failed about
    // half the time on an untouched tree.
    //
    // Sample the match sim directly instead: same two clubs, same squads,
    // hundreds of matches, so the 3.5% shows up far outside the noise. The
    // disallowed-goal counter on the box is the mechanism itself.
    const G = A.newGame(0, { seed: 21, rules: { legs: 1 } });
    const [home, away] = divClubs(G, 0, 0);
    // Only the disallowed-goal counter is asserted, not an aggregate
    // goals-scored comparison: the sim does `hs -= varOff.h`, so chalking a
    // goal off lowers the score *by construction*. Re-deriving that from
    // sampled totals would just reintroduce the same coin flip at a smaller
    // scale — 400 matches still leaves the 3.5% effect inside Poisson noise.
    const chalkedOver = (varOn, matches) => {
      A.setRule(G, "var", varOn);
      let chalked = 0;
      for (let i = 0; i < matches; i++) {
        const box = A.simMatch(home, away, G.players, { G });
        if (box.varOff) chalked += box.varOff.h + box.varOff.a;
      }
      return chalked;
    };
    ok(chalkedOver(false, 400) === 0, "no goals chalked off with VAR off");
    ok(chalkedOver(true, 400) > 0, "VAR chalks goals off when enabled");

    const benchUsed = G => {
      const club = G.clubs[0];
      return seniorsOf(G, club.id).filter(p => p.stats && p.stats.App > 0 && (p.stats.App - (p.stats.Start || 0)) > 0).length;
    };
    const g3 = A.newGame(0, { seed: 31, rules: { legs: 1, subs: 3 } }); simSeason(A, g3);
    const g5 = A.newGame(0, { seed: 31, rules: { legs: 1, subs: 5 } }); simSeason(A, g5);
    ok(benchUsed(g5) >= benchUsed(g3),
      `five subs spreads minutes at least as wide (${benchUsed(g5)} vs ${benchUsed(g3)} used off the bench)`);
  },

  // Transfer windows: off means always open; on means genuinely shut mid-season.
  windows(A) {
    section("Transfer-window rule");
    const G = A.newGame(0, { seed: 5, rules: { legs: 1, windows: true } });
    let everShut = false, everOpen = false, guard = 0;
    while (G.phase === "regular" && guard++ < 60) {
      if (A.transferWindowOpen(G)) everOpen = true; else everShut = true;
      A.simRound(G);
    }
    ok(everOpen && everShut, "windows on → the market opens and closes during the season");
    const G2 = A.newGame(0, { seed: 5, rules: { legs: 1, windows: false } });
    let alwaysOpen = true, g2 = 0;
    while (G2.phase === "regular" && g2++ < 60) { if (!A.transferWindowOpen(G2)) alwaysOpen = false; A.simRound(G2); }
    ok(alwaysOpen, "windows off → the market never closes");
  },

  // Structural rules must stage until the rollover; match rules apply at once.
  staging(A) {
    section("Structural rules stage until the rollover");
    const G = A.newGame(0, { seed: 8 });
    A.setRule(G, "legs", 1);
    ok(A.rules(G).legs === 2, "live rule unchanged mid-season");
    ok(G.pendingRules && G.pendingRules.legs === 1, "change is staged");
    ok(A.ruleValue(G, "legs") === 1, "UI reads the staged value");
    A.applyPendingRules(G);
    ok(A.rules(G).legs === 1, "applied at the rollover");
    ok(!G.pendingRules, "staging cleared");
    const G2 = A.newGame(0, { seed: 8 });
    A.setRule(G2, "subs", 5);
    ok(A.rules(G2).subs === 5, "match-day rule applies immediately");
  },

  // The save is JSON — anything the sim hangs on a club or player must survive it.
  serializable(A) {
    section("Save stays JSON-serializable");
    const G = A.newGame(0, { seed: 14, rules: { legs: 1, var: true, subs: 5 } });
    simSeason(A, G);
    let json = null, err = null;
    try { json = JSON.stringify(G); } catch (e) { err = e.message; }
    ok(json != null, "save serializes after a full season", err);
    if (json) ok(JSON.parse(json).clubs.length === G.clubs.length, `round-trips (${(json.length / 1024 / 1024).toFixed(1)}MB)`);
  },

  // Personalities + press conferences.
  flavor(A) {
    section("Personalities + press conferences");
    const G = A.newGame(0, { seed: 6, rules: { legs: 1 } });
    const p = Object.values(G.players)[0];
    const lab = A.personalityOf(p).label;
    ok(!!lab && A.personalityOf(p).label === lab, `personality is stable (${lab})`);
    const spread = new Set(Object.values(G.players).slice(0, 400).map(x => A.personalityOf(x).label));
    ok(spread.size >= 4, `personalities vary (${spread.size} distinct)`);

    let asked = 0, guard = 0;
    while (G.phase === "regular" && guard++ < 60) {
      A.simRound(G);
      if (G.presser) { asked++; A.answerPresser(G, 0); ok(G.presser == null, `  presser ${asked} cleared`); if (asked > 2) break; }
    }
    ok(asked > 0, `press conferences fired (${asked})`);
    ok(G.fanConfidence >= 0 && G.fanConfidence <= 100, `fan confidence stayed in range (${G.fanConfidence})`);
  },

  // Squad shuffle: the football-native "shake up the established order" mode.
  shuffle(A) {
    section("Squad shuffle");
    const G = A.newGame(0, { seed: 17, rules: { legs: 1 } });
    const seniors = Object.values(G.players).filter(p => p.teamId != null && !p.youth);
    const before = seniors.length;
    const beforeClub = new Map(seniors.map(p => [p.id, p.teamId]));
    A.shuffleSquads(G);
    const after = Object.values(G.players).filter(p => p.teamId != null && !p.youth).length;
    ok(after === before, `no senior player lost (${after} vs ${before})`);
    const moved = Object.values(G.players).filter(p => p.teamId != null && !p.youth && beforeClub.get(p.id) !== p.teamId).length;
    ok(moved > before * 0.5, `most players actually moved (${moved} of ${before})`);
    const thin = G.clubs.filter(c => seniorsOf(G, c.id).length < 11);
    ok(thin.length === 0, "every club can still field an XI", thin.length ? `${thin.length} clubs under 11` : "");
    const keepers = G.clubs.filter(c => !seniorsOf(G, c.id).some(p => p.pos === "GK"));
    ok(keepers.length === 0, "every club still has a goalkeeper", keepers.length ? `${keepers.length} without` : "");
    simSeason(A, G);
    ok(G.clubs[0].pld === 19, "the shuffled world plays a full season");
  },

  // Award voting: the ballot leader IS the winner, objective awards carry a leaderboard, and an
  // old save's latest season gets its ballots back-filled without changing any winner.
  voting(A) {
    section("Award voting + back-fill");
    ok(A.ballot({}, [], 50).length === 0, "empty pool → no ballot");
    const mk = (id, sc) => ({ p: { id, name: "P" + id, pos: "ST" }, s: {}, sc });
    const two = A.ballot({}, [mk(1, 2), mk(2, 1)], 50);
    ok(two.length === 2 && two[0].third === 0 && two[0].first + two[1].first === 50, "two candidates → third slot skipped, 50 first-place votes");
    const forced = A.ballot({}, [mk(1, 3), mk(2, 2.5), mk(3, 2), mk(4, 0.2)], 50, 4);
    ok(forced[0].p.id === 4, "a forced winner tops the ballot");
    ok(forced.every((r, i) => !i || forced[i - 1].pts >= r.pts), "rows sorted by points");

    const G = A.newGame(0, { seed: 21, rules: { legs: 1 } });
    simSeason(A, G);
    const e = G.awardHistory[0];
    ok(!!e && e.season === G.season && e.countries.length === A.COUNTRIES.length, "the season's awards were given");
    const sets = e.countries.filter(s => s.pots);
    ok(sets.length === A.COUNTRIES.length, `every league has a Player of the Season (${sets.length})`);
    ok(sets.every(s => s.votes && s.votes.pots && s.votes.pots[0].id === s.pots.id), "POTS = top vote-getter in every league");
    ok(sets.every(s => !s.young || (s.votes.young && s.votes.young[0].id === s.young.id)), "Young Player = top vote-getter");
    ok(sets.every(s => s.lead && s.lead.boot[0].id === s.boot.id && s.lead.boot[0].v === s.boot.g), "Golden Boot leaderboard is headed by the winner");
    ok(sets.every(s => !s.glove || s.lead.glove[0].id === s.glove.id), "Golden Glove leaderboard is headed by the winner");
    ok(sets.every(s => s.lead.boot.every((r, i) => !i || s.lead.boot[i - 1].v >= r.v)), "leaderboards are sorted, not voted");
    ok(sets.every(s => s.votes.pots.length >= 3 && s.votes.pots.length <= 6), "ballots keep at most six rows");
    ok(sets.every(s => s.votes.pots.reduce((n, r) => n + r.f[0], 0) <= 50 && s.votes.pots.every(r => r.pts === r.f[0] * 5 + r.f[1] * 3 + r.f[2])), "points add up (5-3-1, 50 voters)");
    ok(e.ballonDor && e.bdVotes && e.bdVotes[0].id === e.ballonDor.id && e.bdVotes.length <= 10, "Ballon d'Or = top vote-getter");
    const close = sets.filter(s => s.votes.pots[1] && s.votes.pots[1].f[0] > 0).length;
    ok(close > 0, `runners-up take first-place votes too (${close} leagues)`);
    const w = G.players[sets[0].pots.id];
    ok(w.av && w.av.some(v => v[0] === e.season && v[1] === "Player of the Season" && v[2] === 1), "the winner's p.av records the finish");
    ok(w.awards >= 1, "the winner still gets his POTS count");

    const winners = () => JSON.stringify(G.awardHistory[0].countries.map(s => [s.pots && s.pots.id, s.young && s.young.id, s.boot && s.boot.id, s.glove && s.glove.id]).concat([G.awardHistory[0].ballonDor.id]));
    const before = winners();
    const strip = () => { const x = G.awardHistory[0]; delete x.vb; delete x.bdVotes; x.countries.forEach(s => { delete s.votes; delete s.lead; });
      Object.values(G.players).forEach(p => { delete p.av; }); Object.values(G.retired || {}).forEach(p => { delete p.av; }); };
    const backOk = tag => {
      const x = G.awardHistory[0];
      ok(winners() === before, `${tag}: every winner unchanged`);
      ok(x.countries.every(s => !s.pots || (s.votes && s.votes.pots && s.votes.pots[0].id === s.pots.id)), `${tag}: POTS ballots are back, winner first`);
      ok(x.countries.every(s => !s.young || (s.votes.young && s.votes.young[0].id === s.young.id)), `${tag}: Young Player ballots are back`);
      ok(x.countries.every(s => !s.boot || (s.lead && s.lead.boot[0].id === s.boot.id)), `${tag}: Golden Boot leaderboards are back`);
      ok(x.bdVotes && x.bdVotes[0].id === x.ballonDor.id, `${tag}: Ballon d'Or ballot is back`);
      const snap = JSON.stringify(x);
      A.migrate(G);
      ok(JSON.stringify(G.awardHistory[0]) === snap, `${tag}: back-fill runs once`);
    };
    strip(); A.migrate(G); backOk("old save, offseason");
    strip(); A.startNextSeason(G);
    ok(G.awardHistory[0].season === G.season - 1, "rolled into the next season");
    A.migrate(G); backOk("old save, after the rollover");

    let json = null; try { json = JSON.stringify(G.awardHistory); } catch (err) {}
    ok(json != null, `award history serializes (${(json.length / 1024).toFixed(0)}KB)`);
    for (let i = 0; i < 3; i++) A.computeAwards(G);
    const old = G.awardHistory[G.awardHistory.length - 1];
    ok(old.season === e.season && !old.bdVotes && old.countries.every(s => !s.votes && !s.lead), "ballots older than three seasons are pruned");
    ok(old.countries.every(s => s.pots), "…but the winners stay");
  },

  // Compare two players: the engine side (totals, honours, awards) the card is built on.
  compare(A) {
    section("Compare two players");
    const G = A.newGame(0, { seed: 22, rules: { legs: 1 } });
    for (let i = 0; i < 6; i++) A.simRound(G);
    const p = Object.values(G.players).find(x => x.stats && x.stats.App > 3 && x.pos !== "GK");
    p.career.App = 100; p.career.G = 20;
    const t = A.careerWithLive(p);
    ok(t.App === 100 + p.stats.App && t.G === 20 + p.stats.G, "career totals include the season in progress");
    ok(p.career.App === 100, "…without touching the save");
    const r = { id: -1, name: "Old Pro", pos: "GK", retired: true, career: { App: 300, CS: 90 } };
    ok(A.careerWithLive(r).App === 300 && A.careerWithLive(r).G === 0, "retired players read their archive, missing stats as 0");
    ok(A.cmpGroup(r) === "GK" && A.cmpGroup(p) === "OUT", "keepers and outfielders are different rating groups");
    ok(A.CMP_AXES.GK.every(a => a[1] in { gk: 1, phy: 1, pas: 1, pac: 1 }) && A.CMP_AXES.OUT.length === 6, "rating axes per group");
    ok(A.awardLines(p).length === 0, "no awards → empty list");
    p.ballonDor = 1; p.awards = 2; p.tots = 3;
    const al = A.awardLines(p);
    ok(al[0].a === "Ballon d'Or" && al[1].n === 2 && al.length === 3, "awards listed biggest first");
    ok(Array.isArray(A.honourLines(G, p)) && A.honourLines(G, r).length === 0, "honours come from playerHonours (none yet)");
    const club = G.clubs[p.teamId];
    club.honours = (club.honours || []).concat([{ season: G.season, type: "league", label: "League" }]);
    const hl = A.honourLines(G, p);
    ok(hl.length === 1 && hl[0].n === 1 && hl[0].a === "League title", "a title this season shows as a winner's medal");
    ok(/^#[0-9a-f]{6}$/i.test(A.brightOf(club)) && A.brightOf(null) === "#94a3b8", "club colour with a free-agent fallback");
  },

  // What-if: a pure re-roll on copies with a private RNG; the save and the real RNG stream are untouched.
  whatif(A) {
    section("What-if replay");
    const G = A.newGame(0, { seed: 24, rules: { legs: 1 } });
    for (let i = 0; i < 5; i++) A.simRound(G);
    const m = (G.lastMatches || []).find(x => x.wi) || (G.lastMatch && G.lastMatch.wi ? G.lastMatch : null);
    ok(!!m, "the user's match report carries a what-if context");
    if (!m) return;
    const side = A.whatIfSide(G, m);
    ok(side === "H" || side === "A", `the user's side is known (${side})`);
    const xi = side === "H" ? m.wi.hxi : m.wi.axi;
    ok(xi.length === 11 && m.wi.axi.length === 11 && m.wi.hxi.length === 11, "both match-day XIs stored (11 each)");
    ok(A.whatIfReplay(G, { ...m, wi: undefined }) === null && A.whatIfReplay(G, { ...m, wi: { ...m.wi, h: -5, a: -6 } }) === null, "no context / not his match → nothing to replay");
    const snap = JSON.stringify(G);
    A.setRng(A.mulberry32(777));
    const cur = side === "H" ? m.wi.ht : m.wi.at;
    const tac = cur === "attacking" ? "defensive" : "attacking";
    const r = A.whatIfReplay(G, m, { tactic: tac }, 80);
    const after = A.rint(0, 1e9);
    A.setRng(A.mulberry32(777)); const expect = A.rint(0, 1e9); A.setRng(null);
    ok(after === expect, "the real RNG stream is untouched by the replays");
    ok(JSON.stringify(G) === snap, "the save is byte-for-byte unchanged (table, stats, injuries, bans, news)");
    ok(r.base.w + r.base.d + r.base.l === 80 && r.alt.w + r.alt.d + r.alt.l === 80, "every replay is a W, D or L for both setups");
    ok(r.real.us === (side === "H" ? m.hs : m.as) && "WDL".includes(r.real.res), "the real result is reported beside the replays");
    const r2 = A.whatIfReplay(G, m, { tactic: tac }, 80);
    ok(JSON.stringify(r2) === JSON.stringify(r), "same match + same change → same answer (seeded per match)");
    const same = A.whatIfReplay(G, m, null, 80);
    ok(JSON.stringify(same.base) === JSON.stringify(same.alt), "no change → identical splits (common random numbers)");
    const f = side === "H" ? m.wi.hf : m.wi.af;
    const nf = f === "5-3-2" ? "4-4-2" : "5-3-2";
    const re = A.whatIfRearrange(xi, nf, G.players);
    ok(re && re.length === 11 && re.every(id => xi.includes(id)), "a formation change re-arranges the same eleven");
    const rf = A.whatIfReplay(G, m, { formation: nf }, 40);
    ok(rf && rf.alt.w + rf.alt.d + rf.alt.l === 40, "formation replay runs");
    // swap the keeper for an outfielder: the changed side must concede more
    const gk = xi.find(id => G.players[id] && G.players[id].pos === "GK");
    const sq = A.whatIfSquad(G, m);
    const outf = sq.find(p => !xi.includes(p.id) && p.pos !== "GK");
    ok(sq.length >= 18 && !!outf, `replacement pool is the squad (${sq.length})`);
    const rs = A.whatIfReplay(G, m, { swap: { out: gk, in: outf.id } }, 200);
    ok(rs.alt.ga > rs.base.ga, `an outfielder in goal concedes more (${rs.base.ga} → ${rs.alt.ga})`);
    ok(JSON.stringify(G) === snap, "still unchanged after every replay");
    // a match-day starter who has since left the world (retired): the formation change still happens
    const uidW = side === "H" ? m.wi.h : m.wi.a;
    const gone = xi.find(id => G.players[id] && G.players[id].pos !== "GK");
    const G2 = { ...G, players: { ...G.players }, clubs: G.clubs.slice() };
    delete G2.players[gone];
    const rg = A.whatIfReplay(G2, m, { formation: nf }, 60);
    ok(rg && !rg.failed && JSON.stringify(rg.base) !== JSON.stringify(rg.alt), "a retired starter is filled in and the new shape is really played");
    // match-day familiarity/instructions are used, not today's
    G2.clubs[uidW] = { ...G.clubs[uidW], formFam: 20, instr: { press: "high", tempo: "fast", width: "wide" } };
    const famKey = side === "H" ? "hfam" : "afam", inKey = side === "H" ? "hin" : "ain";
    ok(typeof m.wi[famKey] === "number", `match-day familiarity stored (${m.wi[famKey]})`);
    const a1 = A.whatIfReplay(G, m, null, 60), a2 = A.whatIfReplay({ ...G2, players: G.players }, m, null, 60);
    ok(JSON.stringify(a1.base) === JSON.stringify(a2.base), "replay ignores today's familiarity and instructions");
    const old = { ...m, wi: { ...m.wi, [famKey]: undefined, [inKey]: undefined } };
    const o1 = A.whatIfReplay(G, old, null, 60);
    ok(o1 && o1.base.w + o1.base.d + o1.base.l === 60, "a match stored before familiarity was kept still replays");
    ok(JSON.stringify(G) === snap, "the save is still unchanged");
  },

  // Season card: derived from the save for the live season and for an archived one; nothing stored.
  seasoncard(A) {
    section("Season card");
    const G = A.newGame(0, { seed: 25, rules: { legs: 1 } });
    simSeason(A, G);
    const uid = G.userTeamId, u = G.clubs[uid];
    const snap = JSON.stringify(G);
    const d = A.seasonCardData(G, uid, G.season);
    ok(JSON.stringify(G) === snap, "building the card changes nothing");
    ok(d && d.live && d.w === u.w && d.d === u.d && d.l === u.l && d.pts === u.pts && d.gf === u.gf, `live season: record ${d && d.w}-${d && d.d}-${d && d.l}, ${d && d.pts} pts`);
    ok(d.pos === A.leaguePos(G, u), "league position matches the table");
    const mine = Object.values(G.players).filter(p => p.teamId === uid && p.stats && p.stats.App > 0);
    const maxG = Math.max(...mine.map(p => p.stats.G));
    ok(maxG === 0 ? !d.top.scorer : d.top.scorer && d.top.scorer.v === maxG, `top scorer = most goals (${maxG})`);
    ok(!d.top.rated || d.top.rated.v > 0, "best-rated player has a rating");
    const aw = G.awardHistory[0], set = aw.countries.find(s => s.country === (u.country || 0));
    const won = set && set.pots && mine.some(p => p.id === set.pots.id);
    ok(!!won === d.awards.some(a => a.award === "Player of the Season"), "awards = what the club's players won");
    const champ = G.clubs.find(c => (c.country || 0) === 0 && c.div === 0 && A.leaguePos(G, c) === 1);
    const dc = A.seasonCardData(G, champ.id, G.season);
    ok(dc.champs && dc.pos === 1, "the champions' card says champions");
    ok(dc.trophies.some(t => t.type === "league"), `…and lists the title (${dc.trophies.map(t => t.label).join(" / ")})`);
    ok(A.seasonCardData(G, uid, 1700) === null, "no row for that season → no card");
    ok(/^[a-z0-9-]+-\d{4}$/.test(A.seasonCardFile(d).replace(/\.png$/, "")) && A.seasonCardFile(d).endsWith(".png"), `file name ${A.seasonCardFile(d)}`);
    const season = G.season;
    A.startNextSeason(G);
    const h = A.seasonCardData(G, uid, season);
    ok(h && !h.live && h.w === d.w && h.d === d.d && h.l === d.l && h.pts === d.pts && h.pos === d.pos, "archived season: same record from club history");
    ok(!d.top.scorer || !G.players[d.top.scorer.id] || (h.top.scorer && h.top.scorer.v === d.top.scorer.v), "archived season: same top scorer from player history");
    ok(JSON.stringify(h.cup) === JSON.stringify(d.cup) && JSON.stringify(h.cont) === JSON.stringify(d.cont), "cup and continental runs carry over");
    ok(A.seasonCardData(G, uid, G.season) === null, "the new season has no card before a ball is kicked");
    // a player who retired at that rollover still counts on his last season's card
    if (h.top.scorer) {
      const pid = h.top.scorer.id;
      const p = G.players[pid] || (G.retired || {})[pid];
      G.retired = G.retired || {}; G.retired[pid] = { ...p, retired: true }; delete G.players[pid];
      const hr = A.seasonCardData(G, uid, season);
      ok(hr.top.scorer && hr.top.scorer.id === pid && hr.top.scorer.v === h.top.scorer.v, "a retired top scorer stays top scorer on the archived card");
      ok(JSON.stringify(hr.awards) === JSON.stringify(h.awards), "…and keeps his awards on it");
    }
  },

  // League rule vote: an offseason ballot opens, the user's nation's clubs vote their
  // interest, a pass is staged into pendingRules and goes live at the rollover.
  ruleVote(A) {
    section("League rule vote");
    const G = A.newGame(0, { seed: 41, rules: { legs: 1 }, ruleVotes: true });
    ok(G.ruleVotes === true && Array.isArray(G.voteHistory), "a new career (UI passes ruleVotes) has votes on");
    ok(!A.newGame(0, { seed: 41, rules: { legs: 1 } }).ruleVotes, "engine default for other callers stays off");
    ok(!G.ruleVote, "no ballot during the season");
    simSeason(A, G);
    const V = G.ruleVote;
    ok(G.phase === "offseason" && V && V.items.length >= 1, `the offseason opens a ballot: ${V ? V.items.map(i => i.k + " " + i.from + "→" + i.to).join(", ") : "none"}`);
    ok(V.items.every(it => it.from === A.ruleValue(G, it.k) && it.to !== it.from && Object.prototype.hasOwnProperty.call(A.RULES_DEFAULT, String(it.k).split("@")[0])), "every proposal changes a real rule");
    // League-format items are keyed "rule@nation" (relocation@0); the ballot definition is "rule".
    const ballotDef = k => A.RULE_BALLOT.find(b => b.k === String(k).split("@")[0]);
    const d0 = ballotDef(V.items[0].k), l0 = d0.lean; d0.lean = () => 5;
    const d1 = V.items[1] && ballotDef(V.items[1].k), l1 = d1 && d1.lean; if (d1) d1.lean = () => -5;
    A.castRuleVote(G, 0, false);
    const k0 = V.items[0].k, before = A.rules(G)[k0];
    const r = A.resolveRuleVote(G);
    d0.lean = l0; if (d1) d1.lean = l1;
    const it0 = r.items[0];
    const nVote = G.clubs.filter(c => (c.country || 0) === (G.clubs[G.userTeamId].country || 0) && !c.out).length;   // 92 in England (real sizes)
    ok(it0.yes + it0.no + it0.abst === nVote && it0.need === Math.ceil(nVote * 2 / 3) && Object.keys(it0.votes).length === nVote, `the nation's ${nVote} clubs vote, ${it0.need} needed (${it0.yes}–${it0.no})`);
    ok(it0.votes[G.userTeamId] === 0, "the user's no is in the roll call");
    ok(it0.passed && G.pendingRules && G.pendingRules[k0] === it0.to, `passed over the user's no, and staged (${k0} → ${it0.to})`);
    ok(A.rules(G)[k0] === before, "…but not live yet");
    if (d1) ok(!r.items[1].passed && !(G.pendingRules && r.items[1].k in G.pendingRules), "a failed proposal stages nothing");
    ok(G.news.some(n => /Rule vote/.test(n.msg)), "the result hits the news");
    ok(!G.ruleVote && G.voteHistory.length === 1 && A.openRuleVote(G) == null, "the ballot closes into the history; one per offseason");
    A.startNextSeason(G);
    ok(A.rules(G)[k0] === it0.to, `the passed rule is live next season (${k0} = ${A.rules(G)[k0]})`);
    ok(JSON.stringify(G).length > 0, "save serializes with a vote history");

    // AI clubs vote their own interest: the top flight resists more relegation
    const G2 = simSeason(A, A.newGame(0, { seed: 43, rules: { legs: 1 }, ruleVotes: true }));
    G2.ruleVote = { season: G2.season, items: [{ k: "promoReleg", from: 3, to: 4, title: "4 up, 4 down", user: null }] };
    const r2 = A.resolveRuleVote(G2).items[0];
    const yesRate = d => { const ids = Object.keys(r2.votes).filter(id => G2.clubs[id].div === d && +id !== G2.userTeamId); return ids.filter(id => r2.votes[id] === 1).length / ids.length; };
    ok(yesRate(0) < yesRate(A.NUM_DIVS - 1), `top flight backs more relegation less than the bottom tier (${(yesRate(0) * 100).toFixed(0)}% vs ${(yesRate(A.NUM_DIVS - 1) * 100).toFixed(0)}%)`);
    G2.ruleVote = { season: G2.season, items: [{ k: "ffp", from: "none", to: "soft", title: "FFP", user: null }] };
    const r3 = A.resolveRuleVote(G2).items[0];
    const avg = v => { const ids = Object.keys(r3.votes).filter(id => r3.votes[id] === v); return ids.reduce((s, id) => s + G2.clubs[id].budget, 0) / Math.max(1, ids.length); };
    ok(r3.yes > 0 && r3.no > 0 && avg(1) < avg(0), `FFP is backed by the smaller budgets (${r3.yes}–${r3.no}; ${avg(1).toFixed(0)} vs ${avg(0).toFixed(0)})`);
    // an old save that predates votes: off (null) until the user chooses
    const old = JSON.parse(JSON.stringify(A.newGame(0, { seed: 45, rules: { legs: 1 } })));
    ["ruleVotes", "ruleVote", "voteHistory"].forEach(k => Reflect.deleteProperty(old, k));
    A.migrate(old);
    ok(old.ruleVotes === null && Array.isArray(old.voteHistory), "an existing save migrates with votes off (null = never chosen)");
    simSeason(A, old);
    ok(old.phase === "offseason" && !old.ruleVote, "…and gets no ballot");
  },

  // Lobbying: pushes sway the clubs, a campaign puts your rule on the next ballot, both cost.
  ruleLobby(A) {
    section("Rule lobbying & campaigns");
    const G = A.newGame(0, { seed: 51, rules: { legs: 1 }, ruleVotes: true });
    ok(A.voteInfluence(G) === 3, "a new career starts with 3 influence");
    const rows = A.voteOfficeRows(G);
    const nOff = G.clubs.filter(c => (c.country || 0) === (G.clubs[G.userTeamId].country || 0) && !c.out).length;   // the user's nation at real size (92 in England)
    ok(rows.length >= 7 && rows.every(r => r.status === "ok" && r.n === nOff - 1 && r.need === Math.ceil(nOff * 2 / 3)), `the League office lists ${rows.length} rules, each with a forecast (${rows[0].n} other clubs, ${rows[0].need} needed)`);
    ok(rows.every(r => r.lean >= 0 && r.lean <= r.n), "support forecasts are club counts");
    const k = rows[0].k, k2 = rows[1].k;
    ok(A.startCampaign(G, k, "inf") === null && A.voteInfluence(G) === 1, "pushing a rule costs 2 influence");
    ok(A.startCampaign(G, k2, "inf") !== null, "only one campaign at a time");
    A.withdrawCampaign(G);
    ok(!G.voteCampaign && A.voteInfluence(G) === 3, "withdrawing refunds it");
    ok(A.startCampaign(G, "nope", "inf") !== null, "an unknown rule is refused");
    A.startCampaign(G, k, "inf");
    simSeason(A, G);
    const V = G.ruleVote;
    ok(V && V.items[0].k === k && V.items[0].mine === true && V.items[0].user === true, `the pushed rule (${k}) goes first on the ballot, with your yes`);
    ok(!G.voteCampaign, "the campaign is spent once the ballot opens");
    ok(A.voteInfluence(G) >= 3, `influence is topped up for the offseason (${A.voteInfluence(G)})`);
    const j = V.items.length > 1 ? 1 : 0;
    const tally = (g, i) => A.resolveRuleVote(g).items[i];
    const clone = () => JSON.parse(JSON.stringify(G));
    const base = tally(clone(), j);
    G.voteInf = 10;
    let e = null; for (let i = 0; i < 4; i++) e = e || A.lobbyBallot(G, j, 1, "inf");
    ok(!e && G.ruleVote.items[j].lobby.n === 4 && A.voteInfluence(G) === 6, "four pushes cost four influence");
    ok(A.lobbyBallot(G, j, 1, "inf") !== null, "no more than four pushes per item");
    ok(A.lobbyBallot(G, j, -1, "inf") !== null, "can't lobby both ways");
    const pushed = tally(clone(), j);
    ok(pushed.yes > base.yes, `lobbying moves votes (${base.yes} → ${pushed.yes} yes)`);
    ok(pushed.lobby && pushed.lobby.n === 4 && pushed.lobby.dir === 1, "the result remembers the lobbying");
    // against
    const base2 = tally(clone2(G), 0);
    function clone2(g) { return JSON.parse(JSON.stringify(g)); }
    // money
    const t = G.clubs[G.userTeamId]; t.budget += 100;
    const b0 = t.budget, G3 = clone2(G);
    G3.ruleVote.items[0].lobby = null; G3.voteInf = 10;
    const t3 = G3.clubs[G3.userTeamId];
    ok(A.lobbyBallot(G3, 0, -1, "cash") === null && Math.abs(b0 - t3.budget - A.voteCashPrice(G3)) < 1e-6, `a push can be bought with money (${A.voteCashPrice(G3)}M off the budget)`);
    for (let i = 0; i < 3; i++) A.lobbyBallot(G3, 0, -1, "inf");
    const against = tally(G3, 0);
    ok(against.yes < base2.yes || base2.yes === 0, `lobbying against moves votes the other way (${base2.yes} → ${against.yes})`);
    t.budget = 0; G.ruleVote.items[0].lobby = null;
    ok(A.lobbyBallot(G, 0, 1, "cash") !== null, "no money, no push");
    // a campaign refunds when the rule can't go on that ballot
    const G4 = A.newGame(0, { seed: 54, rules: { legs: 1 }, ruleVotes: true });
    A.startCampaign(G4, k, "inf"); G4.pendingRules = { [k]: "x" };
    simSeason(A, G4);
    // revenue sharing: budgets move toward the average, the pool is conserved
    const RS = A.newGame(0, { seed: 55, rules: { legs: 1 } }), bs = g => (g => g.clubs.filter(c => (c.country || 0) === 0))(g).map(t => t.budget), mean = a => a.reduce((s, x) => s + x, 0) / a.length;
    const sdv = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) * (x - m)))); };
    const rb0 = bs(RS), rsd0 = sdv(rb0), rm0 = mean(rb0);
    RS.rules.revShare = 0.2; A.applyRevShare(RS);
    const rb1 = bs(RS);
    ok(sdv(rb1) < rsd0 * 0.9 && Math.abs(mean(rb1) - rm0) < 0.5, `revenue sharing narrows the budget gap and keeps the pool (spread ${rsd0.toFixed(1)} → ${sdv(rb1).toFixed(1)})`);
    RS.rules.revShare = 0; const rb2 = bs(RS); A.applyRevShare(RS); ok(JSON.stringify(bs(RS)) === JSON.stringify(rb2), "…and does nothing when it's off");
    ok(!G4.voteCampaign && A.voteInfluence(G4) >= 3 && !(G4.ruleVote && G4.ruleVote.items.some(i => i.mine)), "a pushed rule that can't be proposed is refunded");
  },

  // Real league formats (Nov 2026): every nation's pyramid moves clubs the way the real
  // league does — play-offs, relegation play-offs, play-outs — and a rule change can
  // reshape one league without touching the others.
  formats(A) {
    section("Real league formats");
    const G = A.newGame(0, { seed: 71, rules: { legs: 1 } });
    const before = new Map(G.clubs.map(c => [c.id, c.div]));
    simSeason(A, G);
    ok(G.phase === "offseason" && G.leagueMoves && G.leagueMoves.season === G.season, "season end decides every promotion and relegation");
    // [min, max] clubs relegated at each boundary (play-off ties can go either way)
    const WANT = [[[3,3],[3,3],[4,4]], [[3,3],[4,4],[5,5]], [[2,3],[2,3],[4,4]], [[3,3],[4,4],[4,4]],
                  [[2,3],[2,3],[3,3]], [[2,3],[0,0],[2,2]], [[2,3],[2,3],[3,3]], [[2,4],[3,3],[4,4]]];
    const bad = [];
    G.leagueMoves.moves.forEach(m => {
      const [lo, hi] = WANT[m.country][m.upperDiv];
      if (m.down.length !== m.up.length || m.down.length < lo || m.down.length > hi) bad.push(`${A.COUNTRIES[m.country].name} ${m.upperDiv}: ${m.down.length}/${m.up.length}`);
    });
    ok(!bad.length, "each boundary moves its real number of clubs, balanced", bad.join("; "));
    const res = G.playoffs.results;
    const has = (ci, lab) => res.some(r => r.country === ci && r.rounds.some(m => m.label.startsWith(lab)));
    ok(has(2, "Relegation play-off") && has(6, "Relegation play-off") && has(7, "Relegation play-off"), "Germany, Portugal and Russia play relegation play-offs");
    ok(res.filter(r => r.country === 7 && r.upperDiv === 0)[0].rounds.filter(m => m.label === "Relegation play-off").length === 2, "Russia has two relegation play-off ties");
    ok(res.some(r => r.country === 0 && r.rounds.some(m => /final$/.test(m.label) && m.neutral)), "England's play-off final is a one-off at a neutral ground");
    ok(res.some(r => r.country === 4 && r.upperDiv === 0 && r.rounds.some(m => m.label === "Relegation play-off") && r.rounds.some(m => /round 1/.test(m.label))), "France: the Ligue 2 play-off winner faces Ligue 1's third-bottom");
    ok(res.some(r => r.country === 5 && r.notes.some(n => /Period 1 champions/.test(n)) && r.rounds.some(m => m.label === "Play-off · final")), "Netherlands: period champions, and the Eredivisie club waits in the final");
    const it = res.find(r => r.country === 3 && r.upperDiv === 0 && r.kind !== "spareggio");
    ok(it && (it.notes.some(n => /without a play-off/.test(n)) || it.rounds.some(m => /preliminary/.test(m.label))), "Italy: Serie B play-off with a preliminary round (or the 14-point rule)");
    ok(res.some(r => r.country === 3 && r.upperDiv === 1 && (r.rounds.some(m => m.label === "Play-out") || r.notes.some(n => /play-out/.test(n)))), "Italy: Serie B play-out (or the 5-point rule)");
    A.startNextSeason(G);
    const wrong = []; A.COUNTRIES.forEach((_, ci) => { for (let d = 0; d < A.NUM_DIVS; d++) if (divClubs(G, ci, d).length !== A.realSize(ci, d)) wrong.push(`${ci}/${d}: ${divClubs(G, ci, d).length}`); });
    ok(!wrong.length, "every division keeps its real size after the rollover", wrong.join("; "));
    const nl = G.clubs.filter(c => c.country === 5 && (before.get(c.id) === 1) !== (c.div === 1) && (before.get(c.id) === 2 || c.div === 2) && (before.get(c.id) <= 2 && c.div <= 2) && Math.min(before.get(c.id), c.div) === 1);
    ok(nl.length === 0, "no promotion between the Eerste and Tweede Divisie (as in real life)");

    // one league's rule change leaves the others alone
    const H = A.newGame(0, { seed: 72, rules: { legs: 1 } });
    A.setRule(H, "promoReleg@0", 4); A.setRule(H, "relegPlayoff@2", false);
    H.rules = Object.assign(H.rules, H.pendingRules || {}); H.pendingRules = null;
    simSeason(A, H);
    const mv = (ci, b) => H.leagueMoves.moves.find(m => m.country === ci && m.upperDiv === b).down.length;
    ok([0, 1, 2].every(b => mv(0, b) === 4), "England at 4 up / 4 down: 4 move at every level");
    ok([0, 1].every(b => mv(2, b) === 3) && !H.playoffs.results.some(r => r.country === 2 && r.rounds.some(m => m.label === "Relegation play-off")), "Germany without relegation play-offs: 3 go straight down");
    ok(mv(1, 0) === 3 && mv(1, 1) === 4, "Spain keeps its real format");
    const gn = A.formatNotes(A.newGame(0, { seed: 73 }), 2, 1).join(" ");
    ok(/3rd plays the Bundesliga's 16th over two legs/.test(gn) && /16th plays the 3\. Liga's 3rd/.test(gn), `2. Bundesliga notes describe both relegation play-offs (real places of 18)`, gn);
    const z = A.divZones(A.newGame(0, { seed: 73 }), 2, 0);
    ok(z.length === 18 && z[15] === "rpo" && z[16] === "down" && z[17] === "down" && z[0] === "champ", "Bundesliga zones (18 clubs): 16th in the relegation play-off, 17th and 18th down");

    // split season with halved points
    const S = A.newGame(0, { seed: 74, rules: { legs: 2, "split@1": "halve" } });
    const esp = S.clubs.find(c => c.country === 1 && c.div === 0).id;
    simSeason(A, S);
    let n = 0; S.schedule.forEach(rd => rd.forEach(g => { if (g.home === esp || g.away === esp) n++; }));
    ok(n === 37, `Spain split: 19 + 18 league games (got ${n})`);
    const t = A.tableFor(S, 0, 1);
    ok(t.slice(0, 10).every(c => c.splitGroup === 0) && t.slice(10).every(c => c.splitGroup === 1), "the top half always ranks above the bottom half");
    ok(t.every(c => c.preSplitPts != null && c.pld === 37), "points were halved at the split and every club played 37");
    let en = 0; const eng = S.clubs.find(c => c.country === 0 && c.div === 0).id; S.schedule.forEach(rd => rd.forEach(g => { if (g.home === eng || g.away === eng) en++; }));
    ok(en === 38, "England (no split) still plays 38");

    // head-to-head vs goal difference
    const T = A.newGame(0, { seed: 75, rules: { legs: 1 } });
    const pair = ci => { const [a, b] = T.clubs.filter(c => c.country === ci && c.div === 0);
      a.pts = b.pts = 50; a.gf = 30; a.ga = 40; b.gf = 40; b.ga = 20;   // b has the better goal difference
      T.schedule[0].push({ home: a.id, away: b.id, div: 0, country: ci, played: true, hs: 1, as: 0 });   // …but a won the meeting
      const tb = A.tableFor(T, 0, ci); return tb.indexOf(a) < tb.indexOf(b); };
    ok(pair(1) === true, "La Liga: head-to-head first");
    ok(pair(0) === false, "Premier League: goal difference first");
    // Italy's spareggio
    const I = A.newGame(0, { seed: 76, rules: { legs: 1 } });
    const it0 = A.tableFor(I, 0, 3); it0[0].pts = it0[1].pts = 80;
    const sp = A.runSpareggi(I);
    ok(sp.length === 1 && sp[0].rounds[0].label === "Title play-off" && A.tableFor(I, 0, 3)[0].id === sp[0].rounds[0].winId, "Serie A: a points tie for the title is settled by a play-off match");

    // an old save's default ladder becomes the real formats; a changed one stays
    const O = JSON.parse(JSON.stringify(A.newGame(0, { seed: 77 })));
    delete O.formatsV; O.rules.promoReleg = 3; O.rules.promoPlayoff = true;
    A.migrate(O);
    ok(O.rules.promoReleg === "real" && O.rules.promoPlayoff === "real", "old default ladder → real formats");
    const P = JSON.parse(JSON.stringify(A.newGame(0, { seed: 78 })));
    delete P.formatsV; P.rules.promoReleg = 4; P.rules.promoPlayoff = false;
    A.migrate(P);
    ok(P.rules.promoReleg === 4 && P.rules.promoPlayoff === false, "a ladder the user changed is kept (for every league)");
  },

  // Real clubs at real league sizes (Nov 2026), the league-size rule, clubs joining and
  // leaving, relocation, and how an old invented-club save converts.
  realClubs(A) {
    section("Real clubs, real league sizes, expansion and relocation");
    const G = A.newGame(0, { seed: 81, rules: { legs: 1 } });
    const sz = (X, ci) => [0, 1, 2, 3].map(d => divClubs(X, ci, d).length).join("/");
    ok(sz(G, 0) === "20/24/24/24" && sz(G, 2) === "18/18/20/18" && sz(G, 7) === "16/18/17/18", `real sizes: England ${sz(G, 0)}, Germany ${sz(G, 2)}, Russia ${sz(G, 7)}`);
    ok(G.clubs.length === 611 && G.clubs[0].name === "Liverpool" && G.clubs.find(c => c.abbr === "BAY").name === "Bayern Munich", `${G.clubs.length} real clubs (club 0 = ${G.clubs[0].name})`);
    ok(new Set(G.clubs.map(c => c.name)).size === G.clubs.length && new Set(G.clubs.map(c => c.abbr)).size === G.clubs.length, "names and abbreviations are unique");
    const big = G.clubs.find(c => c.name === "Real Madrid"), small = G.clubs.find(c => c.name === "Mérida");
    ok(big.prestige === 1 && big.capacity > G.clubs.find(c => c.name === "Málaga").capacity * 0.6, "a tier's biggest club starts with the most prestige");
    // fixtures: each club plays everyone in its own league once (legs 1), spread over one season
    const games = id => G.schedule.reduce((n, rd) => n + rd.filter(g => g.home === id || g.away === id).length, 0);
    const one = (ci, d) => divClubs(G, ci, d)[0];
    ok(games(one(0, 1).id) === 23 && games(one(2, 0).id) === 17 && games(one(7, 0).id) === 15 && games(one(7, 2).id) === 16,
      `one leg: Championship 23, Bundesliga 17, Russian Premier Liga 15, odd-sized Second League A 16 (got ${games(one(0, 1).id)}, ${games(one(2, 0).id)}, ${games(one(7, 0).id)}, ${games(one(7, 2).id)})`);
    const lastRound = id => { let r = -1; G.schedule.forEach((rd, i) => { if (rd.some(g => g.home === id || g.away === id)) r = i; }); return r; };
    ok(new Set([one(0, 1), one(2, 0), one(7, 0), one(4, 3)].map(c => lastRound(c.id))).size === 1, "every league finishes on the same final weekend");
    const H2 = A.newGame(0, { seed: 82, rules: { legs: 2 } });
    const g2 = id => H2.schedule.reduce((n, rd) => n + rd.filter(g => g.home === id || g.away === id).length, 0);
    ok(g2(divClubs(H2, 0, 1)[0].id) === 46 && g2(divClubs(H2, 2, 0)[0].id) === 34 && Object.values(H2.cupMD).includes("Final") && Object.values(H2.contMD).includes("Final"),
      "home & away: 46 Championship games, 34 Bundesliga games, every cup round still on the calendar");
    ok(G.cups[0].alive.length === 56 && G.cups[0].byes.length === 36 && G.cups[7].alive.length === 10, `cups: England's 92 → 28 preliminary ties, Russia's 69 → 5 (got ${G.cups[0].alive.length / 2}, ${G.cups[7].alive.length / 2})`);
    const ln = A.formatNotes(G, 0, 1).join(" ");
    ok(/bottom 3 go down/i.test(ln) && A.divZones(G, 0, 1).length === 24, "Championship zones cover 24 places");

    // a season at real sizes keeps them
    simSeason(A, G); A.startNextSeason(G);
    const wrong = []; A.COUNTRIES.forEach((_, ci) => { for (let d = 0; d < 4; d++) if (divClubs(G, ci, d).length !== A.realSize(ci, d)) wrong.push(ci + "/" + d); });
    ok(!wrong.length && G.clubs.length === 611, "after a season every league is still its real size", wrong.join(" "));

    // the size rule: Bundesliga 18 → 20, Serie A 20 → 16, England 22 with relocation on
    const S = A.newGame(0, { seed: 83, rules: { legs: 1, "size@2": 20, "size@3": 16, "size@0": 22, "relocation@0": "on" } });
    simSeason(A, S);
    const notes = S.leagueMoves.resize || {};
    ok(notes[2] && notes[3] && notes[0], "the season's end announces the size changes", JSON.stringify(notes));
    const n0 = S.clubs.length;
    A.startNextSeason(S);
    ok(sz(S, 2) === "20/18/20/18", `Bundesliga grows to 20 (Germany ${sz(S, 2)})`);
    ok(sz(S, 3) === "16/20/20/18", `Serie A shrinks to 16 (Italy ${sz(S, 3)})`);
    ok(sz(S, 0) === "22/24/24/24", `Premier League grows to 22 (England ${sz(S, 0)})`);
    const out = S.clubs.filter(c => c.out);
    ok(out.length === 4 && out.every(c => c.country === 3 && c.div === -1 && !Object.values(S.players).some(p => p.teamId === c.id)), `4 Italian clubs drop out of the league and release their players (${out.map(c => c.name).join(", ")})`);
    ok(S.clubs.length === n0 + 4, `${S.clubs.length - n0} new clubs join (2 German + 2 English)`);
    const founded = S.clubs.filter(c => c.founded);
    ok(founded.length === 1 && founded[0].country === 0 && founded[0].city === "Warrington", `with relocation on, one English place goes to an expansion club (${founded.map(c => c.name)})`);
    const fresh = S.clubs.slice(n0);
    ok(fresh.every(c => Object.values(S.players).filter(p => p.teamId === c.id).length >= 20 && c.manager), "new clubs arrive with a squad and a manager");
    ok(!S.schedule.some(rd => rd.some(g => out.some(c => c.id === g.home || c.id === g.away))), "clubs outside the league have no fixtures");
    ok(S.cups[3].alive.concat(S.cups[3].byes || []).every(id => !S.clubs[id].out), "…and aren't in the cup");

    // relocation: the user's club moves in the close season
    const R = A.newGame(0, { seed: 84, rules: { legs: 1, "relocation@0": "on" } });
    R.phase = "offseason"; R.boardConfidence = 70;
    const u = R.clubs[R.userTeamId], opts = A.relocationOptions(R, u.id);
    ok(opts.length === 8 && opts[0].city === "Warrington", `relocation options are the nation's cities without a club (${opts.map(o => o.city).join(", ")})`);
    const r = A.relocateClub(R, u.id, "Warrington", false);
    ok(r.ok && u.city === "Warrington" && u.name === "Warrington United" && u.rivalId == null && (u.movedFrom || [])[0] === "Liverpool", `the club moves (${u.name}, ${u.capacity} seats)`);
    ok(!A.relocationOptions(R, u.id).some(o => o.city === "Warrington") && !A.relocateClub(R, 1, "Warrington").ok, "the new city is taken");
    const R2 = A.newGame(0, { seed: 85 }); R2.phase = "offseason";
    ok(!A.relocateClub(R2, 0, "Warrington").ok && A.relocationOptions(R2, 0).length === 0, "with the real rule (relocation off) nobody moves");

    // an old save of invented clubs, 20 to a tier, converts
    const O = A.newGame(0, { seed: 86, legacy: true, rules: { legs: 1 } });
    delete O.clubsV;
    const oldName = O.clubs[O.userTeamId].name;
    O.finalsArchive = [{ comp: "FA Cup", homeName: oldName, home: O.clubs[O.userTeamId].abbr }];
    O.clubs[5].honours = [{ season: 2025, type: "cup", label: `Beat ${oldName} in the final` }];
    const rivalOld = O.clubs[3].name; O.clubs[O.userTeamId]._rivalName = rivalOld;
    A.migrate(O);
    ok(O.clubs[O.userTeamId]._rivalName === O.clubs[3].name && O.clubs[3].name !== rivalOld, `text fields on a club follow too (${rivalOld} → ${O.clubs[O.userTeamId]._rivalName})`);
    const nm = new Set(A.REAL_CLUBS.flatMap(R => R.tiers.flat().concat(R.reserve)).map(x => x.name));
    ok(O.clubsV === A.CLUBS_V && O.clubs.every(c => nm.has(c.name)), "every invented club now has a real name");
    ok(O.finalsArchive[0].homeName === O.clubs[O.userTeamId].name && O.finalsArchive[0].home === O.clubs[O.userTeamId].abbr && O.clubs[5].honours[0].label.includes(O.clubs[O.userTeamId].name), `text history follows the rename (${oldName} → ${O.clubs[O.userTeamId].name})`);
    ok(sz(O, 0) === "20/20/20/20", "sizes stay 20 until the season ends");
    simSeason(A, O); A.startNextSeason(O);
    const wr = []; A.COUNTRIES.forEach((_, ci) => { for (let d = 0; d < 4; d++) if (divClubs(O, ci, d).length !== A.realSize(ci, d)) wr.push(`${ci}/${d}=${divClubs(O, ci, d).length}`); });
    ok(!wr.length, "after one season the old save's leagues are their real sizes", wr.join(" "));
    ok(O.clubs.filter(c => c.out).length === 41 && O.clubs.length === 652, `England gains 12 clubs, five other nations lose 41 (${O.clubs.filter(c => c.out).length} out, ${O.clubs.length} total)`);
    const snap = JSON.stringify(O.clubs.map(c => c.name)); A.migrate(O);
    ok(JSON.stringify(O.clubs.map(c => c.name)) === snap, "migrating again changes nothing");
    // an old save caught in the summer names clubs by next season's tier
    const Q = A.newGame(0, { seed: 87, legacy: true, rules: { legs: 1 } });
    delete Q.clubsV; simSeason(A, Q);
    const relId = Q.leagueMoves.moves.find(m => m.country === 1 && m.upperDiv === 0).down[0];
    const upId = Q.leagueMoves.moves.find(m => m.country === 1 && m.upperDiv === 0).up[0];
    A.migrate(Q);
    const tierOf = name => A.REAL_CLUBS[1].tiers.findIndex(t => t.some(x => x.name === name));
    ok(tierOf(Q.clubs[relId].name) === 1 && tierOf(Q.clubs[upId].name) === 0, `in the summer, a relegated club gets a Segunda name (${Q.clubs[relId].name}) and a promoted one a La Liga name (${Q.clubs[upId].name})`);
  },

  // Real names only (Nov 2026): the stand-in nations (Albion, Iberia, …) are gone, and a
  // save that stored their names as text reads with the real ones after migrate.
  realNames(A) {
    section("Real league / nation names");
    const OLD = /(?<![A-Za-z] )Albion|Iberia|Rhineland|Padania|Gallia|Batavia|Lusitania|Sarmatia|Primera Liga|Ligue Première|Liga Lusa|🦁|🐂|🦅|🐺|🐓|🌷|⚓|🐻/;
    ok(A.COUNTRIES.map(c => c.name).join() === "England,Spain,Germany,Italy,France,Netherlands,Portugal,Russia", "the eight nations are real countries");
    ok(A.COUNTRIES.every(c => c.cup && !/ Cup$/.test(c.cup.replace(/^(FA|KNVB|Russian) Cup$/, "x"))), "each nation has its real cup name");
    const G = A.newGame(0, { seed: 61, rules: { legs: 1 } });
    ok(G.worldNames === 2, "a new career is stamped as using the real names");
    const clubOf = (ci, d) => G.clubs.find(c => (c.country || 0) === ci && c.div === d);
    const eng = clubOf(0, 0), esp = clubOf(1, 0), por = clubOf(6, 1), rus = clubOf(7, 1);
    // dress it up as an old save
    delete G.worldNames;
    eng.name = eng.name.split(" ")[0] + " Albion";
    eng.honours = [{ season: 2026, type: "cup", label: "Albion Cup winners" }];
    esp.honours = [{ season: 2026, type: "league", label: "Primera Liga champions" }, { season: 2025, type: "promo", label: "Promoted to Segunda" }];
    por.honours = [{ season: 2026, type: "promo", label: "Promoted to Liga 2" }];
    rus.honours = [{ season: 2026, type: "promo", label: "Promoted to Liga 2" }];
    G.news.unshift({ season: 2026, msg: `⬆️ ${por.name} are promoted to the Liga 2`, teamId: por.id },
      { season: 2026, msg: `⬆️ ${rus.name} are promoted to the Liga 2`, teamId: rus.id },
      { season: 2026, msg: "🌐 Friendly: 🦁 Albion 2-1 🐻 Sarmatia", teamId: null },
      { season: 2026, msg: "📺 Gallia's TV deal has COLLAPSED", teamId: null });
    G.finalsArchive = [{ comp: "Gallia Cup", homeName: "🦁 Albion", home: "🦁Alb" }];
    const p = Object.values(G.players).find(x => x.teamId === por.id);
    p.history = [{ season: 2025, country: 6, league: "Campeonato", team: por.name }, { season: 2024, country: 7, league: "Liga 3", team: rus.name }];
    A.migrate(G);
    ok(G.worldNames === 2, "migrate stamps an old save");
    ok(eng.name.endsWith(" Albion"), `a club called "… Albion" keeps its name (${eng.name})`);
    ok(eng.honours[0].label === "FA Cup winners", `old cup honour → ${eng.honours[0].label}`);
    ok(esp.honours.some(h => h.label === "La Liga champions") && esp.honours.some(h => h.label === "Promoted to Segunda División"), `Spanish honours → ${esp.honours.map(h => h.label).join(" / ")}`);
    ok(por.honours[0].label === "Promoted to Liga Portugal 2" && rus.honours[0].label === "Promoted to Second League A", `"Liga 2" follows the club's country (${por.honours[0].label} / ${rus.honours[0].label})`);
    ok(G.news[0].msg.endsWith("Liga Portugal 2") && G.news[1].msg.endsWith("Second League A"), "news items use their club's country");
    ok(G.news[2].msg.includes("England 2-1") && G.news[2].msg.includes("Russia") && G.news[3].msg.startsWith("📺 France's TV deal"), `international / nation news → ${G.news[2].msg}`);
    const f = G.finalsArchive[0];
    ok(f.comp === "Coupe de France" && f.homeName.endsWith(" England") && f.home.endsWith("Eng"), `finals archive → ${f.comp}, ${f.homeName}`);
    ok(p.history[0].league === "Liga 3" && p.history[1].league === "Second League B", `player history rows → ${p.history.map(h => h.league).join(", ")}`);
    // "Albion" is also a club suffix (nick / name) — that is a club, not the old nation
    const js = JSON.stringify(G, (k, v) => (k === "nick" || k === "name") && typeof v === "string" && /Albion$/.test(v) ? "" : v);
    const bad = js.match(OLD);
    ok(!bad, "no stand-in names left anywhere in the save", bad && js.slice(Math.max(0, bad.index - 60), bad.index + 40));
    const snap = JSON.stringify(G); A.migrate(G);
    ok(JSON.stringify(G) === snap, "migrating again changes nothing");
  },

  // Football Manager layer: the inbox. Bids, transfer requests and the media file
  // decisions that hold the Continue buttons; each reply does what it says; anything
  // settled somewhere else closes; the list stays bounded; a save carries it.
  inbox(A) {
    section("Inbox (Football Manager layer)");
    const G = A.newGame(0, { seed: 21 });
    const list = A.inboxList(G);
    ok(list.some(x => x.kind === "welcome" && /targets/.test(x.body)),
      "a new career opens with the chairman's welcome and the board's targets");

    // A bid lands while the summer window is open (matchdays 1-3).
    let guard = 0;
    while (!(G.transferOffers || []).length && guard++ < 60) A.generateTransferOffers(G);
    const bid = list.find(x => x.kind === "bid" && x.needs);
    ok(!!bid && A.inboxBlocking(G).includes(bid), "a bid for one of your players waits for a reply and holds the sim");
    const offer = bid && A.offerById(G, bid.ref.offerId);
    const res = bid ? A.inboxReply(G, bid.id, "accept") : { ok: false };
    ok(res.ok && offer && G.players[offer.playerId].teamId === offer.by && !A.offerById(G, offer.id) && !bid.needs,
      `accepting sells him to the bidder and clears the bid (${res.msg})`);

    // A bid turned down on the Transfers screen closes its inbox item.
    G.transferOffers = [];
    guard = 0;
    while (!G.transferOffers.length && guard++ < 60) A.generateTransferOffers(G);
    const bid2 = list.find(x => x.kind === "bid" && x.needs);
    G.transferOffers = [];   // as if handled on the Transfers screen
    A.inboxSync(G);
    ok(!!bid2 && !bid2.needs && bid2.closed, "a bid settled elsewhere closes its inbox item");

    // A transfer request: transfer-listing him is a real reply.
    const p = Object.values(G.players).find(x => x.teamId === G.userTeamId && !x.youth && !x.listed);
    p.wantsOut = true;
    A.inboxRequest(G, p);
    const req = list.find(x => x.kind === "request" && x.needs && x.ref.playerId === p.id);
    const r2 = req ? A.inboxReply(G, req.id, "list") : { ok: false };
    ok(r2.ok && p.listed === true && req.answer === "list", "a transfer request can be answered by listing him");

    // The media: answering in the inbox settles the press conference on the Hub too.
    G.presser = { kind: "badRun" };
    A.inboxPresser(G);
    const pr = list.find(x => x.kind === "presser" && x.needs);
    const r3 = pr ? A.inboxReply(G, pr.id, "0") : { ok: false };
    ok(r3.ok && G.presser === null, "answering the media in the inbox files the quote");

    // "Stop for decisions" off: decisions still wait, but nothing is held.
    A.inboxRequest(G, Object.values(G.players).find(x => x.teamId === G.userTeamId && !x.youth && x.id !== p.id));
    G.settings.inboxStops = false;
    ok(A.inboxWaiting(G).length > 0 && A.inboxBlocking(G).length === 0, "with Stop for decisions off, nothing holds the sim");
    G.settings.inboxStops = true;

    // Bounded: old finished items drop off, open decisions never do.
    const waiting = A.inboxWaiting(G).length;
    for (let i = 0; i < 400; i++) A.inboxAdd(G, { kind: "board", title: "filler " + i, body: "" });
    ok(A.inboxList(G).length <= A.INBOX_MAX && A.inboxWaiting(G).length === waiting,
      `the inbox stays at ${A.INBOX_MAX} or fewer and keeps every open decision`);

    // A save carries the inbox; loading it again changes nothing.
    const back = JSON.parse(JSON.stringify(G));
    A.migrate(back);
    ok(back.inbox.length === G.inbox.length && back.inboxSeq === G.inboxSeq, "the inbox survives a save and load");

    // Half a season of matchdays: staff reports arrive and nothing breaks.
    const G2 = A.newGame(5, { seed: 22 });
    let md = 0;
    while (G2.phase === "regular" && md++ < Math.round(G2.schedule.length * 0.45)) A.simRound(G2);
    const kinds = new Set(A.inboxList(G2).map(x => x.kind));
    const contractsDue = Object.values(G2.players).some(x => x.teamId === G2.userTeamId && !x.youth && x.years <= 1);
    ok(!contractsDue || kinds.has("contract"), "the January window brings the contracts report");
    const hurt = Object.values(G2.players).filter(x => x.teamId === G2.userTeamId && x.injury && x.injury.told);
    ok(hurt.every(x => A.inboxList(G2).some(it => it.kind === "injury" && it.title.startsWith(x.name))),
      `the physio reports every injury he has seen (${hurt.length} still out)`);
  },

  // Football Manager layer: match day. Opposition instructions move only your club's
  // numbers; the watched match now runs in 15-minute spans that add up to a full match;
  // team talks and shouts land as designed; AI clubs are untouched.
  matchday(A) {
    section("Match day (Football Manager layer)");
    const G = A.newGame(0, { seed: 31 });
    // move to the first matchday on which the user actually plays
    let guard = 0;
    while (!(A.nextUserFixture(G) && A.nextUserFixture(G).day === G.day) && guard++ < 10) A.simRound(G);
    const fx = A.nextUserFixture(G), user = G.clubs[G.userTeamId], opp = fx.opp;
    A.ensureXI(user, G.players); A.ensureXI(opp, G.players);

    // AI clubs: the FM hook is exactly neutral.
    const ai = G.clubs.find(c => c.id !== G.userTeamId && !c.out);
    const m0 = A.fmMods(ai, user, G.players);
    ok(m0.xgFor === 1 && m0.xgAgainst === 1 && m0.drain === 1, "the FM hook is exactly 1 for AI clubs");
    const t0 = A.tacticMods(ai), t1 = A.tacticMods(ai, user, G.players);
    ok(t0.xgFor === t1.xgFor && t0.xgAgainst === t1.xgAgainst && t0.drain === t1.drain,
      "an AI club's tactic numbers are the same with or without the opponent passed in");

    // Opposition instructions: marking their danger man cuts their chances; pressing tires you.
    const base = A.tacticMods(user, opp, G.players);
    const dm = A.dangerMan(opp, G.players);
    A.setOppInstr(G, "mark", dm.p.id);
    const marked = A.tacticMods(user, opp, G.players);
    ok(marked.xgAgainst < base.xgAgainst && marked.xgFor < base.xgFor,
      `tight-marking ${dm.p.name} (${Math.round(dm.share * 100)}% of their threat) cuts their chances and costs a little of ours`);
    A.setOppInstr(G, "press", true);
    ok(A.tacticMods(user, opp, G.players).drain > base.drain, "pressing their build-up tires your players faster");
    const other = G.clubs.find(c => c.id !== opp.id && c.id !== user.id && !c.out);
    ok(A.tacticMods(user, other, G.players).xgAgainst === A.tacticMods(user, other).xgAgainst,
      "instructions only apply against the opponent they were set for");
    const rep = A.oppReport(G, opp, fx.home);
    ok(rep.lines.length >= 3 && rep.danger && rep.danger.p.id === dm.p.id, "the assistant's report names their formation, form and danger man");
    A.inboxOppReport(G);
    ok(A.inboxList(G).some(x => x.kind === "scout" && x.title.includes(opp.name)), "the report is filed in the inbox before the match");

    // Team talks: the right talk in the right situation lands; reactions are repeatable.
    const M = A.liveInit(G);
    const ctx = A.talkContext(G, M, "pre");
    const best = A.TEAM_TALKS.pre.slice().sort((a, b) => (b.fit[ctx] || 0) - (a.fit[ctx] || 0))[0];
    const talk = A.applyTeamTalk(G, M, "pre", best.k);
    ok(talk && talk.reactions.length === (user.xi || []).length && M.talkBoost >= 1 && M.talkBoost <= 1.05,
      `"${best.label}" as ${ctx}: ${talk.reactions.length} reactions, chances ×${M.talkBoost.toFixed(3)}`);
    ok(A.fmNoise("talk", 1, 2, 3) === A.fmNoise("talk", 1, 2, 3) && A.fmNoise("talk", 1, 2, 3) !== A.fmNoise("talk", 1, 2, 4),
      "player reactions are repeatable and differ per player");
    M.shout = "demand";
    const lb = A.liveBoosts(G, M), side = M.homeId === G.userTeamId ? "H" : "A";
    ok(Math.abs(lb[side] - M.talkBoost * A.SHOUTS.demand.xgFor) < 1e-9 && Math.abs(lb[side === "H" ? "A" : "H"] - A.SHOUTS.demand.xgAgainst) < 1e-9,
      "a touchline shout moves both sides' chances as described");

    // The watched match in 15-minute spans adds up to one full match.
    let from = 0;
    A.LIVE_STOPS.forEach(stop => { A.livePlaySpan(G, M, stop - from); from = stop; });
    const starters = (user.xi || []).filter(id => M.started[id]);
    ok(M.done && M.minute === 90 && starters.length >= 10 && starters.every(id => M.minutes[id] === 90),
      `six spans make 90 minutes (${starters.length} starters on 90)`);
    ok(M.events.every(e => e.min >= 1 && e.min <= 90) && A.liveMomentsBetween(M, 0, 90).every(m => m.min >= 1 && m.min <= 90),
      `goals and moments sit inside the match (${M.hs}-${M.as}, ${M.shH}+${M.shA} shots)`);
    const day = G.day, pld = user.pld;
    A.liveFinish(G, M);
    ok(G.day === day + 1 && user.pld === pld + 1 && fx.game.played, "the full-time whistle records the result and plays the rest of the matchday");
    const ft = A.applyTeamTalk(G, M, "ft", "praise");
    ok(ft && ft.reactions.length >= 11, "a full-time talk reaches everyone who played");
  },

  // Football Manager layer: the squad. Squad status and promises, one-to-one chats, the
  // dressing room, training, roles and duties, and the FM attribute profile. All of it
  // is your club only: AI clubs' numbers are checked to be untouched.
  squad(A) {
    section("Squad, training and roles (Football Manager layer)");
    const G = A.newGame(0, { seed: 41 });
    const user = G.clubs[G.userTeamId];
    A.assignStatuses(G);
    const seniors = A.userSeniors(G);
    const xiSet = new Set((user.xi || []).map(String));
    const xiBest = seniors.filter(x => xiSet.has(String(x.id))).slice(0, 3);
    const keepers = seniors.filter(x => x.pos === "GK" && !xiSet.has(String(x.id)));
    ok(seniors.every(p => A.SQUAD_STATUS[p.status]) && xiBest.every(p => p.status === "star") && keepers.every(k => k.status === "backup"),
      "every senior player gets a squad status: the XI's best three are stars, spare keepers are backups");
    ok(A.xiCohesion(G, user) === 1, "a new career's XI counts as settled (nobody joined this season)");

    // A star who isn't starting asks to see you; a broken promise costs him and the room.
    const p = seniors[3];
    A.setStatus(G, p, "star");
    user.pld = 10;
    p.compStats = { L: { Start: 1 } };
    seniors.forEach(q => { if (q !== p) q.compStats = { L: { Start: 9 } }; });
    A.statusCheck(G);
    const ask = A.inboxList(G).find(x => x.kind === "playtime" && x.ref.playerId === p.id && x.needs);
    ok(!!ask, `${p.name} (star, ${Math.round(A.startShare(G, p) * 100)}% of starts) asks for more football`);
    A.inboxReply(G, ask.id, "promise");
    ok((G.promises || []).some(x => x.pid === p.id), "promising him games records the promise");
    const before = p.morale, mate = seniors[5], mateBefore = mate.morale;
    G.day += 7;
    A.judgePromises(G);
    ok(p.morale <= before - 15 && mate.morale === Math.max(0, mateBefore - 2) && !(G.promises || []).length,
      `a broken promise: his morale ${before} → ${p.morale}, the room −2`);

    // One-to-one chats: earned praise lands, and you can't spam it.
    const q = seniors[1];
    q.stats.App = 6; q.stats.ratingSum = 6 * 7.6; q.stats.ratingN = 6; q.morale = 60;
    const r1 = A.chatWithPlayer(G, q, "praise"), r2 = A.chatWithPlayer(G, q, "praise");
    ok(r1.ok && q.morale === 65 && !r2.ok, `praising an in-form player lands once (${r1.msg}); again straight away is refused`);

    // The dressing room: three leaders; an unsettled leader drags the room.
    const leaders = A.teamLeaders(G);
    ok(leaders.length === 3, `three team leaders (${leaders.map(x => x.name).join(", ")})`);
    leaders[0].morale = 20;
    const other = seniors.find(x => !leaders.includes(x)), om = other.morale;
    A.dressingRoomWeek(G);
    ok(other.morale === Math.max(0, om - 1) && typeof user.cohesion === "number", "an unsettled leader costs the room a point of morale a week");

    // Training: intensity and focus act on your club only.
    user.training = { focus: "rest", intensity: "heavy" };
    const ai = G.clubs.find(c => c.id !== user.id && !c.out);
    const aiP = Object.values(G.players).find(x => x.teamId === ai.id);
    ok(A.fmDevMult(G, ai, aiP) === 1 && A.fmInjuryMult(ai, aiP) === 1, "AI clubs' development and injury risk are untouched");
    user.training = { focus: "balanced", intensity: "heavy" };
    const heavy = A.fmDevMult(G, user, p);
    user.training = { focus: "balanced", intensity: "light" };
    ok(heavy > A.fmDevMult(G, user, p), "heavy training develops faster than light");
    user.training = { focus: "rest", intensity: "normal" };
    const tired = seniors[6]; tired.fitness = 70;
    A.trainingWeek(G);
    ok(tired.fitness === 76, `a rest week recovers 6 extra fitness (${tired.fitness})`);

    // Learning a position, and an individual attribute focus.
    const learner = seniors.find(x => x.pos !== "GK" && A.learnablePositions(x).length);
    const pos = A.learnablePositions(learner)[0];
    learner.trainFocus = "pos:" + pos;
    for (let i = 0; i < 30 && learner.trainFocus; i++) A.trainingWeek(G);
    ok((learner.positions || []).includes(pos) && A.inboxList(G).some(x => x.kind === "training" && x.title.includes(pos)),
      `${learner.name} learned ${pos} in training`);
    const f = seniors.find(x => x.pos !== "GK" && x.sho < 95);
    f.trainFocus = "sho"; const sho = f.sho;
    A.fmFocusGrowth(G, f);
    ok(f.sho === sho + 1, "an attribute focus grows that attribute");

    // Roles and duties.
    const slots = A.FORMATIONS[user.formation] || A.FORMATIONS["4-3-3"];
    A.ensureXI(user, G.players);
    const none = A.rolesEffect(user, G.players);
    slots.forEach((s, i) => { const rs = A.ROLES[A.roleGroup(s)]; A.setSlotRole(user, i, rs[rs.length - 1].k, "attack"); });
    const attacking = A.rolesEffect(user, G.players);
    ok(none.xgFor === 1 && attacking.xgFor > 1 && attacking.xgAgainst > 1, `attacking duties: chances ×${attacking.xgFor.toFixed(3)} for, ×${attacking.xgAgainst.toFixed(3)} against`);
    const st = A.roleFit(G.players[user.xi[0]], slots[0], A.ROLES[A.roleGroup(slots[0])][0]).stars;
    ok(st >= 1 && st <= 5, "role fit is shown as 1–5 stars");

    // The FM profile: repeatable, on the 1–20 scale, and an injury-prone player is rated so.
    const m1 = A.mentalOf(p), m2 = A.mentalOf(p);
    ok(JSON.stringify(m1) === JSON.stringify(m2) && Object.values(m1).every(v => v >= 1 && v <= 20),
      "mental and hidden attributes are repeatable and on the 1–20 scale");
    const prone = Object.values(G.players).find(x => (x.traits || []).includes("injuryProne"));
    ok(!prone || A.mentalOf(prone).injuryProneness >= 15, "an injury-prone player shows high injury proneness");
    ok(A.fm20(99) === 20 && A.fm20(20) === 1, "attributes convert to FM's 1–20 scale");

    // A season with all of it switched on still plays cleanly.
    let md = 0;
    while (G.phase === "regular" && md++ < 20) A.simRound(G);
    ok(G.day >= 18 && user.pld > 0, `twenty matchdays play cleanly with training, roles and statuses on (day ${G.day})`);
  },

  // Football Manager layer: staff as people, and the scouting network and shortlist.
  staff(A) {
    section("Staff and scouting (Football Manager layer)");
    const G = A.newGame(0, { seed: 51 });
    const user = G.clubs[G.userTeamId];
    const m1 = A.staffMarket(G, "att"), m2 = A.staffMarket(G, "att");
    ok(JSON.stringify(m1) === JSON.stringify(m2) && m1.every(c => c.rating >= 5 && c.rating <= 19),
      "the staff market is the same all season, ratings 5–19");
    const best = m1.slice().sort((a, b) => b.rating - a.rating)[0];
    A.hireStaff(G, best);
    const tier = best.rating >= 15 ? 3 : best.rating >= 10 ? 2 : 1;
    ok(A.coachLvl(user, "att") === tier && A.staffOf(user, "att").name === best.name,
      `hiring ${best.name} (${best.rating}) sets the attacking coaching tier to ${tier}`);
    const ai = G.clubs.find(c => c.id !== user.id && !c.out);
    const old = Math.round(["att", "def", "gk", "fit"].reduce((s, r) => s + A.COACH_WAGE[A.coachLvl(ai, r)], 0) * 10) / 10;
    ok(A.coachWageBill(ai) === old, "an AI club's coaching wage bill is unchanged");
    A.releaseStaff(G, "att");
    ok(A.coachLvl(user, "att") === 0 && !A.staffOf(user, "att"), "letting him go empties the role");
    user.coaches = { att: 0, def: 2, gk: 0, fit: 0 };
    A.ensureStaffPeople(G); const once = JSON.stringify(user.staff); A.ensureStaffPeople(G);
    ok(A.staffOf(user, "def").rating === 12 && JSON.stringify(user.staff) === once, "an old tier-2 coach becomes a named coach rated 12, once");

    // the physio takes weeks off injuries
    A.hireStaff(G, Object.assign({}, A.staffMarket(G, "physio")[0], { rating: 19 }));
    const hurt = Object.values(G.players).filter(p => p.teamId === user.id && !p.youth).slice(0, 8);
    hurt.forEach(p => A.injure(p, 6));
    for (let d = 0; d < 4; d++) { G.day = d; A.staffWeek(G); }
    ok(hurt.some(p => p.injury.weeks < 6), `a top physio speeds recovery (${hurt.filter(p => p.injury.weeks < 6).length} of 8 back sooner)`);

    // scouting: knowledge grows, reports arrive, and they clear the fog
    const sc = A.scoutingOf(G);
    const n = A.scoutCount(G);
    for (let c = 0; c < n; c++) A.toggleScoutAssign(G, c);
    ok(sc.assign.length === n && !A.toggleScoutAssign(G, 7).ok, `${n} scout(s) out; one more is refused`);
    G.day = 10;
    A.scoutingWeek(G);
    ok((sc.know[0] || 0) > 0, `a week abroad builds knowledge (${Math.round(sc.know[0])}%)`);
    const target = Object.values(G.players).find(p => p.teamId != null && p.teamId !== user.id && p.age >= 22 && !p.youth);
    A.requestScoutReport(G, target);
    G.day = 13;
    A.scoutingWeek(G);
    const rep = A.inboxList(G).find(x => x.kind === "report" && x.title.includes(target.name));
    A.syncScoutKnow(G);
    ok(!!rep && /★/.test(rep.body) && A.scoutConf(target) === 1, "the chief scout's report arrives with stars, and he is fully known");
    A.toggleShortlist(G, target); target.listed = true;
    A.scoutingWeek(G);
    ok(A.inboxList(G).some(x => x.title.startsWith("Shortlist: " + target.name)), "a shortlisted player going up for sale is flagged");
  },

  // Football Manager layer: your career and the board, and transfer talks.
  career(A) {
    section("Career, board and transfer talks (Football Manager layer)");
    // A new career at the league's strongest club is not told to avoid relegation.
    const probe = A.newGame(0, { seed: 61 });
    const top = probe.clubs.filter(c => !c.out && c.div === 0 && (c.country || 0) === 0)
      .sort((a, b) => A.clubStrength(b, probe.players) - A.clubStrength(a, probe.players))[0];
    const G = A.newGame(top.id, { seed: 61 });
    ok(G.expectation.target !== "safe", `${top.name}, the strongest squad, is asked to "${G.expectation.text}"`);
    const user = G.clubs[G.userTeamId];

    // Badges: the club pays, the course runs its time, team talks land harder.
    const m = A.managerOf(G), rep0 = m.rep, budget0 = user.budget;
    const c1 = A.startCourse(G);
    ok(c1.ok && user.budget < budget0 && !A.startCourse(G).ok, "a coaching course starts (paid by the club); only one at a time");
    G.day = m.course.due; A.courseWeek(G);
    ok(m.badge === 1 && m.rep > rep0 && A.badgeRespect(G) > 1, `the C licence is passed: reputation ${rep0} → ${m.rep}`);

    // The national FA calls once your reputation is high enough.
    m.rep = 70; A.repSeasonEnd(G);
    const nat = A.inboxList(G).find(x => x.kind === "career" && x.needs);
    ok(!!nat, `at ${A.repLabel(70)} reputation the national FA offers you the job`);
    A.inboxReply(G, nat.id, "accept");
    const ci = user.country || 0;
    const pool = A.eligibleNationals(G, ci);
    const pick = pool[pool.length - 1];
    A.toggleNatPick(G, pick);
    ok(G.natJob && A.natPicked(G, ci).includes(pick.id) && A.eligibleNationals(G, ci)[0].id === pick.id,
      "you manage the national team and your call-ups come first");

    // The club vision and the board.
    const v = A.visionOf(G);
    ok(v.goals.length === 3 && JSON.stringify(A.visionOf(G).goals) === JSON.stringify(v.goals), `a three-goal club vision (${v.goals.join(", ")})`);
    G.boardConfidence = 40;
    const no = A.askBoard(G, "budget");
    ok(no.ok && G.boardConfidence === 38 && !A.askBoard(G, "budget").ok, "a board low on confidence says no, minds being asked, and once a season is the limit");
    G.boardConfidence = 80;
    const b0 = user.budget, yes = A.askBoard(G, "academy");
    ok(yes.ok && user.academy.level >= 2, "a confident board funds the academy");

    // The interview sets the new board's confidence and the vision's first goal.
    const other = G.clubs.find(c => c.id !== user.id && !c.out && c.div === 1);
    A.interviewAndTakeJob(G, other.id, "youth", "nothing");
    ok(G.userTeamId === other.id && G.boardConfidence === 64 && A.visionOf(G).goals[0] === "youth",
      "the interview answers set the new board's confidence and the vision's first goal");

    // Transfer talks: refused, countered, accepted; terms; instalments paid next season.
    const me = G.clubs[G.userTeamId];
    me.budget = 400;
    G.day = 0;   // the summer window (matchdays 1-3)
    const target = Object.values(G.players).find(p => p.teamId != null && p.teamId !== me.id && p.value > 5 && !p.youth);
    const ask = A.clubAsk(G, target);
    ok(A.answerBid(G, target, { now: ask * 0.5 }).verdict === "reject" && A.answerBid(G, target, { now: ask * 0.9 }).verdict === "counter"
      && A.answerBid(G, target, { now: ask * 0.7, later: ask * 0.35 }).verdict === "accept",
      `the seller refuses half, counters 90%, and accepts 70% now + 35% next season (ask ${ask})`);
    ok(A.termsDemand(target, "star", 3, 0) < A.termsDemand(target, "backup", 3, 0), "promising a bigger role means he asks for less");
    const from = target.teamId, sellerB = G.clubs[from].budget, b1 = me.budget;
    const deal = { now: round1(ask * 0.7), later: round1(ask * 0.35), addOn: 0, sellOn: 10 };
    const r = A.completeSigning(G, target, deal, { wage: 3, years: 4, status: "regular", bonus: 1, release: 100 });
    ok(r.ok && target.teamId === me.id && target.status === "regular" && target.years === 4 && me.budget < b1 - deal.now,
      `signed: ${r.msg}`);
    ok((G.instalments || []).length === 1, "the second payment is booked for next season");
    const before = me.budget, sellerMid = G.clubs[from].budget;
    A.settleTransferDebts(G);
    ok(me.budget < before && G.clubs[from].budget > sellerMid && !(G.instalments || []).length, "the instalment is paid at the turn of the season");

    // Deadline day is recognised the matchday after the window shuts.
    const n = G.schedule.length; G.phase = "regular"; G.day = Math.round(n * 0.48) + 1;
    ok(A.deadlineJustPassed(G), "the Hub knows the window has just shut");
  },

  // Football Manager layer: monthly awards, media mind games, the youth intake preview,
  // reserves, loan reports and the Data hub's match log.
  extras(A) {
    section("Monthly awards, media, youth and the data hub (Football Manager layer)");
    const G = A.newGame(0, { seed: 71 });
    const user = G.clubs[G.userTeamId];
    let md = 0;
    while (G.phase === "regular" && md++ < 9) A.simRound(G);
    const rec = (G.monthly || [])[0];
    ok(rec && rec.mgr && rec.pom && G.clubs[rec.mgr.id], `monthly awards after two months: manager ${G.clubs[rec.mgr.id].name}, player ${rec.pom.name} (${rec.pom.r})`);
    ok((G.matchLog || []).length > 0 && G.matchLog.every(m => typeof m.xf === "number" && typeof m.xa === "number"),
      `the data hub's match log has ${G.matchLog.length} of your matches with xG`);
    const avg = A.positionAverages(G, "ST");
    ok(avg.sho > avg.def, "the striker average shoots better than it defends (radar baseline)");

    // Mind games: the other manager speaks before a big game; praising them makes them complacent.
    const rival = G.clubs[user.rivalId] || G.clubs.find(c => c.id !== user.id && c.div === user.div && !c.out);
    user.rivalId = rival.id;
    for (let d = 0; d < 12; d++) A.inboxMindGames(G, { opp: rival, day: 100 + d });
    const mg = A.inboxList(G).find(x => x.kind === "media" && x.needs);
    ok(!!mg, "the rival manager's comments arrive as a decision");
    A.inboxReply(G, mg.id, "praise");
    A.ensureXI(user, G.players); A.ensureXI(rival, G.players);
    ok(A.fmMods(user, rival, G.players).xgAgainst < A.fmMods(user, G.clubs.find(c => c.id !== rival.id && c.id !== user.id && !c.out), G.players).xgAgainst,
      "praising them leaves them complacent in that game only");

    // Youth intake preview: the standout's position is what was promised.
    const q = A.intakeQuality(G, user), pos = A.intakeStandout(G, user);
    const before = new Set(Object.keys(G.players));
    A.youthIntake(G, user);
    const fresh = Object.values(G.players).filter(p => !before.has(String(p.id)) && p.teamId === user.id);
    ok(fresh.length > 0 && fresh[0].pos === pos, `the intake's standout is the previewed ${pos} (${q.label})`);

    // Reserves: a youngster without first-team games still develops a little.
    const kid = Object.values(G.players).find(p => p.teamId === user.id && !p.youth && p.age <= 23 && (p.pot || p.ovr) > p.ovr + 3);
    if (kid) {
      kid.resApps = 8; const sum0 = ["pac", "sho", "pas", "dri", "def", "phy"].reduce((s, k) => s + (kid[k] || 0), 0);
      for (let d = 0; d < 12; d++) { G.day = 40 + d; A.reserveGrowth(G, kid); }
      const sum1 = ["pac", "sho", "pas", "dri", "def", "phy"].reduce((s, k) => s + (kid[k] || 0), 0);
      ok(sum1 > sum0, `reserve games still develop ${kid.name} (+${sum1 - sum0} attribute points over 12 checks)`);
    } else ok(true, "no young player with headroom to test reserves on (skipped)");

    // Loan reports: a player out on loan is reported on each month.
    const out = Object.values(G.players).find(p => p.teamId === user.id && !p.youth && p.id !== (kid && kid.id));
    const host = G.clubs.find(c => c.id !== user.id && !c.out);
    out.loanOwner = user.id; out.teamId = host.id;
    G.day = A.MONTH_MDS * 5 - 1;
    A.youthWeek(G);
    ok(A.inboxList(G).some(x => x.kind === "loans" && x.body.includes(out.name)), `the loan manager reports on ${out.name} at ${host.name}`);
  },
};

function round1(x) { return Math.round(x * 10) / 10; }

/* ---------------------------------- main --------------------------------- */
const want = process.argv[2];
const app = loadGame();
console.log(`Fance GM — Soccer · headless checks${want ? ` (${want})` : ""}`);
const names = want ? [want] : Object.keys(CHECKS);
for (const n of names) {
  if (!CHECKS[n]) { console.error(`unknown check "${n}" — have: ${Object.keys(CHECKS).join(", ")}`); process.exit(2); }
  CHECKS[n](app);
}
console.log(`\n${failures ? "\x1b[31m" : "\x1b[32m"}${checksRun - failures}/${checksRun} passed\x1b[0m`);
process.exit(failures ? 1 : 0);
