// Ways to print a picture from the album. Returns a JPEG Blob
const load = src => new Promise((yes, no) => { const i = new Image(); i.onload = () => yes(i); i.onerror = no; i.src = src; });
export async function print(src, style, words) {
  const im = await load(src), w = im.naturalWidth, h = im.naturalHeight, u = Math.max(w, h) / 100, c = document.createElement('canvas'), x = c.getContext('2d'), font = (n, b = 600) => `${b} ${n * u}px 'National Park',system-ui,sans-serif`;
  const size = (W, H, col) => { c.width = Math.round(W); c.height = Math.round(H); x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); };
  // Words shrink until they fit
  const say = (t, px, py, n, col, room, b) => { x.fillStyle = col; x.font = font(n, b); while (x.measureText(t).width > room && n > 1) x.font = font(n *= .94, b); x.fillText(t, px, py); };
  if (style === 'border' || style === 'night') { const m = style === 'night' ? 7 * u : 4 * u; size(w + m * 2, h + m * 2, style === 'night' ? '#0b211f' : '#fbf7ee'); x.drawImage(im, m, m); }
  else if (style === 'notes') { const m = 4 * u, f = 13 * u; size(w + m * 2, h + m + f, '#fbf7ee'); x.drawImage(im, m, m); say(words.place, m, m + h + 5.6 * u, 3.4, '#12302c', w * .98, 700); say(`${words.when}   ${words.how}`, m, m + h + 9.6 * u, 2.3, '#4c625c', w * .98, 500); }
  else if (style === 'postcard') { const m = 3 * u; size(w + m * 2, h + m * 2, '#fbf7ee'); x.drawImage(im, m, m); const g = x.createLinearGradient(0, m + h * .62, 0, m + h); g.addColorStop(0, 'rgba(11,33,31,0)'); g.addColorStop(1, 'rgba(11,33,31,.72)'); x.fillStyle = g; x.fillRect(m, m, w, h); say(words.place, m + 4 * u, m + h - 5 * u, 8, '#fff4de', w - 8 * u, 800); }
  else if (style === 'wide') { const H = Math.min(h, w / 2.35), W = Math.min(w, H * 2.35); size(W, H, '#000'); x.drawImage(im, (W - w) / 2, (H - h) / 2); }
  else { size(w, h, '#000'); x.drawImage(im, 0, 0); }
  return new Promise(r => c.toBlob(r, 'image/jpeg', .92));
}
