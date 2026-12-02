/* =========================== FOOTBALL MANAGER LAYER ===========================
 * Dec 2026. Kyle asked for the soccer game to play more like Football Manager, and
 * his rule is that an idea goes to every game it translates to. Three pieces came
 * across to football; the rest already exist here (staff, promises, game day with key
 * calls, job offers, contract talks) or are soccer-only:
 *   INBOX ......... one list for everything that needs you; decisions (story events,
 *                   trade calls) hold the Play button until answered
 *   TEAM TALKS .... a talk before your next game: up to about half a home-field edge
 *   PLAYERS OF THE WEEK (pro) . the pro league gets the weekly honours college had
 * AI teams are untouched: the talk bonus is 0 for every team but yours, and nothing
 * here draws from the game's RNG, so seeded seasons replay unchanged.
 * Tests: node tools/simtest.js fmInbox | fmTalks | fmWeekly
 * ============================================================================== */

/* -------------------------------- the inbox --------------------------------
 * Item: { id, key, year, week, phase, kind, title, body, read, needs, options, answer,
 * result, closed, ref, tab }. G.inboxStops === false stops decisions holding Play.
 * ------------------------------------------------------------------------- */
const INBOX_MAX = 160;   // finished items past this drop off, oldest first (save size)

// The list, created on first use (old saves need no migration). Returns an array.
function inboxList(G){
  if (!Array.isArray(G.inbox)) G.inbox = [];
  return G.inbox;
}

// Adds an item unless one with the same key is still open (that one is returned).
// Returns the item.
function inboxAdd(G, item){
  const list = inboxList(G);
  if (item.key) {
    const open = list.find(x => x.key === item.key && !x.answer && !x.closed);
    if (open) return open;
  }
  G.inboxSeq = (G.inboxSeq || 0) + 1;
  const base = { id: "ib" + G.inboxSeq, year: G.year, week: G.week, phase: G.phase, read: false, needs: false };
  const full = Object.assign(base, item);
  list.unshift(full);
  for (let i = list.length - 1; i >= 0 && list.length > INBOX_MAX; i--) if (!list[i].needs) list.splice(i, 1);
  return full;
}

// Decisions still waiting. Returns an array.
function inboxWaiting(G){ return inboxList(G).filter(x => x.needs); }

// The decisions that hold the Play button (none with stopping off). Returns an array.
function inboxBlocking(G){ return G.inboxStops === false ? [] : inboxWaiting(G); }

// Items not opened yet. Returns a number.
function inboxUnread(G){ return inboxList(G).filter(x => !x.read).length; }

// Replies to item `id` with option `k`. Returns { ok, msg }.
function inboxReply(G, id, k){
  const it = inboxList(G).find(x => x.id === id);
  if (!it || !it.needs) return { ok: false, msg: "That has already been dealt with." };
  const kind = INBOX_KINDS[it.kind];
  const res = kind && kind.reply ? kind.reply(G, it, k) : { ok: true };
  if (!res || !res.ok) return { ok: false, msg: (res && res.msg) || "That didn't work." };
  it.answer = k; it.needs = false; it.read = true; it.closed = false;
  it.result = res.msg || "";
  return { ok: true, msg: it.result };
}

// Closes decisions settled elsewhere (an event answered on the Stories tab, a trade
// call accepted on the Pro tab, anything that expired). Only ever closes. Returns nothing.
function inboxSync(G){
  inboxList(G).forEach(it => {
    if (!it.needs) return;
    const kind = INBOX_KINDS[it.kind];
    const why = kind && kind.stale ? kind.stale(G, it) : null;
    if (why) { it.needs = false; it.closed = true; it.result = why; }
  });
}

// Who sends each kind of item, and what a reply does.
const INBOX_KINDS = {
  inj:    { icon: "🩹", from: "Trainer" },
  award:  { icon: "🏅", from: "Awards" },
  rec:    { icon: "📝", from: "Recruiting" },
  league: { icon: "📋", from: "The league" },
  event: {
    icon: "📰", from: "Your program",
    reply: (G, it, k) => {
      const ev = G.events.find(e => e.id === it.ref.eventId);
      if (!ev || ev.done) return { ok: false, msg: "That's been settled." };
      chooseEvent(G, ev.id, Number(k));
      return { ok: true, msg: ev.result || "Done." };
    },
    stale: (G, it) => {
      const ev = G.events.find(e => e.id === it.ref.eventId);
      return !ev ? "It's too late now." : ev.done ? "Answered on the Stories tab." : null;
    },
  },
  offer: {
    icon: "📞", from: "Front office",
    reply: (G, it, k) => {
      if (k !== "accept") { G.offers = (G.offers || []).filter(o => o.id !== it.ref.offerId); return { ok: true, msg: "You passed." }; }
      return acceptOffer(G, it.ref.offerId) ? { ok: true, msg: "Trade done." } : { ok: false, msg: "That offer is gone." };
    },
    stale: (G, it) => (G.offers || []).some(o => o.id === it.ref.offerId) ? null : "The call was answered elsewhere or lapsed.",
  },
};

// Files a new story event as a decision (same options as on the Stories tab). Returns nothing.
function inboxEvent(G, ev){
  inboxAdd(G, { key: "ev:" + ev.id, kind: "event", needs: true, tab: "Stories", ref: { eventId: ev.id },
    title: ev.title, body: ev.body,
    options: ev.opts.map((o, i) => ({ k: String(i), label: o.l, hint: o.d })) });
}

