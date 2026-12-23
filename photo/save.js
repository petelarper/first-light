// Handing a picture over: Claude's own save on a private page (the share sheet on an iPhone), the share sheet or a download on a website.
let ask = null; const inside = () => typeof window.claude?.use === 'function';
export const prepare = () => { if (inside()) ask ??= Promise.resolve(window.claude.use('downloads')).catch(() => null).then(d => (got = d)); };
let got = null;
// Call it straight from a tap. 'saved', 'declined', 'busy' or 'unavailable'
export async function savePicture(blob, name) {
  name = name.replace(/[^\w\u00C0-\u024F ,.()'-]+/g, ' ').replace(/\s+/g, ' ').trim(); if (!/\.jpe?g$/i.test(name)) name += '.jpg';
  if (inside()) {
    prepare(); const d = got || await Promise.race([ask, new Promise(r => setTimeout(r, 4000, null))]); if (!d) return 'unavailable';
    try { await d.save({ filename: name, data: blob }); return 'saved'; } catch (x) { return x?.code === 'declined' ? 'declined' : x?.code === 'rate_limited' ? 'busy' : 'unavailable'; }
  }
  const file = new File([blob], name, { type: 'image/jpeg' }), touch = matchMedia('(pointer:coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return 'saved'; } catch (x) { if (x.name === 'AbortError') return 'declined'; } }
  const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 6e4); return 'saved';
}
export const SAID = { saved: 'Picture saved', declined: 'Not saved', busy: 'Still saving the last one. Try again in a moment.', unavailable: 'Pictures can’t be saved from here. Open First Light in the Claude app or a browser.' };
