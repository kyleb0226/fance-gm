/* ===== 05j-agents.js =====
 * Player agents (pro careers only). Engine here; AgentLine is in 11d-ui-depth.js. The user's
 * offers are recorded in negotiate() (05d), the one-click signings (11-ui-office), releases
 * (10-ui-tabs) and the holdout story event (06-events); the yearly fade is in advanceOff.
 */
// ===== PLAYER AGENTS (Dec 2026) =====
// Every player has a named agent, and each agent has many clients across the league. Agents
// remember how YOUR club treats their clients: lowball offers and releases sour them, fair or
// generous signings warm them, and it fades back toward neutral each season. The relationship
// nudges your chance of signing the agent's OTHER clients (see WILL HE JOIN?) and what they ask.
// Same block, names and wording in all four games. AI clubs are never affected.
//   - Who represents a player is a hash of his id: nothing is stored on players, no RNG draw.
//   - The save only holds your relationship numbers:
//     G.agentRel = { club, season, v: {agent: -100…100}, done: {playerId: [worst, best]} }
// Test: node tools/simtest.js agents
const AGENT_NAMES = [
  "Marco Bellini", "Dana Whitlock", "Sven Aalberg", "Priya Raman", "Tony Marchetti", "Ines Carvalho",
  "Gordon Pike", "Yuki Tanabe", "Leon Fischer", "Rosa Delgado", "Mikhail Orlov", "Claire Dubois",
  "Sam Okafor", "Henrik Vass", "Nadia Haddad", "Frank Mulroney", "Lucia Ferri", "Pieter de Wolf",
  "Ange Moreau", "Carl Brandt", "Teresa Quintana", "Viktor Sorin", "Maya Lindqvist", "Joe Castellano",
  "Amir Soltani", "Beth Harrington", "Rafael Pinto", "Greta Holm", "Dmitri Kovac", "Olu Adeyemi",
  "Nils Eriksen", "Paula Moretti", "Hugh Callahan", "Sofia Anand", "Bruno Keller", "Jade Mercer",
];
// Styles only scale how an agent REACTS, so a neutral relationship changes no price.
//   sour / warm: how hard a bad / good deal lands. chance / price: how far the relationship
//   moves the signing chance / the ask. forget: share of it that fades each season.
//   pay: how much money itself moves his client (offers above or below the ask).
const AGENT_STYLES = {
  hard:  { label: "Hard bargainer", blurb: "Takes a low offer badly and prices it in.",
           sour: 1.5, warm: 0.75, chance: 1.0, price: 1.25, forget: 0.25, pay: 1.0 },
  loyal: { label: "Loyal", blurb: "Remembers who treated clients well, for a long time.",
           sour: 1.0, warm: 1.25, chance: 1.25, price: 0.75, forget: 0.15, pay: 1.0 },
  money: { label: "Money first", blurb: "History matters less than the number on the table.",
           sour: 1.0, warm: 1.0, chance: 0.6, price: 1.0, forget: 0.35, pay: 1.25 },
};
const AGENT_STYLE_KEYS = ["hard", "loyal", "money"];
const AGENT_REL_MAX = 100;     // relationship runs from -100 (sour) to +100
const AGENT_CHANCE_K = 0.2;    // a full relationship moves the signing chance 20 points (x style)
const AGENT_PRICE_K = 0.08;    // ...and the asking money 8% (x style): at most 10% either way
const AGENT_LOWBALL = 0.92;    // an offer under 92% of the ask is a lowball
const AGENT_FAIR = 0.98;       // signing at 98%+ of the ask is fair (2% under is rounding)
const AGENT_RELEASE = 25;      // cutting a client loose costs this much goodwill
const AGENT_FADED = 3;         // anything smaller than this is forgotten at the season's end

// Which club's treatment is being remembered, and the season it is.
function agentClub(G) { return G.uid; }
function agentSeason(G) { return G.year; }

// FNV hash of a string, as the agent dice (not the game's RNG).
function agentHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// The style of agent number i.
function agentStyle(i) { return AGENT_STYLES[AGENT_STYLE_KEYS[i % AGENT_STYLE_KEYS.length]]; }

// His agent: { i, name, style }.
function agentOf(p) {
  const i = agentHash("agent|" + p.id) % AGENT_NAMES.length;
  return { i, name: AGENT_NAMES[i], style: agentStyle(i) };
}

// Keeps a relationship number inside its limits.
function agentClamp(v) { return Math.max(-AGENT_REL_MAX, Math.min(AGENT_REL_MAX, v)); }

