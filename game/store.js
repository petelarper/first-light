// Keeps the shots: on the device at once, and in the page's own database under the viewer's private part, so that every device signed in to the same
// account holds the same list. Each device writes only its own journal, so two of them can never overwrite each other; what everyone sees is all journals together.
//   data/users/<viewer>/j.<device>.<part>  { shots: [...] }   data/users/<viewer>/m.<device>  { gone: [ids of deleted pictures] }
// Pictures are uploaded as assets; until then, or where that is not possible, they stay in this device's IndexedDB.
const PART = 250, wait = ms => new Promise(r => setTimeout(r, ms));

export function createStore(kv, claude = window.claude) {
  const old = kv.get({}) || {}, own = new Map(), others = new Map(), gone = new Set(old.gone || []), myGone = new Set(old.myGone || []), urls = new Map(), hears = new Set();
  const device = old.device || Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
  for (const s of old.own || []) own.set(s.i, s); for (const s of old.others || []) others.set(s.i, s);
  let base = null, assets = null, confirmed = false, where = 'device', problem = '', stale = false; const there = new Map(), extra = { ...old.extra };
  const keep = () => kv.set({ device, own: [...own.values()], others: [...others.values()], gone: [...gone], myGone: [...myGone], extra }), tell = () => { for (const f of hears) f(); };
  const shots = () => { const m = new Map(others); for (const [i, s] of own) m.set(i, s); return [...m.values()]; }, find = i => own.get(i) || others.get(i);

  // ---- Pictures on this device ----
  const memory = new Map(); let dbp = null;
  const box = () => dbp ??= new Promise((yes, no) => { const r = indexedDB.open('first-light-album', 1); r.onupgradeneeded = () => r.result.createObjectStore('pictures'); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  const ask = async (mode, f) => { const d = await box(); return new Promise((yes, no) => { const t = d.transaction('pictures', mode), r = f(t.objectStore('pictures')); t.oncomplete = () => yes(r.result); t.onerror = t.onabort = () => no(t.error); }); };
  // Small and large apart, so that a page of thumbnails never reads the large ones
  const blob = async (i, which) => memory.get(i)?.[which] || await ask('readonly', s => s.get(`${i}.${which}`)).catch(() => null) || null;
  // An address for a picture ('th' small, 'pic' large), or null when it is on another device only
  async function url(i, which = 'th') {
    const s = find(i), k = i + which; if (!s || gone.has(i)) return null; if (urls.has(k)) return urls.get(k);
    const one = await blob(i, which) || await blob(i, which === 'th' ? 'pic' : 'th'); if (one) { const u = URL.createObjectURL(one); urls.set(k, u); return u; }
    const id = s[which] || s.pic || s.th; return id && base ? '/_blob/' + id : null;
  }

  // ---- The account ----
  const parts = () => { const L = [...own.values()].sort((a, b) => a.t - b.t || (a.i < b.i ? -1 : 1)), P = []; for (let i = 0; i < L.length; i += PART) P.push(L.slice(i, i + PART)); return P; };
  let writing = null, again = false;
  async function flush() {   // one write at a time, only of what differs from what is stored
    if (!base || !confirmed) return; if (writing) { again = true; return writing; }
    writing = (async () => { do { again = false; const docs = parts().map((shots, n) => [`j.${device}.${n}`, { shots }]); if (myGone.size) docs.push([`m.${device}`, { gone: [...myGone] }]);
      for (const [id, body] of docs) { const text = JSON.stringify(body); if (there.get(id) === text) continue;
        for (let go = 0; ; go++) try { await base.doc(id).set(body); there.set(id, text); problem = ''; break; } catch (e) { if (e?.code === 'unavailable' && go < 2) { await wait(1500 + Math.random() * 2500); continue; } problem = e?.code || 'unavailable'; if (e?.code === 'invalid_argument' || e?.code === 'revoked' || e?.code === 'not_granted') { base = null; where = 'device'; } tell(); return; } } } while (again); tell(); })().finally(() => { writing = null; });
    return writing;
  }
  let later = 0; const soon = () => { clearTimeout(later); later = setTimeout(flush, 900); };
  function take(snap) {
    let news = false;
    for (const d of snap.docs) { const v = d.data() || {}, mine = d.id.startsWith(`j.${device}.`);
      if (d.id.startsWith('m.')) { for (const i of v.gone || []) if (!gone.has(i)) { gone.add(i); news = true; } }
      for (const s of Array.isArray(v.shots) ? v.shots : []) { if (!s || typeof s.i !== 'string' || !Array.isArray(s.sc) || !Number.isFinite(s.t)) continue; const L = mine ? own : others, o = L.get(s.i); if (!o || (!o.pic && s.pic)) { L.set(s.i, { ...o, ...s }); news = true; } }
      if (!snap.metadata.fromCache && !d.metadata.hasPendingWrites) there.set(d.id, JSON.stringify(v)); }
    if (!snap.metadata.fromCache) { stale = false; where = 'account'; if (!confirmed) { confirmed = true; news = true; soon(); send(); } } if (news) { keep(); tell(); }
  }
  async function connect() {
    if (!claude?.use) return; const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]).catch(() => []); const id = await user?.id?.().catch(() => null); claude.use('assets').then(a => { assets = a; send(); }, () => {}); if (!db || !id) return;
    where = 'waiting'; base = db.collection('data/users/' + id); tell(); const slow = setTimeout(() => { if (!confirmed) { stale = true; tell(); } }, 10000);
    base.onSnapshot(s => { if (!s.metadata.fromCache) clearTimeout(slow); take(s); }, e => { clearTimeout(slow); problem = e?.code || 'unavailable'; base = null; where = 'device'; tell(); });
  }
  // Uploads what is waiting, one picture at a time
  let sending = false; async function send() {
    if (sending || !assets || !confirmed) return; sending = true;
    try { for (const s of [...own.values()].sort((a, b) => b.t - a.t)) { if (s.pic || gone.has(s.i)) continue; const big = await blob(s.i, 'pic'); if (!big) continue; const small = await blob(s.i, 'th');
      const pic = await assets.upload(big), th = small ? await assets.upload(small) : pic; if (gone.has(s.i)) { drop(pic.id, th.id); continue; } own.set(s.i, { ...s, pic: pic.id, th: th.id }); keep(); tell(); soon(); } } catch (e) { problem = e?.code === 'quota_or_state' ? 'full' : e?.code || ''; tell(); } finally { sending = false; }
  }
  const drop = (...ids) => { for (const i of new Set(ids)) if (i) assets?.delete(i).catch(() => {}); };
  connect().catch(e => console.warn('game store', e));

  return { device, shots, find, url, gone, extra, flush, on: f => { hears.add(f); return () => hears.delete(f); }, save: keep,
    // where: 'account' (kept for every device), 'waiting' (not answered yet), 'device' (this one only)
    get state() { return { where, copies: !!assets, problem, stale, waiting: [...own.values()].filter(s => !s.pic && !gone.has(s.i)).length }; },
    async add(s, pictures) { own.set(s.i, s); memory.set(s.i, pictures); keep(); tell(); soon(); await ask('readwrite', o => { if (pictures.th) o.put(pictures.th, s.i + '.th'); return o.put(pictures.pic, s.i + '.pic'); }).then(() => memory.delete(s.i), () => {}); send(); },
    // The picture goes for good; the shot still counts
    async remove(i) { const s = find(i); gone.add(i); myGone.add(i); memory.delete(i); for (const w of ['th', 'pic']) { const u = urls.get(i + w); if (u) URL.revokeObjectURL(u); urls.delete(i + w); } keep(); tell(); soon(); drop(s?.pic, s?.th); await ask('readwrite', o => { o.delete(i + '.th'); return o.delete(i + '.pic'); }).catch(() => {}); } };
}
