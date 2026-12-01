/* Fance GM career totals — seasons and titles across all four games, for the menu page.
 *
 * Reads each save one at a time (they are several MB each) and keeps the small result in
 * localStorage under pgmhub_career, keyed by the save's last-saved time, so a save is only
 * read again after it has been played. Nothing here writes to a game's own keys.
 */
(function () {
  // LZ-string (pieroxy, MIT) — soccer and baseball compress their saves with it.
  const LZ=(function(){var f=String.fromCharCode;
function _c(uncompressed,bitsPerChar,getCharFromInt){if(uncompressed==null)return"";var i,value,cd={},cdc={},c="",wc="",w="",ein=2,ds=3,nb=2,data=[],dv=0,dp=0,ii;
for(ii=0;ii<uncompressed.length;ii+=1){c=uncompressed.charAt(ii);if(!Object.prototype.hasOwnProperty.call(cd,c)){cd[c]=ds++;cdc[c]=true;}wc=w+c;if(Object.prototype.hasOwnProperty.call(cd,wc)){w=wc;}else{if(Object.prototype.hasOwnProperty.call(cdc,w)){if(w.charCodeAt(0)<256){for(i=0;i<nb;i++){dv=(dv<<1);if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;}value=w.charCodeAt(0);for(i=0;i<8;i++){dv=(dv<<1)|(value&1);if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;value=value>>1;}}else{value=1;for(i=0;i<nb;i++){dv=(dv<<1)|value;if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;value=0;}value=w.charCodeAt(0);for(i=0;i<16;i++){dv=(dv<<1)|(value&1);if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;value=value>>1;}}ein--;if(ein==0){ein=Math.pow(2,nb);nb++;}delete cdc[w];}else{value=cd[w];for(i=0;i<nb;i++){dv=(dv<<1)|(value&1);if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;value=value>>1;}}ein--;if(ein==0){ein=Math.pow(2,nb);nb++;}cd[wc]=ds++;w=String(c);}}
if(w!==""){if(Object.prototype.hasOwnProperty.call(cdc,w)){if(w.charCodeAt(0)<256){for(i=0;i<nb;i++){dv=(dv<<1);if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;}value=w.charCodeAt(0);for(i=0;i<8;i++){dv=(dv<<1)|(value&1);if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;value=value>>1;}}else{value=1;for(i=0;i<nb;i++){dv=(dv<<1)|value;if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;value=0;}value=w.charCodeAt(0);for(i=0;i<16;i++){dv=(dv<<1)|(value&1);if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;value=value>>1;}}ein--;if(ein==0){ein=Math.pow(2,nb);nb++;}delete cdc[w];}else{value=cd[w];for(i=0;i<nb;i++){dv=(dv<<1)|(value&1);if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;value=value>>1;}}ein--;if(ein==0){ein=Math.pow(2,nb);nb++;}}
value=2;for(i=0;i<nb;i++){dv=(dv<<1)|(value&1);if(dp==bitsPerChar-1){dp=0;data.push(getCharFromInt(dv));dv=0;}else dp++;value=value>>1;}while(true){dv=(dv<<1);if(dp==bitsPerChar-1){data.push(getCharFromInt(dv));break;}else dp++;}return data.join('');}
function _d(length,resetValue,getNextValue){var dictionary=[],next,ein=4,ds=4,nb=3,entry="",result=[],i,w,bits,resb,maxpower,power,c,data={val:getNextValue(0),position:resetValue,index:1};for(i=0;i<3;i+=1)dictionary[i]=i;bits=0;maxpower=Math.pow(2,2);power=1;while(power!=maxpower){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNextValue(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}
switch(next=bits){case 0:bits=0;maxpower=Math.pow(2,8);power=1;while(power!=maxpower){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNextValue(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}c=f(bits);break;case 1:bits=0;maxpower=Math.pow(2,16);power=1;while(power!=maxpower){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNextValue(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}c=f(bits);break;case 2:return"";}
dictionary[3]=c;w=c;result.push(c);while(true){if(data.index>length)return"";bits=0;maxpower=Math.pow(2,nb);power=1;while(power!=maxpower){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNextValue(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}
switch(c=bits){case 0:bits=0;maxpower=Math.pow(2,8);power=1;while(power!=maxpower){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNextValue(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}dictionary[ds++]=f(bits);c=ds-1;ein--;break;case 1:bits=0;maxpower=Math.pow(2,16);power=1;while(power!=maxpower){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNextValue(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}dictionary[ds++]=f(bits);c=ds-1;ein--;break;case 2:return result.join('');}
if(ein==0){ein=Math.pow(2,nb);nb++;}if(dictionary[c]){entry=dictionary[c];}else{if(c===ds){entry=w+w.charAt(0);}else return null;}result.push(entry);dictionary[ds++]=w+entry.charAt(0);ein--;w=entry;if(ein==0){ein=Math.pow(2,nb);nb++;}}}
return {compressToUTF16:function(input){if(input==null)return"";return _c(input,15,function(a){return f(a+32);})+" ";},
decompressFromUTF16:function(compressed){if(compressed==null)return"";if(compressed=="")return null;return _d(compressed.length,16384,function(index){return compressed.charCodeAt(index)-32;});}};})();
  const CACHE_KEY = "pgmhub_career";
  const json = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  function decode(raw) {
    if (raw == null) return null;
    if (typeof raw !== "string") return raw;
    for (const pre of ["~LZ~", "LZ16:"]) if (raw.indexOf(pre) === 0) return JSON.parse(LZ.decompressFromUTF16(raw.slice(pre.length)));
    return JSON.parse(raw);
  }
  function idbGet(dbName, key) {
    return new Promise(res => {
      try {
        const req = indexedDB.open(dbName, 1);
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains("saves")) req.result.createObjectStore("saves"); };
        req.onerror = () => res(null);
        req.onsuccess = () => {
          const db = req.result;
          try {
            const rq = db.transaction("saves", "readonly").objectStore("saves").get(key);
            rq.onsuccess = () => { db.close(); res(rq.result == null ? null : rq.result); };
            rq.onerror = () => { db.close(); res(null); };
          } catch (e) { db.close(); res(null); }
        };
      } catch (e) { res(null); }
    });
  }
  // A save can sit in IndexedDB, in localStorage, or both (hockey: take the newer).
  async function blob(dbName, key) {
    let a = null, b = null;
    try { a = decode(await idbGet(dbName, key)); } catch (e) {}
    try { b = decode(localStorage.getItem(key)); } catch (e) {}
    if (a && b && a.at && b.at) return a.at >= b.at ? a : b;
    return a || b;
  }

  // Every career on this device: { game, key, stamp, label } — cheap, localStorage only.
  function careers() {
    const out = [];
    json("pgfootball_slots", []).forEach(s => out.push({ game: "football", key: "pgfootball_slot_" + s.id, db: "pgfootball_db", stamp: s.ts, label: s.name, sub: s.coach }));
    json("pgsoccer_slots", []).forEach(s => out.push({ game: "soccer", key: "pgsoccer_slot_" + s.id, db: "pgsoccer_db", stamp: s.updated, label: s.club }));
    json("pocketgm_slots", []).forEach(s => out.push({ game: "baseball", key: "pocketgm_slot_" + s.id, db: "pgbaseball_db", stamp: s.ts, label: s.name }));
    [0, 1, 2].forEach(n => { const m = json("pgmh:meta" + n, null); if (m) out.push({ game: "hockey", key: "pgmh:slot" + n, db: "pgmh", stamp: m.at, label: [m.city, m.team].filter(Boolean).join(" "), meta: m }); });
    return out;
  }

  // One save -> { seasons, titles, other, w, l, list: [{ y, what }] }. `titles` are league/national
  // championships; `other` are lesser trophies (conference titles, cups).
  const READ = {
    football(G) {
      // The pro title game was the Pocket Bowl until Dec 2026. This panel reads saves without the
      // game's own upgrade step, so a save not opened since then still says "Pocket Bowl".
      const proTitle = /Won (Fance|Pocket) Bowl/;
      const h = (G.coach && G.coach.hist) || [];
      const big = r => /National Champions/.test(r.note || "") || proTitle.test(r.note || "");
      return { seasons: h.length, titles: h.filter(big).length, other: h.filter(r => r.cc).length, otherName: "conference titles",
        w: h.reduce((a, r) => a + (r.w || 0), 0), l: h.reduce((a, r) => a + (r.l || 0), 0),
        list: h.filter(big).map(r => ({ y: r.y, what: proTitle.test(r.note) ? "Fance Bowl" : "National title" })) };
    },
    soccer(G) {
      const c = G.career || {}, ss = c.seasons || [], mine = (G.champions || []).filter(x => x.id === G.userTeamId);
      const all = ss.reduce((a, r) => a + (r.trophies || 0), 0), leagues = Math.max(mine.length, ss.filter(r => r.pos === 1).length);
      return { seasons: Math.max(c.seasonsManaged || 0, ss.length), titles: leagues, other: Math.max(0, all - leagues), otherName: "cups",
        w: ss.reduce((a, r) => a + (r.w || 0), 0), l: ss.reduce((a, r) => a + (r.l || 0), 0), d: ss.reduce((a, r) => a + (r.d || 0), 0),
        list: ss.filter(r => r.pos === 1).map(r => ({ y: r.season, what: "League title · " + (r.name || r.club || "") })) };
    },
    baseball(G) {
      const mine = (G.champions || []).filter(x => x.id === G.userTeamId), first = G.startSeason || 2026;
      return { seasons: Math.max(0, (G.season || first) - first, mine.length), titles: mine.length, other: 0,
        list: mine.map(x => ({ y: x.season, what: "World Series" })) };
    },
    hockey(P, c) {
      const G = (P && P.data) || P || {}, s = G.gmSeasons || [], cups = s.filter(x => x.cup);
      if (!s.length && c.meta) return { seasons: 0, titles: c.meta.cups || 0, other: 0, list: [] };
      return { seasons: s.length, titles: cups.length, other: 0, w: s.reduce((a, x) => a + (x.w || 0), 0), l: s.reduce((a, x) => a + (x.l || 0) + (x.otl || 0), 0),
        list: cups.map(x => ({ y: x.year || x.season, what: "Cup" })) };
    },
  };

  /** Totals from the cache only — instant, may be stale or partial. */
  function cached() {
    const cache = json(CACHE_KEY, {}), list = careers();
    return { rows: list.map(c => Object.assign({}, c, { res: (cache[c.key] && cache[c.key].stamp === c.stamp) ? cache[c.key].res : null, old: cache[c.key] ? cache[c.key].res : null })) };
  }
  /** Read every save that changed since it was last read. onStep(done, total) for progress. */
  async function refresh(onStep) {
    const cache = json(CACHE_KEY, {}), list = careers(), next = {};
    let n = 0;
    for (const c of list) {
      const hit = cache[c.key];
      if (hit && hit.stamp === c.stamp) next[c.key] = hit;
      else {
        try { const G = await blob(c.db, c.key); if (G) next[c.key] = { stamp: c.stamp, res: READ[c.game](G, c) }; }
        catch (e) { if (hit) next[c.key] = hit; }
      }
      if (onStep) onStep(++n, list.length);
      await new Promise(r => setTimeout(r, 0));
    }
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)); } catch (e) {}
    return cached();
  }
  window.PGMCareer = { careers, cached, refresh, READ, decode };
})();
