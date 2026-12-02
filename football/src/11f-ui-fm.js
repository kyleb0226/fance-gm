/* ------------------------------ FM layer (UI) ------------------------------
 * The Inbox tab, and the Home tab's inbox and team-talk cards. Same layout and
 * wording as the other games. Changes go through ui.act (mutate, redraw, save).
 * ------------------------------------------------------------------------- */
const INBOX_FILTERS = [["all", "All"], ["needs", "Needs reply"], ["unread", "Unread"]];

// The tab label: "Inbox" plus the unread count. Returns a string.
function inboxTabLabel(G){
  const n = inboxUnread(G);
  return n ? `Inbox (${n})` : "Inbox";
}

// "Week 5, 2026" or "Offseason, 2026" for an item. Returns a string.
function inboxWhen(it){
  return `${it.phase === "reg" ? weekName(it.week) : "Offseason"}, ${it.year}`;
}

// Home card: what's waiting and a link to the inbox. Returns an element or null.
function InboxPeek(){
  const ui = useUI(), G = ui.G, waiting = inboxWaiting(G), unread = inboxUnread(G);
  if (!waiting.length && !unread) return null;
  return (
    <div onClick={() => ui.go("Inbox")} className="card p-3 cursor-pointer hover:brightness-125"
      style={{ borderColor: waiting.length ? "rgba(245,158,11,.6)" : undefined }}>
      <div className="flex items-baseline gap-2">
        <span className="font-semibold">📥 Inbox</span>
        <span className="text-xs text-slate-400">{waiting.length ? `${waiting.length} waiting for a reply — Play waits for you` : `${unread} unread`}</span>
      </div>
      {waiting.slice(0, 3).map(it => <div key={it.id} className="text-sm text-slate-300 mt-1 truncate">{(INBOX_KINDS[it.kind] || {}).icon} {it.title}</div>)}
    </div>
  );
}

function InboxTab(){
  const ui = useUI(), G = ui.G;
  const [filter, setFilter] = useState("all"), [openId, setOpenId] = useState(null), [said, setSaid] = useState("");
  const list = inboxList(G);
  const shown = list.filter(it => filter === "needs" ? it.needs : filter === "unread" ? !it.read : true);
  const open = list.find(it => it.id === openId) || shown[0] || null;
  const kind = open ? INBOX_KINDS[open.kind] || {} : {};
  const openItem = it => { setOpenId(it.id); setSaid(""); if (!it.read) ui.act(() => { it.read = true; }); };
  const reply = k => ui.act(G2 => { const r = inboxReply(G2, open.id, k); setSaid(r.msg); });
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="disp text-xl mr-2">📥 Inbox</div>
        {INBOX_FILTERS.map(([k, l]) => <button key={k} onClick={() => setFilter(k)} className={cx("px-3 py-1 rounded-lg text-sm", filter === k ? "bg-acc text-slate-950 font-semibold" : "text-slate-300 hover:bg-white/5")}>{l}</button>)}
        <span className="flex-1" />
        <label className="text-xs text-slate-400 flex items-center gap-1.5">
          <input type="checkbox" checked={G.inboxStops !== false} onChange={e => ui.act(G2 => { G2.inboxStops = e.target.checked; })} /> Stop for decisions
        </label>
        <button className="text-xs text-slate-400 hover:text-slate-200" onClick={() => ui.act(() => list.forEach(x => { x.read = true; }))}>Mark all read</button>
      </div>
      <div className="grid md:grid-cols-5 gap-3">
        <div className="md:col-span-2 space-y-1.5 max-h-[70vh] overflow-y-auto">
          {!shown.length && <div className="text-sm text-slate-500 p-3">Nothing here.</div>}
          {shown.map(it => (
            <button key={it.id} onClick={() => openItem(it)} className={cx("w-full text-left card px-3 py-2", open && open.id === it.id ? "brightness-125" : "hover:brightness-110")}>
              <div className="flex items-center gap-2">
                <span>{(INBOX_KINDS[it.kind] || {}).icon || "✉️"}</span>
                <span className={cx("text-sm truncate", it.read ? "text-slate-300" : "font-semibold text-white")}>{it.title}</span>
                {!it.read && <span className="ml-auto w-2 h-2 rounded-full bg-acc shrink-0" />}
              </div>
              <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                <span>{(INBOX_KINDS[it.kind] || {}).from || "Your program"} · {inboxWhen(it)}</span>
                {it.needs && <span className="ml-auto px-1.5 rounded bg-amber-500/20 text-amber-300">Reply needed</span>}
              </div>
            </button>
          ))}
        </div>
        <div className="md:col-span-3">
          {open ? (
            <div className="card p-4">
              <div className="text-xs text-slate-500">{kind.icon} {kind.from || "Your program"} · {inboxWhen(open)}</div>
              <div className="disp text-lg mt-1">{open.title}</div>
              <div className="text-sm text-slate-300 mt-2 whitespace-pre-line">{open.body}</div>
              {open.result && <div className="text-sm mt-3 text-emerald-300">✔ {open.result}</div>}
              {said && !open.result && <div className="text-sm mt-3 text-sky-200">{said}</div>}
              {open.needs && (open.options || []).length > 0 && (
                <div className="grid sm:grid-cols-2 gap-2 mt-3">
                  {open.options.map(o => (
                    <button key={o.k} onClick={() => reply(o.k)} className="text-left card px-3 py-2 hover:brightness-125">
                      <div className="text-sm font-semibold">{o.label}</div>
                      {o.hint && <div className="text-[11px] text-slate-400">{o.hint}</div>}
                    </button>
                  ))}
                </div>
              )}
              {open.tab && <button onClick={() => ui.go(open.tab)} className="mt-3 text-xs text-acc hover:underline">Open {open.tab} →</button>}
            </div>
          ) : <div className="card p-4 text-sm text-slate-500">Nothing here yet.</div>}
        </div>
      </div>
    </div>
  );
}

// Home card: the team talk before this week's game, then how the locker room took it.
function TeamTalkCard({ g }){
  const ui = useUI(), G = ui.G;
  if (!g || g.done || G.phase !== "reg") return null;
  const ctx = talkContext(G, g);
  if (!ctx) return null;
  const done = G.talk && G.talk.year === G.year && G.talk.week === G.week ? G.talk : null;
  const words = { favourite: "You go in as favourites", even: "An even game", underdog: "You go in as underdogs" };
  return (
    <Card title={"Team talk · " + words[ctx]}>
      {done ? (
        <div>
          <div className="text-sm text-slate-200">“{done.label}” — {done.bonus >= 0 ? "+" : ""}{done.bonus.toFixed(2)} to your ratings for this game</div>
          <div className="flex flex-wrap gap-1 mt-1">{done.reactions.map(r => <span key={r.id} className="text-[11px] px-1.5 py-0.5 rounded bg-white/5 text-slate-300">{r.label.split(" ")[0]} {r.name}</span>)}</div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {TEAM_TALKS.map(t => <button key={t.k} onClick={() => ui.act(G2 => giveTeamTalk(G2, t.k))} className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-sm">{t.label}</button>)}
        </div>
      )}
    </Card>
  );
}
