#!/usr/bin/env node
/*
 * Headless sim harness for Fance GM — Baseball.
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

// Everything the checks below need to reach inside the app bundle.
const EXPORTS = [
  "agentOf", "agentRelation", "agentOffer", "agentRelease", "agentsSeasonDrift", "agentAskMult", "agentChanceShift", "joinChance", "migrate",
  "weeklyNewGame","weeklyBrief","saveGame","listSlots","joinChance","willJoin","joinClubLevel","teamSituation",
  "estValue", "playerValue", "perfOvr",
  // Football Manager layer (Dec 2026)
  "inboxList", "inboxAdd", "inboxReply", "inboxSync", "inboxBlocking", "inboxWaiting", "inboxPresser", "inboxOffer",
  "makeAITradeOffer", "giveTeamTalk", "talkBatMult", "userNextGame", "rosterOf", "INBOX_MAX", "TEAM_TALKS",
  "realTeams", "TEAM_DEFS", "AAA_DEFS", "COLLEGE_DEFS", "TEAMS_V",
  "newGame", "migrate", "simDay", "isMlbId",
  "rules", "setRule", "ruleValue", "applyPendingRules",
  "RULES_DEFAULT", "SEASON_LENGTHS", "SEASON_PRESETS", "countScheduledGames",
  "enterPlayoffs", "activeSeriesList", "playoffSeriesGame", "buildNextRound", "seriesLenFor",
  "payroll", "capSpaceFor", "ROSTER_CAP", "rosterOf",
  "startFantasyDraft", "fantasyOnClock", "fantasyAIPick", "fantasyPick", "DIFFICULTIES",
  "personalityOf", "answerPresser", "pickPresser", "PERSONALITIES",
  "ballot", "voteAward", "backfillVotes", "AWARD_VOTERS", "VOTED_AWARDS",
  "seasonCardData", "drawSeasonCard", "playoffRunOf", "recordSeasonHistory", "startNewSeason",
  "whatIfSetup", "whatIfReplay", "whatIfBoxIds", "flushLevel", "movePlayerToFA",
  "goldTable", "goldEliminated", "processOffseason", "autoDraftAll", "playoffSeeds",
  "openRuleVote", "resolveRuleVote", "castRuleVote", "RULE_BALLOT",
  "levelOf", "countScheduledGames", "expandLeague", "lobbyBallot", "applyRevShare", "startCampaign", "withdrawCampaign", "voteInfluence", "voteOfficeRows", "voteCashPrice", "voteCanPay",
];

/* ------------------------------- load the app ---------------------------- */
function loadGame() {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const m = html.match(/<script type="text\/babel-src" id="app-src">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("couldn't find the app-src block in index.html");

  // Babel-standalone expects a browser-ish global; give it one before requiring.
  const babelSandbox = { window: {}, self: {}, console, process, setTimeout, clearTimeout };
  babelSandbox.global = babelSandbox;
  vm.createContext(babelSandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "vendor/babel.min.js"), "utf8"), babelSandbox);
  const Babel = babelSandbox.Babel || babelSandbox.window.Babel;
  if (!Babel) throw new Error("vendored Babel didn't expose a Babel global");

  let code = Babel.transform(m[1], { presets: [["react", { runtime: "classic" }]] }).code;
  // Top-level `const`/`let` in a vm script don't become context globals (only `var`
  // and function declarations do), so publish everything the checks reach for.
  code += `\n;globalThis.__APP__ = {${EXPORTS.map(n => `${n}: typeof ${n} !== "undefined" ? ${n} : undefined`).join(", ")}};`;

  // Minimal shims. Components are never invoked, so React only needs to exist.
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
    indexedDB: undefined,                      // forces the localStorage fallback path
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
  if (cond) { console.log(`  \x1b[32m✓\x1b[0m ${label}`); }
  else { failures++; console.log(`  \x1b[31m✗ ${label}\x1b[0m${detail ? `\n      ${detail}` : ""}`); }
}
function section(name) { console.log(`\n\x1b[1m${name}\x1b[0m`); }

// Play a franchise from opening day to the end of the regular season.
function simRegularSeason(A, G) {
  let guard = 0;
  while (G.day < G.schedule.length && guard++ < 400) A.simDay(G);
  return G;
}
const teamGames = t => t.w + t.l;

