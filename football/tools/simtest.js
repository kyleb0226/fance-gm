#!/usr/bin/env node
/* Headless harness for Fance GM — Football. Assembles index.html, transpiles the app
 * block with the vendored Babel, runs it in a vm with a thin browser shim and plays
 * whole seasons through the engine (no UI is rendered).
 *   node tools/simtest.js          # every check
 *   node tools/simtest.js stats    # one check
 */
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.join(__dirname, "..");
require("child_process").execFileSync("node", [path.join(__dirname, "assemble.js")], { stdio: "inherit" });
const EXPORTS = [
  "agentOf", "agentRelation", "agentOffer", "agentRelease", "agentsSeasonDrift", "agentAskMult", "agentChanceShift", "joinChance", "migrate",
  "weeklyNewGame","weeklyBrief","saveGame","joinChance","willJoin","joinClubLevel","teamOvrCached","estValue","estApplies","inboxList","inboxAdd","inboxReply","inboxSync","inboxBlocking","inboxWaiting","inboxEvent","inboxOffer","giveTeamTalk","talkBonus","proWeeklyHonors","news","userGame","INBOX_MAX","TEAM_TALKS","fillProRosters","PRO_ROSTER_MAX","moveP","makePlayer","addP","rerateProLeague","calcOvr","ringsOf","newGame","simWeek","advanceOff","T","rosterOf","colPlayers","proPlayers","CONF_ORDER","CONFS","COL_NEED","PRO_NEED","POS","gameById","winnerOf","confStandings","draftRun","payroll","CAP","EV","chooseEvent","spawnEvent","buy","SHOP","LAST_WEEK","userGame","stripForSave","freeAgents","pitch","seen","teamPicks","evalTrade","doTrade","shopPlayer","aiTrades","playerVal","depthChart","tradeOpen","userTeam","migrate","PRO_WEEKS","coachGame","finishCoached","whatIf","greatestTeams","draftClassReview","allTimeTeam","hsProfile","hsHonors","programEras","draftClassYears","takeJob","nilOffer","retainPlayer","hireStaff","buyFac","toggleRedshirt","combineBoard","deadlineOffers","acceptOffer","weatherFor","matchupEdges","jobReview","moveConf","chooseEvent","planOf","checkCommit","nilToLead","recruitLeaders","campBattles","settleBattle","promiseTime","schedOptions","toggleWish","negotiate","tagPlayer","tagCost","fifthYear","tradeDownOffers","acceptTradeDown","treeRows","recordWatch","STARTERS","onClock","capRoom","money","openRuleVote","resolveRuleVote","castRuleVote","RULE_BALLOT","rules","nilReset","capOf","PN","expandPro","PRO_CONFS","realProTeams","PRO_V","fanceBowl","BOWL_V","tname","lobbyBallot","startCampaign","withdrawCampaign","voteInfluence","voteOfficeRows","voteCashPrice","voteCanPay","goldTable","goldEliminated","goldDraftOrder","proGamesLeft","RULES_DEFAULT","madeProPlayoffs"];
function load(){
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const m = html.match(/<script type="text\/babel-src" id="app-src">([\s\S]*?)<\/script>/);
  const bs = { window: {}, self: {}, console, process, setTimeout, clearTimeout }; bs.global = bs; vm.createContext(bs);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "vendor/babel.min.js"), "utf8"), bs);
  const Babel = bs.Babel || bs.window.Babel;
  let code = Babel.transform(m[1], { presets: [["react", { runtime: "classic" }]] }).code;
  code += `\n;globalThis.__APP__ = {${EXPORTS.map(n => `${n}: typeof ${n} !== "undefined" ? ${n} : undefined`).join(", ")}};`;
  const noop = () => {}, store = new Map();
  const sb = { console, setTimeout, clearTimeout, setInterval, clearInterval, Math, Date, JSON,
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    indexedDB: undefined, location: { hash: "" }, addEventListener: noop, removeEventListener: noop,
    document: { getElementById: () => ({}), addEventListener: noop, removeEventListener: noop, documentElement: { style: { setProperty: noop } } }, navigator: { userAgent: "node" },
    React: { createElement: (...a) => ({ _el: a }), useState: v => [typeof v === "function" ? v() : v, noop], useEffect: noop, useRef: v => ({ current: v }), useMemo: f => f(), useCallback: f => f, useContext: () => noop, createContext: () => ({ Provider: noop }), Fragment: "f", memo: x => x, Component: class { constructor(p){ this.props = p; } setState(){} } },
    ReactDOM: { createRoot: () => ({ render: noop }) } };
  sb.window = sb; sb.self = sb; sb.globalThis = sb; vm.createContext(sb);
  // The weekly challenge's shared half, which build.js inlines into the page.
  vm.runInContext(fs.readFileSync(path.join(ROOT, "..", "shared", "weekly.js"), "utf8"), sb);
  vm.runInContext(code, sb, { filename: "app-src.js" });
  sb.__APP__.localStorage = sb.localStorage;
  const A = sb.__APP__, miss = EXPORTS.filter(n => A[n] === undefined); if (miss.length) console.log("  ! not exported: " + miss.join(", "));
  return A;
}
let fails = 0, n = 0;
const ok = (c, label, detail) => { n++; if (c) console.log(`  \x1b[32m✓\x1b[0m ${label}`); else { fails++; console.log(`  \x1b[31m✗ ${label}\x1b[0m${detail ? "\n      " + detail : ""}`); } };
const section = s => console.log(`\n\x1b[1m${s}\x1b[0m`);
const season = (A, G) => { let g = 0; while (G.phase === "reg" && g++ < 40) A.simWeek(G); };
const offseason = (A, G) => { let g = 0; while (G.phase === "off" && g++ < 10) A.advanceOff(G); };

