// ===== WEEKLY CHALLENGE =====
// The same pro club, problem and goal for everyone in a given week (shared/weekly.js has the
// week seed, result text and UI). One regular season; saved apart from the save slots under
// "pgweekly_slot". Pro only: one season is too short for college recruiting to matter.
// Harness: node football/tools/simtest.js weekly
const WEEKLY_KEY = "pgweekly_slot";

const WEEKLY_PROBLEMS = [
  { id: "qb", name: "Quarterback crisis",
    text: "Your best quarterback is hurt for 8 weeks, and your two next best players for 4." },
  { id: "injuries", name: "Injury crisis",
    text: "Your five best players are hurt for the first 6 weeks." },
  { id: "firesale", name: "Fire sale",
    text: "Ownership has traded your three best players to a division rival." },
];

// Builds the week's untouched world with `teamId` in charge. The same week always gives the
// same rosters, whichever club you run.
function weeklyWorld(week, teamId) {
  const seed = PGMWeekly.seedFor(week, "football");
  const G = PGMWeekly.withSeed(seed, () => {
    _rng = Math.random;   // point the game's generator at the seeded Math.random
    return newGame({ team: teamId, name: "Coach" });
  });
  _rng = Math.random;     // back to the real Math.random for the season itself
  return G;
}

// The week's club comes from the weaker half of that week's world, so there is something to
// overcome. Returns { id, name }; cached because the menu asks on every redraw.
const weeklyClubs = {};
function weeklyClub(week) {
  if (!weeklyClubs[week]) {
    const probe = weeklyWorld(week, STUBS.pro[0].id);
    const weakestFirst = probe.pro
      .slice()
      .sort((a, b) => teamOvr(probe, a) - teamOvr(probe, b) || a.id - b.id);
    const weakerHalf = weakestFirst.slice(0, Math.ceil(weakestFirst.length / 2));
    const team = PGMWeekly.pickFor(week, "football", "club", weakerHalf);
    weeklyClubs[week] = { id: team.id, name: tname(team) };
  }
  return weeklyClubs[week];
}

// What the menu card shows.
function weeklyBrief(week) {
  const problem = PGMWeekly.pickFor(week, "football", "problem", WEEKLY_PROBLEMS);
  return {
    week, team: weeklyClub(week).name, problemName: problem.name, problemText: problem.text,
    problemId: problem.id,
    goalText: "A number of regular-season wins (shown when you start)",
  };
}

// Applies the week's problem to the user's club.
function weeklyHandicap(G, problemId) {
  const best = rosterOf(G, G.uid).slice().sort((a, b) => b.ovr - a.ovr || a.id - b.id);
  if (problemId === "qb") {
    const starter = best.find(p => p.pos === "QB");
    starter.inj = 8;
    best.filter(p => p !== starter).slice(0, 2).forEach(p => { p.inj = 4; });
  }
  if (problemId === "injuries") best.slice(0, 5).forEach(p => { p.inj = 6; });
  if (problemId === "firesale") {
    const me = T(G, G.uid);
    const rival = G.pro
      .filter(t => t.id !== me.id && t.conf === me.conf && t.div === me.div)
      .sort((a, b) => teamOvr(G, b) - teamOvr(G, a) || a.id - b.id)[0];
    best.slice(0, 3).forEach(p => moveP(G, p, rival.id));
  }
  G._ovr = {};   // cached team ratings are stale now
}

// Regular-season games on a pro club's schedule.
function weeklyGames(G, teamId) {
  return G.ps.filter(g => g.w <= PRO_WEEKS && (g.h === teamId || g.a === teamId)).length;
}

// Wins to reach. The full roster's league rank gives an expected win share (70% for the best
// club down to 25% for the worst); the goal is one win under that, to allow for the problem.
function weeklyTarget(G) {
  const mine = teamOvr(G, T(G, G.uid));
  const rank = 1 + G.pro.filter(t => teamOvr(G, t) > mine).length;
  const winShare = 0.70 - 0.45 * (rank - 1) / (G.pro.length - 1);
  return Math.max(3, Math.round(weeklyGames(G, G.uid) * winShare) - 1);
}

// Builds this week's career. The same week always gives the same world.
function weeklyNewGame(week, attempt) {
  const brief = weeklyBrief(week);
  const G = weeklyWorld(week, weeklyClub(week).id);
  const target = weeklyTarget(G);
  // The handicap draws nothing at random, so it needs no seed.
  weeklyHandicap(G, brief.problemId);
  G.weekly = {
    sport: "football", week, attempt, clubId: G.uid, team: brief.team, target,
    problemName: brief.problemName, problemText: brief.problemText,
    goalText: `Win at least ${target} of ${weeklyGames(G, G.uid)} regular-season games`,
    result: null,
  };
  return G;
}

// "7-10" or "7-9-1".
function weeklyRecord(t) {
  const ties = t.t ? "-" + t.t : "";
  return `${t.w}-${t.l}${ties}`;
}

// Locks the result when the pro regular season ends. Called by simWeek.
function weeklyJudge(G) {
  const w = G.weekly;
  if (!w || w.result) return;
  const club = T(G, w.clubId);
  const stayed = G.uid === w.clubId;
  const met = stayed && club.w >= w.target;
  const line = stayed ? `went ${weeklyRecord(club)}` : "left the club";
  const quality = stayed ? club.w / weeklyGames(G, club.id) : 0;
  w.result = { met, line, score: PGMWeekly.score(met, quality), attempt: w.attempt };
  PGMWeekly.saveResult(w.sport, w.week, w.result);
}

// One line for the banner while the season is on.
function weeklyProgress(G) {
  const club = T(G, G.weekly.clubId);
  return club.w + club.l ? `Now ${weeklyRecord(club)}` : "The season has not started";
}

// The challenge's own storage, in the same database as the save slots but outside the index.
async function weeklySave(G) {
  await idb("readwrite", s => s.put(JSON.stringify(stripForSave(G)), WEEKLY_KEY));
}
async function weeklyLoad() {
  const raw = await idb("readonly", s => s.get(WEEKLY_KEY));
  return raw ? migrate(JSON.parse(raw)) : null;
}

// The menu card: builds a new attempt or reloads the saved one, then hands G to onPlay.
function WeeklyEntry({ onPlay }) {
  const [busy, setBusy] = useState(false);
  if (typeof PGMWeekly === "undefined") return null;   // only present in a build (shared/weekly.js)
  const brief = weeklyBrief(PGMWeekly.weekId());
  const start = () => {
    setBusy(true);
    // Let "Building…" paint before the world generator takes over the page.
    setTimeout(() => {
      const attempt = PGMWeekly.startAttempt("football", brief.week);
      onPlay(weeklyNewGame(brief.week, attempt));
    }, 30);
  };
  const failed = () => alert("No saved attempt found.");
  const resume = () => weeklyLoad().then(g => (g ? onPlay(g) : failed())).catch(failed);
  return <PGMWeekly.Card sport="football" brief={brief} busy={busy} onStart={start} onResume={resume} />;
}