/* --------------------------------- checks -------------------------------- */
const CHECKS = {
  // Weekly challenge (Dec 2026): one week = one setup, kept apart from the save slots.
  weekly(A) {
    section("Weekly challenge");
    const fingerprint = week => JSON.stringify(A.weeklyNewGame(week, 1));
    const first = fingerprint("2026-W50");
    A.newGame(5);   // unrelated play in between must not change the week's setup
    ok(fingerprint("2026-W50") === first, "the same week gives exactly the same world, twice");
    ok(fingerprint("2026-W51") !== first, "another week gives another world");
    const weeks = Array.from({ length: 52 }, (_, i) => A.weeklyBrief("2027-W" + String(i + 1).padStart(2, "0")));
    ok(new Set(weeks.map(b => b.team)).size > 15, "a year of weeks rotates through many clubs");
    ok(new Set(weeks.map(b => b.problemId)).size === 3, "every problem comes up in a year");
    // All three problems can be set up and played to a result.
    const byProblem = new Map(weeks.map(b => [b.problemId, b.week]));
    A.localStorage.setItem("pocketgm_slots", "[]");
    for (const [problem, week] of byProblem) {
      const G = A.weeklyNewGame(week, 2);
      A.saveGame(G);
      simRegularSeason(A, G);
      if (G.phase === "regular") A.enterPlayoffs(G);
      const r = G.weekly.result;
      ok(!!r && r.met === r.score >= 500, `${problem}: ${G.weekly.team}, ${G.weekly.goalText} → ${r && r.line}`);
    }
    ok(A.listSlots().length === 0, "saving a challenge adds nothing to the save slots");
  },

  // Player agents (Dec 2026): how you treat one client moves the agent's other clients, within
  // bounds, for your club only; AI results and old saves are untouched.
  agents(A) {
    section("Player agents (relationship, price, AI untouched)");
    const G = A.newGame(29, { seed: 41 });
    const me = G.userTeamId, other = G.userTeamId === 0 ? 1 : 0;
    const players = Object.values(G.players).filter(p => !p.retired && p.teamId !== me);
    // clients of one agent whose chance is mid-range, so a nudge in either direction can show
    const byAgent = {};
    players.forEach(p => {
      const c = A.joinChance(G, p, me, 1);
      if (c > 0.2 && c < 0.75) (byAgent[A.agentOf(p).i] = byAgent[A.agentOf(p).i] || []).push(p);
    });
    const group = Object.values(byAgent).sort((x, y) => y.length - x.length)[0] || [];
    ok(group.length >= 2, `one agent has several clients to test with (${group.length})`);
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
    players.filter(p => A.agentOf(p).i === A.agentOf(a).i).slice(0, 60).forEach(p => A.agentRelease(G, p));
    ok(A.agentRelation(G, a) >= -100, `the relationship is bounded (${A.agentRelation(G, a)})`);
    ok(Math.abs(A.agentChanceShift(G, a, me)) <= 0.25 && A.agentAskMult(G, a) <= 1.1,
      `so are its effects (chance ${A.agentChanceShift(G, a, me).toFixed(2)}, ask x${A.agentAskMult(G, a).toFixed(3)})`);
    const before = A.agentRelation(G, a);
    A.agentsSeasonDrift(G);
    ok(A.agentRelation(G, a) > before && A.agentRelation(G, a) < 0, "it fades toward neutral each season");

    // AI results: the same dice play the same league with or without a sour book
    const play = sour => {
      const real = Math.random;
      let n = 777;
      Math.random = () => { n = (n * 48271) % 2147483647; return n / 2147483647; };
      try {
        const W = A.newGame(0, { seed: 8 });
        if (sour) {
          const v = {};
          for (let i = 0; i < 36; i++) v[i] = -100;
          W.agentRel = { club: W.userTeamId, season: W.season, v, done: {} };
        }
        for (let i = 0; i < 12; i++) A.simDay(W);
        return W.teams.map(t => `${t.w}:${t.rs}:${t.ra}`).join(',');
      } finally { Math.random = real; }
    };
    ok(play(false) === play(true), "AI results are unchanged by your relationships");

    // an old save has no book at all
    const old = JSON.parse(JSON.stringify(A.newGame(3, { seed: 6 })));
    delete old.agentRel;
    A.migrate(old);
    const p = Object.values(old.players)[0];
    ok(!old.agentRel && A.agentRelation(old, p) === 0 && A.joinChance(old, p, old.userTeamId, 1) > 0,
      "an old save loads with neutral relationships");
  },

  // Players can say no (Dec 2026): a weak club is turned down more often than a strong one by
  // the same kind of player, money over the ask wins players back, and the answer is fixed.
  joinRefusals(A) {
    section("Players can say no (club level + money)");
    const G = A.newGame(0, { seed: 41 });
    const lv = id => A.joinClubLevel(G, id);
    const ids = G.teams.map(t => t.id).sort((a, b) => lv(b) - lv(a));
    const top = ids[0], low = ids[ids.length - 1];
    // The kind of signing a club chases: 2-8 OVR better than its own best 13.
    const near = id => {
      const s = A.teamSituation(G, id).strength;
      return Object.values(G.players).filter(p => p.teamId !== id && p.ovr >= s + 2 && p.ovr <= s + 8);
    };
    const noRate = (id, pay) => {
      const ps = near(id);
      return ps.filter(p => !A.willJoin(G, p, id, pay).ok).length / Math.max(1, ps.length);
    };
    const pct = x => Math.round(x * 100) + "%";
    const topNo = noRate(top, 1), lowNo = noRate(low, 1), lowPaid = noRate(low, 1.35);
    console.log(`    levels: best ${lv(top).toFixed(1)}, worst ${lv(low).toFixed(1)}; `
      + `${near(top).length} / ${near(low).length} players in range`);
    ok(topNo > 0.03 && topNo < 0.45, `a strong club is turned down now and then (${pct(topNo)})`);
    // Kyle's case: the SAME good players (at the best club's level) asked by a weak club.
    const good = Object.values(G.players).filter((p) => p.teamId !== top && p.teamId !== low && !p.retired
      && p.ovr >= A.teamSituation(G, top).strength - 2 && p.ovr <= A.teamSituation(G, top).strength + 6);
    const goodNo = (id) => good.filter((p) => !A.willJoin(G, p, id, 1).ok).length / Math.max(1, good.length);
    ok(goodNo(low) > goodNo(top) + 0.25, `good players turn a weak club down far more (${pct(goodNo(low))} vs ${pct(goodNo(top))})`);
    ok(lowPaid < lowNo - 0.1, `paying 35% over the ask wins some back (${pct(lowPaid)})`);
    const p = near(low)[0];
    ok(A.willJoin(G, p, low, 1).ok === A.willJoin(G, p, low, 1).ok, "asking twice in a season gives the same answer");
  },
  // Real MLB clubs (Nov 2026), and an old invented-club save converting to them.
  realTeams(A) {
    section("Real MLB clubs, affiliates, colleges and ballparks");
    const G = A.newGame(0, { seed: 5 });
    const nm = id => G.teams[id].name;
    ok(G.teams.length === 30 && nm(0) === "New York Yankees" && nm(14) === "Sacramento Athletics" && nm(29) === "Colorado Rockies", `30 real clubs (${nm(0)}, ${nm(14)}, ${nm(29)})`);
    ok(G.teams.filter(t => t.league === "American").length === 15 && G.teams.filter(t => t.league === "National" && t.division === "West").length === 5, "American and National Leagues, five clubs to a division");
    ok(G.teams[29].ballpark.name === "Coors Field" && G.teams[29].ballpark.pf >= 1.05 && G.teams[1].ballpark.name === "Fenway Park", "real ballparks, Coors Field the most hitter-friendly");
    ok(G.aaaTeams[4].name === "Durham Bulls" && G.aaaTeams[4].parent === 4, `real Triple-A affiliates (${G.aaaTeams[0].name}, ${G.aaaTeams[4].name})`);
    ok(G.collegeTeams.length === 24 && G.collegeTeams.some(c => c.name === "LSU Tigers" && c.league === "SEC"), "24 real college programs (ACC and SEC)");
    ok(new Set(G.teams.map(t => t.abbr)).size === 30 && G.teamsV === A.TEAMS_V, "unique abbreviations; a new career is stamped");
    // dress it up as an old save
    const O = JSON.parse(JSON.stringify(A.newGame(3, { seed: 6 })));
    delete O.teamsV;
    O.teams.forEach((t, i) => { t.name = "Old Town " + i; t.abbr = "O" + i; t.league = t.league === "American" ? "Empire" : "Pioneer"; });
    O.aaaTeams.forEach(at => { at.name = O.teams[at.parent].name + " (AAA)"; at.league = O.teams[at.parent].league; });
    O.collegeTeams.forEach(c => { c.league = c.league === "ACC" ? "Coastal" : "Heartland"; });
    O.awards = { leagues: { Empire: { mvp: null }, Pioneer: { mvp: null } } };
    O.news = [{ season: 2026, msg: "🏅 Somebody won the Empire League MVP for Old Town 3", teamId: 3 }];
    O.champions = [{ season: 2025, id: 7, abbr: "O7", name: "Old Town 7" }];
    A.migrate(O);
    ok(O.teamsV === A.TEAMS_V && O.teams[3].name === A.TEAM_DEFS[3][0] + " " + A.TEAM_DEFS[3][1] && O.teams.every(t => t.league === "American" || t.league === "National"), `clubs take the real identity of their slot (${O.teams[3].name})`);
    ok(O.aaaTeams[3].name === "Norfolk Tides" && O.collegeTeams.every(c => c.league === "ACC" || c.league === "SEC"), "affiliates and colleges follow");
    ok(O.awards.leagues.American && O.awards.leagues.National && !O.awards.leagues.Empire, "league keys renamed in the save");
    ok(O.news.some(n => n.msg === "🏅 Somebody won the American League MVP for Baltimore Orioles"), `text follows (${O.news.find(n => /MVP/.test(n.msg)).msg})`);
    ok(O.champions[0].name === "Kansas City Royals" && O.champions[0].abbr === "KC", "history entries take the new name and abbreviation");
    const snap = JSON.stringify(O.teams.map(t => t.name)); A.migrate(O);
    ok(JSON.stringify(O.teams.map(t => t.name)) === snap, "migrating again changes nothing");
  },
  // Every season-length preset must produce EXACTLY the advertised game count.
  seasonLength(A) {
    section("Season-length rule");
    A.SEASON_LENGTHS.forEach(len => {
      const G = A.newGame(0, { seed: 7, rules: { seasonLen: len } });
      const counts = G.teams.map(t => A.countScheduledGames(G.schedule, t.id));
      const min = Math.min(...counts), max = Math.max(...counts);
      ok(min === len && max === len, `${len}-game season → every club scheduled for exactly ${len}`,
        `got min=${min} max=${max}`);
    });
  },

  // A full season must stay internally consistent: wins balance losses, and every
  // club actually played its whole slate.
  season(A) {
    section("Full-season invariants (108-game slate)");
    const G = A.newGame(0, { seed: 11, rules: { seasonLen: 108 } });
    simRegularSeason(A, G);
    const w = G.teams.reduce((s, t) => s + t.w, 0);
    const l = G.teams.reduce((s, t) => s + t.l, 0);
    ok(w === l, `league wins === losses (${w} vs ${l})`);
    const played = G.teams.map(teamGames);
    ok(Math.min(...played) === 108 && Math.max(...played) === 108,
      "every club played all 108", `min=${Math.min(...played)} max=${Math.max(...played)}`);

    // leaderboard sanity — the run environment shouldn't have moved
    const hitters = Object.values(G.players).filter(p => !p.isP && A.isMlbId(p.teamId) && p.stats.PA > 300);
    const hrLeader = Math.max(...hitters.map(p => p.stats.HR));
    ok(hrLeader >= 25 && hrLeader <= 55, `HR leader in range for a short season (${hrLeader})`);
    const avgLeader = Math.max(...hitters.map(p => p.stats.H / p.stats.AB));
    ok(avgLeader > 0.31 && avgLeader < 0.40, `AVG leader in range (${avgLeader.toFixed(3)})`);
  },

  // Pitchers-hit: pitchers must accrue a hitting line, and it must live in batStats
  // so it never contaminates their pitching counters.
  dh(A) {
    section("Designated-hitter rule");
    const G = A.newGame(0, { seed: 5, rules: { seasonLen: 54, dh: "none" } });
    simRegularSeason(A, G);
    const arms = Object.values(G.players).filter(p => p.isP && A.isMlbId(p.teamId));
    const batted = arms.filter(p => p.batStats && p.batStats.PA > 0);
    ok(batted.length > 20, `pitchers took plate appearances (${batted.length} of them)`);
    const totalPA = batted.reduce((s, p) => s + p.batStats.PA, 0);
    ok(totalPA > 500, `meaningful pitcher PA volume (${totalPA})`);
    // a pitcher's own pitching line must be untouched by his hitting
    const bad = batted.filter(p => p.stats.PA > 0);
    ok(bad.length === 0, "pitcher hitting never wrote into his pitching stats",
      bad.length ? `${bad.length} pitchers had stats.PA set` : "");
    // and they should be genuinely bad hitters
    const paw = batted.reduce((s, p) => s + p.batStats.H, 0) / Math.max(1, batted.reduce((s, p) => s + p.batStats.AB, 0));
    ok(paw < 0.200, `pitchers hit like pitchers (${paw.toFixed(3)})`);

    const G2 = A.newGame(0, { seed: 5, rules: { seasonLen: 54, dh: "universal" } });
    simRegularSeason(A, G2);
    const anyBat = Object.values(G2.players).some(p => p.isP && p.batStats && p.batStats.PA > 0);
    ok(!anyBat, "universal DH → no pitcher ever bats");
  },

  // Mercy + ghost runner: both should shorten games without breaking W/L balance.
  paceRules(A) {
    section("Pace rules (mercy + ghost runner)");

    const base = A.newGame(0, { seed: 3, rules: { seasonLen: 54 } });
    simRegularSeason(A, base);
    const mercy = A.newGame(0, { seed: 3, rules: { seasonLen: 54, mercy: 10 } });
    simRegularSeason(A, mercy);
    const bw = base.teams.reduce((s, t) => s + t.w, 0), bl = base.teams.reduce((s, t) => s + t.l, 0);
    const mw = mercy.teams.reduce((s, t) => s + t.w, 0), ml = mercy.teams.reduce((s, t) => s + t.l, 0);
    ok(bw === bl, `no-mercy league balanced (${bw}/${bl})`);
    ok(mw === ml, `mercy-rule league balanced (${mw}/${ml})`);

    // This used to assert `mercyRuns < baseRuns` over the two seasons' total
    // runs. That was a coin flip: `seed` only seeds LEAGUE GENERATION (newGame
    // restores Math.random so the sim stays genuinely random), so the two
    // seasons are independent draws and the mercy rule's real effect (~1-2%)
    // sits inside season-to-season variance. It failed about half the time on
    // an untouched tree.
    //
    // Assert the mechanism instead, which is deterministic: a mercy game
    // breaks out of the inning loop at 7 or 8, so the away club — which bats
    // in every inning played — has a short line score. Without the rule no
    // regulation game can end before 9.
    const shortGames = G => {
      let n = 0;
      (G.schedule || []).forEach(day => (day || []).forEach(g => {
        if (g && g.box && g.box.ls && Array.isArray(g.box.ls.a) && g.box.ls.a.length < 9) n++;
      }));
      return n;
    };
    const baseShort = shortGames(base), mercyShort = shortGames(mercy);
    ok(baseShort === 0, `no game ends early without the mercy rule (${baseShort} short)`);
    ok(mercyShort > 0, `mercy rule ends blowouts early (${mercyShort} short games)`);

    const ghost = A.newGame(0, { seed: 3, rules: { seasonLen: 54, extras: "ghost" } });
    simRegularSeason(A, ghost);
    const gw = ghost.teams.reduce((s, t) => s + t.w, 0), gl = ghost.teams.reduce((s, t) => s + t.l, 0);
    ok(gw === gl, `ghost-runner league balanced (${gw}/${gl})`);
  },

  // The postseason must reach a champion under every field size.
  playoffs(A) {
    section("Playoff field sizes");
    [3, 4, 5, 6, 8].forEach(n => {
      const G = A.newGame(0, { seed: 13, rules: { seasonLen: 54, playoffTeams: n } });
      simRegularSeason(A, G);
      A.enterPlayoffs(G);
      let guard = 0;
      while (G.phase === "playoffs" && guard++ < 200) {
        const active = A.activeSeriesList(G.playoffs);
        if (!active.length) break;
        const bestOf = A.seriesLenFor(G, G.playoffs.round);
        active.forEach(s => { if (!s.done) A.playoffSeriesGame(G, s, bestOf); });
        if (active.every(s => s.done)) A.buildNextRound(G);
      }
      const champ = G.champion && G.champion.id;
      ok(champ != null, `${n}-team field crowned a champion`, `phase=${G.phase} round=${G.playoffs && G.playoffs.round}`);
    });
  },

  // The save is JSON. Anything the sim hangs off a player must survive stringify —
  // a back-reference (e.g. caching a proxy that points back at its player) makes the
  // whole franchise unsaveable, and the failure only shows up after a real season.
  serializable(A) {
    section("Save stays JSON-serializable");
    [{ dh: "none", extras: "ghost", mercy: 10 }, { dh: "universal" }].forEach(r => {
      const G = A.newGame(0, { seed: 9, rules: Object.assign({ seasonLen: 54 }, r) });
      simRegularSeason(A, G);
      A.enterPlayoffs(G);
      let json = null, err = null;
      try { json = JSON.stringify(G); } catch (e) { err = e.message; }
      ok(json != null, `rules ${JSON.stringify(r)} → save serializes`, err);
      if (json) {
        const back = JSON.parse(json);
        ok(back.teams.length === G.teams.length, `  round-trips (${(json.length / 1024 / 1024).toFixed(1)}MB)`);
      }
    });
  },

  // Gold Plan: clubs stamped as eliminated bank post-elimination wins, and the non-playoff clubs
  // draft in order of those wins, ahead of every playoff club.
  goldPlan(A) {
    section("Gold Plan draft order");
    const G = A.newGame(0, { seed: 21, rules: { seasonLen: 108, goldPlan: true } });
    simRegularSeason(A, G);
    const out = G.teams.filter(t => t.gold && t.gold.season === G.season);
    const field = A.rules(G).playoffTeams;
    const inField = new Set([...A.playoffSeeds(G.teams, "American", field), ...A.playoffSeeds(G.teams, "National", field)].map(t => t.id));
    ok(out.length >= 6 && out.length <= 30 - inField.size, `clubs were stamped as eliminated (${out.length})`);
    ok(out.every(t => !inField.has(t.id)), "nobody stamped as eliminated made the playoffs");
    let guard = 0;
    while (G.phase === "playoffs" && guard++ < 200) {
      const active = A.activeSeriesList(G.playoffs); if (!active.length) break;
      const bestOf = A.seriesLenFor(G, G.playoffs.round);
      active.forEach(s => { if (!s.done) A.playoffSeriesGame(G, s, bestOf); });
      if (active.every(s => s.done)) A.buildNextRound(G);
    }
    A.processOffseason(G);
    const tbl = A.goldTable(G);
    const r1 = G.draftPicks.filter(p => p.round === 1).map(p => p.orig);
    ok(tbl.length === 30 - inField.size, `the side table holds every non-playoff club (${tbl.length})`);
    ok(r1.slice(0, tbl.length).join() === tbl.map(r => r.id).join(), "round one opens with the side table, in order");
    ok(r1.slice(tbl.length).every(id => inField.has(id)), "playoff clubs pick after every non-playoff club");
    ok(tbl.every((r, i) => i === 0 || tbl[i - 1].gold >= r.gold), "most post-elimination wins picks first");
    ok(G.goldResult && G.goldResult.season === G.season, "the result is kept for the draft screen");
    A.autoDraftAll(G);
    ok(G.draftPick === G.draftPicks.length, `the draft runs headlessly to the last pick (${G.draftPick})`);
    A.startNewSeason(G);
    ok(G.phase === "regular" && G.teams.every(t => t.w === 0), "the season rolls over");

    // the deadline variant: every club stamped once, on deadline day
    const D = A.newGame(0, { seed: 22, rules: { seasonLen: 108, goldPlan: true, goldFrom: "deadline" } });
    simRegularSeason(A, D);
    const days = new Set(D.teams.map(t => t.gold && t.gold.day));
    ok(D.teams.every(t => t.gold && t.gold.season === D.season) && days.size === 1 && [...days][0] === D.tradeDeadline,
      `deadline variant: every club is stamped once, on deadline day (${[...days].join()})`);
    const dt = A.goldTable(D);
    ok(dt.every((r, i) => i === 0 || dt[i - 1].gold >= r.gold) && dt.every(r => r.gold === D.teams[r.id].w - D.teams[r.id].gold.w),
      "and the side table is wins since the deadline, most first");
  },

  // A fantasy draft must leave every club with a playable roster and lose nobody.
  fantasy(A) {
    section("Fantasy draft");
    const G = A.newGame(0, { seed: 4, rules: { seasonLen: 54 } });
    const beforeMlb = G.teams.reduce((s, t) => s + A.rosterOf(G, t.id).length, 0);
    A.startFantasyDraft(G);
    ok(G.fantasyDraft != null, `draft started with ${G.fantasyDraft.pool.length} players pooled`);
    ok(G.teams.every(t => A.rosterOf(G, t.id).length === 0), "every big-league roster emptied");

    let guard = 0;
    while (G.fantasyDraft && !G.fantasyDraft.done && guard++ < 3000) {
      const c = A.fantasyOnClock(G.fantasyDraft);
      const pick = A.fantasyAIPick(G, c.teamId);
      if (pick == null) break;
      A.fantasyPick(G, pick);
    }
    ok(G.fantasyDraft == null, "draft ran to completion");

    const sizes = G.teams.map(t => A.rosterOf(G, t.id).length);
    ok(Math.min(...sizes) >= 20, `every club ended with a real roster (min ${Math.min(...sizes)})`);
    const short = G.teams.filter(t => {
      const r = A.rosterOf(G, t.id);
      return r.filter(p => !p.isP).length < 9 || r.filter(p => p.isP).length < 5;
    });
    ok(short.length === 0, "every club can field 9 hitters and 5 arms",
      short.length ? `${short.length} clubs came up short` : "");

    // nobody may be lost: drafted + free agents must account for the original pool
    const afterMlb = G.teams.reduce((s, t) => s + A.rosterOf(G, t.id).length, 0);
    ok(afterMlb + G.freeAgents.length >= beforeMlb, `no players vanished (${afterMlb} rostered + ${G.freeAgents.length} FA vs ${beforeMlb})`);

    // and the resulting league must actually play
    simRegularSeason(A, G);
    const w = G.teams.reduce((s, t) => s + t.w, 0), l = G.teams.reduce((s, t) => s + t.l, 0);
    ok(w === l && w > 0, `post-draft season plays out balanced (${w}/${l})`);
  },

  // Difficulty must actually move the dial it advertises.
  difficulty(A) {
    section("Difficulty presets");
    const run = d => {
      const G = A.newGame(0, { seed: 8, difficulty: d, rules: { seasonLen: 54 } });
      simRegularSeason(A, G);
      const injured = Object.values(G.players).filter(p => p.injury).length;
      return { G, injured };
    };
    const casual = run("casual"), hard = run("hardball");
    ok(casual.G.difficulty === "casual", "difficulty persists on the save");
    ok(hard.injured >= casual.injured, `hardball injures more (${hard.injured} vs ${casual.injured})`);
  },

  // Press conferences must fire, resolve cleanly, and respect their cooldown.
  flavor(A) {
    section("Personalities + press conferences");
    const G = A.newGame(0, { seed: 6, rules: { seasonLen: 108 } });
    // every player resolves to a real personality, deterministically
    const p = Object.values(G.players)[0];
    const a = A.personalityOf(p).label, b = A.personalityOf(p).label;
    ok(a === b && !!a, `personality is stable (${a})`);
    const spread = new Set(Object.values(G.players).slice(0, 400).map(x => A.personalityOf(x).label));
    ok(spread.size >= 4, `personalities vary across the league (${spread.size} distinct)`);

    // sim, answering every press conference that appears
    let asked = 0, guard = 0;
    while (G.day < G.schedule.length && guard++ < 400) {
      A.simDay(G);
      if (G.presser) {
        asked++;
        const before = G.teams[0].fanMood;
        A.answerPresser(G, 0);
        ok(G.presser == null, `  presser ${asked} cleared after answering`, "");
        if (asked > 3) break;
      }
    }
    ok(asked > 0, `press conferences fired during the season (${asked})`);
    const room = A.rosterOf(G, G.userTeamId);
    ok(room.every(x => x.morale == null || (x.morale >= 0 && x.morale <= 100)), "morale stayed in range");
    ok(G.teams[G.userTeamId].fanMood >= 20 && G.teams[G.userTeamId].fanMood <= 95, "fan mood stayed in range");
    ok(JSON.stringify(G).length > 0, "save still serializes with a presser system");
  },

  // A rule change staged mid-season must apply at the rollover, not before.
  pendingRules(A) {
    section("Structural rules stage until the rollover");
    const G = A.newGame(0, { seed: 21, rules: { seasonLen: 162 } });
    A.setRule(G, "seasonLen", 54);
    ok(A.rules(G).seasonLen === 162, "live rule unchanged mid-season");
    ok(G.pendingRules && G.pendingRules.seasonLen === 54, "change is staged");
    ok(A.ruleValue(G, "seasonLen") === 54, "UI reads the staged value");
    A.applyPendingRules(G);
    ok(A.rules(G).seasonLen === 54, "applied at the rollover");
    ok(!G.pendingRules, "staging cleared");

    // in-game rules apply immediately
    const G2 = A.newGame(0, { seed: 21 });
    A.setRule(G2, "mercy", 10);
    ok(A.rules(G2).mercy === 10, "non-structural rule applies immediately");
  },

  // Award voting: the vote leader IS the winner, ballots add up, and an old save
  // (awards handed out before voting existed) gets ballots back without any trophy moving.
  voting(A) {
    section("Award voting");
    const G = A.newGame(0, { seed: 31, rules: { seasonLen: 54 } });
    simRegularSeason(A, G);
    A.enterPlayoffs(G);
    const KEY = { "MVP": "mvp", "Cy Young": "cy", "Rookie of the Year": "roy" };
    ["American", "National"].forEach(lg => {
      const L = G.awards.leagues[lg];
      ok(L.votes && L.votes["MVP"] && L.votes["Cy Young"], `${lg}: MVP and Cy Young carry ballots`);
      Object.keys(L.votes || {}).forEach(name => {
        const rows = L.votes[name], win = L[KEY[name]];
        ok(win && rows[0].id === win.id, `${lg} ${name}: top vote-getter is the listed winner (${rows[0].name}, ${rows[0].pts} pts)`);
        const sorted = rows.every((r, i) => i === 0 || rows[i - 1].pts >= r.pts);
        const sane = rows.length <= 6 && rows.every(r => r.pts === r.first * 5 + r.second * 3 + r.third && r.first + r.second + r.third <= A.AWARD_VOTERS);
        const firsts = rows.reduce((s, r) => s + r.first, 0);
        ok(sorted && sane && firsts <= A.AWARD_VOTERS, `  ballot adds up (${rows.length} rows, ${firsts} first-place votes of ${A.AWARD_VOTERS})`);
        const p = G.players[win.id];
        ok(p.av && p.av.some(v => v[0] === G.season && v[1] === name && v[2] === 1), `  winner's page records the vote (p.av)`);
      });
    });
    // old save: no ballots, and (to prove the winner is forced, not re-decided) hand the
    // American League MVP to the man who finished third
    const E = G.awards.leagues.American;
    const third = E.votes["MVP"][2] || E.votes["MVP"][1];
    const before = {};
    ["American", "National"].forEach(lg => { const L = G.awards.leagues[lg]; delete L.votes; before[lg] = [L.mvp && L.mvp.id, L.cy && L.cy.id, L.roy && L.roy.id]; });
    if (third) { E.mvp = Object.assign({}, third); before.American[0] = third.id; }
    A.migrate(G);
    ["American", "National"].forEach(lg => {
      const L = G.awards.leagues[lg];
      ok(L.votes && L.votes["MVP"] && L.votes["MVP"].length > 0, `${lg}: migrate rebuilt the ballots`);
      const same = (L.mvp && L.mvp.id) === before[lg][0] && (L.cy && L.cy.id) === before[lg][1] && (L.roy && L.roy.id) === before[lg][2];
      ok(same, `${lg}: no award changed hands in the backfill`);
      ok(L.votes["MVP"][0].id === before[lg][0] && L.votes["Cy Young"][0].id === before[lg][1], `${lg}: the announced winners top the rebuilt ballots`);
    });
    const again = JSON.stringify(G.awards);
    A.migrate(G);
    ok(JSON.stringify(G.awards) === again, "backfill is idempotent");
    // edge cases
    ok(A.ballot(G, [], 30).length === 0, "empty pool → no ballot");
    const one = Object.values(G.players)[0];
    ok(A.ballot(G, [[one, 5], [null, 9], [Object.values(G.players)[1], -3]], 30).length === 1, "one real candidate → one row, no crash");
    ok(JSON.stringify(G).length > 0, "save still serializes with ballots");
  },

  // Season card: built purely from the save, for the live season and for past ones.
  seasonCard(A) {
    section("Season card");
    const G = A.newGame(0, { seed: 13, rules: { seasonLen: 54 } });
    simRegularSeason(A, G);
    A.enterPlayoffs(G);
    const snap = JSON.stringify(G);
    const d = A.seasonCardData(G, G.userTeamId, G.season);
    ok(d && d.w + d.l === 54, `live card has the club's record (${d && d.w}-${d && d.l})`);
    ok(d && d.leaders.map(l => l.label).join(",") === "HR,AVG,W,ERA,WAR", `team leaders: ${d && d.leaders.map(l => `${l.label} ${l.val}`).join(" · ")}`);
    ok(d && d.place >= 1 && d.extras.length > 0 && typeof d.finish === "string" && d.finish.length > 0, `finish: "${d && d.finish}" / ${d && d.extras.join(", ")}`);
    ok(JSON.stringify(G) === snap, "building a card changes nothing in the save");
    // live season: a player traded away / optioned / released after playing for the club
    // still counts for it (membership = the club label in _yrTeams, as recordSeasonHistory decides)
    {
      const Gt = JSON.parse(snap), uid = Gt.userTeamId, other = (uid + 1) % 30;
      const byName = n => Object.values(Gt.players).find(p => p.name === n);
      const hrMan = byName(d.leaders.find(l => l.label === "HR").name), wMan = byName(d.leaders.find(l => l.label === "W").name);
      // dealt at the deadline / optioned to AAA — the real moves bank the stint first (flushLevel)
      A.flushLevel(hrMan); hrMan.teamId = other; A.flushLevel(wMan); wMan.teamId = uid + 30;
      const avgMan = byName(d.leaders.find(l => l.label === "AVG").name);
      if (avgMan !== hrMan) A.movePlayerToFA(Gt, avgMan);      // released (no flush on that path)
      const dt = A.seasonCardData(Gt, uid, Gt.season);
      ok(dt.leaders.find(l => l.label === "HR").name === hrMan.name && dt.leaders.find(l => l.label === "W").name === wMan.name
        && dt.leaders.find(l => l.label === "AVG").name === avgMan.name,
        "traded, demoted and released players keep their team-leader spots on the live card");
      const sameAsHistory = (() => { const Gh = JSON.parse(JSON.stringify(Gt)); Object.values(Gh.players).forEach(p => A.recordSeasonHistory(p, Gh.season));
        // WAR is stamped onto history rows later (doProgression), so compare the counting/rate leaders
        const key = c => c.leaders.filter(l => l.label !== "WAR").map(l => l.label + l.name + l.val).join("|");
        const dh = A.seasonCardData(Gh, uid, Gh.season); if (dh && key(dh) !== key(dt)) console.log("    live:", key(dt), "\n    hist:", key(dh)); return dh && key(dh) === key(dt); })();
      ok(sameAsHistory, "live card's HR/AVG/W/ERA leaders match the card rebuilt from this season's history rows");
    }
    // draw it on a stand-in canvas: must not throw, must put the record on the card
    const texts = [];
    const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 20 }), fillText: s => texts.push(String(s)),
      createLinearGradient: () => ({ addColorStop() {} }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
    let err = null;
    try { A.drawSeasonCard({ getContext: () => ctx }, d); } catch (e) { err = e.message; }
    ok(!err && texts.includes(`${d.w}–${d.l}`) && texts.includes("FANCE GM BASEBALL"), "card draws without error", err);
    // play the postseason out
    let guard = 0;
    while (G.phase === "playoffs" && guard++ < 200) {
      const active = A.activeSeriesList(G.playoffs);
      if (!active.length) break;
      const bestOf = A.seriesLenFor(G, G.playoffs.round);
      active.forEach(s => { if (!s.done) A.playoffSeriesGame(G, s, bestOf); });
      if (active.every(s => s.done)) A.buildNextRound(G);
    }
    const champ = G.champion.id;
    const dc = A.seasonCardData(G, champ, G.season);
    ok(dc.champ && dc.finish === "World Series Champions", "champion's card says World Series Champions");
    ok(/^Won the World Series/.test(A.playoffRunOf(G, champ)), `playoff run: "${A.playoffRunOf(G, champ)}"`);
    const out = G.teams.find(t => A.playoffRunOf(G, t.id) == null);
    ok(A.seasonCardData(G, out.id, G.season).finish === "Missed the playoffs", "a club outside the bracket missed the playoffs");
    const loser = G.teams.find(t => /^Lost/.test(A.playoffRunOf(G, t.id) || ""));
    ok(!!loser, `an eliminated club reads "${loser && A.playoffRunOf(G, loser.id)}"`);
    // roll the year over: the card must still come out of the history rows
    const yr = G.season;
    Object.values(G.players).forEach(p => A.recordSeasonHistory(p, yr));
    A.startNewSeason(G);
    const row = G.teams[champ].history.find(h => h.season === yr);
    ok(row && row.place >= 1 && /^Won the World Series/.test(row.post || ""), "rollover stamps place + playoff run on the history row");
    const past = A.seasonCardData(G, champ, yr);
    ok(past && past.champ && past.w === dc.w && past.leaders.length >= 4, `past-season card survives the rollover (${past && past.leaders.length} leaders)`);
    // a save from before this feature: bare history row, nobody's stats on file
    const bare = G.teams[out.id]; const br = bare.history.find(h => h.season === yr);
    delete br.place; delete br.rs; delete br.ra; delete br.post;
    const old = A.seasonCardData(G, out.id, yr);
    err = null; try { A.drawSeasonCard({ getContext: () => ctx }, Object.assign({}, old, { leaders: [], honors: [] })); } catch (e) { err = e.message; }
    ok(old && old.finish === "Missed the playoffs" && old.rs == null && !err, "old-style history row still makes a card");
    ok(A.seasonCardData(G, champ, yr - 5) == null, "no history row → no card");
  },

  // What-if replay: a re-roll on copies. The save must be byte-identical afterwards.
  whatIf(A) {
    section("What-if replay");
    const G = A.newGame(0, { seed: 17, rules: { seasonLen: 54 } });
    simRegularSeason(A, G);
    const uid = G.userTeamId;
    const boxes = [];
    G.schedule.forEach(day => (day || []).forEach(g => { if (g && g.box && (g.box.h === uid || g.box.a === uid)) boxes.push(g.box); }));
    ok(boxes.length === 54, `every one of the user's games kept a box score (${boxes.length})`);
    const other = G.schedule.flat().find(g => g && g.box && g.box.h !== uid && g.box.a !== uid);
    ok(A.whatIfSetup(G, other.box) == null && A.whatIfReplay(G, other.box, {}, 5) == null, "someone else's game can't be replayed");
    const box = boxes[boxes.length - 1];
    const su = A.whatIfSetup(G, box);
    ok(su && su.lineup.length === 9 && su.starter != null && su.pen.length > 0, `setup rebuilt from the box (9 bats, starter, ${su && su.pen.length} relievers)`);
    const snap = JSON.stringify(G);
    const r0 = A.whatIfReplay(G, box, {}, 80);
    ok(r0 && r0.base.w + r0.base.l === 80 && r0.alt.w + r0.alt.l === 80, `80 re-rolls each way (${r0 && r0.base.w}-${r0 && r0.base.l} as played)`);
    ok(r0.real.us === (su.home ? box.hs : box.as) && r0.real.them === (su.home ? box.as : box.hs), "the real score rides along untouched");
    const rl = A.whatIfReplay(G, box, { lineup: su.lineup.slice().reverse() }, 40);
    const rc = A.whatIfReplay(G, box, { closer: su.pen[su.pen.length - 1] }, 40);
    const rh = A.whatIfReplay(G, box, { hook: "quick" }, 40);
    ok(rl && rc && rh, "lineup, closer and leash changes all replay");
    // the change must actually reach the engine. Real arms are too close together for a
    // stable assertion, so on a throwaway COPY of the save make one arm hopeless, then
    // unhittable, and start him both ways.
    const t0 = Date.now();
    A.whatIfReplay(G, box, { starter: su.starters[0] }, 500);
    const ms = Date.now() - t0;
    ok(ms < 4000, `a 500-replay what-if (1,000 games) takes ${ms} ms`);
    const G2 = JSON.parse(snap), arm = G2.players[su.starters[0]];
    Object.assign(arm, { stu: 20, ctl: 20, stm: 99 });
    const rw = A.whatIfReplay(G2, box, { starter: arm.id }, 300);
    Object.assign(arm, { stu: 99, ctl: 99, stm: 99 });
    const rb = A.whatIfReplay(G2, box, { starter: arm.id }, 300);
    ok(rw.alt.pa > rb.alt.pa + 1 && rw.alt.p < rb.alt.p, `the chosen starter really pitches: a hopeless arm allows ${rw.alt.pa.toFixed(2)} (wins ${Math.round(rw.alt.p * 100)}%), an unhittable one ${rb.alt.pa.toFixed(2)} (wins ${Math.round(rb.alt.p * 100)}%)`);
    ok(JSON.stringify(G) === snap, "save is byte-identical after every replay (stats, fatigue, standings, injuries)");
    // players who changed clubs since the game: each stays on the side he played for, and
    // nobody is cloned onto both copies (a shared `players` dict keeps only one clone)
    const G3 = JSON.parse(snap), oppSide = su.home ? "a" : "h";
    const oppStarter = (oppSide === "h" ? box.hp : box.ap)[0][0];
    const ourRelief = (su.home ? box.hp : box.ap).slice(1).map(l => l[0]).find(id => G3.players[id]);
    const ourBat = su.lineup[0];
    G3.players[oppStarter].teamId = uid;                       // their starter, since traded to us
    if (ourRelief != null) G3.players[ourRelief].teamId = su.opp;   // our reliever, since traded to them
    G3.players[ourBat].teamId = su.opp;                        // our leadoff man, likewise
    const su3 = A.whatIfSetup(G3, box);
    ok(su3 && su3.starters.indexOf(oppStarter) < 0 && su3.pen.indexOf(oppStarter) < 0, "the opponent's starter in that game isn't offered to the user (since traded over)");
    const pk = A.whatIfReplay(G3, box, { starter: oppStarter, _sides: true });
    const disjoint = s => { const h = new Set(s.hs.players.map(p => p.id)); return s.as.players.every(p => !h.has(p.id)); };
    const usS = s => (su.home ? s.hs : s.as), themS = s => (su.home ? s.as : s.hs);
    ok(disjoint(pk.base) && disjoint(pk.alt), "no player sits on both clubs' copies");
    ok(themS(pk.alt).team.rotation[0] === oppStarter && usS(pk.alt).team.rotation[0] !== oppStarter, "forcing their starter onto our side is refused — he starts only for them");
    ok(usS(pk.base).team.lineup.indexOf(ourBat) >= 0 && themS(pk.base).team.lineup.indexOf(ourBat) < 0, "our box hitter, since traded away, still bats for us");
    const r3 = A.whatIfReplay(G3, box, { starter: su3.starters[0] }, 20);
    ok(r3 && r3.base.w + r3.base.l === 20, "replay still runs after the cross-club moves");
    // a player from the box who has since left the save must not break it
    const gone = su.lineup[3]; const keep = G.players[gone]; delete G.players[gone];
    let err = null, rg = null;
    try { rg = A.whatIfReplay(G, box, {}, 10); } catch (e) { err = e.message; }
    G.players[gone] = keep;
    ok(!err && rg && rg.base.w + rg.base.l === 10, "a departed player is backfilled, not a crash", err);
  },

  // League rule vote: an offseason ballot opens, AI clubs vote their interest, a pass is
  // staged into pendingRules and goes live only when the next season starts.
  ruleVote(A) {
    section("League rule vote");
    const playOut = G => { simRegularSeason(A, G); A.enterPlayoffs(G); let guard = 0;
      while (G.phase === "playoffs" && guard++ < 200) { const act = A.activeSeriesList(G.playoffs); if (!act.length) break;
        const bo = A.seriesLenFor(G, G.playoffs.round); act.forEach(s => { if (!s.done) A.playoffSeriesGame(G, s, bo); });
        if (act.every(s => s.done)) A.buildNextRound(G); } return G; };
    const G = A.newGame(0, { seed: 41, rules: { seasonLen: 54 }, ruleVotes: true });
    ok(G.ruleVotes === true && Array.isArray(G.voteHistory), "a new career (UI passes ruleVotes) has votes on");
    ok(!A.newGame(0, { seed: 41, rules: { seasonLen: 54 } }).ruleVotes, "engine default for other callers stays off");
    ok(!G.ruleVote, "no ballot during the season");
    playOut(G);
    const V = G.ruleVote;
    ok(G.phase === "offseason" && V && V.items.length >= 1, `the offseason opens a ballot: ${V ? V.items.map(i => i.k + " " + i.from + "→" + i.to).join(", ") : "none"}`);
    ok(V.items.every(it => it.from === A.ruleValue(G, it.k) && it.to !== it.from && Object.prototype.hasOwnProperty.call(A.RULES_DEFAULT, it.k)), "every proposal changes a real rule");
    // force item 0 to pass (and item 1, if any, to fail) through the ballot's own lean
    const d0 = A.RULE_BALLOT.find(b => b.k === V.items[0].k), l0 = d0.lean; d0.lean = () => 5;
    const d1 = V.items[1] && A.RULE_BALLOT.find(b => b.k === V.items[1].k), l1 = d1 && d1.lean; if (d1) d1.lean = () => -5;
    A.castRuleVote(G, 0, true);
    const k0 = V.items[0].k, before = A.rules(G)[k0];
    const r = A.resolveRuleVote(G);
    d0.lean = l0; if (d1) d1.lean = l1;
    const it0 = r.items[0];
    ok(it0.yes + it0.no + it0.abst === 30 && it0.need === 20 && Object.keys(it0.votes).length === 30, `30 clubs vote, 20 needed (${it0.yes}–${it0.no})`);
    ok(it0.votes[G.userTeamId] === 1, "the user's yes is in the roll call");
    ok(it0.passed && G.pendingRules && G.pendingRules[k0] === it0.to, `a passed rule is staged (${k0} → ${it0.to})`);
    ok(A.rules(G)[k0] === before, "…but not live yet");
    if (d1) ok(!r.items[1].passed && !(G.pendingRules && r.items[1].k in G.pendingRules), "a failed proposal stages nothing");
    ok(G.news.some(n => /Rule vote/.test(n.msg)), "the result hits the news");
    ok(!G.ruleVote && G.voteHistory.length === 1, "the ballot closes into the history");
    ok(A.openRuleVote(G) == null, "only one ballot per offseason");
    A.startNewSeason(G);
    ok(A.rules(G)[k0] === it0.to, `the passed rule is live next season (${k0} = ${A.rules(G)[k0]})`);
    ok(JSON.stringify(G).length > 0, "save serializes with a vote history");

    // AI clubs vote their own interest: a luxury tax is backed by the small budgets
    const G2 = playOut(A.newGame(3, { seed: 43, rules: { seasonLen: 54 }, ruleVotes: true }));
    G2.ruleVote = { season: G2.season, items: [{ k: "capMode", from: "none", to: "soft", title: "Luxury tax", user: null }] };
    const r2 = A.resolveRuleVote(G2).items[0];
    const avg = v => { const ids = Object.keys(r2.votes).filter(id => r2.votes[id] === v); return ids.reduce((s, id) => s + G2.teams[id].budget, 0) / Math.max(1, ids.length); };
    ok(r2.yes > 0 && r2.no > 0, `the clubs split on a luxury tax (${r2.yes}–${r2.no})`);
    ok(avg(1) < avg(0), `yes votes come from smaller budgets ($${avg(1).toFixed(0)}M vs $${avg(0).toFixed(0)}M)`);
    // an old save that predates votes: off (null) until the user chooses
    const old = JSON.parse(JSON.stringify(A.newGame(0, { seed: 45, rules: { seasonLen: 54 } })));
    ["ruleVotes", "ruleVote", "voteHistory"].forEach(k => Reflect.deleteProperty(old, k));
    A.migrate(old);
    ok(old.ruleVotes === null && Array.isArray(old.voteHistory), "an existing save migrates with votes off (null = never chosen)");
    playOut(old);
    ok(old.phase === "offseason" && !old.ruleVote, "…and gets no ballot");
  },

  // Lobbying: pushes sway the clubs, a campaign puts your rule on the next ballot, both cost.
  ruleLobby(A) {
    section("Rule lobbying & campaigns");
    const playOut = G => { simRegularSeason(A, G); A.enterPlayoffs(G); let guard = 0;
      while (G.phase === "playoffs" && guard++ < 200) { const act = A.activeSeriesList(G.playoffs); if (!act.length) break;
        const bo = A.seriesLenFor(G, G.playoffs.round); act.forEach(s => { if (!s.done) A.playoffSeriesGame(G, s, bo); });
        if (act.every(s => s.done)) A.buildNextRound(G); } return G; };
    const G = A.newGame(0, { seed: 51, rules: { seasonLen: 54 }, ruleVotes: true });
    ok(A.voteInfluence(G) === 3, "a new career starts with 3 influence");
    const rows = A.voteOfficeRows(G);
    ok(rows.length >= 8 && rows.every(r => r.status === "ok" && r.n === 29 && r.need === 20), `the League office lists ${rows.length} rules, each with a forecast`);
    ok(rows.every(r => r.lean >= 0 && r.lean <= r.n), "support forecasts are club counts");
    const k = rows[0].k, k2 = rows[1].k;
    ok(A.startCampaign(G, k, "inf") === null && A.voteInfluence(G) === 1, "pushing a rule costs 2 influence");
    ok(A.startCampaign(G, k2, "inf") !== null, "only one campaign at a time");
    A.withdrawCampaign(G);
    ok(!G.voteCampaign && A.voteInfluence(G) === 3, "withdrawing refunds it");
    ok(A.startCampaign(G, "nope", "inf") !== null, "an unknown rule is refused");
    A.startCampaign(G, k, "inf");
    playOut(G);
    const V = G.ruleVote;
    ok(V && V.items[0].k === k && V.items[0].mine === true && V.items[0].user === true, `the pushed rule (${k}) goes first on the ballot, with your yes`);
    ok(!G.voteCampaign, "the campaign is spent once the ballot opens");
    ok(A.voteInfluence(G) >= 3, `influence is topped up for the offseason (${A.voteInfluence(G)})`);
    ok(A.voteOfficeRows(G).find(r => r.k === k).status === "recent" || A.voteOfficeRows(G).find(r => r.k === k).status === "ok", "the office still lists it");
    // lobbying: four pushes toward yes beat the same ballot with none
    const tally = (g, j) => A.resolveRuleVote(g).items[j];
    const base = tally(JSON.parse(JSON.stringify(G)), 1 < V.items.length ? 1 : 0);
    const j = 1 < V.items.length ? 1 : 0;
    G.voteInf = 10;
    let e = null; for (let i = 0; i < 4; i++) e = e || A.lobbyBallot(G, j, 1, "inf");
    ok(!e && G.ruleVote.items[j].lobby.n === 4 && A.voteInfluence(G) === 6, "four pushes cost four influence");
    ok(A.lobbyBallot(G, j, 1, "inf") !== null, "no more than four pushes per item");
    ok(A.lobbyBallot(G, j, -1, "inf") !== null, "can't lobby both ways");
    const pushed = tally(JSON.parse(JSON.stringify(G)), j);
    ok(pushed.yes > base.yes, `lobbying moves votes (${base.yes} → ${pushed.yes} yes)`);
    ok(pushed.lobby && pushed.lobby.n === 4 && pushed.lobby.dir === 1, "the result remembers the lobbying");
    // against
    const G2 = playOut(A.newGame(2, { seed: 52, rules: { seasonLen: 54 }, ruleVotes: true }));
    const base2 = tally(JSON.parse(JSON.stringify(G2)), 0);
    G2.voteInf = 10; for (let i = 0; i < 4; i++) A.lobbyBallot(G2, 0, -1, "inf");
    ok(tally(G2, 0).yes < base2.yes || base2.yes === 0, `lobbying against moves votes the other way (${base2.yes} → ${G2.voteHistory[G2.voteHistory.length - 1].items[0].yes})`);
    // money: costs budget, refused without room
    const G3 = playOut(A.newGame(1, { seed: 53, rules: { seasonLen: 54 }, ruleVotes: true }));
    const t = G3.teams[G3.userTeamId]; t.budget += 100;
    const b0 = t.budget; ok(A.lobbyBallot(G3, 0, 1, "cash") === null && Math.abs(b0 - t.budget - A.voteCashPrice(G3)) < 1e-6, `a push can be bought with money (${A.voteCashPrice(G3)}M off the budget)`);
    t.budget = 0; ok(A.lobbyBallot(G3, 0, 1, "cash") !== null, "no money, no push");
    // a campaign refunds when the rule can't go on that ballot
    const G4 = A.newGame(0, { seed: 54, rules: { seasonLen: 54 }, ruleVotes: true });
    A.startCampaign(G4, k, "inf"); G4.pendingRules = { [k]: "x" };
    playOut(G4);
    ok(!G4.voteCampaign && A.voteInfluence(G4) >= 3 && !(G4.ruleVote && G4.ruleVote.items.some(i => i.mine)), "a pushed rule that can't be proposed is refunded");
    // revenue sharing: budgets move toward the average, the pool is conserved
    const RS = A.newGame(0, { seed: 55, rules: { seasonLen: 54 } }), bs = g => (g => g.teams.filter(t => t.budget != null))(g).map(t => t.budget), mean = a => a.reduce((s, x) => s + x, 0) / a.length;
    const sdv = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) * (x - m)))); };
    const rb0 = bs(RS), rsd0 = sdv(rb0), rm0 = mean(rb0);
    RS.rules.revShare = 0.2; A.applyRevShare(RS);
    const rb1 = bs(RS);
    ok(sdv(rb1) < rsd0 * 0.9 && Math.abs(mean(rb1) - rm0) < 0.5, `revenue sharing narrows the budget gap and keeps the pool (spread ${rsd0.toFixed(1)} → ${sdv(rb1).toFixed(1)})`);
    RS.rules.revShare = 0; const rb2 = bs(RS); A.applyRevShare(RS); ok(JSON.stringify(bs(RS)) === JSON.stringify(rb2), "…and does nothing when it's off");
    ok(JSON.stringify(G).length > 0, "save serializes with lobbying state");
  },

  // Expansion (30 → 32, realigned into four divisions of four) and the id-layout move it needed.
  expansion(A) {
    section("League expansion & the id layout");
    const playOut = G => { simRegularSeason(A, G); if (G.phase === "regular") A.enterPlayoffs(G); let guard = 0;
      while (G.phase === "playoffs" && guard++ < 200) { const act = A.activeSeriesList(G.playoffs); if (!act.length) break;
        const bo = A.seriesLenFor(G, G.playoffs.round); act.forEach(s => { if (!s.done) A.playoffSeriesGame(G, s, bo); });
        if (act.every(s => s.done)) A.buildNextRound(G); } return G; };
    // 1) an old save (MLB 0..29 / AAA 30..59 / college 60..83) moves into the new bands once
    const O = playOut(A.newGame(2, { seed: 81, rules: { seasonLen: 54 } }));
    ok(O.idLayout === 2 && O.aaaTeams.every(t => t.id === 40 + t.parent) && O.collegeTeams.every((t, i) => t.id === 80 + i), "a new league uses layout 2 (AAA 40+, college 80+)");
    const ids0 = Object.values(O.players).map(p => p.id);
    const orgOf = t => t == null ? null : t >= 80 ? "C" + t : t >= 40 ? t - 40 : t;   // migrate may re-sort a club between its MLB and AAA rosters
    const view = g => JSON.stringify({ p: ids0.map(id => g.players[id] ? orgOf(g.players[id].teamId) : "gone"), s: g.aaaSchedule.flat().map(x => [x.home, x.away]).slice(0, 50), c: g.aaaPlayoffs && g.aaaPlayoffs.champion, cc: g.collegeChampions, ac: g.aaaChampions });
    const before = view(O);
    const old = JSON.parse(JSON.stringify(O));
    const D = id => (typeof id !== "number" || id < 40) ? id : id >= 80 ? id - 20 : id - 10;
    Object.values(old.players).forEach(p => { if (p.teamId != null) p.teamId = D(p.teamId); });
    old.aaaTeams.forEach(t => { t.id = D(t.id); }); old.collegeTeams.forEach(t => { t.id = D(t.id); });
    [old.aaaSchedule, old.collegeSchedule].forEach(s => (s || []).forEach(d => d.forEach(g => { g.home = D(g.home); g.away = D(g.away); })));
    ["aaaChampions", "collegeChampions", "baCupChampions"].forEach(k => (old[k] || []).forEach(c => { c.id = D(c.id); }));
    if (old.aaaPlayoffs) { old.aaaPlayoffs.champion = D(old.aaaPlayoffs.champion); Object.keys(old.aaaPlayoffs.seeded || {}).forEach(l => { old.aaaPlayoffs.seeded[l] = old.aaaPlayoffs.seeded[l].map(D); }); }
    Reflect.deleteProperty(old, "idLayout");
    ok(Object.values(old.players).some(p => p.teamId >= 30 && p.teamId < 60), "the test save really is in the old layout");
    A.migrate(old);
    const after = view(old);
    { const B = JSON.parse(before), Af = JSON.parse(after), diffs = [];
      B.p.forEach((v, i) => { if (v !== Af.p[i]) diffs.push(ids0[i] + ":" + v + "→" + Af.p[i]); });
      ok(old.idLayout === 2 && after === before, "migrate moves every AAA/college id into the new bands: every player stays in his organisation", `players ${diffs.length} ${diffs.slice(0, 6).join(" ")} · sched ${JSON.stringify(B.s) === JSON.stringify(Af.s)} · champ ${B.c}/${Af.c} · cc ${JSON.stringify(B.cc) === JSON.stringify(Af.cc)} · ac ${JSON.stringify(B.ac) === JSON.stringify(Af.ac)}`); }
    const lvl = Object.values(old.players).filter(p => p.teamId != null).map(p => A.levelOf(p.teamId));
    ok(lvl.filter(l => l === "AAA").length > 300 && lvl.filter(l => l === "COL").length > 300, `players land at the right level (${lvl.filter(l => l === "MLB").length} MLB, ${lvl.filter(l => l === "AAA").length} AAA, ${lvl.filter(l => l === "COL").length} college)`);
    const snap = g => JSON.stringify(ids0.map(id => g.players[id] ? g.players[id].teamId : "gone").concat(g.aaaTeams.map(t => t.id), g.collegeTeams.map(t => t.id)));
    const once = snap(old); A.migrate(old); ok(snap(old) === once, "…and only once (a second migrate moves nothing)");
    let merr = null; try { A.processOffseason(old); A.autoDraftAll(old); A.startNewSeason(old); simRegularSeason(A, old); } catch (e) { merr = e; }
    ok(!merr, "a migrated save plays an offseason and a full season", merr && merr.stack);

    // 2) the expansion itself
    const G = A.newGame(4, { seed: 82, rules: { seasonLen: 54 }, ruleVotes: true });
    const row = A.voteOfficeRows(G).find(r => r.k === "leagueSize");
    ok(row && row.from === 30 && row.to === 32, `the League office offers expansion (${row ? row.title : "missing"})`);
    playOut(G);
    G.ruleVote = { season: G.season, items: [{ k: "leagueSize", from: 30, to: 32, title: "Expand", user: true }] };
    const d = A.RULE_BALLOT.find(b => b.k === "leagueSize"), l = d.lean; d.lean = () => 5; A.resolveRuleVote(G); d.lean = l;
    ok(G.pendingRules && G.pendingRules.leagueSize === 32 && G.teams.length === 30, "a passed vote is staged; still 30 clubs");
    A.processOffseason(G); A.autoDraftAll(G);
    const orgBefore = {}; G.teams.forEach(t => { orgBefore[t.id] = Object.values(G.players).filter(p => p.teamId === t.id || p.teamId === 40 + t.id).map(p => p.id); });
    let err = null; try { A.startNewSeason(G); } catch (e) { err = e; }
    ok(!err && G.teams.length === 32 && G.aaaTeams.length === 32, `32 clubs and 32 AAA affiliates (${G.teams.slice(30).map(t => t.name + " / " + t.league + " " + t.division).join(", ")})`, err && err.stack);
    const nw = G.teams.slice(30);
    ok(nw[0].league !== nw[1].league && G.aaaTeams[30].id === 70 && G.aaaTeams[31].id === 71, "one new club per league, AAA ids 70 and 71");
    const lgs = [...new Set(G.teams.map(t => t.league))];
    const shape = lgs.map(lg => { const ds = {}; G.teams.filter(t => t.league === lg).forEach(t => { ds[t.division] = (ds[t.division] || 0) + 1; }); return Object.values(ds); });
    ok(shape.every(s => s.length === 4 && s.every(n => n === 4)), `both leagues realigned into four divisions of four (${shape.map(s => s.join("/")).join(" · ")})`);
    ok(G.aaaTeams.every(a => a.division === G.teams[a.parent].division), "AAA affiliates follow their parents into the new divisions");
    const lost = G.teams.slice(0, 30).map(t => orgBefore[t.id].filter(pid => G.players[pid] && (G.players[pid].teamId === 30 || G.players[pid].teamId === 31 || G.players[pid].teamId === 70 || G.players[pid].teamId === 71)).length);
    // Count from the draft's own record: some players change clubs during the rollover before the draft
    // runs, so the snapshot above credits only 23-30 of the 30 picks to the club that lost them.
    const picked = Object.values(G.expansions[G.expansions.length - 1].took);
    ok(lost.every(n => n <= 1) && picked.length >= 24 && new Set(picked).size === picked.length && picked.every(pid => G.players[pid] && [30, 31, 70, 71].includes(G.players[pid].teamId)), `the expansion draft took ${picked.length} players, never two from one club`);
    nw.forEach(t => { const mlb = Object.values(G.players).filter(p => p.teamId === t.id), aaa = Object.values(G.players).filter(p => p.teamId === 40 + t.id);
      ok(mlb.length >= 25 && mlb.filter(p => p.isP).length >= 11 && aaa.length >= 20, `${t.abbr}: a full MLB roster (${mlb.length}) and AAA roster (${aaa.length})`);
      ok((t.lineup || []).length === 9 && (t.rotation || []).length >= 4, `${t.abbr}: a lineup and a rotation`); });
    const core = id => { const ps = Object.values(G.players).filter(p => p.teamId === id); const h = ps.filter(p => !p.isP).map(p => p.ovr).sort((a, b) => b - a).slice(0, 9), sp = ps.filter(p => p.isP).map(p => p.ovr).sort((a, b) => b - a).slice(0, 8); const m = a => a.reduce((s, x) => s + x, 0) / a.length; return [m(h), m(sp)]; };
    const lgc = G.teams.slice(0, 30).map(t => core(t.id)), med = i => lgc.map(x => x[i]).sort((a, b) => a - b)[15];
    const mn = i => Math.min(...lgc.map(x => x[i]));
    // The season is unseeded, so this is a band, not a hard line. Over 40 sampled expansions the two
    // new clubs were typically 3 points of core under the median; 4 of 80 landed above it (worst +3.1).
    const gap = nw.map(t => { const c = core(t.id); return c[0] + c[1] - med(0) - med(1); });
    ok(gap.every(g => g < 5) && (gap[0] + gap[1]) / 2 < 2 && nw.every(t => { const c = core(t.id); return c[0] > mn(0) - 3 && c[1] > mn(1) - 3; }), `the new clubs start in the lower half or near it (hitting + pitching) and not off the bottom (against the median ${gap.map(g => g.toFixed(1)).join(", ")}; core ${nw.map(t => core(t.id).map(x => x.toFixed(1)).join("/")).join(", ")}; floor ${mn(0).toFixed(1)}/${mn(1).toFixed(1)})`);
    const gp = G.teams.map(t => A.countScheduledGames(G.schedule, t.id)), agp = G.aaaTeams.map(t => A.countScheduledGames(G.aaaSchedule, t.id));
    ok(gp.every(n => n === 54) && agp.every(n => n === 54), `every MLB and AAA club has 54 games (${Math.min(...gp)}–${Math.max(...gp)}, AAA ${Math.min(...agp)}–${Math.max(...agp)})`);
    ok(G.teams.every(t => t.rivalId != null && G.teams[t.rivalId] && G.teams[t.rivalId].division === t.division), "rivalries re-paired inside the new divisions");
    let err2 = null; try { playOut(G); } catch (e) { err2 = e; }
    ok(!err2 && G.phase === "offseason" && nw.every(t => t.w + t.l === 54), `a 32-club season plays through (${nw.map(t => t.abbr + " " + t.w + "-" + t.l).join(", ")})`, err2 && err2.stack);
    let err3 = null; try { A.processOffseason(G); A.autoDraftAll(G); A.startNewSeason(G); } catch (e) { err3 = e; }
    ok(!err3 && G.teams.length === 32 && G.phase === "regular", "the next rollover keeps 32 clubs", err3 && err3.stack);
    const back = JSON.parse(JSON.stringify(G)); A.migrate(back);
    ok(back.teams.length === 32 && back.aaaTeams.length === 32 && back.idLayout === 2, "a 32-club save round-trips");
    ok(!A.voteOfficeRows(G).some(r => r.k === "leagueSize"), "no expansion past 32 clubs");
  },

  // Football Manager layer: the inbox. AI trade offers and the press file decisions that
  // hold the Sim buttons; replies do what they say; anything settled elsewhere closes.
  fmInbox(A) {
    section("FM layer: inbox");
    const G = A.newGame(0, { seed: 91 });
    const list = A.inboxList(G);
    ok(list.some((x) => x.kind === "board"), "a new career files the owner's target");
    let off = null, guard = 0;
    while (!off && guard++ < 40) off = A.makeAITradeOffer(G);
    G.tradeOffers = [off];
    A.inboxOffer(G, off);
    const it = list.find((x) => x.kind === "offer" && x.needs);
    ok(!!it && A.inboxBlocking(G).includes(it), "an AI trade offer waits for a reply and holds the Sim buttons");
    const getId = off.give[0];
    const r = A.inboxReply(G, it.id, "accept");
    ok(r.ok && G.players[getId].teamId === G.userTeamId && !G.tradeOffers.length, `accepting in the inbox does the trade (${r.msg})`);
    let off2 = null; guard = 0;
    while (!off2 && guard++ < 40) off2 = A.makeAITradeOffer(G);
    G.tradeOffers = [off2]; A.inboxOffer(G, off2);
    const it2 = list.find((x) => x.kind === "offer" && x.needs);
    G.tradeOffers = []; A.inboxSync(G);
    ok(it2 && !it2.needs && it2.closed, "an offer that lapses closes its inbox item");
    G.presser = { kind: "streakBad" };
    A.inboxPresser(G);
    const pr = list.find((x) => x.kind === "presser" && x.needs);
    const r2 = pr ? A.inboxReply(G, pr.id, "0") : { ok: false };
    ok(r2.ok && G.presser === null, "answering the beat writers in the inbox files the quote");
    G.inboxStops = false;
    G.tradeOffers = [A.makeAITradeOffer(G) || off2].filter(Boolean); if (G.tradeOffers[0]) A.inboxOffer(G, G.tradeOffers[0]);
    ok(A.inboxBlocking(G).length === 0, "with stopping off, nothing holds the Sim buttons");
    for (let i = 0; i < 300; i++) A.inboxAdd(G, { kind: "board", title: "filler " + i, body: "" });
    ok(A.inboxList(G).length <= A.INBOX_MAX, `the inbox stays at ${A.INBOX_MAX} or fewer`);
    const G2 = A.newGame(4, { seed: 92 });
    for (let d = 0; d < 40; d++) A.simDay(G2);
    ok(G2.day === 40, "forty days play cleanly with the inbox on");
  },

  // Football Manager layer: team talks move only your hitting, only on game day.
  // Estimated value range (Dec 2026): after a season, the true value of most other teams'
  // MLB players should sit inside the range, and the range should be narrow enough to use.
  estValue(A) {
    section("Estimated value range (scouting + WAR form)");
    const G = A.newGame(0, { seed: 41 });
    simRegularSeason(A, G);
    const ps = Object.values(G.players).filter(p => p.teamId != null && p.teamId !== G.userTeamId
      && A.levelOf(p.teamId) === "MLB");
    let inside = 0, bad = 0, withForm = 0;
    const spans = [];
    ps.forEach(p => {
      const e = A.estValue(G, p), v = A.playerValue(p);
      if (![e.lo, e.mid, e.hi].every(Number.isFinite) || e.lo > e.mid || e.mid > e.hi) bad++;
      if (v >= e.lo - 0.05 && v <= e.hi + 0.05) inside++;
      if (e.perf != null) withForm++;
      spans.push(e.hi / Math.max(0.3, e.lo));
    });
    spans.sort((a, b) => a - b);
    const cover = inside / ps.length, span = spans[Math.floor(spans.length / 2)];
    ok(bad === 0, `every range is finite and ordered low ≤ mid ≤ high (${ps.length} players)`);
    ok(withForm / ps.length > 0.5, `most MLB regulars have a form read (${Math.round(100 * withForm / ps.length)}%)`);
    ok(cover >= 0.6, `true value is inside the range for most players (${Math.round(cover * 100)}%)`);
    ok(span <= 4, `a typical range is usable (median high ÷ low ${span.toFixed(2)}×)`);
  },

  fmTalks(A) {
    section("FM layer: team talks");
    const G = A.newGame(0, { seed: 93 });
    const t = A.giveTeamTalk(G, "fight");
    ok(t && t.reactions.length === A.rosterOf(G, G.userTeamId).length && t.mult >= 0.98 && t.mult <= 1.02,
      `"${t.label}" as ${t.ctx}: ${t.reactions.length} reactions, hitting ×${t.mult.toFixed(3)}`);
    ok(A.talkBatMult(G.userTeamId) === 1, "outside today's games nobody's hitting is touched");
    const next = A.userNextGame(G), day0 = G.day;
    while (G.day < next.day) A.simDay(G);
    A.simDay(G);
    ok(G.day === next.day + 1 && A.talkBatMult(G.userTeamId) === 1, "the game day plays and the effect switches off afterwards");
  },
};

/* ---------------------------------- main --------------------------------- */
const want = process.argv[2];
const app = loadGame();
console.log(`Fance GM — Baseball · headless checks${want ? ` (${want})` : ""}`);
const names = want ? [want] : Object.keys(CHECKS);
for (const n of names) {
  if (!CHECKS[n]) { console.error(`unknown check "${n}" — have: ${Object.keys(CHECKS).join(", ")}`); process.exit(2); }
  CHECKS[n](app);
}
console.log(`\n${failures ? "\x1b[31m" : "\x1b[32m"}${checksRun - failures}/${checksRun} passed\x1b[0m`);
process.exit(failures ? 1 : 0);
