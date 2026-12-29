/* Bilder der Reihe nach lesen (WebCodecs) statt für jedes Bild im Video zu springen.
   F.open(file) → { frames(times, cb) } oder null, wenn Browser oder Datei es nicht hergeben; dann bleibt es beim Springen. */
(function () {
'use strict';
const F = window.F = {};
const str = (d, p) => String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3));
function boxes(d, a, b) { const o = []; while (a + 8 <= b) { let n = d.getUint32(a), h = 8; const t = str(d, a + 4); if (n === 1) { n = Number(d.getBigUint64(a + 8)); h = 16; } else if (n === 0) n = b - a; if (n < h || a + n > b) break; o.push({ t, a: a + h, b: a + n }); a += n; } return o; }
const kid = (d, b, ...path) => { for (const t of path) { b = b && boxes(d, b.a, b.b).find(x => x.t === t); } return b; };
async function moov(file) { let p = 0; while (p + 8 <= file.size) { const d = new DataView(await file.slice(p, p + 16).arrayBuffer()); let n = d.getUint32(0); if (n === 1) n = Number(d.getBigUint64(8)); else if (n === 0) n = file.size - p; if (n < 8) return null; if (str(d, 4) === 'moov') return new DataView(await file.slice(p, p + n).arrayBuffer()); p += n; } return null; }
function track(d) {
  const root = { a: 8, b: d.byteLength }; if (kid(d, root, 'mvex')) return null; const mvhd = kid(d, root, 'mvhd'), mts = d.getUint32(mvhd.a + (d.getUint8(mvhd.a) ? 20 : 12));
  for (const tr of boxes(d, root.a, root.b).filter(b => b.t === 'trak')) {
    const h = kid(d, tr, 'mdia', 'hdlr'); if (!h || str(d, h.a + 8) !== 'vide') continue;
    const md = kid(d, tr, 'mdia', 'mdhd'), ts = d.getUint32(md.a + (d.getUint8(md.a) ? 20 : 12)), tk = kid(d, tr, 'tkhd'), m = tk.a + (d.getUint8(tk.a) ? 52 : 40), rot = Math.round(Math.atan2(d.getInt32(m + 4), d.getInt32(m)) * 180 / Math.PI);
    const st = kid(d, tr, 'mdia', 'minf', 'stbl'), B = {}; for (const b of boxes(d, st.a, st.b)) B[b.t] = b; const e = B.stsd.a + 8, fmt = str(d, e + 4), en = { a: e + 86, b: e + d.getUint32(e) }, u8 = b => new Uint8Array(d.buffer.slice(d.byteOffset + b.a, d.byteOffset + b.b)), hex = x => x.toString(16).padStart(2, '0'); let codec, desc;
    if (/^avc[13]$/.test(fmt)) { desc = u8(kid(d, en, 'avcC')); codec = fmt + '.' + hex(desc[1]) + hex(desc[2]) + hex(desc[3]); }
    else if (/^h(vc|ev)1$/.test(fmt)) { desc = u8(kid(d, en, 'hvcC')); let c = 0; for (let i = 0; i < 32; i++) if ((desc[2 + (i >> 3)] >> (7 - i % 8)) & 1) c += 2 ** i; let x = [...desc.slice(6, 12)]; while (x.length && !x[x.length - 1]) x.pop(); codec = `${fmt}.${['', 'A', 'B', 'C'][desc[1] >> 6]}${desc[1] & 31}.${c.toString(16)}.${desc[1] & 32 ? 'H' : 'L'}${desc[12]}${x.map(v => '.' + v.toString(16)).join('')}`; }
    else return null;
    const n32 = (b, i) => d.getUint32(b.a + 8 + 4 * i), S = [], fix = d.getUint32(B.stsz.a + 4), N = d.getUint32(B.stsz.a + 8); for (let i = 0; i < N; i++) S.push({ size: fix || d.getUint32(B.stsz.a + 12 + 4 * i), key: !B.stss, off: 0, c: 0 });
    if (B.stss) for (let i = 0; i < d.getUint32(B.stss.a + 4); i++) S[n32(B.stss, i) - 1].key = true;
    let k = 0, t = 0; for (let i = 0; i < d.getUint32(B.stts.a + 4); i++) for (let c = n32(B.stts, 2 * i), dt = n32(B.stts, 2 * i + 1); c--;) { S[k++].t = t; t += dt; }
    if (B.ctts) { k = 0; for (let i = 0; i < d.getUint32(B.ctts.a + 4); i++) for (let c = n32(B.ctts, 2 * i), o = d.getInt32(B.ctts.a + 12 + 8 * i); c--;) S[k++].c = o; }
    const co = B.stco || B.co64, off = i => B.stco ? n32(co, i) : Number(d.getBigUint64(co.a + 8 + 8 * i)), nc = d.getUint32(co.a + 4), sc = d.getUint32(B.stsc.a + 4); k = 0; for (let i = 0, c = 0; c < nc; c++) { while (i + 1 < sc && n32(B.stsc, 3 * (i + 1)) <= c + 1) i++; let p = off(c); for (let q = n32(B.stsc, 3 * i + 1); q-- && k < N;) { S[k].off = p; p += S[k++].size; } }
    let shift = 0; const el = kid(d, tr, 'edts', 'elst'); if (el) { const v = d.getUint8(el.a), n = d.getUint32(el.a + 4), w = v ? 20 : 12; let lead = 0, seen = 0; for (let i = 0; i < n; i++) { const p = el.a + 8 + i * w, dur = v ? Number(d.getBigUint64(p)) : d.getUint32(p), mt = v ? Number(d.getBigInt64(p + 8)) : d.getInt32(p + 4); if (mt < 0) lead += dur / mts; else { if (seen++) return null; let e = Infinity; for (const s of S) if (s.t + s.c >= mt) e = Math.min(e, s.t + s.c); if (e === Infinity) return null; shift = lead - e / ts; } } } // wie im Browser: das erste sichtbare Bild liegt bei 0
    for (const s of S) s.pts = Math.floor(((s.t + s.c) / ts + shift) * 1e6 + .01) / 1e6; // wie mediaTime im Browser: ganze Mikrosekunden
    return { S, codec, desc, rot };
  }
  return null;
}
F.open = async function (file) {
  try {
    if (!window.VideoDecoder) return null; const d = await moov(file), T = d && track(d); if (!T || T.rot % 90) return null; const cfg = { codec: T.codec, description: T.desc }; if (!(await VideoDecoder.isConfigSupported(cfg)).supported) return null;
    const S = T.S, P = S.map((s, i) => ({ t: s.pts, i })).filter(p => p.t > -1e-4).sort((a, b) => a.t - b.t);
    const at = t => { let a = 0, b = P.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (P[m].t <= t + 1e-5) a = m; else b = m - 1; } return P[a]; };
    const takt = P.filter(p => p.t >= Math.min(.1, P[P.length - 1].t / 4)).slice(0, 27).map((p, i, a) => i ? p.t - a[i - 1].t : 0).filter(d => d > .001);
    return { at: t => at(t).t, takt,
      /* times: aufsteigende Zeitpunkte; cb(frame, zeit, k) je Zeitpunkt in Reihenfolge, frame danach geschlossen */
      frames: async function (times, cb) {
        const want = []; for (const t of times) { const p = at(t); if (!want.length || p.t > want[want.length - 1].t) want.push(p); } let a = Math.min(...want.map(p => p.i)); while (a > 0 && !S[a].key) a--; const z = Math.min(S.length, Math.max(...want.map(p => p.i)) + 1);
        const need = new Map(want.map((p, k) => [Math.round(p.t * 1e6), k])), Q = []; let err = null, wake = null; const bump = () => { if (wake) { const w = wake; wake = null; w(); } };
        const D = new VideoDecoder({ output: f => { if (need.has(f.timestamp)) Q.push(f); else f.close(); bump(); }, error: e => { err = e; bump(); } }); D.configure(cfg); D.ondequeue = bump; let i = a, k = 0, fl = null, done = false;
        try { while (k < want.length) { if (err) throw err;
          while (i < z && D.decodeQueueSize < 6 && Q.length < 4) { let e = i, len = 0; if (!frames.buf || S[i].off < frames.o || S[i].off + S[i].size > frames.o + frames.buf.byteLength) { frames.o = S[i].off; len = Math.max(S[i].size, 8e6); frames.buf = await file.slice(frames.o, frames.o + len).arrayBuffer(); } const s = S[i]; D.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round(s.pts * 1e6), data: new Uint8Array(frames.buf, s.off - frames.o, s.size) })); i++; }
          if (i >= z && !fl) fl = D.flush().then(() => { done = true; bump(); }, e => { err = err || e; bump(); });
          if (Q.length) { const f = Q.shift(), q = need.get(f.timestamp); if (q !== k) { f.close(); throw new Error('REIHENFOLGE'); } try { await cb(f, want[k].t, k); } finally { f.close(); } k++; continue; }
          if (done) throw new Error('BILD FEHLT'); await new Promise(r => { wake = r; }); } } finally { for (const f of Q) f.close(); try { D.close(); } catch (e) { } frames.buf = null; }
      }, rot: T.rot };
  } catch (e) { console.warn('Schnelles Einlesen nicht möglich', e); return null; }
};
const frames = { buf: null, o: 0 };
/* Bild gedreht und verkleinert auf die Fläche zeichnen */
F.draw = function (g, f, W, H, rot) { const r = ((rot % 360) + 360) % 360, q = r % 180 ? [H, W] : [W, H]; g.setTransform(1, 0, 0, 1, 0, 0); g.translate(W / 2, H / 2); g.rotate(r * Math.PI / 180); g.drawImage(f, -q[0] / 2, -q[1] / 2, q[0], q[1]); g.setTransform(1, 0, 0, 1, 0, 0); };
})();
