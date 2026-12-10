/* ----------------------------- league rules ----------------------------- */
// Football's small rule book, modelled on the other Fance GM games' RULES_DEFAULT.
// The defaults ARE the behaviour the game always had, so a save without `G.rules`
// plays exactly as before. Every football rule waits for the next season: setRule
// stages into G.pendingRules and applyPendingRules (top of startSeason) promotes it.
//   capAmount     pro salary cap, $M (was the CAP constant)
//   deadline      last pro week a trade can be made (was TRADE_DEADLINE)
//   draftLottery  pro draft: weighted lottery among the non-playoff clubs for the top 4 picks of round 1
//   goldPlan      pro draft: non-playoff clubs pick by wins earned after elimination (05k-goldplan.js); overrides the lottery
//   goldFrom      Gold Plan clock: "elim" (from the night a club is out) or "deadline" (from the trade deadline)
//   confTitle     college: conference championship games (off = best conference record is champion)
//   cfpAuto       college: playoff spots guaranteed to the best-ranked conference champions
//   bowlWins      college: wins needed to be bowl-eligible
const RULES_DEFAULT = { capAmount: CAP, deadline: TRADE_DEADLINE, draftLottery: false, confTitle: true, cfpAuto: 5, bowlWins: 6, nilCap: 1, ot: "classic", safety: false, proTeams: 32, goldPlan: false, goldFrom: "elim" };
const RULE_LABEL = { capAmount: "salary cap", deadline: "trade deadline", draftLottery: "draft lottery", confTitle: "conference title games", cfpAuto: "CFP automatic bids", bowlWins: "bowl eligibility", nilCap: "NIL cap", ot: "overtime", safety: "player safety", proTeams: "league size", goldPlan: "draft order", goldFrom: "gold plan counts from" };
function rules(G){ return Object.assign({}, RULES_DEFAULT, (G && G.rules) || {}); }
function ruleValue(G, k){ return G && G.pendingRules && k in G.pendingRules ? G.pendingRules[k] : rules(G)[k]; }
function setRule(G, k, v){ G.pendingRules = Object.assign({}, G.pendingRules || {}, { [k]: v }); }
function applyPendingRules(G){
  if (!G.pendingRules) return;
  const now = rules(G), changed = Object.keys(G.pendingRules).filter(k => now[k] !== G.pendingRules[k]);
  G.rules = Object.assign(now, G.pendingRules); G.pendingRules = null;
  if (changed.length) news(G, `📋 Rule changes take effect this season: ${changed.map(k => RULE_LABEL[k] || k).join(", ")}.`, "off");
}
const capOf = G => rules(G).capAmount;
const deadlineWk = G => rules(G).deadline;
// Round 1 under the lottery: the non-playoff clubs (the front of `order`, worst first)
// draw for the top four picks, weighted to the worst records. Uses the game RNG.
function draftLottery(G, order){
  const out = order.filter(id => !((T(G, id).hist[T(G, id).hist.length - 1] || {}).post));
  const pool = out.map((id, i) => [id, out.length - i]), won = [];
  for (let k = 0; k < 4 && pool.length; k++) { const id = wpick(pool); won.push(id); pool.splice(pool.findIndex(x => x[0] === id), 1); }
  const jump = won.map((id, i) => [id, i + 1, out.indexOf(id) + 1]).filter(x => x[2] > x[1]);
  news(G, `🎱 Draft lottery: the ${T(G, won[0]).nick} win the No. 1 pick${jump.length ? `; ${jump.map(x => `${T(G, x[0]).abbr} jump from ${x[2]} to ${x[1]}`).join(", ")}` : ""}.`, "draft");
  return won.concat(order.filter(id => !won.includes(id)));
}
// Conference champions without title games: the best conference record.
function crownByStandings(G){
  CONF_ORDER.forEach(cid => { if (cid === "IND") return; const s = confStandings(G, cid); if (!s.length) return;
    const c = G.confs[cid], t = s[0]; c.champ = t.id; t.confTitles++; t.postBonus = (t.postBonus || 0) + 3; });
  news(G, "No title games this year: every conference crowns the team with the best league record.", "post");
}