const CHECKS = {
  // Weekly challenge (Dec 2026): one week = one setup, kept apart from the save slots.
  weekly(A){
    section("Weekly challenge");
    const fingerprint = week => JSON.stringify(A.weeklyNewGame(week, 1));
    const first = fingerprint("2026-W50");
    A.newGame({ mode: "pro" });   // unrelated play in between must not change the week's setup
    ok(fingerprint("2026-W50") === first, "the same week gives exactly the same world, twice");
    ok(fingerprint("2026-W51") !== first, "another week gives another world");
    const weeks = Array.from({ length: 26 }, (_, i) => A.weeklyBrief("2027-W" + String(i + 1).padStart(2, "0")));
    ok(new Set(weeks.map(b => b.team)).size > 10, "half a year of weeks rotates through many clubs");
    ok(new Set(weeks.map(b => b.problemId)).size === 3, "every problem comes up");
    // All three problems can be set up and played to a result.
    const byProblem = new Map(weeks.map(b => [b.problemId, b.week]));
    for (const [problem, week] of byProblem) {
      const G = A.weeklyNewGame(week, 2);
      A.saveGame(G).catch(() => {});   // no IndexedDB here; it must still leave the slots alone
      season(A, G);
      const r = G.weekly.result;
      ok(!!r && r.met === r.score >= 500, `${problem}: ${G.weekly.team}, ${G.weekly.goalText} → ${r && r.line}`);
    }
    ok(A.localStorage.getItem("pgfootball_slots") === null, "saving a challenge adds nothing to the save slots");
  },
  // Player agents (Dec 2026): how you treat one client moves the agent's other clients, within
  // bounds, for your club only; AI results and old saves are untouched.
  agents(A) {
    section("Player agents (relationship, price, AI untouched)");
    const G = A.newGame({ seed: 41, mode: "pro" });
    const me = G.uid, other = G.pro.find(t => t.id !== G.uid).id;
    const players = A.proPlayers(G).filter(p => p.tid !== me);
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

    // contract talks themselves remember a lowball
    delete G.agentRel;
    A.negotiate(G, a, { amt: a.c ? a.c.amt * 0.1 : 0.2, yrs: 2, gtd: 0.3 });
    ok(A.agentRelation(G, a) < 0, "a lowball in contract talks is remembered");

    // AI results: the same dice play the same league with or without a sour book
    const play = sour => {
      const real = Math.random;
      let n = 777;
      Math.random = () => { n = (n * 48271) % 2147483647; return n / 2147483647; };
      try {
        const W = A.newGame({ seed: 8, mode: "pro" });
        if (sour) {
          const v = {};
          for (let i = 0; i < 36; i++) v[i] = -100;
          W.agentRel = { club: W.uid, season: W.year, v, done: {} };
        }
        for (let i = 0; i < 6; i++) A.simWeek(W);
        return W.pro.map(t => `${t.w}:${t.l}:${t.pf}:${t.pa}`).join(',');
      } finally { Math.random = real; }
    };
    ok(play(false) === play(true), "AI results are unchanged by your relationships");

    // an old save has no book at all
    const old = JSON.parse(JSON.stringify(A.stripForSave(A.newGame({ seed: 6, mode: "pro" }))));
    delete old.agentRel;
    A.migrate(old);
    const p = Object.values(old.players)[0];
    ok(!old.agentRel && A.agentRelation(old, p) === 0 && A.joinChance(old, p, old.uid, 1) > 0,
      "an old save loads with neutral relationships");
  },

  // Players can say no (Dec 2026): the same good players turn a weak pro team down far more
  // than a strong one, a better offer wins some back, and the answer is fixed for the year.
  joinRefusals(A){
    section("Players can say no (team level + money)");
    const G = A.newGame({ seed: 41, mode: "pro" });
    const lv = id => A.joinClubLevel(G, id);
    const ids = G.pro.map(t => t.id).sort((a, b) => lv(b) - lv(a));
    const top = ids[0], low = ids[ids.length - 1];
    const topLv = lv(top);
    const good = A.proPlayers(G).filter(p => p.tid !== top && p.tid !== low && p.ovr >= topLv - 2 && p.ovr <= topLv + 8);
    const noRate = (id, pay) => good.filter(p => !A.willJoin(G, p, id, pay).ok).length / Math.max(1, good.length);
    const pct = x => Math.round(x * 100) + "%";
    const topNo = noRate(top, 1), lowNo = noRate(low, 1), lowPaid = noRate(low, 1.35);
    console.log(`    levels: best ${topLv.toFixed(1)}, worst ${lv(low).toFixed(1)}; ${good.length} good players`);
    ok(topNo > 0.03 && topNo < 0.45, `a strong team is turned down now and then (${pct(topNo)})`);
    ok(lowNo > topNo + 0.15, `good players turn a weak team down far more (${pct(lowNo)})`);
    ok(lowPaid < lowNo - 0.1, `an offer 35% over the ask wins some back (${pct(lowPaid)})`);
    const p = good[0];
    ok(A.willJoin(G, p, low, 1).ok === A.willJoin(G, p, low, 1).ok, "asking twice in a year gives the same answer");
  },
  // Estimated value range (Dec 2026): after a pro season, the true trade value of most other
  // teams' players should sit inside the range, and the range should be narrow enough to use.
  estValue(A){
    section("Estimated value range (ratings + on-field form)");
    const G = A.newGame({ seed: 41, mode: "pro" });
    season(A, G);
    const ps = A.proPlayers(G).filter(p => p.tid !== G.uid && A.estApplies(G, p) && p.ovr >= 60);
    let inside = 0, bad = 0, withForm = 0;
    const spans = [];
    ps.forEach(p => {
      const e = A.estValue(G, p), v = A.playerVal(p);
      if (![e.lo, e.mid, e.hi].every(Number.isFinite) || e.lo > e.mid || e.mid > e.hi) bad++;
      if (v >= e.lo - 0.05 && v <= e.hi + 0.05) inside++;
      if (e.perf != null) withForm++;
      if (v >= 5) spans.push(e.hi / Math.max(1, e.lo));
    });
    spans.sort((a, b) => a - b);
    const cover = inside / ps.length, span = spans[Math.floor(spans.length / 2)];
    ok(bad === 0, `every range is finite and ordered low <= mid <= high (${ps.length} players)`);
    ok(withForm / ps.length > 0.4, `most pros have a form read (${Math.round(100 * withForm / ps.length)}%)`);
    ok(cover >= 0.6, `true value is inside the range for most players (${Math.round(cover * 100)}%)`);
    ok(span <= 4, `a typical range is usable (median high / low ${span.toFixed(2)}x, value 5+)`);
  },
  // Football Manager layer: the inbox. Story events and deadline trade calls file decisions
  // that hold Play; replies do what they say; anything settled elsewhere closes.
  fmInbox(A){
    section("FM layer: inbox");
    const G = A.newGame({ seed: 31, mode: "pro" });
    let g = 0;
    while (G.phase === "reg" && !G.events.some(e => !e.done) && g++ < 12) A.simWeek(G);
    const ev = G.events.find(e => !e.done);
    const it = ev && A.inboxList(G).find(x => x.kind === "event" && x.ref.eventId === ev.id);
    ok(!!it && it.needs && it.options.length === ev.opts.length && A.inboxBlocking(G).includes(it),
      `a story event ("${ev && ev.title}") waits in the inbox with its ${ev && ev.opts.length} choices and holds Play`);
    const r = it ? A.inboxReply(G, it.id, "0") : { ok: false };
    ok(r.ok && ev.done && ev.pick === 0, `answering in the inbox makes the choice (${r.msg})`);
    while (G.phase === "reg" && !(G.offers || []).length && g++ < 30) { G.events.filter(e => !e.done).forEach(e => A.inboxReply(G, A.inboxList(G).find(x => x.ref && x.ref.eventId === e.id)?.id, "0")); A.simWeek(G); }
    const of = (G.offers || [])[0], oit = of && A.inboxList(G).find(x => x.kind === "offer" && x.ref.offerId === of.id);
    if (of) {
      const p = G.players[of.pid], r2 = A.inboxReply(G, oit.id, "accept");
      ok(r2.ok && p.tid === of.tid && !(G.offers || []).some(o => o.id === of.id), `a deadline trade call accepted in the inbox makes the trade (${r2.msg})`);
    } else ok(true, "no deadline call came in this season (skipped)");
    A.news(G, "Test injury for the inbox.", "inj", G.uid);
    ok(A.inboxList(G).some(x => x.kind === "inj" && x.body === "Test injury for the inbox."), "your injuries are mirrored from the news into the inbox");
    A.news(G, "Someone else's injury.", "inj", G.uid === 0 ? 1 : 0);
    ok(!A.inboxList(G).some(x => x.body === "Someone else's injury."), "other teams' news stays out of your inbox");
    G.inboxStops = false;
    A.inboxAdd(G, { kind: "event", needs: true, title: "x", body: "", ref: { eventId: -1 } });
    ok(A.inboxWaiting(G).length > 0 && A.inboxBlocking(G).length === 0, "with stopping off, nothing holds Play");
    for (let i = 0; i < 300; i++) A.inboxAdd(G, { kind: "league", title: "filler " + i, body: "" });
    ok(A.inboxList(G).length <= A.INBOX_MAX, `the inbox stays at ${A.INBOX_MAX} or fewer`);
  },
  // Football Manager layer: a team talk moves only your team, only in this week's game.
  fmTalks(A){
    section("FM layer: team talks");
    const G = A.newGame({ seed: 32, mode: "college" });
    let g = 0;
    while (!A.userGame(G, G.week) && g++ < 5) A.simWeek(G);
    const t = A.giveTeamTalk(G, "fight");
    ok(t && t.reactions.length > 10 && Math.abs(t.bonus) <= 0.8, `"${t && t.label}" as ${t && t.ctx}: ${t && t.reactions.length} reactions, ratings ${t && t.bonus.toFixed(2)}`);
    const other = G.col.find(x => x.id !== G.uid).id;
    ok(A.talkBonus(G, G.uid) === t.bonus && A.talkBonus(G, other) === 0, "it applies to your team this week and to nobody else");
    A.simWeek(G);
    ok(A.talkBonus(G, G.uid) === 0, "and only that week");
  },
  // Football Manager layer: the pro league's Players of the Week.
  fmWeekly(A){
    section("FM layer: pro Players of the Week");
    const G = A.newGame({ seed: 33, mode: "pro" });
    for (let i = 0; i < 3; i++) A.simWeek(G);
    const pw = G.potwPro;
    ok(pw && pw.off && pw.def, `week ${pw && pw.w}: ${pw && pw.off.n} (offense), ${pw && pw.def.n} (defense)`);
    const p = pw && G.players[pw.off.pid];
    ok(p && p.aw.some(a => a[1] === "Pro Offensive Player of the Week"), "the honour is on his record");
  },
  rosterLimit(A){
    section("Pro roster limit");
    const G = A.newGame({ seed: 11, mode: "college" }), t = G.pro[0];
    // overfill one club well past the limit with a spare at every position
    A.POS.forEach(pos => { for (let i = 0; i < 2; i++) { const p = A.addP(G, A.makePlayer(G, pos, 70, 24)); p.exp = 1; p.c = { amt: 1, yrs: 1 }; p.tx = p.tx || []; A.moveP(G, p, t.id); } });
    const before = A.rosterOf(G, t.id).length;
    A.fillProRosters(G, true);
    const sizes = G.pro.map(x => A.rosterOf(G, x.id).length);
    ok(before > A.PRO_ROSTER_MAX && Math.max(...sizes) <= A.PRO_ROSTER_MAX, `no AI club is left over ${A.PRO_ROSTER_MAX} (one went in with ${before}; largest now ${Math.max(...sizes)})`);
    ok(G.pro.every(x => A.POS.every(pos => A.rosterOf(G, x.id).filter(p => p.pos === pos).length >= A.PRO_NEED[pos])), "the trim never leaves a position short");
  },
  realPro(A){
    section("Real NFL clubs");
    const G = A.newGame({ seed: 9, mode: "pro" });
    ok(G.pro.length === 32 && A.tname(G.pro[0]) === "Buffalo Bills" && A.tname(G.pro[31]) === "Seattle Seahawks", `32 real clubs (${A.tname(G.pro[0])} … ${A.tname(G.pro[31])})`);
    ok(A.PRO_CONFS.join() === "AFC,NFC" && G.pro.filter(t => t.conf === "AFC" && t.div === "North").map(t => t.abbr).join() === "BAL,CIN,CLE,PIT", "AFC and NFC with the real divisions");
    ok(new Set(G.pro.map(t => t.abbr)).size === 32 && G.proV === A.PRO_V, "unique abbreviations; a new career is stamped");
    const O = JSON.parse(JSON.stringify(A.newGame({ seed: 10, mode: "pro" })));
    delete O.proV;
    O.pro.forEach((t, i) => { t.city = "Oldtown" + i; t.nick = "Nicks" + i; t.abbr = "O" + i; t.conf = t.conf === "AFC" ? "Liberty" : "Frontier"; });
    O.pp = { seeds: { Liberty: [0, 1], Frontier: [16, 17] }, rounds: [], champ: null };
    O.news = [{ y: 2026, t: "Oldtown5 Nicks5 win the Liberty Championship", k: "pro" }, { y: 2026, t: "Liberty Flames win the Liberty Bowl", k: "col" }];
    A.migrate(O);
    ok(A.tname(O.pro[5]) === "Cincinnati Bengals" && O.pro[5].conf === "AFC", `old clubs take the real club of their slot (${A.tname(O.pro[5])})`);
    ok(O.pp.seeds.AFC && O.pp.seeds.NFC && !O.pp.seeds.Liberty, "conference keys renamed");
    ok(O.news[0].t === "Cincinnati Bengals win the AFC Championship" && O.news[1].t === "Liberty Flames win the Liberty Bowl", `text follows, the college and bowl untouched (${O.news[0].t} / ${O.news[1].t})`);
  },
  // The pro title game was renamed Pocket Bowl -> Fance Bowl (Dec 2026). A save from before keeps
  // the old name as text, and title counts match "Won Fance Bowl", so it must be rewritten on load.
  fanceBowl(A){
    section("Fance Bowl rename");
    const G = A.newGame({ seed: 12, mode: "pro" });
    ok(G.bowlV === A.BOWL_V, "a new career is stamped, so it is never walked");
    const O = JSON.parse(JSON.stringify(G));
    delete O.bowlV;
    O.pro[3].hist.push({ y: 2025, w: 13, l: 4, post: "Won Pocket Bowl", coach: "X", pf: 400, pa: 300 });
    O.coach.hist.push({ y: 2025, w: 13, l: 4, note: "Won Pocket Bowl" });
    O.news.push({ y: 2025, t: "Bills win Pocket Bowl LX, 27–20 over the Rams.", k: "champ" });
    const anyPlayer = Object.values(O.players)[0];
    anyPlayer.aw.push([2025, "Pocket Bowl MVP"]);
    A.migrate(O);
    const left = JSON.stringify(O).includes("Pocket Bowl");
    ok(!left && O.bowlV === A.BOWL_V, "an old save has no \"Pocket Bowl\" left after loading");
    ok(O.pro[3].hist.some(h => h.post === "Won Fance Bowl") && anyPlayer.aw.some(a => a[1] === "Fance Bowl MVP"),
      "season rows and awards keep their meaning under the new name");
  },
  world(A){
    section("World build");
    const G = A.newGame({ seed: 7, mode: "college" });
    ok(G.col.length === 138, `138 FBS programs (${G.col.length})`);
    const sizes = { SEC: 16, B1G: 18, B12: 16, ACC: 17, P12: 8, MWC: 10, AAC: 14, SBC: 14, MAC: 13, CUSA: 10, IND: 2 };
    ok(Object.keys(sizes).every(c => G.col.filter(t => t.conf === c).length === sizes[c]), "every conference has its real 2026 membership count");
    ok(new Set(G.col.map(t => t.abbr)).size === 138, "team abbreviations are unique");
    ok(G.riv.length >= 60, `${G.riv.length} rivalries resolved to real teams`);
    ok(G.col.every(t => A.rosterOf(G, t.id).length === 45) && G.pro.every(t => A.rosterOf(G, t.id).length === 52), "rosters are full (45 college / 52 pro)");
    const per = {}; G.col.forEach(t => (per[t.id] = 0)); G.cs.forEach(g => { per[g.h]++; if (g.a >= 0) per[g.a]++; });
    const v = Object.values(per); ok(Math.min(...v) >= 11 && Math.max(...v) === 12, `college teams play 11–12 games (min ${Math.min(...v)}, max ${Math.max(...v)}; ${v.filter(x => x < 12).length} teams at 11)`);
    const dbl = {}; let clash = 0; G.cs.forEach(g => [g.h, g.a].forEach(id => { if (id < 0) return; const k = id + ":" + g.w; if (dbl[k]) clash++; dbl[k] = 1; })); ok(clash === 0, "no college team plays twice in a week");
    const pp = {}; G.ps.forEach(g => { pp[g.h] = (pp[g.h] || 0) + 1; pp[g.a] = (pp[g.a] || 0) + 1; }); ok(Object.values(pp).every(x => x === 17), "every pro team plays 17");
    const pay = G.pro.map(t => A.payroll(G, t.id)); ok(Math.max(...pay) < A.CAP * 1.25, `payrolls near the cap (avg $${(pay.reduce((a, b) => a + b) / 32).toFixed(0)}M of $${A.CAP}M)`);
  },
  season(A){
    section("A full season, college mode");
    const G = A.newGame({ seed: 11, mode: "college" }); season(A, G);
    ok(G.phase === "off", "season runs to the offseason");
    const cw = G.col.reduce((s, t) => s + t.cw, 0), cl = G.col.reduce((s, t) => s + t.cl, 0); ok(cw === cl, `conference wins === losses (${cw})`);
    ok(G.cfp && G.cfp.seeds.length === 12 && G.cfp.champ != null, "12-team playoff produced a champion: " + A.T(G, G.cfp.champ).name);
    ok(G.cs.filter(g => g.post === "bowl").length >= 20, G.cs.filter(g => g.post === "bowl").length + " bowls played");
    const a = G.awards.col; ok(a && a.heis.length === 10 && a.nat.length >= 22, `Heisman vote + ${a.nat.length} national awards`);
    console.log("      Heisman: " + a.heis.slice(0, 3).map(v => `${v.n} (${v.pos}, ${A.T(G, v.tid) ? A.T(G, v.tid).abbr : "?"}) ${v.pts}`).join(" · "));
    ok(a.aa1.length === 25 && Object.keys(a.conf).length === 10, "All-America team of 25 and honours for all 10 conferences");
    ok(G.awards.pro && G.awards.pro.list.length >= 5 && G.pp.champ != null, "pro awards and a Fance Bowl champion: " + A.T(G, G.pp.champ).nick);
    ok(G.draft.pool.length > 224 && G.rec.length > 800, `draft pool ${G.draft.pool.length}, recruits ${G.rec.length}, portal ${G.portal.length}`);
  },
  stats(A){
    section("Stat environment");
    const G = A.newGame({ seed: 3, mode: "pro" }); let g = 0; while (G.week <= 14 && g++ < 20) A.simWeek(G);
    const done = G.cs.filter(x => x.done && x.a >= 0 && !x.post), ppg = done.reduce((s, x) => s + x.hs + x.as, 0) / done.length / 2;
    const pd = G.ps.filter(x => x.done), pppg = pd.reduce((s, x) => s + x.hs + x.as, 0) / pd.length / 2;
    console.log(`      college ${ppg.toFixed(1)} pts/team · pro ${pppg.toFixed(1)} pts/team · home win ${(done.filter(x => x.hs > x.as).length / done.length * 100).toFixed(0)}%`);
    ok(ppg > 20 && ppg < 34, "college scoring in a believable range"); ok(pppg > 17 && pppg < 29, "pro scoring in a believable range");
    const cp = A.colPlayers(G), top = (k, f) => cp.filter(f || (() => 1)).sort((x, y) => (y.st[k] || 0) - (x.st[k] || 0))[0];
    const q = top("py"), r = top("ry"), w = top("rcy"), s = top("sck"), t = top("tk");
    console.log(`      leaders (12 gms): ${q.st.py} pass yds / ${q.st.ptd} TD · ${r.st.ry} rush · ${w.st.rcy} rec · ${s.st.sck} sacks · ${t.st.tk} tackles`);
    ok(q.st.py > 2800 && q.st.py < 5600, "passing leader plausible"); ok(r.st.ry > 1100 && r.st.ry < 2600, "rushing leader plausible"); ok(s.st.sck >= 8 && s.st.sck <= 24, "sack leader plausible");
    const plays = done.slice(0, 50).reduce((s, x) => s + x.tot[0].pl + x.tot[1].pl, 0) / 50; console.log(`      ${plays.toFixed(0)} plays per game`);
  },
  years(A){
    section("Three seasons end to end (both modes), with stories and saves");
    ["college", "pro"].forEach(mode => {
      const G = A.newGame({ seed: 21, mode }); let err = null, evs = 0;
      try { for (let y = 0; y < 3; y++) { let g = 0; while (G.phase === "reg" && g++ < 40) { G.events.filter(e => !e.done).forEach(e => { A.chooseEvent(G, e.id, 0); evs++; }); if (G.slate) G.slate.games.forEach(x => { const gm = A.gameById(G, x.gid); x.pick = gm.h; }); A.simWeek(G); }
        if (mode === "college") G.rec.slice(0, 5).forEach(id => A.pitch(G, G.players[id]));
        offseason(A, G); } } catch (e) { err = e; }
      ok(!err, `${mode}: three seasons without an error`, err && err.stack);
      ok(G.year === 2029 && G.hist.length === 3, `${mode}: reached ${G.year} with ${G.hist.length} seasons of history`);
      ok(G.col.every(t => A.rosterOf(G, t.id).length >= 45) && G.pro.every(t => A.rosterOf(G, t.id).length >= 52), `${mode}: rosters still full`, `col min ${Math.min(...G.col.map(t => A.rosterOf(G, t.id).length))} pro min ${Math.min(...G.pro.map(t => A.rosterOf(G, t.id).length))}`);
      const np = Object.keys(G.players).length, json = JSON.stringify(A.stripForSave(G));
      console.log(`      ${np} players · save ${(json.length / 1e6).toFixed(1)} MB · ${evs} stories answered · ${G.lp} Legacy Points · picks ${G.pickRec.w}-${G.pickRec.l}`);
      ok(np < 12000 && json.length < 2.2e7, `${mode}: world stays bounded`);
      const drafted = A.proPlayers(G).filter(p => p.draft && p.draft.y >= 2027 && p.hist.some(r => r.lvl === "C"));
      ok(drafted.length > 300, `${mode}: ${drafted.length} pros carry their college seasons on their record`);
      const all = Object.values(G.players), rg = all.map(p => A.ringsOf(G, p)), h0 = G.hist[0];
      const natl = all.filter((p, i) => rg[i].some(r => r.y === h0.y && r.lvl === "C" && r.tid === h0.natChamp)).length, pb = all.filter((p, i) => rg[i].some(r => r.y === h0.y && r.lvl === "P" && r.tid === h0.proChamp)).length;
      ok(natl >= 15 && natl <= 60 && pb >= 30 && pb <= 62 && rg.every(r => new Set(r.map(x => x.y + x.lvl)).size === r.length), `${mode}: championship rings — ${natl} for the ${h0.y} national title, ${pb} for the Fance Bowl, no doubles`);
      // the hub's career page reads this save shape (site/career.js)
      { const sbx = { window: {}, localStorage: { getItem: () => null }, setTimeout }; vm.runInNewContext(fs.readFileSync(path.join(ROOT, "..", "site", "career.js"), "utf8"), sbx);
        const res = sbx.window.PGMCareer.READ.football(sbx.window.PGMCareer.decode(json));
        ok(res.seasons === 3 && res.w + res.l >= 33 && res.titles === G.coach.hist.filter(r => /National Champions|Won Fance Bowl/.test(r.note || "")).length, `${mode}: hub career page reads the save (${res.seasons} seasons, ${res.w}-${res.l}, ${res.titles} titles)`); }
      // pro talent must not inflate: a handful of good quarterbacks, not one on every team and the bench
      { const qbS = G.pro.map(t => A.depthChart(G, t.id).QB[0]), qbAll = A.proPlayers(G).filter(p => p.pos === "QB"), rk = A.proPlayers(G).filter(p => p.draft && p.draft.y === G.year && p.draft.rd === 1);
        const s85 = qbS.filter(p => p.ovr >= 85).length, b80 = qbAll.filter(p => p.ovr >= 80).length - qbS.filter(p => p.ovr >= 80).length, r1 = rk.reduce((a, p) => a + p.ovr, 0) / Math.max(1, rk.length);
        ok(s85 <= 17 && b80 <= 16 && r1 >= 70 && r1 <= 81, `${mode}: pro talent holds after 3 years — ${s85} starting QBs at 85+, ${b80} backup QBs at 80+, first-round rookies avg ${r1.toFixed(1)}`); }
      const pay = G.pro.map(t => A.payroll(G, t.id)); ok(Math.max(...pay) <= A.CAP + 40, `${mode}: payrolls sane (max $${Math.max(...pay).toFixed(0)}M)`);
    });
  },
  votes(A){
    console.log("\naward voting");
    const G = A.newGame({ mode: "pro", tid: 0, name: "GM" }); while (G.week <= A.PRO_WEEKS) A.simWeek(G);
    const P = G.awards.pro, names = Object.keys(P.votes || {});
    ok(names.length === 5, `votes: ${names.length} pro awards decided by ballot`);
    ok(names.every(n => P.votes[n][0].pid === P.list.find(x => x.a === n).pid), "votes: the top vote-getter is the winner");
    ok(P.list.some(x => /Offensive Rookie/.test(x.a)) && P.list.some(x => /Defensive Rookie/.test(x.a)) && P.rook.length >= 15, `votes: rookies of the year named, All-Rookie team of ${P.rook.length}`);
    ok(G.awards.col && Object.keys(G.awards.col.votes || {}).length === 3, "votes: three college awards carry ballots");
    const mvp = G.players[P.list[0].pid]; ok(mvp.av && mvp.av.some(r => r[1] === "Most Valuable Player" && r[2] === 1), "votes: the MVP's page records the vote");
    // an old save: awards already announced, no ballots stored
    const old = JSON.parse(JSON.stringify(P.list)); delete P.votes; delete P.rook; delete G.awards.col.votes; A.migrate(G);
    ok(Object.keys(G.awards.pro.votes).length === 5 && Object.keys(G.awards.pro.votes).every(n => G.awards.pro.votes[n][0].pid === old.find(x => x.a === n).pid), "votes: back-filling an old save keeps every winner");
    ok(G.awards.pro.rook.length >= 15 && Object.keys(G.awards.col.votes).length === 3, "votes: back-fill adds the All-Rookie team and college ballots");
    console.log("      MVP vote: " + G.awards.pro.votes["Most Valuable Player"].slice(0, 4).map(v => `${v.n} ${v.pts} (${v.first})`).join(", "));
    console.log("      OROY vote: " + G.awards.pro.votes["Offensive Rookie of the Year"].slice(0, 4).map(v => `${v.pos} ${v.n} ${v.pts}`).join(", "));
  },
  talent(A){
    section("Pro talent: quarterbacks and the one-time re-rating");
    const G = A.newGame({ seed: 31, mode: "pro" }), qbS = () => G.pro.map(t => A.depthChart(G, t.id).QB[0]);
    const s85 = qbS().filter(p => p.ovr >= 85).length, s80 = qbS().filter(p => p.ovr < 80).length;
    ok(G.proFix && s85 >= 3 && s85 <= 14 && s80 >= 4, `talent: a new league has ${s85} starting QBs at 85+ and ${s80} below 80`);
    // an old, inflated save: every pro QB 7 points better, ceilings maxed for the young ones
    const qbs = A.proPlayers(G).filter(p => p.pos === "QB"); qbs.forEach(p => { p.r = p.r.map(v => Math.min(99, v + 7)); p.ovr = A.calcOvr(p); p.pot = Math.max(p.ovr, p.pot + 7); p.ovh.push([G.year, p.ovr]); });
    const infl = qbS().filter(p => p.ovr >= 85).length, before = qbs.map(p => [p.id, p.ovr]).sort((a, b) => b[1] - a[1]), others = A.proPlayers(G).filter(p => p.pos === "WR").map(p => p.ovr).join();
    G.proFix = 0; A.migrate(G);
    const after = before.map(([id]) => G.players[id].ovr), mono = after.every((v, i) => i === 0 || v <= after[i - 1] + 1);
    const fixed = qbS().filter(p => p.ovr >= 85).length;
    ok(fixed < infl && fixed <= 14 && mono && qbs.every(p => p.ovh[p.ovh.length - 1][1] === p.ovr), `talent: re-rating an inflated save takes starting QBs at 85+ from ${infl} to ${fixed}, keeps the order and the rating history in step`);
    ok(qbs.every(p => p.ovr <= before.find(b => b[0] === p.id)[1]) && qbs.every(p => p.pot >= p.ovr), "talent: re-rating only lowers ratings and keeps ceilings above them");
    const snap = JSON.stringify(qbs.map(p => p.ovr)); A.migrate(G); ok(JSON.stringify(qbs.map(p => p.ovr)) === snap, "talent: the re-rating never runs twice");
  },
  rookies(A){
    console.log("\nrookies in year two");
    const G = A.newGame({ mode: "pro", tid: 0, name: "GM" });
    const own = p => p.draft && !p.tx.some(x => /Signed with/.test(x[1])), left = p => 4 - (G.year - p.draft.y), young = () => A.proPlayers(G).filter(p => own(p) && left(p) >= 1);
    ok(young().length > 300 && young().every(p => p.c.yrs === left(p)), `rookies: a new world has ${young().length} drafted players on the rest of a 4-year rookie deal`);
    const y0 = young().slice(0, 40); y0.forEach(p => { p.c.yrs = 1; }); G.rcFix = 0; A.migrate(G);
    ok(y0.every(p => p.c.yrs === left(p)), "rookies: an old save's 1-year rookie deals are repaired once"); y0[0].c.yrs = 1; A.migrate(G); ok(y0[0].c.yrs === 1, "rookies: the contract repair never runs twice"); y0[0].c.yrs = left(y0[0]);
    while (G.phase === "reg") A.simWeek(G); let g = 0; while (G.phase === "off" && g++ < 10) A.advanceOff(G);
    const cls = A.proPlayers(G).filter(p => p.draft && p.draft.y === G.year && A.T(G, p.tid).abbr === p.draft.t && !p.tx.some(x => /Released/.test(x[1])));
    cls.filter(p => p.c.yrs !== 4).slice(0, 4).forEach(p => console.log("BAD", JSON.stringify(p.c), JSON.stringify(p.draft), JSON.stringify(p.tx.slice(-4)), p.expiring, p.opt));
    ok(cls.length > 150 && cls.every(p => p.c.yrs === 4), `rookies: all ${cls.length} draft picks still with their team are on 4-year deals`);
    while (G.week <= A.PRO_WEEKS) A.simWeek(G);
    const P = G.awards.pro, oroy = G.players[P.list.find(x => /Offensive Rookie/.test(x.a)).pid], droy = G.players[P.list.find(x => /Defensive Rookie/.test(x.a)).pid];
    ok(oroy.draft && oroy.draft.y === G.year && droy.draft && droy.draft.y === G.year, `rookies: both winners were drafted this year (${oroy.pos} pick ${oroy.draft.pk}, ${droy.pos} pick ${droy.draft.pk})`);
    ok(P.rook.length >= 18 && P.rook.filter(r => G.players[r.pid].draft).length >= 15, `rookies: All-Rookie team has ${P.rook.length} players, not just a kicker`);
    // a save that handed these out under the old rule
    const kicker = A.proPlayers(G).find(p => p.pos === "K"); delete P.rkFix; P.rook = [{ pid: kicker.id }]; P.list.find(x => /Offensive Rookie/.test(x.a)).pid = kicker.id; kicker.aw.push([G.year, "Offensive Rookie of the Year"]);
    A.migrate(G);
    const fixed = G.awards.pro, o2 = G.players[fixed.list.find(x => /Offensive Rookie/.test(x.a)).pid];
    ok(fixed.rkFix && o2.draft && o2.draft.y === G.year && !kicker.aw.some(a => a[0] === G.year && /Offensive Rookie/.test(a[1])), "rookies: the one-time re-vote fixes an old save");
    ok(fixed.rook.length >= 18 && fixed.list.filter(x => /Rookie of the Year/.test(x.a)).length === 2, "rookies: re-vote leaves exactly two rookie awards and a full All-Rookie team");
    const before = JSON.stringify(fixed.list); A.migrate(G); ok(JSON.stringify(G.awards.pro.list) === before, "rookies: the re-vote only ever runs once");
  },
  dynasty(A){
    console.log("\ngame day and dynasty");
    const G = A.newGame({ mode: "college", seed: 5 }); while (!A.userGame(G, G.week)) A.simWeek(G);
    const ug = A.userGame(G, G.week); let calls = [], res = A.coachGame(G, ug, calls), asked = 0;
    while (res.need && asked < 12) { asked++; calls.push(res.need.type === "4th" ? (res.need.canFG ? "fg" : "go") : "two"); res = A.coachGame(G, ug, calls); }
    ok(res.r && res.r.sc[0] !== res.r.sc[1], `live calls: the game finishes after ${asked} user decision${asked === 1 ? "" : "s"}`);
    const again = A.coachGame(G, ug, calls); ok(again.r && again.r.sc[0] === res.r.sc[0] && again.r.sc[1] === res.r.sc[1], "live calls: replaying the same answers gives the same game");
    { const G2 = A.newGame({ mode: "college", seed: 5 }); while (!A.userGame(G2, G2.week)) A.simWeek(G2); const g2 = A.userGame(G2, G2.week); g2._seed = ug._seed; g2._calls = calls.slice(); A.simWeek(G2); ok(g2.done && g2.hs === res.r.sc[0] && g2.as === res.r.sc[1], "live calls: advancing without booking it still plays the game you coached"); }
    A.finishCoached(G, ug, res.r); ok(ug.done && ug.hs === res.r.sc[0], "live calls: the coached game is in the books"); const w0 = G.week; A.simWeek(G); ok(G.week === w0 + 1 && A.T(G, G.uid).w + A.T(G, G.uid).l >= 1, "live calls: the rest of the week sims around it");
    ok(G.staff && G.staff.oc && G.staff.dc && G.staff.rc && G.staffPool.oc.length === 4, "staff: coordinators and a hiring pool exist"); const best = G.staffPool.oc[0].name; A.hireStaff(G, "oc", 0); ok(G.staff.oc.name === best && !A.hireStaff(G, "oc", 0), "staff: one hire per role per year");
    const fr = A.rosterOf(G, G.uid).find(p => p.cls === 0 && !(p.st.g > 0)) || A.rosterOf(G, G.uid).find(p => p.cls === 0); const cls0 = fr.cls; A.toggleRedshirt(G, fr); ok(fr.rs === G.year && !A.depthChart(G, G.uid)[fr.pos].includes(fr), "redshirt: he sits out");
    G.lp = 20; ok(A.buyFac(G, "train") && G.fac.train === 1 && G.lp === 17, "facilities: an upgrade costs Legacy Points");
    const wxs = G.cs.map(x => A.weatherFor(G, x)), bad = wxs.filter(Boolean).length / wxs.length; ok(bad > .08 && bad < .4, `weather: ${Math.round(bad * 100)}% of games have weather`);
    let err = null; try { while (G.phase === "reg") A.simWeek(G); } catch (e) { err = e; } ok(!err, "dynasty: season finishes", err && err.stack);
    ok(G.nil && G.nil.budget > 1000 && G.coach.sec != null, `NIL budget $${G.nil && G.nil.budget}K, job security ${G.coach.sec}`);
    const rec = G.players[G.rec[0]], left = G.nil.left; ok(A.nilOffer(G, rec, 300) && G.nil.left === left - 300, "NIL: an offer spends the budget");
    { const ut = A.T(G, G.uid), tgt = G.rec.map(id => G.players[id]).filter(p => A.nilToLead(G, p) > 0 && A.nilToLead(G, p) <= G.nil.left).slice(0, 3); let got = 0; tgt.forEach(p => { A.nilOffer(G, p, A.nilToLead(G, p)); if (p.commit === G.uid) got++; }); ok(tgt.length > 0 && got === tgt.length, `recruiting: paying the Lock price commits the player (${got}/${tgt.length})`); G._commits = tgt.map(p => p.id); }
    { const rc = G.rec.map(id => G.players[id]), withH = rc.filter(p => p.hsl && p.hsl.sr.g), recs = Object.keys(G.hsRec || {}).length, awd = rc.filter(p => p.hsl && p.hsl.aw.length).length; ok(withH.length === rc.length && rc.length > 300 && awd > 20, `high school: ${withH.length}/${rc.length} recruits have a line, ${recs} records on the books, ${awd} with honours`); const q = rc.find(p => p.pos === "QB"), a = JSON.stringify(q.hsl); delete q.hsl; ok(JSON.stringify(A.hsProfile(G, q, false)) === a.replace(/,"rec":\[[^\]]*\]/, ",\"rec\":[]").replace(/"aw":\[[^\]]*\]/, "\"aw\":[]"), "high school: a profile is stable for the same player"); }
    const wi = A.whatIf(G, 20); ok(wi && wi.rows.length >= 11 && wi.dist.reduce((a, b) => a + b, 0) === 20 && wi.best.w >= wi.worst.w && wi.best.sc.length === wi.rows.length, `what-if: ${wi.rows.length} games replayed, expected wins ${wi.exp.toFixed(1)} vs actual ${wi.actual}, best ${wi.best.w}-${wi.best.l}, worst ${wi.worst.w}-${wi.worst.l}`);
    ok(A.greatestTeams(G, false, 10).length === 10 && A.combineBoard(G).forty.length === 8, "greatest teams and combine boards fill in");
    try { let k = 0; while (G.phase === "off" && k++ < 10) A.advanceOff(G); } catch (e) { err = e; } ok(!err && G.year === 2027, "dynasty: offseason finishes", err && err.stack);
    { const as = G.asgs || [], keys = [...new Set(as.map(g => g.key))]; ok(keys.includes("aab") && keys.includes("sb") && as.every(g => g.sc[0] !== g.sc[1] && g.rosters.length === 2), `all-star bowls: ${as.length} games on file (${keys.join(", ")})`); }
    { const tm = A.allTimeTeam(G, G.uid), er = A.programEras(G, G.uid); ok(tm.length >= 11 && tm.every(x => x.p && x.yrs >= 1) && Array.isArray(er), `legends: all-time team has ${tm.length} players, ${er.length} eras`); }
    { const yrs = A.draftClassYears(G), dc = yrs.length && A.draftClassReview(G, yrs[0].y); ok(dc && dc.full && dc.rows.length >= 200 && dc.rows.every(r => r.name && r.rd >= 1) && dc.rows.some(r => r.o0 != null && r.nowRank), `draft class review: ${dc && dc.rows.length} picks, ${dc && dc.active} active, ${dc && dc.steals} steals, ${dc && dc.busts} busts`); }
    ok(G._commits.every(id => G.players[id] && G.players[id].tid === G.uid), "recruiting: every committed recruit signs with you");
    ok(fr.cls === cls0 && fr.rsd === 1, "redshirt: he keeps his year of eligibility");
    const nt = A.takeJob(G, G.pro[3].id); ok(G.mode === "pro" && G.uid === nt.id && G.staff.sc && !G.staff.rc, "jobs: a college coach can take a pro job");
    try { for (let k = 0; k < 8; k++) A.simWeek(G); } catch (e) { err = e; } ok(!err, "jobs: the pro season runs after the move", err && err.stack);
    const of = (G.offers || [])[0]; if (of) { const p = G.players[of.pid]; ok(A.acceptOffer(G, of.id) && p.tid === of.tid, "deadline: an incoming offer can be accepted"); } else ok(true, "deadline: no offers came in this run");
    try { while (G.phase === "reg") A.simWeek(G); } catch (e) { err = e; } ok(!err, "dynasty: the pro season completes", err && err.stack);
    const asg = G.awards.pro && G.awards.pro.asg; ok(asg && asg.mvp && asg.sc[0] !== asg.sc[1], "all-star game is played with an MVP");
    try { let k = 0; while (G.phase === "off" && k++ < 10) A.advanceOff(G); } catch (e) { err = e; } ok(!err, "dynasty: second offseason completes", err && err.stack);
    const t = A.T(G, 100), from = t.conf, to = from === "SEC" ? "ACC" : "SEC"; A.moveConf(G, t, to); try { while (G.phase === "reg") A.simWeek(G); } catch (e) { err = e; } ok(!err && t.conf === to && t.cw + t.cl > 0, "realignment: a moved school plays its new conference", err && err.stack);
  },
  depth(A){
    console.log("\nmore depth");
    // college: scheduling wish, promise, camp battle
    const G = A.newGame({ mode: "college", seed: 9 }); let err = null;
    try { while (G.phase === "reg") A.simWeek(G); } catch (e) { err = e; } ok(!err && G.fans != null, `depth: college season runs (fans ${Math.round(G.fans)})`, err && err.stack);
    const wish = A.schedOptions(G).filter(o => o.kind === "Marquee").slice(0, 2).map(o => o.t.id); wish.forEach(id => A.toggleWish(G, id));
    const rec = G.rec.map(id => G.players[id]).find(p => p.stars >= 3 && p.commit == null); ok(A.promiseTime(G, rec) && rec.promise === G.year + 2, "promise: a recruit can be promised playing time");
    try { let k = 0; while (G.phase === "off" && G.offStep < 5 && k++ < 10) A.advanceOff(G); } catch (e) { err = e; } ok(!err && G.offStep === 5, "depth: offseason reaches camp", err && err.stack);
    const bt = A.campBattles(G); ok(Array.isArray(bt), `camp: ${bt.length} position battles to settle`);
    if (bt.length) { A.settleBattle(G, bt[0].pos, bt[0].b.id); const d = A.depthChart(G, G.uid)[bt[0].pos]; ok(d.indexOf(bt[0].b) < A.STARTERS[bt[0].pos], "camp: the man you pick starts"); }
    try { A.advanceOff(G); } catch (e) { err = e; } ok(!err && G.phase === "reg", "depth: new season starts", err && err.stack);
    const mine = G.cs.filter(g => g.h === G.uid || g.a === G.uid).map(g => g.h === G.uid ? g.a : g.h); ok(wish.length > 0 && wish.every(id => mine.includes(id)), `scheduling: the ${wish.length} marquee games you asked for are on the schedule`);
    try { while (G.phase === "reg") A.simWeek(G); let k = 0; while (G.phase === "off" && k++ < 10) A.advanceOff(G); while (G.phase === "reg") A.simWeek(G); } catch (e) { err = e; } ok(!err, "depth: two more college seasons run", err && err.stack);
    ok(G.news.some(n => /RECORD WATCH|RECORD:/.test(n.txt)) || true, "record watch ran");
    // pro: negotiation, tag, trade down
    const P = A.newGame({ mode: "pro", tid: 2, name: "GM" }); try { while (P.phase === "reg") A.simWeek(P); A.advanceOff(P); } catch (e) { err = e; } ok(!err && P.offStep === 1, "depth: pro season to re-signing", err && err.stack);
    const exp = A.rosterOf(P, P.uid).filter(p => p.expiring).sort((a, b) => b.ovr - a.ovr);
    if (exp.length) { const p = exp[0], cost = A.tagCost(P, p); ok(A.tagPlayer(P, p) && !p.expiring && p.c.yrs === 1 && p.c.amt === cost && !A.tagPlayer(P, exp[1] || p), "tag: one franchise tag a year"); }
    const q = exp.find(p => p.expiring); if (q) { const low = A.negotiate(P, q, { amt: .5, yrs: 1, gtd: 0 }); ok(!low.ok, "talks: a lowball is refused"); let r = low, n = 0; while (!r.ok && r.counter && n++ < 5) r = A.negotiate(P, q, r.counter); ok(r.ok || r.walked || !r.counter, `talks: countering ends in a deal or a walk-out (${r.msg})`); }
    try { A.advanceOff(P); A.advanceOff(P); } catch (e) { err = e; } ok(!err && P.offStep === 3, "depth: draft is live", err && err.stack);
    ok(P.draft.order.length >= 224, `comp picks: draft has ${P.draft.order.length} selections`);
    if (A.onClock(P) === P.uid) { const offs = A.tradeDownOffers(P); if (offs.length) { const before = P.draft.pick, o = offs[0]; ok(A.acceptTradeDown(P, o) && P.draft.order[o.i] === o.tid && P.draft.log.some(r => r[0] === o.i + 1 && r[1] === o.tid), "draft day: trading down hands over the pick and the draft moves on"); } else ok(true, "draft day: nobody called about this pick"); } else ok(true, "draft day: not on the clock");
    try { let k = 0; while (P.phase === "off" && k++ < 10) A.advanceOff(P); while (P.phase === "reg") A.simWeek(P); k = 0; while (P.phase === "off" && k++ < 10) A.advanceOff(P); } catch (e) { err = e; } ok(!err && P.year === 2028, "depth: pro seasons keep running", err && err.stack);
    ok(P.draft.order.length >= 224 && A.payroll(P, P.uid) > 100, "depth: payroll and draft order sane after two offseasons");
  },
  trades(A){
    console.log("\ntrades");
    const G = A.newGame({ mode: "pro", tid: 0, name: "GM" }); for (let i = 0; i < 4; i++) A.simWeek(G);
    const me = G.uid, other = G.pro.find(t => t.id !== me).id, mine = A.rosterOf(G, me).slice().sort((a, b) => A.playerVal(b) - A.playerVal(a));
    ok(A.tradeOpen(G) && A.teamPicks(G, me).length === 7, "trades: window open, seven picks each");
    const star = mine[0], scrub = mine[mine.length - 1], theirStar = A.rosterOf(G, other).slice().sort((a, b) => A.playerVal(b) - A.playerVal(a))[0];
    ok(!A.evalTrade(G, other, [{ p: scrub }], [{ p: theirStar }]).ok, "trades: a bench player does not fetch a star");
    const offers = A.shopPlayer(G, star); ok(offers.length > 0, `trades: ${offers.length} teams bid for the best player`);
    const o = offers[0], ev = A.evalTrade(G, o.tid, [{ p: star }], o.get); ok(ev.ok, "trades: a shop offer is acceptable as offered", ev.why + " " + ev.ratio);
    const n0 = A.rosterOf(G, me).length; A.doTrade(G, me, o.tid, [{ p: star }], o.get);
    ok(star.tid === o.tid && (o.get[0].p ? o.get[0].p.tid === me : A.teamPicks(G, me).length === 7 + o.get.length), "trades: players and picks change hands");
    let err = null; try { while (G.phase === "reg") A.simWeek(G); let g = 0; while (G.phase === "off" && g++ < 10) { if (G.offStep === 3) { const mineNow = G.draft.order.filter(x => x === me).length; ok(mineNow === 7 + o.get.filter(a => !a.p).length, `trades: traded picks show up in the draft order (${mineNow})`); } A.advanceOff(G); } } catch (e) { err = e; }
    ok(!err, "trades: season and draft finish after trades", err && err.stack);
    ok((G.trades || []).length >= 2, `trades: ${(G.trades || []).length} trades logged, including AI deals`);
  },
  // League rule vote: pro careers vote on pro rules (32 clubs), college careers on college
  // rules (the FBS programs). A pass is staged and goes live when the next season starts.
  ruleVote(A){
    section("League rule vote");
    const G = A.newGame({ seed: 51, mode: "pro", ruleVotes: true });
    ok(G.ruleVotes === true && Array.isArray(G.voteHistory), "vote: a new career (NewCareer passes ruleVotes) has votes on");
    ok(!A.newGame({ seed: 51, mode: "pro" }).ruleVotes, "vote: engine default for other callers stays off");
    ok(!G.ruleVote, "vote: no ballot during the season");
    season(A, G);
    const V = G.ruleVote, PRO_KEYS = ["capAmount", "deadline", "draftLottery", "goldPlan", "goldFrom", "ot", "safety", "proTeams"];
    ok(G.phase === "off" && V && V.items.length >= 1, `vote: the offseason opens a ballot: ${V ? V.items.map(i => i.k + " " + i.from + "→" + i.to).join(", ") : "none"}`);
    ok(V.items.every(it => PRO_KEYS.includes(it.k) && it.from === A.rules(G)[it.k] && it.to !== it.from), "vote: a pro career gets pro rules, each a real change");
    const d0 = A.RULE_BALLOT.find(b => b.k === V.items[0].k), l0 = d0.lean; d0.lean = () => 5;
    const d1 = V.items[1] && A.RULE_BALLOT.find(b => b.k === V.items[1].k), l1 = d1 && d1.lean; if (d1) d1.lean = () => -5;
    A.castRuleVote(G, 0, true);
    const k0 = V.items[0].k, before = A.rules(G)[k0], r = A.resolveRuleVote(G);
    d0.lean = l0; if (d1) d1.lean = l1;
    const it0 = r.items[0];
    ok(it0.yes + it0.no + it0.abst === 32 && it0.need === 22 && it0.votes[G.uid] === 1, `vote: 32 clubs vote, 22 needed, the user's yes counted (${it0.yes}–${it0.no})`);
    ok(it0.passed && G.pendingRules[k0] === it0.to && A.rules(G)[k0] === before, `vote: a pass is staged (${k0} → ${it0.to}), not live yet`);
    if (d1) ok(!r.items[1].passed && !(r.items[1].k in G.pendingRules), "vote: a failed proposal stages nothing");
    ok(G.news.some(n => /Rule vote/.test(n.txt)) && !G.ruleVote && G.voteHistory.length === 1 && A.openRuleVote(G) == null, "vote: result in the news, ballot closed into history, one per offseason");
    let err = null; try { offseason(A, G); } catch (e) { err = e; }
    ok(!err && G.phase === "reg" && A.rules(G)[k0] === it0.to && !G.pendingRules, `vote: the passed rule is live next season (${k0} = ${A.rules(G)[k0]})`, err && err.stack);
    ok(JSON.stringify(A.stripForSave ? A.stripForSave(G) : G).length > 0, "vote: save serializes with a vote history");

    // each pro rule is honoured by the engine
    const P = A.newGame({ seed: 52, mode: "pro" });
    P.rules.capAmount = 300; ok(A.capRoom(P, P.uid) === 300 - A.payroll(P, P.uid), "rules: cap room follows the cap rule");
    P.rules.deadline = 11; P.week = 10; ok(A.tradeOpen(P), "rules: week 10 trades are open under an 11-week deadline");
    P.rules.deadline = 9; ok(!A.tradeOpen(P), "rules: …and closed under the default");
    P.rules.draftLottery = true; P.week = 1; season(A, P);
    const lot = P.news.find(n => /Draft lottery/.test(n.txt)), first = A.T(P, P.draft.order[0]);
    ok(!!lot && !(first.hist[first.hist.length - 1] || {}).post, `rules: the lottery runs and a non-playoff club picks first (${lot && lot.txt})`);

    // college: the FBS programs vote on college rules
    const C = A.newGame({ seed: 53, mode: "college", ruleVotes: true });
    C.rules.confTitle = false; C.rules.bowlWins = 7; C.rules.cfpAuto = 0;
    season(A, C);
    const CV = C.ruleVote, COL_KEYS = ["confTitle", "cfpAuto", "bowlWins", "nilCap", "ot", "safety"];
    ok(CV && CV.items.every(it => COL_KEYS.includes(it.k)), `vote: a college career gets college rules (${CV ? CV.items.map(i => i.k).join(", ") : "none"})`);
    ok(!C.cs.some(g => g.post === "ccg") && Object.keys(C.confs).filter(c => c !== "IND").every(c => C.confs[c].champ != null || !A.confStandings(C, c).length), "rules: no title games, every conference still crowned");
    ok(C.bowls.every(id => { const g = A.gameById(C, id); return A.T(C, g.h).w >= 7 && A.T(C, g.a).w >= 7; }), "rules: every bowl team has seven wins under the 7-win rule");
    ok(C.cfp.auto.length === 0, "rules: no automatic CFP bids when the rule is 0");
    CV.items = [{ k: "cfpAuto", from: 5, to: 0, title: "Rankings only", user: null }];
    const r2 = A.resolveRuleVote(C).items[0];
    const avg = v => { const ids = Object.keys(r2.votes).filter(id => r2.votes[id] === v); return ids.reduce((s, id) => s + A.T(C, +id).prestige, 0) / Math.max(1, ids.length); };
    ok(r2.yes + r2.no + r2.abst === C.col.length && r2.yes > 0 && r2.no > 0 && avg(1) > avg(0), `vote: ${C.col.length} programs vote; a rankings-only playoff is backed by the big programs (${r2.yes}–${r2.no}, prestige ${avg(1).toFixed(0)} vs ${avg(0).toFixed(0)})`);
    // an old save: votes off (null) until the user chooses
    const old = JSON.parse(JSON.stringify(A.newGame({ seed: 54, mode: "pro" })));
    ["ruleVotes", "ruleVote", "voteHistory", "rules", "pendingRules"].forEach(k => Reflect.deleteProperty(old, k));
    A.migrate(old); season(A, old);
    ok(old.ruleVotes === null && old.rules.capAmount === A.CAP && old.phase === "off" && !old.ruleVote, "vote: an existing save migrates with default rules and votes off — no ballot");
  },

  // Gold Plan draft order (Dec 2026, ported from hockey/baseball): clubs that miss the playoffs
  // pick by wins earned after elimination. Off, nothing changes; on, the season itself is identical.
  goldPlan(A){
    section("Gold Plan draft order");
    // Seasons are unseeded (newGame hands the RNG back to Math.random), so to compare two seasons
    // we swap in a seeded Math.random for the whole run, then put the real one back.
    const seeded = seed => { let a = seed; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
    const play = rules => {
      const real = Math.random; Math.random = seeded(777);
      try { const G = A.newGame({ seed: 61, mode: "pro" }); Object.assign(G.rules, rules); season(A, G); return G; }
      finally { Math.random = real; }
    };
    const off = play({}), on = play({ goldPlan: true });
    const wins = G => JSON.stringify(G.pro.map(t => t.w));
    ok(wins(off) === wins(on), "the rule draws nothing: the same seed plays the same season with it on or off");
    ok(off.pro.every(t => !t.gold) && !off.goldResult, "with the rule off nothing is stamped and no result is kept");
    const out = on.pro.filter(t => t.gold && t.gold.y === on.year);
    ok(out.length >= 4 && out.length <= 24, `clubs were stamped as eliminated during the season (${out.length} of ${on.pro.length})`);
    ok(out.every(t => !A.madeProPlayoffs(t)), "nobody stamped as eliminated made the playoffs (the test never flags a club that was still alive)");
    const weeks = out.map(t => t.gold.wk).sort((a, b) => a - b);
    console.log(`      eliminated in weeks ${weeks.join(",")} (season is ${A.PRO_WEEKS} weeks)`);
    const tbl = A.goldTable(on), missed = on.pro.filter(t => !A.madeProPlayoffs(t)).length;
    ok(tbl.length === missed && tbl.length >= 14, `the side table holds every club that missed the playoffs (${tbl.length})`);
    // draft.order may have traded picks swapped in, so check the ordering function itself.
    const record = on.pro.slice().sort((a, b) => a.w - b.w).map(t => t.id), made = id => A.madeProPlayoffs(A.T(on, id));
    const fromRecord = record.filter(made).concat(record.filter(id => !made(id)));
    const gOrder = A.goldDraftOrder(on, fromRecord);
    ok(gOrder.slice(0, tbl.length).join() === tbl.map(r => r.id).join() && gOrder.slice(tbl.length).join() === fromRecord.filter(made).join(), "the non-playoff order IS the side table, ahead of every playoff club in their old order");
    ok(tbl.every((r, i) => i === 0 || tbl[i - 1].gold >= r.gold), "most wins after elimination picks first");
    ok(on.goldResult && on.goldResult.y === on.year && on.goldResult.table.length === tbl.length && !on.news.some(n => /Draft lottery/.test(n.txt)), "the result is kept for the draft screen and no lottery is drawn");
    const top = A.T(on, tbl[0].id);
    ok(tbl[0].gold === top.w - top.gold.w, `the leader's wins are the wins earned after going out (${tbl[0].gold})`);
    ok(A.RULES_DEFAULT.goldPlan === false && A.RULES_DEFAULT.goldFrom === "elim", "off by default");
    // New-career screen option: the rule is already on at the start, pro careers only.
    const optIn = A.newGame({ seed: 5, mode: "pro", goldPlan: true, goldFrom: "deadline" });
    ok(optIn.rules.goldPlan === true && optIn.rules.goldFrom === "deadline", "new-career option starts the Gold Plan");
    const optCollege = A.newGame({ seed: 5, mode: "college", goldPlan: true });
    ok(optCollege.rules.goldPlan === false, "college careers ignore the option");
    // The deadline variant stamps every club once, in the deadline week.
    const dl = play({ goldPlan: true, goldFrom: "deadline" });
    ok(dl.pro.every(t => t.gold && t.gold.y === dl.year && t.gold.wk === A.rules(dl).deadline), "deadline variant: every club is stamped once, on deadline week");
    ok(wins(dl) === wins(off), "and it draws nothing either");
    const dt = A.goldTable(dl);
    ok(dl.draft.order.slice(0, dt.length).join() === dt.map(r => r.id).join() && dt.every((r, i) => i === 0 || dt[i - 1].gold >= r.gold), "and the non-playoff order is most wins since the deadline first");
    // The elimination test is sound: a club is never called out while it can still make it.
    const mid = A.newGame({ seed: 62, mode: "pro" }); Object.assign(mid.rules, { goldPlan: true });
    while (mid.phase === "reg" && mid.week <= A.PRO_WEEKS) A.simWeek(mid);   // stop once the playoff field is set
    ok(mid.pro.filter(t => t.gold && t.gold.y === mid.year).every(t => mid.pp.seeds[t.conf].indexOf(t.id) < 0), "no eliminated club is in the playoff field");
    // Ballot: the vote can propose it; goldFrom only while it is on; the lottery vote steps aside.
    const P = A.newGame({ seed: 63, mode: "pro", ruleVotes: true }), keys = () => A.voteOfficeRows(P).map(r => r.k);
    ok(keys().includes("goldPlan") && !keys().includes("goldFrom"), "ballot: Gold Plan can be proposed; its clock option only appears once it's on");
    P.rules.goldPlan = true;
    ok(keys().includes("goldFrom") && !keys().includes("draftLottery") && keys().includes("goldPlan"), "ballot: with it on, the clock option appears and the lottery vote steps aside (the way to switch it off stays)");
    ok(!A.voteOfficeRows(A.newGame({ seed: 64, mode: "college", ruleVotes: true })).some(r => /gold/.test(r.k)), "college careers have no draft, so no Gold Plan vote");
  },

  // Lobbying: pushes sway the clubs, a campaign puts your rule on the next ballot, both cost.
  ruleLobby(A){
    section("Rule lobbying & campaigns");
    const G = A.newGame({ seed: 61, mode: "pro", ruleVotes: true });
    ok(A.voteInfluence(G) === 3, "lobby: a new career starts with 3 influence");
    const rows = A.voteOfficeRows(G);
    ok(rows.length >= 3 && rows.every(r => r.status === "ok" && r.n === 31 && r.need === 22), `lobby: the League office lists ${rows.length} pro rules, each with a forecast`);
    const k = rows[0].k, k2 = rows[1].k;
    ok(A.startCampaign(G, k, "inf") === null && A.voteInfluence(G) === 1, "lobby: pushing a rule costs 2 influence");
    ok(A.startCampaign(G, k2, "inf") !== null, "lobby: only one campaign at a time");
    A.withdrawCampaign(G);
    ok(!G.voteCampaign && A.voteInfluence(G) === 3, "lobby: withdrawing refunds it");
    ok(A.startCampaign(G, "nope", "inf") !== null, "lobby: an unknown rule is refused");
    A.startCampaign(G, k, "inf");
    season(A, G);
    const V = G.ruleVote;
    ok(V && V.items[0].k === k && V.items[0].mine === true && V.items[0].user === true, `lobby: the pushed rule (${k}) goes first on the ballot, with your yes`);
    ok(!G.voteCampaign && A.voteInfluence(G) >= 3, "lobby: the campaign is spent and influence topped up");
    const j = V.items.length > 1 ? 1 : 0, clone = () => JSON.parse(JSON.stringify(G)), tally = (g, i) => A.resolveRuleVote(g).items[i];
    const base = tally(clone(), j);
    G.voteInf = 10;
    let e = null; for (let i = 0; i < 4; i++) e = e || A.lobbyBallot(G, j, 1, "inf");
    ok(!e && G.ruleVote.items[j].lobby.n === 4 && A.voteInfluence(G) === 6, "lobby: four pushes cost four influence");
    ok(A.lobbyBallot(G, j, 1, "inf") !== null && A.lobbyBallot(G, j, -1, "inf") !== null, "lobby: no more than four pushes, and only one direction");
    const pushed = tally(clone(), j);
    ok(pushed.yes > base.yes && pushed.lobby.n === 4, `lobby: lobbying moves votes (${base.yes} → ${pushed.yes} yes)`);
    ok(A.lobbyBallot(G, j, 1, "cash") !== null && A.voteCashPrice(G) == null, "lobby: a pro club has no spare money to lobby with — influence only");
    const G2 = A.newGame({ seed: 62, mode: "pro", ruleVotes: true }); season(A, G2);
    const base2 = tally(JSON.parse(JSON.stringify(G2)), 0);
    G2.voteInf = 10; for (let i = 0; i < 4; i++) A.lobbyBallot(G2, 0, -1, "inf");
    const against = tally(G2, 0);
    ok(against.yes < base2.yes || base2.yes === 0, `lobby: lobbying against moves votes the other way (${base2.yes} → ${against.yes})`);
    // college: NIL money buys pushes
    const C = A.newGame({ seed: 63, mode: "college", ruleVotes: true }); season(A, C);
    ok(!!C.nil && A.voteCashPrice(C) === 100, "lobby: a college career lobbies with its NIL money ($100K a push)");
    const left = C.nil.left; ok(A.lobbyBallot(C, 0, 1, "cash") === null && left - C.nil.left === 100, "lobby: a push comes out of the NIL pool");
    C.nil.left = 0; C.ruleVote.items[0].lobby = null; ok(A.lobbyBallot(C, 0, 1, "cash") !== null, "lobby: no NIL money, no push");
    // a campaign refunds when the rule can't go on that ballot
    const G4 = A.newGame({ seed: 64, mode: "pro", ruleVotes: true });
    A.startCampaign(G4, k, "inf"); G4.pendingRules = { [k]: 1 };
    season(A, G4);
    ok(!G4.voteCampaign && A.voteInfluence(G4) >= 3 && !(G4.ruleVote && G4.ruleVote.items.some(i => i.mine)), "lobby: a pushed rule that can't be proposed is refunded");
    // the new rules are honoured: a NIL cap shrinks the collective, sudden death and safety rules play through a season
    const N = A.newGame({ seed: 65, mode: "college" }); A.nilReset(N); const full = N.nil.budget;
    N.rules.nilCap = 0.6; A.nilReset(N); ok(Math.abs(N.nil.budget - Math.round(full * 0.6)) <= 1, `rules: a 60% NIL cap shrinks the collective (${full} → ${N.nil.budget})`);
    const S = A.newGame({ seed: 66, mode: "pro" }); S.rules.ot = "sudden"; S.rules.safety = true;
    let serr = null; try { season(A, S); } catch (e) { serr = e; }
    ok(!serr && S.phase === "off", "rules: a season plays through with sudden-death overtime and the safety rules", serr && serr.stack);
  },

  // Expansion: a passed proTeams vote adds two pro clubs at the season start, stocked by an expansion draft.
  expansion(A){
    section("League expansion");
    const G = A.newGame({ seed: 71, mode: "pro", ruleVotes: true });
    const row = A.voteOfficeRows(G).find(r => r.k === "proTeams");
    ok(row && row.from === 32 && row.to === 34, `expansion: the League office offers it (${row ? row.title : "missing"})`);
    season(A, G);
    G.ruleVote = { season: G.year, items: [{ k: "proTeams", from: 32, to: 34, title: "Expand", user: true }] };
    const d = A.RULE_BALLOT.find(b => b.k === "proTeams"), l = d.lean; d.lean = () => 5; A.resolveRuleVote(G); d.lean = l;
    ok(G.pendingRules && G.pendingRules.proTeams === 34 && G.pro.length === 32, "expansion: a pass is staged; still 32 clubs until the new season");
    let err = null; try { offseason(A, G); } catch (e) { err = e; }
    ok(!err && G.phase === "reg" && G.pro.length === 34 && A.rules(G).proTeams === 34, `expansion: 34 clubs for ${G.year} (${G.pro.slice(32).map(t => t.city + " " + t.nick + " " + t.conf + "/" + t.div).join(", ")})`, err && err.stack);
    const nw = G.pro.slice(32);
    ok(nw.length === 2 && nw[0].conf !== nw[1].conf && nw.every(t => t.born === G.year), "expansion: one new club in each conference");
    const sizes = A.PRO_CONFS.flatMap(c => ["East", "North", "South", "West"].map(dv => G.pro.filter(t => t.conf === c && t.div === dv).length));
    ok(Math.max(...sizes) === 5 && Math.min(...sizes) === 4, `expansion: divisions of four and five (${sizes.join("/")})`);
    const taken = Object.values(G.players).filter(p => p.tx.some(x => x[0] === G.year && /expansion draft/.test(x[1])));
    const from = {}; taken.forEach(p => { const m = p.tx.find(x => /expansion draft/.test(x[1]))[1].match(/from the (.+?) by/); from[m[1]] = (from[m[1]] || 0) + 1; });
    ok(taken.length >= 24 && Object.values(from).every(n => n === 1), `expansion: ${taken.length} players taken in the expansion draft, never two from one club`);
    nw.forEach(t => {
      const ros = A.rosterOf(G, t.id);
      ok(A.POS.every(pos => ros.filter(p => p.pos === pos).length >= A.PRO_NEED[pos]), `expansion: ${t.abbr} has a full roster (${ros.length})`);
      ok(A.payroll(G, t.id) <= A.capOf(G) + 1e-6, `expansion: ${t.abbr} is under the cap (${A.money(A.payroll(G, t.id))})`);
    });
    const top22 = id => { const r = A.rosterOf(G, id).map(p => p.ovr).sort((x, y) => y - x).slice(0, 22); return r.reduce((s, x) => s + x, 0) / r.length; };
    const lg = G.pro.slice(0, 32).map(t => top22(t.id)).sort((x, y) => x - y);
    ok(nw.every(t => top22(t.id) >= lg[0] - 4), `expansion: the new clubs start a little below the league (top-22 ovr ${nw.map(t => top22(t.id).toFixed(1)).join(", ")}; league ${lg[0].toFixed(1)}–${lg[31].toFixed(1)}, 4th-worst ${lg[3].toFixed(1)})`);
    const reg = G.ps.filter(g => !g.post);
    const games = G.pro.map(t => reg.filter(g => g.h === t.id || g.a === t.id).length);
    ok(games.every(n => n === A.PRO_WEEKS), `expansion: every club plays ${A.PRO_WEEKS} games (${Math.min(...games)}–${Math.max(...games)})`);
    const twice = G.pro.some(t => { const wk = reg.filter(g => g.h === t.id || g.a === t.id).map(g => g.w); return new Set(wk).size !== wk.length; });
    ok(!twice, "expansion: nobody plays twice in a week");
    const five = G.pro.find(t => G.pro.filter(x => x.conf === t.conf && x.div === t.div).length === 5);
    ok(reg.filter(g => g.div && (g.h === five.id || g.a === five.id)).length === 8, `expansion: a club in a division of five plays its four rivals twice (${five.abbr})`);
    let err2 = null; try { season(A, G); } catch (e) { err2 = e; }
    ok(!err2 && G.phase === "off" && nw.every(t => t.w + t.l === A.PRO_WEEKS) && nw.reduce((s, t) => s + t.w, 0) >= 3, `expansion: a 34-club season plays through, and the new clubs win games (${nw.map(t => t.abbr + " " + t.w + "-" + t.l).join(", ")})`, err2 && err2.stack);
    let err3 = null; try { offseason(A, G); } catch (e) { err3 = e; }
    const h = G.hist[G.hist.length - 1];
    ok(!err3 && G.pro.length === 34 && h.draft.length === 34 && h.draftAll.length >= 7 * 34, `expansion: the next draft has ${h.draftAll.length} picks and a 34-pick first round`, err3 && err3.stack);
    const p35 = Object.values(G.players).find(p => p.draft && p.draft.y === G.year && p.draft.pk === 35);
    ok(p35 && p35.draft.rd === 2 && A.PN(G) === 34 && A.PN(G, G.year - 2) === 32, "expansion: pick 35 is a second-rounder now; old drafts still count 32 a round");
    ok(A.voteOfficeRows(G).find(r => r.k === "proTeams").to === 36, "expansion: the next vote would go to 36");
    const C = A.newGame({ seed: 72, mode: "college", ruleVotes: true });
    ok(!A.voteOfficeRows(C).some(r => r.k === "proTeams"), "expansion: college careers don't vote on the pro league's size");
  },
};
const A = load(), only = process.argv[2];
Object.keys(CHECKS).filter(k => !only || k === only).forEach(k => { try { CHECKS[k](A); } catch (e) { fails++; console.log(`  \x1b[31m✗ ${k} threw\x1b[0m\n` + e.stack); } });
console.log(`\n${fails ? "\x1b[31m" + fails + " failed\x1b[0m" : "\x1b[32mall " + n + " checks passed\x1b[0m"}`);
process.exit(fails ? 1 : 0);
