/* ===== PLAYER FINDER (Dec 2026) =====
 * Same feature in all four Fance GM games. Kyle: lists showed the best players unless you
 * already knew a name, which is no help to a bad team. This adds a "Find players" sub-tab to
 * the College and Pro tabs (CollegeTab / ProTab in 10-ui-tabs.js):
 *   - filter by conference or division (or free agents in the pros), position group, age/class,
 *     name and minimum games;
 *   - read stats from THIS season, any past season on record (p.hist rows), or a whole career;
 *   - sort by "Impact" (lineValue: the same yardage/TD/tackle weighting the awards use) or by
 *     any single stat, so it doubles as conference / division stat leaders.
 * Pro tab also shows "Est. value" (05g-estvalue.js): your players' trade value, others' range.
 * "Hide ratings" is optional scouting-by-numbers: it hides OVR here and the rating rings,
 * scouting report and career arc on other teams' player pages (09-ui-pages.js). It is a device
 * preference in localStorage, never part of a save. Test: node tools/simtest.js (assembles).
 */

const FINDER_PREF_KEY = "pgfootball_finder_hide";   // "1" = hide other teams' ratings
const FINDER_PAGE = 60;                             // rows per "Show more"

// Whether "Hide ratings" is on. try/catch: private browsing can throw on localStorage.
function finderHideRatings(){
  try { return localStorage.getItem(FINDER_PREF_KEY) === "1"; } catch (e) { return false; }
}
function setFinderHideRatings(on){
  try { localStorage.setItem(FINDER_PREF_KEY, on ? "1" : "0"); } catch (e) { /* ignore */ }
}

// Position groups for the filter (GROUP() maps OT/OG/C → OL, DE/DT → DL, CB/S → DB, K/P → KP).
const FINDER_GROUPS = [
  ["all", "All positions"], ["QB", "QB"], ["RB", "RB"], ["WR", "WR"], ["TE", "TE"], ["OL", "O-line"],
  ["DL", "D-line"], ["LB", "LB"], ["DB", "DB"], ["KP", "K / P"],
];

// Stat columns: [key, header, title]. "imp" (Impact) is computed, the rest are line fields.
const FINDER_COLS = [
  ["imp", "Impact", "One-number season rating: yards, TDs, tackles, sacks, picks… (lineValue)"],
  ["g", "G", "Games"], ["py", "PaYd", "Passing yards"], ["ptd", "PaTD", "Passing TD"],
  ["ry", "RuYd", "Rushing yards"], ["rtd", "RuTD", "Rushing TD"], ["rec", "Rec", "Receptions"],
  ["rcy", "ReYd", "Receiving yards"], ["rctd", "ReTD", "Receiving TD"], ["tk", "Tkl", "Tackles"],
  ["sck", "Sck", "Sacks"], ["int", "Int", "Interceptions"], ["fgm", "FGM", "Field goals made"],
];

// Returns the player's stat line for "now", "career" or a year at this level, or null.
function finderLine(G, p, season, lvl){
  const t = T(G, p.tid);
  const liveHere = t && (t.pro ? "P" : "C") === lvl;
  if (season === "now") return liveHere ? p.st : null;
  if (season === "career") {
    const o = careerTotals(p, lvl);
    if (liveHere) Object.keys(p.st).forEach(k => { if (typeof p.st[k] === "number") o[k] = (o[k] || 0) + p.st[k]; });
    return o.g ? o : null;
  }
  const row = p.hist.find(r => r.y === season && r.lvl === lvl && !r.dnp);
  return row || null;
}

// Returns a stat value from a line; "imp" is the Impact rating (O-linemen: starts, as lineValue
// gives them nothing — they have no yards or tackles to count).
function finderVal(p, line, k){
  if (!line) return 0;
  if (k === "imp") return GROUP(p.pos) === "OL" ? (line.gs || 0) * 4 : Math.round(lineValue(line));
  return line[k] || 0;
}

// Returns [value, label] pairs for the season picker.
function finderSeasonOptions(G){
  const opts = [["now", `This season (${G.year})`]];
  const years = [...new Set(G.hist.map(h => h.y).filter(y => y < G.year))].sort((a, b) => b - a);
  years.slice(0, 8).forEach(y => opts.push([String(y), `${y} season`]));
  opts.push(["career", "Career (this level)"]);
  return opts;
}

