/* ===== WILL HE JOIN? (Dec 2026) =====
 * Kyle: players should sometimes say no, above all to a weak team, or one that only offers
 * his asking money. Every pro contract YOU agree in contract talks (free agents and your own
 * re-signings, negotiate() in 05d-depth.js) passes this check once his number is met; AI
 * teams don't, so league calibration is unchanged. Same model, names and wording in all four
 * games (soccer adds a step per division below the top). College recruiting already has its
 * own interest model, so this is pro only.
 *   chance = JOIN_BASE − JOIN_GAP_K × (how far he outclasses your team beyond JOIN_GAP_FREE)
 *            + JOIN_PAY_K × (offer score − 1), clamped to JOIN_MIN…JOIN_MAX
 * The offer score is offerScore(): money, guarantees and years against his ask (1 = his ask).
 * The dice are a hash of player + year + team, not the RNG: asking again the same year gives
 * the same answer, only a better offer changes it, and seeded sims draw what they drew before.
 * Shown in NegotiateModal (11d-ui-depth.js). Test: node tools/simtest.js joinRefusals.
 */
const JOIN_BASE = 0.93;        // a willing player at his asking money still says no 7% of the time
const JOIN_GAP_FREE = 3;       // he'll join a team up to 3 OVR weaker than him without fuss
const JOIN_GAP_K = 0.055;      // each further point he outclasses you costs 5.5 points of chance
const JOIN_GAP_MAX = 0.75;     // ...but never more than 75 points, so a big enough offer can land anyone
const JOIN_PAY_K = 1.2;        // each 10% over his ask adds 12 points (money is the lever)
const JOIN_OWN_BONUS = 0.08;   // your own player re-signing knows the team: a little keener
const JOIN_MIN = 0.02, JOIN_MAX = 0.98;
const JOIN_WIN_K = 12;         // a 12–5 team (.70) looks 2.4 OVR better than its roster
const JOIN_BEST_PAY = 1.5;     // "a better offer might help" is judged at 50% over his ask

// Win share a team shows a player: this season once 4 games are in, else last season's record.
function joinWinShare(t){
  if (t.w + t.l >= 4) return winPct(t);
  const h = t.hist[t.hist.length - 1];
  return h ? h.w / Math.max(1, h.w + h.l) : 0.5;
}

// How good a team looks to a player, in OVR points: its lineup rating plus its record.
function joinClubLevel(G, tid){
  const t = T(G, tid);
  if (!t) return 60;
  return teamOvrCached(G, t) + (joinWinShare(t) - 0.5) * JOIN_WIN_K;
}

// The chance (0…1) he says yes to team tid at an offer scoring payRatio (1 = his ask).
function joinChance(G, p, tid, payRatio, own){
  const gap = Math.max(0, p.ovr - joinClubLevel(G, tid) - JOIN_GAP_FREE);
  const pay = (payRatio == null ? 1 : payRatio) - 1;
  const raw = JOIN_BASE - Math.min(JOIN_GAP_MAX, JOIN_GAP_K * gap) +
    JOIN_PAY_K * agentPayLever(G, p, tid) * pay + (own ? JOIN_OWN_BONUS : 0) +
    agentChanceShift(G, p, tid);
  return clamp(raw, JOIN_MIN, JOIN_MAX);
}

// His fixed dice for this team this year, 0…1 (FNV hash of the ids, no RNG draw).
function joinRoll(G, p, tid){
  const s = `join|${p.id}|${G.year}|${tid}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

// "High" / "Medium" / "Low" / "Not interested" plus a colour, for a chance.
function joinInterest(chance){
  if (chance >= 0.8) return { label: "High", color: "#4ade80" };
  if (chance >= 0.55) return { label: "Medium", color: "#fbbf24" };
  if (chance >= 0.25) return { label: "Low", color: "#fb923c" };
  return { label: "Not interested", color: "#f87171" };
}

// The one-line reason behind his interest (2% under his ask is rounding, not "more money").
function joinReason(G, p, tid, payRatio){
  const gap = p.ovr - joinClubLevel(G, tid) - JOIN_GAP_FREE;
  if (gap > 2 && joinWinShare(T(G, tid)) < 0.45) return "wants a winner";
  if (gap > 2) return "wants a better team";
  if (payRatio != null && payRatio < 0.98) return "wants more money";
  if (agentChanceShift(G, p, tid) <= -0.02) return "his agent is unhappy with you";
  return "keen to sign";
}

// The verdict: { ok, chance, msg } — msg says why he declined, and whether money helps.
function willJoin(G, p, tid, payRatio, own){
  const chance = joinChance(G, p, tid, payRatio, own);
  const roll = joinRoll(G, p, tid);
  if (roll < chance) return { ok: true, chance };
  const more = roll < joinChance(G, p, tid, JOIN_BEST_PAY, own)
    ? " A better offer might change his mind." : " He won't sign here this year at any price.";
  return { ok: false, chance, msg: `${pname(p)} turns you down: ${joinReason(G, p, tid, payRatio)}.${more}` };
}