// Your club's book of relationships, or null if there is none yet. A manager who moves to a new
// club starts from neutral there.
function agentBook(G) {
  const book = G.agentRel;
  return book && book.club === agentClub(G) ? book : null;
}

// The same book, created if needed and with this season's deal list.
function agentBookForWrite(G) {
  if (!agentBook(G)) G.agentRel = { club: agentClub(G), season: agentSeason(G), v: {}, done: {} };
  const book = G.agentRel;
  if (book.season !== agentSeason(G)) { book.season = agentSeason(G); book.done = {}; }
  return book;
}

// Your relationship with his agent, as shown on screen.
function agentRelation(G, p) {
  const book = agentBook(G);
  return (book && book.v[agentOf(p).i]) || 0;
}

// The relationship as it applies to HIM: his own deals this season are left out, so a
// negotiation never moves its own goalposts. They count with the agent's other clients.
function agentRelationFor(G, p) {
  const book = agentBook(G);
  if (!book) return 0;
  const own = book.season === agentSeason(G) && book.done[p.id];
  const mine = own ? own[0] + own[1] : 0;
  return agentClamp(agentRelation(G, p) - mine);
}

// Books one good (+) or bad (-) deal. A player counts at most once each way per season, so
// repeating the same offer or re-signing him over and over can't farm goodwill.
function agentRecord(G, p, delta) {
  const book = agentBookForWrite(G);
  const agent = agentOf(p);
  const scaled = Math.round(delta * (delta < 0 ? agent.style.sour : agent.style.warm));
  const was = book.done[p.id] || [0, 0];
  const now = [Math.min(was[0], scaled), Math.max(was[1], scaled)];
  const change = now[0] + now[1] - was[0] - was[1];
  if (!change) return;
  book.done[p.id] = now;
  const value = agentClamp((book.v[agent.i] || 0) + change);
  if (value) book.v[agent.i] = value;
  else delete book.v[agent.i];
}

// Call after every offer YOU make. ratio = offer ÷ his ask; signed = did he agree.
function agentOffer(G, p, ratio, signed) {
  if (ratio < AGENT_LOWBALL) {
    // 10 points for a small lowball, rising to 35 at 20% under
    agentRecord(G, p, -(10 + Math.min(25, (AGENT_LOWBALL - ratio) * 200)));
  } else if (signed && ratio >= AGENT_FAIR) {
    // 10 points for a fair deal, rising to 25 at 30% over
    agentRecord(G, p, 10 + Math.min(15, Math.max(0, ratio - 1) * 50));
  }
}

// Call when YOU release one of an agent's clients.
function agentRelease(G, p) { agentRecord(G, p, -AGENT_RELEASE); }

// At the turn of a season every relationship drifts back toward neutral.
function agentsSeasonDrift(G) {
  const book = agentBook(G);
  if (!book) return;
  Object.keys(book.v).forEach(i => {
    const kept = Math.trunc(book.v[i] * (1 - agentStyle(Number(i)).forget));
    if (Math.abs(kept) < AGENT_FADED) delete book.v[i];
    else book.v[i] = kept;
  });
  book.done = {};
}

// How much the relationship adds to (or takes from) the chance he joins teamId.
function agentChanceShift(G, p, teamId) {
  if (teamId !== agentClub(G)) return 0;
  return AGENT_CHANCE_K * (agentRelationFor(G, p) / AGENT_REL_MAX) * agentOf(p).style.chance;
}

// How strongly money itself moves him when teamId is bidding.
function agentPayLever(G, p, teamId) { return teamId === agentClub(G) ? agentOf(p).style.pay : 1; }

// What to multiply his asking money by when he deals with you (1 = no change).
function agentAskMult(G, p) {
  return 1 - AGENT_PRICE_K * (agentRelationFor(G, p) / AGENT_REL_MAX) * agentOf(p).style.price;
}

// "Very good" … "Sour" for a relationship number.
function agentMood(rel) {
  if (rel >= 45) return "Very good";
  if (rel >= 12) return "Good";
  if (rel > -12) return "Neutral";
  if (rel > -45) return "Strained";
  return "Sour";
}

// " · asks 5% more" when the relationship moves his price, else "".
function agentAskNote(G, p) {
  const pct = Math.round((agentAskMult(G, p) - 1) * 100);
  if (!pct) return "";
  return ` · asks ${Math.abs(pct)}% ${pct > 0 ? "more" : "less"}`;
}
