/* ----------------------------- league rule votes (UI) ----------------------------- */
// Same cards as the other Fance GM games: the ballot at the top of the offseason
// Office screen, the results with a club-by-club roll call, and the history.
function VoteRollCall({ G, it }){
  if (!it.votes) return <div className="text-xs text-slate-500 mt-1">The club-by-club roll call is only kept for recent votes.</div>;
  const me = voteUserId(G), ids = v => Object.keys(it.votes).filter(id => it.votes[id] === v).map(Number);
  const chip = id => <span key={id} className={cx("inline-block px-1.5 py-0.5 rounded text-[10px] mr-1 mb-1", id === me ? "bg-acc text-slate-950 font-bold" : "bg-[#1a2540] text-slate-300")}>{voteAbbr(G, id)}</span>;
  const row = (lab, v, cls) => { const xs = ids(v); return xs.length ? <div className="mt-1"><div className={cx("text-[10px] font-semibold uppercase tracking-wide mb-0.5", cls)}>{lab} · {xs.length}</div>{xs.map(chip)}</div> : null; };
  return <div className="mt-1">{row("Yes", 1, "text-emerald-400")}{row("No", 0, "text-rose-400")}{row("Didn't vote", null, "text-slate-500")}</div>;
}
function VoteResultRow({ G, it }){
  const [roll, setRoll] = useState(false), tot = Math.max(1, it.yes + it.no + it.abst);
  const mine = it.user === true ? "Yes" : it.user === false ? "No" : "didn't vote";
  return <div className="py-2 border-b border-[#26324f] last:border-0">
    <div className="flex items-start gap-2">
      <span className={cx("text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0", it.passed ? "bg-emerald-500 text-slate-950" : "bg-rose-500/80 text-white")}>{it.passed ? "PASSED" : "FAILED"}</span>
      <div className="flex-1 min-w-0"><div className="text-sm font-semibold">{it.title}</div><div className="text-xs text-slate-400">{voteValText(it.k, it.from)} → {voteValText(it.k, it.to)} · you: {mine}{it.mine ? " · your proposal" : ""}{it.lobby ? ` · you lobbied ${it.lobby.n}× ${it.lobby.dir > 0 ? "for" : "against"}` : ""}</div></div>
      <div className="text-sm font-bold tnum shrink-0">{it.yes}–{it.no}</div>
    </div>
    <div className="relative h-2 rounded bg-rose-500/40 mt-1.5 overflow-hidden">
      <div className="absolute inset-y-0 left-0 bg-emerald-500" style={{ width: it.yes / tot * 100 + "%" }} />
      <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: it.need / tot * 100 + "%" }} title={`${it.need} needed`} />
    </div>
    <div className="flex justify-between text-[10px] text-slate-500 mt-0.5"><span>{it.need} of {tot} needed (two-thirds)</span><button className="link" onClick={() => setRoll(r => !r)}>{roll ? "Hide" : "How the clubs voted"}</button></div>
    {roll && <VoteRollCall G={G} it={it} />}
  </div>;
}
function VoteHistoryList({ G }){
  const hist = (G.voteHistory || []).slice().reverse();
  if (!hist.length) return <div className="text-xs text-slate-500">No votes held yet.</div>;
  return <div className="space-y-2">{hist.map(h => <div key={h.season}><div className="text-xs font-semibold text-slate-400">{h.season} offseason</div>
    {h.items.map((it, i) => <div key={i} className="flex gap-2 text-xs py-0.5"><span>{it.passed ? "✅" : "❌"}</span><span className="flex-1">{it.title}</span><span className="tnum text-slate-400">{it.yes}–{it.no}</span></div>)}</div>)}</div>;
}
// Top of the offseason Office screen: the open ballot, or this offseason's results.
function RuleVoteCard(){
  const ui = useUI(), G = ui.G, [past, setPast] = useState(false);
  const V = G.ruleVote, hist = G.voteHistory || [], last = hist[hist.length - 1], done = !V && last && last.season === voteSeason(G) ? last : null;
  if (G.ruleVotes == null) return <Card title="🗳️ League rule votes">
    <div className="text-sm text-slate-400">Once every offseason the league can vote on rule changes. Two-thirds carries a vote, and a passed rule starts next season. This career predates the votes, so they're off until you switch them on.</div>
    <div className="flex gap-2 mt-3"><Btn kind="pri" small onClick={() => { ui.act(G => { G.ruleVotes = true; openRuleVote(G); }); ui.toast("🗳️ League rule votes on"); }}>Turn on</Btn><Btn small onClick={() => ui.act(G => { G.ruleVotes = false; })}>No thanks</Btn></div>
  </Card>;
  if (!V && !done) return null;
  return <Card title="🗳️ League rule vote" right={`${voteSeason(G)} offseason`}>
    {V && <React.Fragment>
      <div className="text-xs text-slate-400">The league puts {V.items.length} proposal{V.items.length > 1 ? "s" : ""} to {voteBody(G)}. Two-thirds must vote yes; a passed rule takes effect in {voteNextLabel(G)}. Vote now, or the league decides without you when the new season starts.</div>
      {V.items.map((it, j) => <div key={j} className="mt-3 p-3 rounded-lg bg-[#0c1322] border border-[#26324f]">
        <div className="text-sm font-semibold">{it.title}</div>
        <div className="text-xs text-slate-400 mt-0.5">{it.blurb}</div>
        <div className="text-xs text-slate-500 mt-1">Now: <b className="text-slate-300">{voteValText(it.k, it.from)}</b> → proposed: <b className="text-slate-300">{voteValText(it.k, it.to)}</b></div>
        {it.mine && <div className="text-xs text-emerald-300 mt-1">📣 Put forward by your club</div>}
        {it.why && <div className="text-xs text-amber-300/80 mt-1">{it.why}</div>}
        <LobbyRow G={G} j={j} it={it} />
        <div className="flex gap-2 mt-2">{[[true, "Yes"], [false, "No"], [null, "Abstain"]].map(([v, lab]) =>
          <button key={lab} onClick={() => ui.act(G => castRuleVote(G, j, v))} className={cx("px-3 py-1.5 rounded-lg text-xs font-semibold", it.user === v ? (v === true ? "bg-emerald-500 text-slate-950" : v === false ? "bg-rose-500 text-white" : "bg-slate-500 text-white") : "bg-[#1a2540] text-slate-300")}>{lab}</button>)}</div>
      </div>)}
      <Btn kind="pri" className="w-full mt-3" onClick={() => { let r = null; ui.act(G => { r = resolveRuleVote(G); }); if (r) ui.toast(`🗳️ ${r.items.filter(i => i.passed).length} of ${r.items.length} passed`); }}>Cast your ballot</Btn>
    </React.Fragment>}
    {done && <div>{done.items.map((it, i) => <VoteResultRow key={i} G={G} it={it} />)}
      {done.items.some(i => i.passed) && <div className="text-xs text-emerald-300/80 mt-2">Passed rules are staged under Office → Rules and take effect in {voteNextLabel(G)}.</div>}</div>}
    {hist.length > (done ? 1 : 0) && <div className="mt-3"><button className="link text-xs" onClick={() => setPast(p => !p)}>{past ? "Hide past votes" : `Past votes (${hist.length})`}</button>{past && <div className="mt-2"><VoteHistoryList G={G} /></div>}</div>}
  </Card>;
}

