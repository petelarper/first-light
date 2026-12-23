// Writes how a picture was taken into the JPEG, as a camera does, so that photo apps show the lens, the f-number, the time and the place.
// It also says that the picture was made in First Light: Software, Model and the description do.
const enc = s => new TextEncoder().encode(s + '\0');
const ratio = v => { if (!(v > 0)) return [0, 1]; if (v < .3) return [1, Math.round(1 / v)]; const d = v >= 1000 ? 1 : 100; return [Math.round(v * d), d]; };
export async function withExif(blob, x) {
  const two = n => String(n).padStart(2, '0'), now = new Date(), stamp = `${now.getFullYear()}:${two(now.getMonth() + 1)}:${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
  const S = (t, s) => [t, 2, enc(s)], H = (t, v) => [t, 3, v], L = (t, v) => [t, 4, v], R = (t, ...v) => [t, 5, v.map(ratio)], RAW = (t, p) => [t, 5, p], B = (t, b) => [t, 1, b], U = (t, b) => [t, 7, b];
  const deg = v => { v = Math.abs(v); const d = Math.floor(v), m = Math.floor((v - d) * 60); return [[d, 1], [m, 1], [Math.round(((v - d) * 60 - m) * 60 * 1000), 1000]]; };
  const exif = [RAW(0x829A, [ratio(x.shutter)]), R(0x829D, x.f), H(0x8827, Math.min(65535, Math.round(x.iso))), U(0x9000, new TextEncoder().encode('0232')), S(0x9003, stamp), S(0x9004, stamp), R(0x920A, x.mm), H(0xA001, 1), H(0xA405, Math.round(x.mm)), S(0xA434, `${Math.round(x.mm)} mm`)];
  const gps = Number.isFinite(x.lat) ? [B(0, new Uint8Array([2, 3, 0, 0])), S(1, x.lat < 0 ? 'S' : 'N'), RAW(2, deg(x.lat)), S(3, x.lon < 0 ? 'W' : 'E'), RAW(4, deg(x.lon)), S(16, 'T'), RAW(17, [[Math.round(((x.az % 360) + 360) % 360 * 100), 100]])] : [];
  const main = [S(0x010E, x.text), S(0x010F, 'First Light'), S(0x0110, 'First Light, made on a computer'), H(0x0112, 1), S(0x0131, 'First Light'), S(0x0132, stamp), L(0x8769, 0), ...(gps.length ? [L(0x8825, 0)] : [])];
  const out = [], u16 = (o, v) => { out[o] = v & 255; out[o + 1] = v >> 8 & 255; }, u32 = (o, v) => { u16(o, v & 65535); u16(o + 2, v >>> 16); };
  out.push(0x49, 0x49, 42, 0, 8, 0, 0, 0);
  const table = list => { const at = out.length; let end = at + 2 + list.length * 12 + 4; for (let i = at; i < end; i++) out[i] = 0; u16(at, list.length); const where = {};
    list.forEach(([tag, type, v], i) => { const o = at + 2 + i * 12, n = type === 3 || type === 4 ? 1 : v.length; where[tag] = o + 8; u16(o, tag); u16(o + 2, type); u32(o + 4, n);
      if (type === 3) u16(o + 8, v); else if (type === 4) u32(o + 8, v); else if (type === 5) { u32(o + 8, end); for (const [a, b] of v) { u32(end, a); u32(end + 4, b); end += 8; } } else if (n <= 4) v.forEach((b, k) => { out[o + 8 + k] = b; }); else { u32(o + 8, end); v.forEach((b, k) => { out[end + k] = b; }); end += n; if (end & 1) out[end++] = 0; } }); return where; };
  const w = table(main); u32(w[0x8769], out.length); table(exif); if (gps.length) { u32(w[0x8825], out.length); table(gps); }
  const body = new Uint8Array(out), h = new Uint8Array(10), n = body.length + 8; h.set([0xFF, 0xE1, n >> 8, n & 255, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  return new Blob([blob.slice(0, 2), h, body, blob.slice(2)], { type: 'image/jpeg' });
}