// Files a new deadline trade call as a decision. Returns nothing.
function inboxOffer(G, o){
  const p = G.players[o.pid], t = T(G, o.tid);
  if (!p || !t) return;
  inboxAdd(G, { key: "offer:" + o.id, kind: "offer", needs: true, tab: "Pro", ref: { offerId: o.id },
    title: `The ${t.nick} call about ${p.pos} ${pname(p)}`,
    body: `They offer ${o.get.map(a => a.label).join(" + ")} for ${pname(p)} (${p.pos}, ${p.ovr}). The offer lasts until week ${o.w}.`,
    options: [{ k: "accept", label: "Accept", hint: "Make the trade" }, { k: "pass", label: "Pass", hint: "Keep him" }] });
}

// News that also lands in your inbox: your injuries, your players' awards, recruiting.
// Called from news(). Returns nothing.
function inboxFromNews(G, txt, tag, tid){
  if (!isUser(G, tid) || !["inj", "award", "rec"].includes(tag)) return;
  inboxAdd(G, { kind: tag, title: txt.length > 70 ? txt.slice(0, 67) + "…" : txt, body: txt, tab: tag === "rec" ? "College" : "Team" });
}

/* ------------------------------- team talks --------------------------------
 * A talk before your next game, from the Home tab. It lands according to the matchup
 * (favourite / even / underdog, home field worth about 1.6) and each player's
 * character (a high-character player moves less). The average reaction adds a rating
 * bonus for that game (lineup's `bonus`, about ±0.8 at most, half a home-field edge)
 * and nudges team morale.
 * ------------------------------------------------------------------------- */
const TALK_EDGE = 0.8;   // the rating bonus a perfect talk is worth for one game
const TEAM_TALKS = [
  { k: "calm",   label: "No pressure, enjoy it", fit: { favourite: -0.3, even: 0.3, underdog: 0.8 } },
  { k: "expect", label: "I expect a win",        fit: { favourite: 0.8, even: 0.3, underdog: -0.6 } },
  { k: "fight",  label: "I want to see a fight", fit: { favourite: 0.2, even: 0.6, underdog: 0.5 } },
  { k: "none",   label: "Say nothing",           fit: { favourite: 0, even: 0, underdog: 0 } },
];

// A team's overall strength from its lineup (pass/run, offense/defense). Returns a number.
function talkStrength(G, t){
  const l = lineup(G, t, 0);
  return (l.passOff + l.runOff + l.passDef + l.runDef) / 4;
}

// favourite / even / underdog for your game this week. Returns a string, or null.
function talkContext(G, g){
  const home = isUser(G, g.h), me = userTeam(G), opp = T(G, home ? g.a : g.h);
  if (!opp) return null;
  const gap = talkStrength(G, me) - talkStrength(G, opp) + (g.neutral ? 0 : home ? 1.6 : -1.6);
  return gap >= 2 ? "favourite" : gap <= -2 ? "underdog" : "even";
}

// Gives talk `k` before this week's game. Returns the talk record, or null.
function giveTeamTalk(G, k){
  const g = G.phase === "reg" ? userGame(G, G.week) : null, talk = TEAM_TALKS.find(t => t.k === k);
  if (!g || g.done || !talk) return null;
  const ctx = talkContext(G, g);
  if (!ctx) return null;
  const fit = talk.fit[ctx];
  const squad = rosterOf(G, G.uid).slice().sort((a, b) => b.ovr - a.ovr).slice(0, 24);
  const reactions = squad.map(p => {
    const swing = 1.3 - (p.chr || 50) / 100 * 0.6;                     // character 99 → 0.71, 30 → 1.12
    const wobble = (hk(p.id, "talk" + G.year + "w" + G.week + k) - 0.5) * 0.6;
    const s = clamp(fit * swing + wobble, -1, 1);
    return { id: p.id, name: pname(p), s, label: s >= 0.45 ? "🔥 Fired up" : s >= 0.15 ? "🙂 Motivated"
      : s > -0.15 ? "😐 Unmoved" : ctx === "favourite" ? "😏 Complacent" : "😟 Nervous" };
  });
  const avg = reactions.length ? reactions.reduce((a, r) => a + r.s, 0) / reactions.length : 0;
  moraleUp(G, avg * 0.5);
  G.talk = { year: G.year, week: G.week, gid: g.id, k, label: talk.label, ctx, avg, bonus: clamp(avg, -1, 1) * TALK_EDGE, reactions };
  return G.talk;
}

// The talk's rating bonus for a team in this week's game (0 for everyone but you).
// Returns a number.
function talkBonus(G, tid){
  const t = G.talk;
  return t && isUser(G, tid) && t.year === G.year && t.week === G.week ? t.bonus : 0;
}

/* ------------------------- pro Players of the Week -------------------------
 * College already names weekly honours (weeklyHonors). The pro league now does too:
 * the best offensive and defensive line of the week, from the same per-game top
 * performers (G._wkPro, filled in applyGame). Your winners land in the inbox.
 * ------------------------------------------------------------------------- */
function proWeeklyHonors(G, w){
  const rows = (G._wkPro || []).map(([id, v, txt]) => ({ p: G.players[id], v, txt })).filter(x => x.p).sort((a, b) => b.v - a.v);
  G._wkPro = [];
  const off = rows.find(x => isOff(x.p.pos)), def = rows.find(x => isDef(x.p.pos));
  if (!off && !def) return null;
  const give = (x, label) => {
    x.p.aw.push([G.year, label, w]);
    if (isUser(G, x.p.tid)) news(G, `Your ${x.p.pos} ${pname(x.p)} is the ${label} (${x.txt}).`, "award", x.p.tid);
    return ref(G, x.p, x.txt);
  };
  G.potwPro = { w, off: off ? give(off, "Pro Offensive Player of the Week") : null, def: def ? give(def, "Pro Defensive Player of the Week") : null };
  return G.potwPro;
}