// Returns [value, label] pairs for the "where" filter at this level.
function finderWhereOptions(G, pro){
  const opts = [["all", pro ? "Whole league" : "All of college"], ["mine", "My team"], ["others", "Other teams"]];
  if (pro) {
    opts.push(["fa", "Free agents"]);
    PRO_CONFS.forEach(c => {
      opts.push(["c:" + c, c]);
      PRO_DIVS.forEach(d => opts.push(["d:" + c + " " + d, `   ${c} ${d}`]));
    });
  } else {
    CONF_ORDER.forEach(c => opts.push(["c:" + c, G.confs[c].name]));
  }
  return opts;
}

// True when the player fits the "where" filter.
function finderWhereMatch(G, p, where){
  const t = T(G, p.tid);
  if (where === "all") return true;
  if (where === "mine") return p.tid === G.uid;
  if (where === "fa") return !!p.fa && !t;
  if (!t) return false;
  if (where === "others") return p.tid !== G.uid;
  if (where.startsWith("c:")) return t.conf === where.slice(2);
  return where === "d:" + t.conf + " " + t.div;
}

// The players this tab can show: everyone at the level, plus pro free agents.
function finderPool(G, pro){
  const pool = pro ? proPlayers(G) : colPlayers(G);
  if (!pro) return pool;
  const fas = Object.values(G.players).filter(p => p.fa && !p.ret && p.tid == null);
  return pool.concat(fas);
}

// The number a row sorts by (bigger first) for the chosen sort.
function finderSortKey(G, row, sort){
  if (sort === "ovr") return row.p.ovr;
  if (sort === "age") return -row.p.age;
  if (sort === "est") return finderEstKey(G, row.p);
  return finderVal(row.p, row.line, sort);
}

// Returns the filtered, sorted rows [{p, line}] for the filters f.
function finderRows(G, pro, f){
  const lvl = pro ? "P" : "C";
  const season = f.season === "now" || f.season === "career" ? f.season : Number(f.season);
  const q = f.q.trim().toLowerCase();
  const [ageLo, ageHi] = { all: [0, 99], y: [0, 23], m: [24, 28], o: [29, 99] }[f.age];
  const rows = [];
  finderPool(G, pro).forEach(p => {
    if (p.ret || p.recruit) return;
    if (f.grp !== "all" && GROUP(p.pos) !== f.grp) return;
    if (p.age < ageLo || p.age > ageHi) return;
    if (q && !pname(p).toLowerCase().includes(q)) return;
    if (!finderWhereMatch(G, p, f.where)) return;
    const line = finderLine(G, p, season, lvl);
    if ((line ? line.g || 0 : 0) < f.minG) return;
    if (!line && season !== "now") return;   // nothing on record that year
    rows.push({ p, line });
  });
  const key = row => finderSortKey(G, row, f.sort);
  rows.sort((a, b) => key(b) - key(a));
  return rows;
}

// One line on another team's player page: the estimated range and what each side says.
function EstValueLine({ G, p }){
  const e = estValue(G, p);
  const form = e.perf != null ? ` · on form ~${e.perf.toFixed(0)}` : " · too few games to judge form";
  return (
    <div className="text-xs mt-1.5 text-emerald-200/90"
      title="Trade value (same scale as the trade screen). Ratings = value of what you see of him. On form = value of the rating his per-game Impact suggests. More games → form counts more.">
      📊 Est. trade value {estRangeText(e)}
      <span className="text-slate-400"> · ratings ~{e.scout.toFixed(0)}{form}</span>
    </div>
  );
}

// The Est. value cell: true trade value for my own players, the estimated range for others.
function finderEstText(G, p){
  if (!estApplies(G, p)) return "–";
  if (p.tid === G.uid) return playerVal(p).toFixed(0);
  return estRangeText(estValue(G, p));
}

// Sort key for "Est. value": true value for my players, the middle of the range for others.
function finderEstKey(G, p){
  if (!estApplies(G, p)) return -1;
  return p.tid === G.uid ? playerVal(p) : estValue(G, p).mid;
}

