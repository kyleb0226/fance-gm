/* ===== ESTIMATED VALUE (Dec 2026) =====
 * Same idea in soccer, baseball and hockey. Kyle wanted a value RANGE built from what you can
 * actually know about another team's player: his (scouted) rating and how he has been playing.
 *   1. Ratings: playerVal() (05b-trades.js, the trade-screen value) on what you SEE of him —
 *      seen() in 06-events.js, which is fuzzy (±4 OVR) for players you haven't scouted.
 *   2. Performance: his Impact per game (lineValue, the awards' yardage/TD/tackle weighting;
 *      starts per game for O-linemen) turned into a "plays like a NN" rating: his position
 *      group's mean OVR plus a fitted slope × how far his rate is above that group's mean.
 *      Kickers and punters get no form read — field goals say little about OVR here.
 * Performance counts more the more he has played (up to half at a full 17 games). Pro players
 * only: college players have no trade value. Display only — nothing in the sim or the AI reads
 * it, and it draws no RNG. Shown on PlayerPage (09-ui-pages.js) and as the finder's "Est. value"
 * column (11g-ui-finder.js). Test: node tools/simtest.js (the "estimated value" section).
 */

// Band tuning, measured Dec 2026 on a full simulated pro season (1,601 other-team pros rated 60+,
// true playerVal vs the range, simtest "estValue"): floor 2 → 89% inside, typical range 1.7× wide
// (pros are fully scouted here, so the band is mostly form wobble).
const EST_FLOOR_BAND = 2;      // OVR points of band even when everything agrees (form wobbles)
const EST_SCOUT_K = 0.6;       // share of the worst-case scouting error (±4 OVR) the range covers
const EST_POT_K = 0.5;         // potential moves half as much as current rating across the band
const EST_DISAGREE_K = 0.3;    // share of a ratings-vs-form gap added to the band
const EST_FIT_MIN = 20;        // a position group needs this many qualified players for a level
const EST_MIN_G = 4;           // fewer games than this and a per-game rate is mostly noise
const EST_FORM_GROUPS = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "DB"];
const _estFitCache = new WeakMap();        // G → { key, groups }

// Per-game performance rate from a stat line: starts for O-linemen, Impact for everyone else.
function estRate(p, line){
  if (GROUP(p.pos) === "OL") return (line.gs || 0) / line.g;
  return lineValue(line) / line.g;
}

// His OVR in a given season, from the p.ovh [[year, ovr]] history (today's OVR if not there).
function estOvrIn(p, year){
  const h = (p.ovh || []).find(x => x[0] === year);
  return h ? h[1] : p.ovr;
}

// Returns { rate, time, ovr } from this pro season, or last pro season while this one is too
// short. time = share of a full season played; ovr = his rating that season. null = not enough.
function estPerfLine(G, p){
  if (!EST_FORM_GROUPS.includes(GROUP(p.pos))) return null;
  const t = T(G, p.tid);
  if (t && t.pro && (p.st.g || 0) >= EST_MIN_G) {
    return { rate: estRate(p, p.st), time: p.st.g / PRO_WEEKS, ovr: p.ovr };
  }
  const row = p.hist.find(r => r.y === G.year - 1 && r.lvl === "P" && !r.dnp);
  if (!row || (row.g || 0) < EST_MIN_G) return null;
  return { rate: estRate(p, row), time: row.g / PRO_WEEKS, ovr: estOvrIn(p, G.year - 1) };
}

// Mean of the i-th item of each pair.
function estMean(pairs, i){
  return pairs.reduce((t, x) => t + x[i], 0) / pairs.length;
}

/* Returns { key, groups: {group: {r, o, slope}} } — cached per G and week.
   Model per group: plays-like OVR = group mean OVR + slope × (his rate − group mean rate). */
function estFits(G){
  const key = G.year + ":" + G.phase + ":" + G.week;
  const hit = _estFitCache.get(G);
  if (hit && hit.key === key) return hit;
  const pts = {};
  proPlayers(G).forEach(p => {
    const line = estPerfLine(G, p);
    if (!line) return;
    const g = GROUP(p.pos);
    (pts[g] || (pts[g] = [])).push([line.rate, line.ovr]);
  });
  const groups = {};
  Object.keys(pts).forEach(k => {
    const xs = pts[k];
    if (xs.length < EST_FIT_MIN) return;
    const r = estMean(xs, 0), o = estMean(xs, 1);
    let cov = 0, vr = 0;
    xs.forEach(([x, y]) => { cov += (x - r) * (y - o); vr += (x - r) * (x - r); });
    const sd = Math.sqrt(vr / xs.length) || 1;
    // Slope in OVR per one standard deviation of the rate, clamped so a thin or odd season
    // can't make form swing a rating by nothing or by 30 points; then back to per-unit.
    const perSd = vr > 0 ? clamp(cov / vr * sd, 1, 10) : 4;
    groups[k] = { r, o, slope: perSd / sd };
  });
  const out = { key, groups };
  _estFitCache.set(G, out);
  return out;
}

// Returns { ovr, time } — the rating he has been PLAYING like — or null without enough games.
function perfOvr(G, p){
  const fit = estFits(G).groups[GROUP(p.pos)];
  const line = fit && estPerfLine(G, p);
  if (!line) return null;
  return { ovr: clamp(fit.o + fit.slope * (line.rate - fit.r), 40, 99), time: line.time };
}

// The value of player p if his OVR/POT were these numbers (same formula as playerVal).
function valueAtOvr(p, ovr, pot){
  const o = clamp(Math.round(ovr), 30, 99);
  return playerVal(Object.assign({}, p, { ovr: o, pot: Math.max(o, clamp(Math.round(pot), 30, 99)) }));
}

// The estimate. Returns { lo, mid, hi, scout, perf } in playerVal units (perf null = no form).
function estValue(G, p){
  const sv = seen(G, p);
  const scoutBand = sv.exact ? 0 : 4 * EST_SCOUT_K;
  const pf = perfOvr(G, p);
  const w = pf ? 0.5 * Math.min(1, pf.time) : 0;
  const ovr = pf ? sv.ovr * (1 - w) + pf.ovr * w : sv.ovr;
  const shift = ovr - sv.ovr;                     // potential moves with the blended rating
  const disagree = pf ? Math.abs(pf.ovr - sv.ovr) : 0;
  const band = scoutBand * (1 - w) + w * disagree * EST_DISAGREE_K + EST_FLOOR_BAND;
  const potBand = band * EST_POT_K;
  const mid = valueAtOvr(p, ovr, sv.pot + shift);
  // playerVal pays young players for the gap up to their potential, so the low-rating end can
  // come out worth MORE than the high end; sort the ends so the range always reads low → high.
  const ends = [
    valueAtOvr(p, ovr - band, sv.pot + shift - potBand),
    valueAtOvr(p, ovr + band, sv.pot + shift + potBand),
  ];
  return {
    lo: Math.min(mid, ...ends),
    mid,
    hi: Math.max(mid, ...ends),
    scout: valueAtOvr(p, sv.ovr, sv.pot),
    perf: pf ? valueAtOvr(p, pf.ovr, sv.pot + (pf.ovr - sv.ovr)) : null,
  };
}

// "12–20" (or one number when the range rounds to the same figure).
function estRangeText(e){
  const lo = e.lo.toFixed(0), hi = e.hi.toFixed(0);
  return lo === hi ? lo : lo + "–" + hi;
}

// True when a player has a pro trade value worth estimating (on a pro roster or a pro FA).
function estApplies(G, p){
  const t = T(G, p.tid);
  return !p.ret && ((t && t.pro) || (p.fa && p.exp != null));
}
