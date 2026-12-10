/* ============================================================================
   Gold Plan card for the Draft centre (pro careers). Pure display: reads G.goldResult,
   which `goldDraftOrder` (05k-goldplan.js) writes when the draft order is set.
   Shown from the end of the season until the next one starts, only if the rule was on.
   ============================================================================ */

// One line of the side table, e.g. "1. KC 3 wins after wk 12". Returns a JSX span.
function GoldRow({ G, r, rank }){
  const t = T(G, r.id);
  const note = r.out == null ? "never out" : `${r.gold} win${r.gold === 1 ? "" : "s"} after wk ${r.out}`;
  return <span className={r.id === G.uid ? "text-emerald-300" : ""}>{rank}. {t.abbr} {note}</span>;
}

// "2nd" / "3rd" / "4th" for the "would have picked ..." line.
function ordinalPick(n){ return n + (n === 2 ? "nd" : n === 3 ? "rd" : "th"); }

function GoldPlanCard(){
  const ui = useUI(), G = ui.G, res = G.goldResult;
  if (!res || res.y !== G.year || G.phase !== "off" || !res.table.length) return null;
  const top = T(G, res.table[0].id);
  const verdict = res.from === 1 ? "had the worst record and won it anyway" : `would have picked ${ordinalPick(res.from)} on record alone`;
  return <div className="card p-3 mb-3 text-sm">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-1">
      <span className="text-slate-400">Gold Plan</span>
      <span className={res.table[0].id === G.uid ? "text-emerald-300 font-medium" : "font-medium"}>{tname(top)}</span>
      <span className="text-slate-400">{verdict}</span>
    </div>
    <div className="text-xs text-slate-500 flex flex-wrap gap-x-3">
      {res.table.slice(0, 6).map((r, i) => <GoldRow key={r.id} G={G} r={r} rank={i + 1} />)}
    </div>
    <div className="text-[11px] text-slate-500 mt-1">Clubs that missed the playoffs pick in order of the wins they earned after going out of the race.</div>
  </div>;
}
