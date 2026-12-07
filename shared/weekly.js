/* Fance GM — Weekly Challenge, the part all four games share.
 *
 * Every week each game offers one challenge: a fixed club, a fixed problem and a clear goal for
 * one season. The setup is seeded from the ISO week, so everyone gets the same one with no server.
 *
 * How it fits in: build.js inlines this file into each game's index.html. Each game has its own
 * "WEEKLY CHALLENGE" section that builds the seeded setup and judges the season; this file holds
 * the week/seed maths, the result text and the two bits of UI (menu card and in-game banner).
 *
 * Saves: the challenge career is stored under a "pgweekly_" key of the game's own, never in a
 * save slot or slot list, so existing saves are never touched.
 *
 * Test: node <game>/tools/simtest.js weekly
 */
(function (root) {
  // ===== WEEK AND SEED =====

  /** ISO-8601 week of a date (the week starts Monday), e.g. "2026-W50". Uses UTC. */
  function weekId(date) {
    const d = date ? new Date(date.getTime()) : new Date();
    const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    // ISO rule: a week belongs to the year that holds its Thursday.
    const weekday = day.getUTCDay() || 7;
    day.setUTCDate(day.getUTCDate() + 4 - weekday);
    const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
    const week = Math.ceil(((day.getTime() - yearStart) / 86400000 + 1) / 7);
    return day.getUTCFullYear() + "-W" + String(week).padStart(2, "0");
  }

  /** 32-bit FNV-1a hash of a string. */
  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /** The seed for one game in one week. */
  function seedFor(week, sport) {
    return hash("fance-gm-weekly|" + week + "|" + sport);
  }

  /** A small seeded random generator (mulberry32): returns a function like Math.random. */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Run `build` with Math.random replaced by the seeded generator, then put it back.
   * The games draw from Math.random all through world generation, so this is what makes
   * the same week produce the same world. Only the setup is seeded, never the season.
   */
  function withSeed(seed, build) {
    const real = root.Math.random;
    root.Math.random = rng(seed);
    try {
      return build();
    } finally {
      root.Math.random = real;
    }
  }

  /** Pick one entry of a list for this week; `salt` keeps separate choices independent. */
  function pickFor(week, sport, salt, list) {
    return list[hash(week + "|" + sport + "|" + salt) % list.length];
  }

  // ===== THIS DEVICE'S ATTEMPTS =====
  // A tiny record per game: { week, attempts, result }. Not a save; safe to delete.

  const recordKey = sport => "pgweekly_record_" + sport;

  function readRecord(sport) {
    try {
      return JSON.parse(root.localStorage.getItem(recordKey(sport))) || null;
    } catch (e) {
      return null;
    }
  }

  function writeRecord(sport, record) {
    try {
      root.localStorage.setItem(recordKey(sport), JSON.stringify(record));
    } catch (e) { /* storage full or blocked: the challenge still plays */ }
  }

  /** Count a new attempt at this week's challenge and return its number (1, 2, …). */
  function startAttempt(sport, week) {
    const old = readRecord(sport);
    const same = old && old.week === week;
    const attempts = same ? old.attempts + 1 : 1;
    writeRecord(sport, { week, attempts, result: same ? old.result : null });
    return attempts;
  }

  /** Remember a finished attempt if it is the best one this week. */
  function saveResult(sport, week, result) {
    const old = readRecord(sport);
    const record = old && old.week === week ? old : { week, attempts: result.attempt, result: null };
    if (!record.result || result.score > record.result.score) record.result = result;
    writeRecord(sport, record);
  }

  // ===== RESULT TEXT =====

  const ICONS = { soccer: "⚽", baseball: "⚾", hockey: "🏒", football: "🏈" };

  /**
   * A short code for a result, e.g. "SOC-2650-W-0912-1":
   * game, year+week, Won/Lost the goal, score, attempt.
   */
  function resultCode(weekly) {
    const sport = weekly.sport.slice(0, 3).toUpperCase();
    const when = weekly.week.slice(2, 4) + weekly.week.slice(6);
    const outcome = weekly.result.met ? "W" : "L";
    const score = String(weekly.result.score).padStart(4, "0");
    return [sport, when, outcome, score, weekly.result.attempt].join("-");
  }

  /** The text a player copies and sends to friends. `weekly` is the finished G.weekly. */
  function shareText(weekly) {
    const r = weekly.result;
    const verdict = r.met ? "✅ Goal met" : "❌ Goal missed";
    return [
      ICONS[weekly.sport] + " Fance GM Weekly " + weekly.week,
      weekly.team + ": " + weekly.problemName,
      "Goal: " + weekly.goalText,
      verdict + " — " + r.line,
      "Score " + r.score + " · attempt " + r.attempt,
      "Code " + resultCode(weekly),
    ].join("\n");
  }

  /**
   * One score scale for all four games, so results compare: 500 for meeting the goal, plus
   * up to 500 for how good the season was. `quality` is 0 (worst possible) to 1 (best).
   */
  function score(met, quality) {
    const q = Math.max(0, Math.min(1, quality));
    return (met ? 500 : 0) + Math.round(q * 500);
  }

  function copyText(text) {
    const clip = root.navigator && root.navigator.clipboard;
    if (clip && clip.writeText) return clip.writeText(text).then(() => true, () => false);
    return Promise.resolve(false);
  }

  // ===== UI (React, written without JSX so it works inside every game) =====

  const el = (...args) => root.React.createElement(...args);

  const BOX = {
    border: "1px solid #b7892b", borderRadius: 12, padding: 12, margin: "8px 0",
    background: "rgba(251,191,36,.08)", color: "#eaf0ff", textAlign: "left", fontSize: 13,
  };
  const BUTTON = {
    padding: "7px 12px", borderRadius: 8, border: 0, background: "#fbbf24", color: "#1f1600",
    fontWeight: 700, cursor: "pointer", marginRight: 8, marginTop: 8,
  };
  const QUIET = { ...BUTTON, background: "#26324d", color: "#eaf0ff" };
  const MUTED = { color: "#a9b6d3" };

  /** The copy button plus the text itself, so it can be selected by hand if copying fails. */
  function ShareBlock({ weekly }) {
    const [copied, setCopied] = root.React.useState("");
    const text = shareText(weekly);
    const copy = () => copyText(text).then(ok => setCopied(ok ? "Copied" : "Select the text and copy it"));
    const style = {
      whiteSpace: "pre-wrap", userSelect: "all", WebkitUserSelect: "all", margin: "8px 0 0",
      padding: 8, borderRadius: 8, background: "#0b1220", fontSize: 12,
    };
    return el("div", null,
      el("pre", { style }, text),
      el("button", { style: BUTTON, onClick: copy }, "Copy result"),
      el("span", { style: MUTED }, copied));
  }

  /**
   * The card on a game's main menu.
   * Props: brief { week, team, problemName, problemText, goalText }, sport,
   *        onStart(), onResume(), busy (the world is being built)
   */
  function Card({ brief, sport, onStart, onResume, busy }) {
    const record = readRecord(sport);
    // The record is written when an attempt starts, so its week is the saved attempt's week.
    const hasRun = !!record;
    const resumeLabel = hasRun && record.week !== brief.week ? "Finish " + record.week : "Resume";
    const mine = record && record.week === brief.week ? record : null;
    const restart = () => {
      if (!hasRun || root.confirm("Start over? The attempt in progress is replaced. Your saves are not touched.")) {
        onStart();
      }
    };
    const best = mine && mine.result;
    return el("div", { style: BOX },
      el("div", { style: { fontWeight: 800, fontSize: 15 } }, "🏆 Weekly Challenge · " + brief.week),
      el("div", { style: { fontWeight: 700, marginTop: 4 } }, brief.team + ": " + brief.problemName),
      el("div", { style: MUTED }, brief.problemText),
      el("div", { style: { marginTop: 4 } }, "Goal: " + brief.goalText),
      best && el("div", { style: { marginTop: 6 } },
        "Your best: " + (best.met ? "✅ " : "❌ ") + best.line + " · score " + best.score),
      el("div", null,
        hasRun && el("button", { style: BUTTON, onClick: onResume, disabled: busy }, resumeLabel),
        el("button", { style: hasRun ? QUIET : BUTTON, onClick: restart, disabled: busy },
          busy ? "Building…" : hasRun ? "Start over" : "Play this week")),
      el("div", { style: { ...MUTED, fontSize: 11, marginTop: 6 } },
        "Same club and problem for everyone this week. Kept apart from your saves."));
  }

  /** The strip shown while playing a challenge. Props: weekly (G.weekly), progress (one line). */
  function Banner({ weekly, progress }) {
    const [open, setOpen] = root.React.useState(true);
    const done = !!weekly.result;
    const title = "🏆 Weekly " + weekly.week + " · " + weekly.problemName;
    return el("div", { style: BOX },
      el("div", { style: { fontWeight: 800, cursor: "pointer" }, onClick: () => setOpen(!open) },
        title + (open ? " ▾" : " ▸")),
      open && el("div", null,
        el("div", { style: MUTED }, weekly.problemText),
        el("div", null, "Goal: " + weekly.goalText),
        !done && progress && el("div", { style: MUTED }, progress),
        done && el(ShareBlock, { weekly })));
  }

  root.PGMWeekly = {
    weekId, hash, seedFor, rng, withSeed, pickFor, score,
    readRecord, startAttempt, saveResult, resultCode, shareText,
    Card, Banner,
  };
})(typeof window !== "undefined" ? window : globalThis);