// ---- League office: what could be voted on, who'd back it, and how to push for it ----
function LobbyRow({ G, j, it }){
  const ui = useUI(), L = it.lobby, n = L ? L.n : 0, cash = voteCashPrice(G);
  const go = (d, how) => ui.act(g => { const e = lobbyBallot(g, j, d, how); if (e) ui.toast(e); });
  const dis = d => n >= VOTE_PUSH_MAX || (n > 0 && L.dir !== d);
  return <div className="mt-2 pt-2 border-t border-[#26324f]">
    <div className="text-[11px] text-slate-400">Lobby the clubs{n ? <React.Fragment> — <b className="text-slate-200">{n} push{n > 1 ? "es" : ""} {L.dir > 0 ? "for" : "against"}</b></React.Fragment> : ""} · you have {voteInfluence(G)} influence{cash != null ? ` and can spend ${voteCashText(cash)} a push` : ""}</div>
    <div className="flex flex-wrap gap-1 mt-1">{[[1, "👍 Toward yes"], [-1, "👎 Toward no"]].map(([d, lab]) => <React.Fragment key={d}>
      <Btn small disabled={dis(d)} onClick={() => go(d, "inf")}>{lab} · 1 influence</Btn>
      {cash != null && <Btn small disabled={dis(d)} onClick={() => go(d, "cash")}>{lab} · {voteCashText(cash)}</Btn>}
    </React.Fragment>)}</div>
  </div>;
}
function LeagueOffice(){
  const ui = useUI(), G = ui.G, camp = G.voteCampaign, cash = voteCashPrice(G), rows = voteOfficeRows(G), hist = G.voteHistory || [];
  const nextWhen = voteNextBallotSeason(G) === voteSeason(G) ? "this offseason's ballot" : `the ${voteNextBallotSeason(G)} offseason's ballot`;
  const push = (k, how) => ui.act(g => { const e = startCampaign(g, k, how); ui.toast(e || "📣 On the next offseason's ballot"); });
  return <div className="space-y-3">
    <Card title="🏛️ League office" right={<span className="tnum"><b className="text-lg">{voteInfluence(G)}</b><span className="text-xs text-slate-500">/{VOTE_INF_MAX} influence</span></span>}>
      <div className="text-xs text-slate-400">Every offseason the league votes on a few rule changes. Here you can see what could come up, which clubs would back it, and push for one to be put to a vote — with influence{cash != null ? " or money" : ""}. You can also lobby on a live ballot (on the offseason screen).</div>
      <div className="text-[11px] text-slate-500 mt-1">Influence: +2 every offseason (+1 after a strong season). A push costs 1 influence{cash != null ? ` or ${voteCashText(cash)} of NIL money` : ""}; putting a rule on the ballot costs {VOTE_CAMPAIGN_COST} pushes.</div>
      {G.ruleVotes !== true && <div className="text-xs text-amber-300/90 mt-2">League rule votes are {G.ruleVotes == null ? "not switched on for this career" : "off"} — switch them on above to use any of this.</div>}
      {camp && (() => { const r = rows.find(x => x.k === camp.k); return <div className="mt-2 p-2 rounded bg-emerald-900/20 border border-emerald-800/40 text-xs flex items-center gap-2">
        <span className="flex-1">📣 You're pushing <b>{r ? r.title : camp.k}</b> — it goes first on {nextWhen}.</span>
        <Btn small onClick={() => ui.act(g => withdrawCampaign(g))}>Withdraw (refund)</Btn></div>; })()}
    </Card>
    <Card title="What could come to a vote">
      {rows.map(r => {
        const frac = r.lean / Math.max(1, r.n), needFrac = r.need / Math.max(1, r.n + 1), mine = camp && camp.k === r.k;
        const verdict = r.lean >= r.need ? "Would pass" : r.lean >= r.need * .8 ? "Close" : r.lean >= r.need * .55 ? "Uphill" : "Long shot";
        const vcls = r.lean >= r.need ? "text-emerald-400" : r.lean >= r.need * .8 ? "text-amber-300" : "text-rose-400";
        return <div key={r.k} className="py-2.5 border-b border-[#26324f] last:border-0">
          <div className="flex items-start gap-2"><div className="flex-1 min-w-0"><div className="text-sm font-semibold">{r.title}</div><div className="text-xs text-slate-400">{voteValText(r.k, r.from)} → {voteValText(r.k, r.to)}</div></div>
            <span className={cx("text-[11px] font-bold shrink-0", vcls)}>{verdict}</span></div>
          <div className="relative h-1.5 rounded bg-rose-500/30 mt-1.5 overflow-hidden" title={`${r.lean} of ${r.n} other clubs lean yes today (${r.need} needed)`}>
            <div className="absolute inset-y-0 left-0 bg-emerald-500/80" style={{ width: frac * 100 + "%" }} /><div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: needFrac * 100 + "%" }} /></div>
          <div className="text-[11px] text-slate-500 mt-0.5">{r.lean} of {r.n} other clubs lean yes today · {r.need} needed · {r.why}</div>
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            {r.status === "ok" && !mine && <React.Fragment>
              <Btn small kind="pri" disabled={!!camp || !voteCanPay(G, "inf", VOTE_CAMPAIGN_COST)} onClick={() => push(r.k, "inf")}>📣 Push for a vote · {VOTE_CAMPAIGN_COST} influence</Btn>
              {cash != null && <Btn small disabled={!!camp || !voteCanPay(G, "cash", VOTE_CAMPAIGN_COST)} onClick={() => push(r.k, "cash")}>📣 {voteCashText(cash * VOTE_CAMPAIGN_COST)}</Btn>}
            </React.Fragment>}
            {mine && <span className="text-xs text-emerald-300">📣 On {nextWhen}</span>}
            {r.status === "recent" && <span className="text-xs text-slate-500">Voted on last offseason — back in a year</span>}
            {r.status === "staged" && <span className="text-xs text-amber-300/80">Already staged for next season</span>}
          </div></div>;
      })}
      {!rows.length && <div className="text-xs text-slate-500">Nothing is up for change under the current rules.</div>}
    </Card>
    {hist.length > 0 && <Card title="🗳️ Past votes"><VoteHistoryList G={G} /></Card>}
  </div>;
}
// Office → Rules: the rule book as it stands, anything staged for next season, the
// vote switch, and every past vote. Football has no commissioner editor — the rules
// change only by vote.
function RulesPanel(){
  const ui = useUI(), G = ui.G, R = rules(G), staged = G.pendingRules || {};
  const keys = G.mode === "pro" ? ["capAmount", "deadline", "draftLottery", "goldPlan", "goldFrom", "ot", "safety", "proTeams"].filter(k => k !== "goldFrom" || ruleValue(G, "goldPlan")) : ["confTitle", "cfpAuto", "bowlWins", "nilCap", "ot", "safety"];
  return <div className="grid md:grid-cols-2 gap-3">
    <Card title={G.mode === "pro" ? "Pro league rules" : "College rules"}>
      {keys.map(k => <div key={k} className="flex justify-between gap-3 py-1.5 border-b border-[#26324f] last:border-0 text-sm">
        <span className="capitalize">{RULE_LABEL[k]}</span>
        <span className="text-right">{voteValText(k, R[k])}{k in staged && <span className="text-emerald-300 text-xs block">→ {voteValText(k, staged[k])} next season</span>}</span></div>)}
      <div className="flex justify-between items-center gap-3 pt-3 text-sm">
        <div><div>League rule votes</div><div className="text-xs text-slate-400">Every offseason the league votes on rule changes; two-thirds passes and it starts next season.</div></div>
        <Btn small kind={G.ruleVotes ? "pri" : undefined} onClick={() => { const on = !G.ruleVotes; ui.act(G => { G.ruleVotes = on; if (on && G.phase === "off") openRuleVote(G); }); ui.toast(on ? "🗳️ Rule votes on" : "Rule votes off"); }}>{G.ruleVotes ? "On" : "Off"}</Btn>
      </div>
    </Card>
    <div className="md:col-span-2"><LeagueOffice /></div>
  </div>;
}
