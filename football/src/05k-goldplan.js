/* ============================================================================
   GOLD PLAN draft order (pro careers only)  —  ported Dec 2026 from hockey/baseball

   WHAT IT IS
   An alternative to the draft lottery, behind the `goldPlan` rule (default OFF, on the
   league's rule ballot like every other football rule). Once a club is mathematically
   out of the playoff race, every win it gets from then on goes into a side table. The
   clubs that missed the playoffs pick in the order of that table (most wins after
   elimination first) instead of worst-record-first, ahead of every playoff club. The
   point: a dead season stops being a reason to lose on purpose.

   HOW IT FITS
   - `trackGold(G)` is called from `simWeek` (03-season.js) after each pro regular-season
     week. It only stamps `t.gold = {y, wk, w}` ("this was the club's win total the night
     it went out"), so wins-since is just `t.w - t.gold.w` later. No per-game hook.
   - `goldDraftOrder(G, order)` is called from `beginOffseason` (05-offseason.js) instead
     of the lottery. It returns the new round order and keeps `G.goldResult` for the card
     in the Draft centre (`GoldPlanCard`, 11h-ui-gold.js).
   - `goldFrom` ("elim" | "deadline") picks when the clock starts. "deadline" stamps every
     club once, when the trade deadline week is played, because the lab found the
     elimination version can be gamed (tank until you are out, then win).
   - College has no draft (recruiting instead), so this is pro only. Soccer has no draft.

   NO RANDOMNESS: nothing here draws from the game RNG, so a seeded season plays out the
   same with the rule on or off (the harness check `goldPlan` pins that).

   TEST:  node tools/simtest.js goldPlan
   ============================================================================ */

// A conference sends this many clubs to the playoffs: every division winner + 3 wild cards
// (see `setupProPlayoffs` in 03-season.js, which builds exactly this).
const GOLD_SEEDS_PER_CONF = PRO_DIVS.length + 3;

// How many regular-season games a club still has to play (playoff games carry `post`).
function proGamesLeft(G, tid){
  return G.ps.filter(g => !g.post && !g.done && (g.h === tid || g.a === tid)).length;
}

// Best win % a club can still finish with (wins out) and worst it can finish with (loses out).
// Using percentages instead of raw wins keeps this right when an expanded league's schedule
// leaves some clubs with fewer than 17 games.
function proWinRange(G, t){
  const left = proGamesLeft(G, t.id), games = t.w + t.l + left;
  if (!games) return { best: 0, worst: 0 };
  return { best: (t.w + left) / games, worst: t.w / games };
}

// True when the club can no longer reach the playoffs whatever happens. The test is
// deliberately cautious (a tie is never "out"), so clubs are flagged a little late:
//   1. a division rival already has more wins than this club could ever get
//      (so it cannot win its division), AND
//   2. at least 7 conference clubs are guaranteed to finish above it
//      (4 division winners + 3 wild cards fill the field, so it cannot be a wild card).
function goldEliminated(G, t){
  const mine = proWinRange(G, t);
  const rivals = G.pro.filter(o => o.id !== t.id && o.conf === t.conf);
  const ahead = rivals.filter(o => proWinRange(G, o).worst > mine.best);
  const divAhead = ahead.filter(o => o.div === t.div);
  return divAhead.length > 0 && ahead.length >= GOLD_SEEDS_PER_CONF;
}

// Stamp the win total of each club the night it goes out (or all clubs at the deadline).
// Returns nothing. Runs after every pro regular-season week; cheap and idempotent.
function trackGold(G){
  if (G.mode !== "pro" || !rules(G).goldPlan || G.week > PRO_WEEKS) return;
  const stamped = t => t.gold && t.gold.y === G.year;
  if (rules(G).goldFrom === "deadline") {
    if (G.week !== deadlineWk(G) || G.pro.some(stamped)) return;
    G.pro.forEach(t => { t.gold = { y: G.year, wk: G.week, w: t.w }; });
    news(G, "The trade deadline has passed: from here, every win a non-playoff club earns counts toward the Gold Plan draft order.", "pro");
    return;
  }
  G.pro.forEach(t => {
    if (stamped(t) || !goldEliminated(G, t)) return;
    t.gold = { y: G.year, wk: G.week, w: t.w };
    if (t.id === G.uid) news(G, "You're out of the playoff race. Every win from here goes into the Gold Plan table: win, and you climb the draft.", "pro", t.id);
  });
}

// Did this club make the pro playoffs last season? (Same test the lottery uses: the history row.)
function madeProPlayoffs(t){
  const row = t.hist[t.hist.length - 1];
  return !!(row && row.post);
}

// The side table: every club that missed the playoffs, most wins after elimination first,
// then the club eliminated EARLIER (it had less to play for), then the worse record.
// A club that was never eliminated has 0 wins and week Infinity (so it sorts after the rest).
function goldTable(G){
  const rows = G.pro.filter(t => !madeProPlayoffs(t)).map(t => {
    const g = t.gold && t.gold.y === G.year ? t.gold : null;
    return { id: t.id, gold: g ? t.w - g.w : 0, wk: g ? g.wk : Infinity, w: t.w, l: t.l, diff: t.pf - t.pa };
  });
  return rows.sort((a, b) => b.gold - a.gold || a.wk - b.wk || winPct(a) - winPct(b) || a.diff - b.diff);
}

// Turn the record-based round order (worst first, playoff clubs last) into the Gold Plan
// order: the side table first, then the playoff clubs exactly as they were.
// Also keeps G.goldResult for the Draft centre card and news-es the winner of the top pick.
function goldDraftOrder(G, order){
  const table = goldTable(G);
  const inTable = new Set(table.map(r => r.id));
  const newOrder = table.map(r => r.id).concat(order.filter(id => !inTable.has(id)));
  const fromPick = order.indexOf(newOrder[0]) + 1;   // where he would have picked on record alone
  G.goldResult = { y: G.year, from: fromPick, table: table.map(r => ({ id: r.id, gold: r.gold, w: r.w, l: r.l, out: r.wk === Infinity ? null : r.wk })) };
  const top = table[0];
  if (top) {
    const club = T(G, top.id);
    if (top.id === G.uid) news(G, `Gold Plan: your ${top.gold} win${top.gold === 1 ? "" : "s"} after elimination earned the No. 1 pick.`, "draft", top.id);
    else news(G, `Gold Plan: the ${club.nick} earn the No. 1 pick with ${top.gold} win${top.gold === 1 ? "" : "s"} after elimination.`, "draft", top.id);
  }
  return newOrder;
}
