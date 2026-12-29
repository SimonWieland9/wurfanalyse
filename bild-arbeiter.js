/* Bildverarbeitung auf mehreren Kernen. Aufträge:
   bild: Bild des Videos zeichnen, als JPEG sichern, verkleinern, senkrechte Kanten suchen
   paar: Kamerabewegung zwischen zwei aufeinanderfolgenden Bildern
   yuv:  gesichertes Bild für die Speersuche vorbereiten */
importScripts('core.js', 'film.js');
let c = null, g = null; const flaeche = (W, H) => { if (!c || c.width !== W || c.height !== H) { c = new OffscreenCanvas(W, H); g = c.getContext('2d', { willReadFrequently: true }); } return g; };
const tun = {
  async bild({ fr, W, H, rot, kante }) {
    flaeche(W, H); try { F.draw(g, fr, W, H, rot); } finally { fr.close(); } const d = g.getImageData(0, 0, W, H).data, blob = await c.convertToBlob({ type: 'image/jpeg', quality: .93 });
    const n = W * H, y = new Uint8Array(n); for (let i = 0, p = 0; i < n; i++, p += 4) y[i] = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8;
    const b = { w: W, h: H, y }; return [{ blob, pyr: J.pyramid(b), L: kante ? J.uprights(b) : null }];
  },
  async paar({ a, b }) { return [J.matches(a, b, null)]; },
  async yuv({ blob, W, H }) { const im = await createImageBitmap(blob); flaeche(W, H).drawImage(im, 0, 0); im.close(); const r = J.yuv(g.getImageData(0, 0, W, H).data, W, H); return [r, [r.y.buffer, r.u.buffer, r.v.buffer]]; }
};
let kette = Promise.resolve();
onmessage = e => { const m = e.data; kette = kette.then(async () => { try { const [r, tr] = await tun[m.art](m); postMessage({ id: m.id, r }, tr || []); } catch (x) { postMessage({ id: m.id, fehler: String(x && x.message || x) }); } }); };