// One labelled <select>.
function FinderPick({ label, value, onChange, opts }){
  return (
    <label className="text-[10px] uppercase tracking-wider text-slate-400 flex flex-col gap-0.5">{label}
      <select value={value} onChange={e => onChange(e.target.value)}
        className="bg-[#0b111e] border border-[#26324f] rounded-lg px-2 py-1.5 text-xs normal-case tracking-normal text-slate-200">
        {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

// The filter card above the table.
function FinderFilters({ G, pro, f, set, hide, setHide }){
  const sorts = FINDER_COLS.map(([k, h, title]) => [k, k === "imp" ? "Impact" : title]);
  if (!hide) sorts.push(["ovr", "OVR"]);
  if (pro) sorts.push(["est", "Est. trade value"]);
  sorts.push(["age", "Youngest"]);
  return (
    <Card>
      <div className="flex flex-wrap gap-2 items-end">
        <input value={f.q} onChange={e => set("q", e.target.value)} placeholder="Name (optional)…"
          className="flex-1 min-w-[140px] bg-[#0b111e] border border-[#26324f] rounded-lg px-3 py-2 text-sm" />
        <FinderPick label="Where" value={f.where} onChange={v => set("where", v)} opts={finderWhereOptions(G, pro)} />
        <FinderPick label="Position" value={f.grp} onChange={v => set("grp", v)} opts={FINDER_GROUPS} />
        <FinderPick label="Age" value={f.age} onChange={v => set("age", v)}
          opts={[["all", "Any"], ["y", "23 & under"], ["m", "24–28"], ["o", "29+"]]} />
        <FinderPick label="Stats from" value={f.season} onChange={v => set("season", v)} opts={finderSeasonOptions(G)} />
        <FinderPick label="Sort by" value={f.sort} onChange={v => set("sort", v)} opts={sorts} />
        <FinderPick label="Min games" value={String(f.minG)} onChange={v => set("minG", Number(v))}
          opts={[["0", "Any"], ["1", "1+"], ["4", "4+"], ["8", "8+"], ["12", "12+"]]} />
      </div>
      <label className="flex items-center gap-1.5 text-xs text-slate-300 mt-2"
        title="Scout by stats: hide OVR and other teams' rating rings, scouting reports and career arcs">
        <input type="checkbox" checked={hide} onChange={e => setHide(e.target.checked)} /> Hide ratings (scout by stats)
      </label>
    </Card>
  );
}

// One table row.
function FinderRow({ G, p, line, sort, hide, pro }){
  const t = T(G, p.tid);
  const sv = seen(G, p);
  return (
    <tr className={p.tid === G.uid ? "bg-white/5" : ""}>
      <td className="l"><PLink p={p} /></td>
      <td className="l">{t ? <Badge t={t} size={16} /> : <span className="text-slate-500">FA</span>}</td>
      <td>{p.pos}</td>
      <td>{!pro && p.cls != null ? CLS[p.cls] : p.age}</td>
      {!hide && <td>{sv.ovr}{sv.exact ? "" : "?"}</td>}
      {FINDER_COLS.map(([k]) => (
        <td key={k} className={sort === k ? "font-bold acc" : ""}>{line ? finderVal(p, line, k) || "–" : "–"}</td>
      ))}
      {pro && <td className={cx("whitespace-nowrap", sort === "est" ? "font-bold acc" : "text-slate-300")}>{finderEstText(G, p)}</td>}
    </tr>
  );
}

// The "Find players" sub-tab. pro = true for the Pro tab, false for College.
function PlayerFinder({ pro }){
  const G = useUI().G;
  const [f, setF] = useState({ q: "", where: "all", grp: "all", age: "all", season: "now", sort: "imp", minG: 1 });
  const [hide, setHideState] = useState(finderHideRatings());
  const [shown, setShown] = useState(FINDER_PAGE);
  const set = (k, v) => { setF(prev => Object.assign({}, prev, { [k]: v })); setShown(FINDER_PAGE); };
  const setHide = on => { setFinderHideRatings(on); setHideState(on); if (on && f.sort === "ovr") set("sort", "imp"); };
  const rows = useMemo(() => finderRows(G, pro, f), [G, G.week, G.year, G.phase, pro, f]);
  return (
    <div className="space-y-3">
      <FinderFilters G={G} pro={pro} f={f} set={set} hide={hide} setHide={setHide} />
      <div className="text-xs text-slate-400 px-1">{rows.length} players · tap a name for season-by-season stats and transactions</div>
      <Card pad={false}>
        <div className="overflow-x-auto"><table className="st tnum">
          <thead><tr>
            <th className="l">Player</th><th className="l">Team</th><th>Pos</th><th>{pro ? "Age" : "Class"}</th>
            {!hide && <th>OVR</th>}
            {FINDER_COLS.map(([k, h, title]) => <th key={k} title={title} className={f.sort === k ? "acc" : ""}>{h}</th>)}
            {pro && <th title="Trade value: yours exact, others an estimated range from ratings you can see + on-field form" className={f.sort === "est" ? "acc" : ""}>Est. value</th>}
          </tr></thead>
          <tbody>{rows.slice(0, shown).map(({ p, line }) => (
            <FinderRow key={p.id} G={G} p={p} line={line} sort={f.sort} hide={hide} pro={pro} />
          ))}</tbody>
        </table></div>
      </Card>
      {rows.length > shown && <Btn onClick={() => setShown(shown + FINDER_PAGE)}>Show more ({rows.length - shown} left)</Btn>}
    </div>
  );
}