/* --------------------------- league rule votes --------------------------- */
// The same vote as soccer/baseball/hockey (see their `openRuleVote`). Pro careers put
// pro rules to the 32 clubs; college careers put college rules to the FBS programs.
const VOTE_PASS = 2 / 3;
const VOTE_KEEP_DETAIL = 12;
function voteRand(seed){
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function voteHash(){ let h = 2166136261; for (let i = 0; i < arguments.length; i++) { h ^= (arguments[i] | 0); h = Math.imul(h, 16777619); h ^= h >>> 13; } return h >>> 0; }
function voteClubs(G){
  const pro = G.mode === "pro";
  return (pro ? G.pro : G.col).map(t => ({ id: t.id, abbr: t.abbr, name: t.name || t.nick, conf: t.conf, win: winPct(t), money: pro ? payroll(G, t.id) : t.prestige }));
}
function voteAbbr(G, id){ const t = T(G, id); return t ? t.abbr : "?"; }
function voteUserId(G){ return G.uid; }
function voteSeason(G){ return G.year; }
function voteNextLabel(G){ return `the ${G.year + 1} season`; }
function voteBody(G){ return G.mode === "pro" ? `the ${G.pro.length} pro clubs` : `the ${G.col.length} FBS programs`; }
function voteStage(G, k, v){ setRule(G, k, v); }
function voteNews(G, msg){ news(G, msg, "off"); }
function voteSaltOf(G){ if (G.voteSalt == null) G.voteSalt = Math.floor(_rng() * 2147483647); return G.voteSalt; }
function voteCtx(G){
  const clubs = voteClubs(G), n = clubs.length, salt = voteSaltOf(G);
  const pct = key => { const out = {}; clubs.slice().sort((a, b) => a[key] - b[key]).forEach((c, i) => { out[c.id] = n > 1 ? i / (n - 1) : .5; }); return out; };
  const sr = pct("win"), rr = pct("money");
  return clubs.map(c => Object.assign({}, c, { str: sr[c.id], rich: rr[c.id], trad: (voteHash(salt, c.id, 77) % 2001) / 1000 - 1 }));
}
// Gold Plan: bad clubs lose their best lottery odds (against), mid-table clubs are paid for winning late (for).
const GOLD_LEAN = c => c.str < .35 ? -1 + c.str * 1.5 : c.str <= .75 ? .45 : .1;
const LOTTERY_LEAN = c => c.str < .3 ? -.9 + c.str * 2 : .35 - Math.max(0, c.str - .75) * .8;
// ---- lobbying, campaigns and the League office (same in all four games) ----
// Two currencies. INFLUENCE: +2 every offseason (+1 more after a good season), banked up to
// VOTE_INF_MAX. MONEY: each game says what a push costs (voteCashPrice / voteCashHave / voteCashPay;
// null = that game has no spare money to spend). Two things you can do with them:
//   LOBBY     on an open ballot item — each push nudges every AI club's `lean` toward yes (or no)
//             by VOTE_PUSH, up to VOTE_PUSH_MAX pushes, one direction per item.
//   CAMPAIGN  pick any rule from the League office; it goes on the next offseason's ballot (first).
// Neither touches the main RNG, and neither exists unless the user uses it, so a career that never
// lobbies votes exactly as before.
const VOTE_INF_MAX = 10, VOTE_PUSH = 0.10, VOTE_PUSH_MAX = 4, VOTE_CAMPAIGN_COST = 2;
function voteInfluence(G){ return G.voteInf==null ? 3 : G.voteInf; }
function voteGainInfluence(G){
  const me = voteCtx(G).find(c => c.id===voteUserId(G));
  G.voteInf = Math.min(VOTE_INF_MAX, voteInfluence(G) + 2 + (me && me.str > 0.7 ? 1 : 0));
}
function voteCanPay(G, how, n){
  if(how==="inf") return voteInfluence(G) >= n;
  const p = voteCashPrice(G); return p!=null && voteCashHave(G) >= p*n - 1e-9;
}
// Returns the amount of money actually taken (0 for influence), or -1 if it can't be paid.
function votePay(G, how, n){
  if(!voteCanPay(G, how, n)) return -1;
  if(how==="inf"){ G.voteInf = voteInfluence(G) - n; return 0; }
  const amt = voteCashPrice(G)*n; voteCashPay(G, amt); return amt;
}
function voteRefund(G, spec){
  if(!spec) return;
  if(spec.inf) G.voteInf = Math.min(VOTE_INF_MAX, voteInfluence(G) + spec.inf);
  if(spec.cash) voteCashPay(G, -spec.cash);
}
// Push the clubs toward yes (dir 1) or no (dir -1) on one open ballot item. Returns an error string or null.
function lobbyBallot(G, j, dir, how){
  const it = G.ruleVote && G.ruleVote.items[j]; if(!it) return "There is no open ballot.";
  const L = it.lobby || { dir, n:0, inf:0, cash:0 };
  if(L.n && L.dir!==dir) return "You're already lobbying the other way on this one.";
  if(L.n >= VOTE_PUSH_MAX) return "The clubs have heard all they're going to.";
  const paid = votePay(G, how, 1);
  if(paid < 0) return how==="inf" ? "Not enough influence." : "Not enough money.";
  L.dir = dir; L.n++; if(how==="inf") L.inf++; else L.cash += paid;
  it.lobby = L; return null;
}
function voteLobbyBias(it){ return it.lobby ? it.lobby.dir*VOTE_PUSH*it.lobby.n : 0; }
// Which ballot the next campaign would land on, and whether this rule is allowed on it.
function voteNextBallotSeason(G){
  const season = voteSeason(G);
  return (G.ruleVote || (G.voteHistory||[]).some(h => h.season===season)) ? season+1 : season;
}
// Each rule in the book with where it stands: ok | recent (voted on last offseason) | staged | na.
function voteOfficeRows(G){
  const next = voteNextBallotSeason(G), recent = new Set(), staged = G.pendingRules || {};
  (G.voteHistory||[]).forEach(h => { if(h.season >= next-1) h.items.forEach(i => recent.add(i.k)); });
  const ctx = voteCtx(G), N = ctx.length, need = Math.ceil(N*VOTE_PASS - 1e-9);
  return RULE_BALLOT.map(b => {
    if(b.ok && !b.ok(G)) return null;
    const from = ruleValue(G, b.k), p = b.propose(from, G);
    if(!p || p.to===from) return null;
    const status = staged[b.k]!=null ? "staged" : recent.has(b.k) ? "recent" : "ok";
    const lean = ctx.filter(c => c.id!==voteUserId(G) && (b.lean(c, p.to, from) - 0.08) > 0).length;
    return { k:b.k, from, to:p.to, title:p.title, blurb:p.blurb, why:b.why, status, lean, n:N-1, need };
  }).filter(Boolean);
}
function startCampaign(G, k, how){
  if(G.voteCampaign) return "You're already pushing a rule — withdraw it first.";
  const row = voteOfficeRows(G).find(r => r.k===k);
  if(!row) return "That rule isn't available right now.";
  if(row.status!=="ok") return row.status==="staged" ? "A rule change for that is already staged." : "That was on the ballot last offseason — give the clubs a year.";
  const paid = votePay(G, how, VOTE_CAMPAIGN_COST);
  if(paid < 0) return how==="inf" ? "Not enough influence." : "Not enough money.";
  G.voteCampaign = { k, season: voteSeason(G), inf: how==="inf" ? VOTE_CAMPAIGN_COST : 0, cash: paid };
  return null;
}
function withdrawCampaign(G){ if(G.voteCampaign){ voteRefund(G, G.voteCampaign); G.voteCampaign = null; } }
// At the top of openRuleVote: a rule the user pushed goes on the ballot first.
function voteTakeCampaign(G, cands, items){
  const c = G.voteCampaign; if(!c) return;
  G.voteCampaign = null;
  const i = cands.findIndex(x => x.k===c.k);
  if(i < 0){ voteRefund(G, c); return; }                 // can't go on this ballot — you get it back
  const it = cands.splice(i, 1)[0]; it.mine = true; items.push(it);
}
// Pro clubs have no spare money to spend (only the cap), so there it is influence only; a college
// career spends its NIL collective, $100K a push.
function voteCashPrice(G){ return G.nil ? 100 : null; }
function voteCashHave(G){ return G.nil ? G.nil.left : 0; }
function voteCashPay(G, amt){ if (G.nil) G.nil.left = Math.max(0, G.nil.left - amt); }
function voteCashText(a){ return `$${a}K`; }
const RULE_BALLOT = [
  { k: "proTeams", w: .7, ok: G => G.mode === "pro" && G.pro.length === rules(G).proTeams && G.pro.length < PRO_EXP_MAX && proExpansionOpen(G).length >= 2,
    why: "Struggling clubs like the idea of two new clubs to beat; contenders don't want to lose a player or see the talent spread thinner.",
    label: v => `${v} clubs`,
    propose: (from, G) => { const nx = proExpansionOpen(G).slice(0, 2).map(r => r[0]);
      return { to: from + 2, title: `Expand the league to ${from + 2} clubs`, blurb: `${nx.join(" and ")} get clubs next season, one in each conference, stocked by an expansion draft: every club keeps its best ${PRO_EXP_KEEP} players and can lose one of the rest.` }; },
    lean: (c, to, from) => { const s = (.5 - c.rich) * .5 + (.5 - c.str) * .7 - c.trad * .25 + .05; return to > from ? s : -s; } },
  { k: "capAmount", w: 1, ok: G => G.mode === "pro", why: "Clubs near the cap want room to keep their stars; clubs with space want everyone else squeezed.",
    label: v => money(v),
    propose: (from, G) => { const up = from < CAP || (from === CAP && G.year % 2 === 0), to = up ? (from < CAP ? CAP : CAP + 20) : (from > CAP ? CAP : CAP - 20);
      return { to, title: up ? `Raise the salary cap to ${money(to)}` : `Cut the salary cap to ${money(to)}`, blurb: up ? "Every club gets more room under the cap from next season." : "Less room for everyone; the clubs at the ceiling will have to shed money." }; },
    lean: (c, to, from) => { const s = (c.rich - .5) * 1.4 + (c.str - .5) * .2; return to > from ? s : -s; } },
  { k: "deadline", w: .8, ok: G => G.mode === "pro", why: "Contenders want more weeks to buy; the rest want rosters settled early.",
    label: v => `Week ${v}`,
    propose: from => from === TRADE_DEADLINE ? { to: TRADE_DEADLINE + 2, title: `Move the trade deadline to week ${TRADE_DEADLINE + 2}`, blurb: "Two more weeks for clubs to buy and sell during the season." }
                                             : { to: TRADE_DEADLINE, title: `Trade deadline back to week ${TRADE_DEADLINE}`, blurb: "Rosters settle earlier in the season." },
    lean: (c, to, from) => { const s = (c.str - .5) * .9 - c.trad * .2; return to > from ? s : -s; } },
  { k: "draftLottery", w: 1, ok: G => G.mode === "pro" && !ruleValue(G, "goldPlan"), why: "The worst clubs want the #1 pick guaranteed; the middle of the pack wants a shot at it.",
    label: v => v ? "Lottery" : "Reverse standings",
    propose: from => from ? { to: false, title: "Back to a strict reverse-order draft", blurb: "Worst record picks first, no lottery." }
                          : { to: true, title: "Draft lottery for the top four picks", blurb: "The non-playoff clubs draw for the top four picks of round one, weighted to the worst records." },
    lean: (c, to) => to ? LOTTERY_LEAN(c) : -LOTTERY_LEAN(c) },
  { k: "goldPlan", w: 1.2, ok: G => G.mode === "pro",
    why: "Rebuilding clubs lose their best lottery odds; mid-table clubs like being paid for winning late.",
    label: v => v ? "Gold Plan" : "Reverse standings",
    propose: from => from ? { to: false, title: "Scrap the Gold Plan, back to the reverse-order draft", blurb: "The non-playoff clubs pick worst record first again." }
                          : { to: true, title: "Gold Plan draft: after a club is eliminated, its wins earn the No. 1 pick", blurb: "Non-playoff clubs pick in order of the wins they collect once they're mathematically out. Tanking stops paying." },
    lean: (c, to) => to ? GOLD_LEAN(c) : -GOLD_LEAN(c) },
  { k: "goldFrom", w: .6, ok: G => G.mode === "pro" && !!ruleValue(G, "goldPlan"),
    why: "Early-eliminated clubs like counting from the night they're out; the rest want a fairer, later start.",
    label: v => v === "deadline" ? "From the deadline" : "From elimination",
    propose: from => from === "elim" ? { to: "deadline", title: "Gold Plan counts wins from the trade deadline on", blurb: "Getting eliminated early buys nothing: every non-playoff club's wins from the deadline count." }
                                     : { to: "elim", title: "Gold Plan counts wins from the night a club is eliminated", blurb: "The clock starts when you're mathematically out." },
    lean: (c, to) => { const s = (c.str - .45) * .9; return to === "deadline" ? s : -s; } },
  { k: "confTitle", w: 1, ok: G => G.mode !== "pro", why: "Conference leaders hate risking a rematch; the TV money loves Championship Saturday.",
    label: v => v ? "Title games" : "Best record",
    propose: from => from ? { to: false, title: "Scrap conference championship games", blurb: "The team with the best conference record is champion — no title-game upsets." }
                          : { to: true, title: "Bring back conference championship games", blurb: "The top two in each conference meet on Championship Saturday." },
    lean: (c, to) => { const s = (c.str - .6) * .8 - (c.rich - .5) * .6 + c.trad * .3 - .1; return to ? -s : s; } },
  { k: "cfpAuto", w: 1, ok: G => G.mode !== "pro", why: "The power programs want the twelve best teams; the smaller conferences want their guaranteed seat.",
    label: v => v ? `${v} auto bids` : "No auto bids",
    propose: from => from ? { to: 0, title: "Seed the playoff purely on the rankings", blurb: "No guaranteed spots for conference champions — the top twelve get in." }
                          : { to: 5, title: "Guarantee five conference champions a playoff spot", blurb: "The five best-ranked conference champions are in, whatever their ranking." },
    lean: (c, to) => { const s = (c.rich - .5) * 1.5; return to ? -s : s; } },
  { k: "bowlWins", w: .8, ok: G => G.mode !== "pro", why: "Strong programs want bowls to mean something; the bubble programs live for the extra practices.",
    label: v => `${v} wins`,
    propose: from => from === 6 ? { to: 7, title: "Seven wins to go bowling", blurb: "Bowl eligibility goes up to seven wins — fewer, better bowl games." }
                                : { to: 6, title: "Back to six wins for a bowl", blurb: "Bowl eligibility returns to six wins." },
    lean: (c, to, from) => { const s = (c.str - .5) * 1 + (c.rich - .5) * .4 - .1; return to > from ? s : -s; } },
  { k: "nilCap", w: 1, ok: G => G.mode !== "pro", why: "The programs with the deepest collectives hate a ceiling; everyone else would like the playing field levelled.",
    label: v => v >= 1 ? "No cap" : `${Math.round(v * 100)}% of normal`,
    propose: from => from >= 1 ? { to: .6, title: "Cap NIL collectives at 60% of what they spend now", blurb: "Every program's NIL pool for recruiting and retention shrinks by 40% — yours too." }
                               : { to: 1, title: "Lift the NIL spending cap", blurb: "Collectives go back to spending what they can raise." },
    lean: (c, to, from) => { const s = (.55 - c.rich) * 1.5 - .05; return to < from ? s : -s; } },
  { k: "ot", w: .8, why: "Purists want both teams to get the ball; the television people want it settled the moment someone scores.",
    label: v => v === "sudden" ? "First score wins" : "Both teams get the ball",
    propose: from => from === "sudden" ? { to: "classic", title: "Overtime: both teams get a possession", blurb: "Each team starts a drive from the 25 — whoever leads after both wins." }
                                       : { to: "sudden", title: "Sudden-death overtime", blurb: "The first team to score in overtime wins." },
    lean: (c, to) => { const s = -c.trad * .5 + (.5 - c.str) * .3 - .05; return to === "sudden" ? s : -s; } },
  { k: "safety", w: .8, why: "Clubs with stars to protect want fewer injuries; the old guard says it's soft.",
    label: v => v ? "Player-safety rules" : "Off",
    propose: from => from ? { to: false, title: "Scrap the new player-safety rules", blurb: "Injuries return to their old rate." }
                          : { to: true, title: "Player-safety rules: fewer injuries", blurb: "Stricter tackling and practice rules cut injuries by about 40% across the league." },
    lean: (c, to) => { const s = (c.rich - .5) * .5 + .2 - c.trad * .4; return to ? s : -s; } },
];
function ballotCandidates(G, season){
  const recent = new Set(); (G.voteHistory || []).forEach(h => { if (h.season >= season - 1) h.items.forEach(i => recent.add(i.k)); });
  const staged = G.pendingRules || {};
  return RULE_BALLOT.map(b => {
    if (recent.has(b.k) || staged[b.k] != null || (b.ok && !b.ok(G))) return null;
    const from = ruleValue(G, b.k), p = b.propose(from, G);
    return p && p.to !== from ? Object.assign({ k: b.k, from, w: b.w || 1, why: b.why }, p) : null;
  }).filter(Boolean);
}
function openRuleVote(G){
  if (!G || !G.ruleVotes || G.ruleVote) return null;
  const season = voteSeason(G);
  if ((G.voteHistory || []).some(h => h.season === season)) return null;
  const rng = voteRand(voteHash(voteSaltOf(G), season, 1)), cands = ballotCandidates(G, season), items = [];
  voteTakeCampaign(G, cands, items); voteGainInfluence(G);   // a rule you pushed goes on first
  const n = Math.min(cands.length + items.length, rng() < .35 ? 3 : 2);
  while (items.length < n) { const tot = cands.reduce((s, c) => s + c.w, 0); let r = rng() * tot, i = 0; for (; i < cands.length - 1; i++) { r -= cands[i].w; if (r <= 0) break; } items.push(cands.splice(i, 1)[0]); }
  if (!items.length) return null;
  G.ruleVote = { season, items: items.map(it => ({ k: it.k, from: it.from, to: it.to, title: it.title, blurb: it.blurb, why: it.why, mine: !!it.mine, user: it.mine ? true : null, lobby: null })) };
  voteNews(G, `🗳️ The ${G.mode === "pro" ? "clubs" : "programs"} will vote on ${items.length} rule change${items.length > 1 ? "s" : ""} this offseason: ${items.map(i => i.title).join("; ")}.`);
  return G.ruleVote;
}
function castRuleVote(G, j, v){ if (G.ruleVote && G.ruleVote.items[j]) G.ruleVote.items[j].user = v; }
function resolveRuleVote(G){
  const V = G && G.ruleVote; if (!V) return null;
  const ctx = voteCtx(G), N = ctx.length, need = Math.ceil(N * VOTE_PASS - 1e-9), me = voteUserId(G);
  const rng = voteRand(voteHash(voteSaltOf(G), V.season, 2)), out = { season: V.season, n: N, items: [] };
  V.items.forEach(it => {
    const def = RULE_BALLOT.find(b => b.k === it.k), mood = (rng() - .5) * .7, votes = {}; let yes = 0, no = 0, abst = 0;
    ctx.forEach(c => {
      const v = c.id === me ? (it.user === true ? 1 : it.user === false ? 0 : null) : ((def ? def.lean(c, it.to, it.from) : 0) + mood + (rng() - .5) * .7 - .08 + voteLobbyBias(it)) > 0 ? 1 : 0;
      if (v === 1) yes++; else if (v === 0) no++; else abst++; votes[c.id] = v;
    });
    const passed = yes >= need;
    if (passed) voteStage(G, it.k, it.to);
    out.items.push({ k: it.k, from: it.from, to: it.to, title: it.title, blurb: it.blurb, yes, no, abst, need, passed, user: it.user, mine: !!it.mine, lobby: it.lobby || null, votes });
    voteNews(G, `🗳️ Rule vote: "${it.title}" ${passed ? "PASSED" : "was voted down"}, ${yes}–${no}${passed ? ` — it takes effect in ${voteNextLabel(G)}` : ` (${need} needed)`}.`);
  });
  (G.voteHistory = G.voteHistory || []).push(out);
  G.voteHistory.forEach((h, i) => { if (i < G.voteHistory.length - VOTE_KEEP_DETAIL) h.items.forEach(x => { delete x.votes; }); });
  G.ruleVote = null;
  return out;
}
function voteValText(k, v){ const b = RULE_BALLOT.find(x => x.k === k); return b && b.label ? b.label(v) : v === true ? "On" : v === false ? "Off" : String(v); }

/* --------------------------------- expansion --------------------------------- */
// A pro-league vote can add two clubs at a time (`proTeams`: 32 → 34 → 36), one per conference,
// each in that conference's smallest division. They're stocked by an expansion draft: every club
// keeps its best 40 and can lose one of the rest (rookies and injured men exempt); the new clubs
// alternate picks, each taking the best exposed player it still needs, then the best free agents,
// then fill out with players of their own. `PN(G)` is the league size wherever a draft round used to
// divide by 32; `PN(G, y)` is the size in season y (from `G.proExp`), for old drafts.
const PRO_EXP_MAX = 36, PRO_EXP_KEEP = 40;
const PRO_EXPANSION = [   // real cities with no NFL club, under real spring-league / historic names
  "St. Louis|Battlehawks|STL|#0B2545|#E0A100", "San Antonio|Brahmas|SA|#111111|#C9A227",
  "San Diego|Fleet|SD|#00509D|#FFD500", "Orlando|Apollos|ORL|#7209B7|#F48C06",
  "Portland|Thunder|POR|#1B4332|#C9A227", "Sacramento|Mountain Lions|SAC|#3A0CA3|#FFBA08",
];
const PN = (G, y) => {
  if (!G || !G.pro) return 32;
  if (y == null) return G.pro.length;
  let n = 32; (G.proExp || []).forEach(e => { if (e.y <= y) n = e.n; }); return n;
};
const proExpansionOpen = G => PRO_EXPANSION.map(r => r.split("|")).filter(r => !G.pro.some(t => t.city === r[0]));
function expandPro(G){
  const target = Math.min(PRO_EXP_MAX, rules(G).proTeams || 32);
  if (G.pro.length >= target) return [];
  const old = G.pro.map(t => t.id), added = [];
  while (G.pro.length < target) {
    const row = proExpansionOpen(G)[0]; if (!row) break;
    const [city, nick, abbr, c1, c2] = row, conf = PRO_CONFS[added.length % 2];
    const size = d => G.pro.filter(t => t.conf === conf && t.div === d).length;
    const div = PRO_DIVS.slice().sort((a, b) => size(a) - size(b) || PRO_DIVS.indexOf(a) - PRO_DIVS.indexOf(b))[0];
    const t = { id: G.pro.length, pro: true, city, nick, abbr, name: city, conf, div, c1, c2, w: 0, l: 0, dw: 0, dl: 0, cw: 0, cl: 0, pf: 0, pa: 0, res: [], morale: 0, hist: [], titles: 0, allW: 0, allL: 0, born: G.year };
    t.coach = makeCoach(G, 68);
    G.pro.push(t); added.push(t);
  }
  if (!added.length) return [];
  G._ros = null;
  // How good a starter is in this league today (the top 22 of each club), so the new clubs are
  // built to sit near the bottom of it rather than off the bottom of it.
  const top22 = id => { const r = rosterOf(G, id).map(p => p.ovr).sort((a, b) => b - a).slice(0, 22); return r.reduce((s, x) => s + x, 0) / Math.max(1, r.length); };
  const lvl = old.map(top22).sort((a, b) => a - b)[Math.floor(old.length * .2)];
  // The expansion draft.
  const pool = {};
  old.forEach(id => { pool[id] = rosterOf(G, id).slice().sort((a, b) => playerVal(b) - playerVal(a)).slice(PRO_EXP_KEEP).filter(p => !isRookie(G, p) && !p.inj); });
  const raided = new Set(), took = {};
  for (let turn = 0, guard = 0; raided.size < old.length && guard < 400; turn++, guard++) {
    const club = added[turn % added.length], have = Object.values(G.players).filter(p => p.tid === club.id);
    const need = p => have.filter(q => q.pos === p.pos).length < PRO_NEED[p.pos] ? 6 : -6;
    let best = null, bs = -1e9;
    old.forEach(oid => { if (raided.has(oid)) return; pool[oid].forEach(p => { const s = p.ovr + need(p) - (p.pos === "K" || p.pos === "P" ? 8 : 0) + Math.max(0, 27 - p.age) * .4; if (s > bs) { bs = s; best = p; } }); });
    if (!best) break;
    raided.add(best.tid); took[best.tid] = best.id;
    const from = T(G, best.tid);
    moveP(G, best, club.id);
    best.tx.push([G.year, `Taken from the ${from.nick} by the ${club.city} ${club.nick} in the expansion draft`]);
  }
  added.forEach(t => {
    const mine = () => Object.values(G.players).filter(p => p.tid === t.id);
    // First call on the open market: the best free agent at each position still short.
    freeAgents(G).slice(0, 60).forEach(p => { if (mine().filter(q => q.pos === p.pos).length < STARTERS[p.pos]) signFA(G, p, t.id, rint(1, 3), salaryFor(p)); });
    POS.forEach(pos => { for (let i = mine().filter(q => q.pos === pos).length; i < PRO_NEED[pos]; i++) {
      const depth = i / STARTERS[pos], age = clamp(round(gauss(depth < 1 ? 27 : 25, 2.8)), 22, 33);
      const p = makePlayer(G, pos, gauss(depth < 1 ? lvl + (pos === "QB" ? 1 : 3) : depth < 2 ? lvl - 7 : lvl - 15, 3), age);
      p.tid = t.id; p.exp = Math.max(0, age - 22 - rint(0, 1)); p.col = wpick(G.col.map(c => [c.id, c.prestige * c.prestige]));
      p.c = { amt: salaryFor(p), yrs: rint(1, 4) }; p.stars = clamp(round((p.ovr - 56) / 8), 1, 5);
      p.ovh.push([G.year - 1, p.ovr]); p.tx.push([G.year, `Signed by the ${t.city} ${t.nick} for their first season`]);
      G.players[p.id] = p;
    } });
    G._ros = null;
    // Under the cap: trim the dearest of the signings made here, never the draftees.
    let guard = 0;
    while (payroll(G, t.id) > capOf(G) && guard++ < 60) {
      const p = mine().filter(q => q.tx.some(x => x[0] === G.year && /first season/.test(x[1]))).sort((a, b) => b.c.amt - a.c.amt)[0];
      if (!p) break; p.c.amt = +Math.max(.9, p.c.amt * .85).toFixed(2); G._ros = null;
    }
  });
  G.proExp = (G.proExp || []).concat([{ y: G.year, n: G.pro.length }]);
  news(G, `Expansion: the ${added.map(t => t.city + " " + t.nick).join(" and ")} join the league for ${G.year}.`, "pro");
  if (took[G.uid] != null) { const p = G.players[took[G.uid]]; news(G, `Expansion draft: the ${T(G, p.tid).city} ${T(G, p.tid).nick} took ${p.pos} ${pname(p)} from your unprotected list.`, "pro", G.uid); }
  return added;
}
// Division games for any division sizes (an odd division sits one club out each round; whoever is
// free that round gets a cross-division game instead). 32 clubs in divisions of four never comes here.
function proDivRounds(G, divs, met, key){
  const sameDiv = (a, b) => { const x = T(G, a), y = T(G, b); return x.conf === y.conf && x.div === y.div; };
  const plans = Object.values(divs).map(ids => {
    const arr = ids.slice(); if (arr.length % 2) arr.push(null);
    const n = arr.length, out = [];
    for (let r = 0; r < n - 1; r++) { const rd = []; for (let i = 0; i < n / 2; i++) { const a = arr[i], b = arr[n - 1 - i]; if (a != null && b != null) rd.push([a, b]); } out.push(rd); arr.splice(1, 0, arr.pop()); }
    return out.concat(out.map(rd => rd.map(([a, b]) => [b, a])));
  });
  const R = Math.max(...plans.map(p => p.length)), rounds = [];
  for (let r = 0; r < R; r++) {
    const games = plans.flatMap(p => (p[r] || []).map(([h, a]) => ({ h, a, div: 1 })));
    const busy = new Set(games.flatMap(g => [g.h, g.a]));
    let extra = null;
    for (let tryN = 0; tryN < 400 && !extra; tryN++) {
      const free = shuffle(G.pro.map(t => t.id).filter(id => !busy.has(id))), out = []; let ok = true;
      while (free.length) { const a = free.pop(), c = free.filter(b => !sameDiv(a, b) && (tryN > 300 || !met.has(key(a, b)))); if (!c.length) { ok = false; break; } const b = pick(c); free.splice(free.indexOf(b), 1); out.push(chance(.5) ? { h: a, a: b } : { h: b, a }); }
      if (ok) extra = out;
    }
    (extra || []).forEach(g => met.add(key(g.h, g.a)));
    rounds.push(games.concat(extra || []));
  }
  return rounds;
}
