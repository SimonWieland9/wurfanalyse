/* Ablauf im Browser: Video einlesen, Person finden und verfolgen, Rechenkern aufrufen.
   Das Video bleibt auf dem Gerät. */
(function () {
'use strict';
const A = window.A = {}, J = window.J, pause = () => new Promise(r => setTimeout(r));
const LONG = 1920;

/* ---------- Video Bild für Bild ---------- */
A.open = async function (file) {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(file); v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none'; document.body.append(v);
  await new Promise((ok, no) => { const T = setTimeout(() => no(new Error('FORMAT')), 20000); v.onloadeddata = () => { clearTimeout(T); ok(); }; v.onerror = () => { clearTimeout(T); no(new Error('FORMAT')); }; v.load(); });
  if (!v.videoWidth) throw new Error('FORMAT');
  const k = Math.min(1, LONG / Math.max(v.videoWidth, v.videoHeight)), W = Math.round(v.videoWidth * k) & ~1, H = Math.round(v.videoHeight * k) & ~1, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  const o = { v, W, H, dur: v.duration, canvas: c, g, name: file.name || 'Video' };
  // Bild zur Zeit s zeichnen; liefert die genaue Bildzeit
  o.seek = s => new Promise(res => { let done = false, mt = null; const fin = () => { if (done) return; done = true; clearTimeout(T); g.drawImage(v, 0, 0, W, H); res(mt == null ? v.currentTime : mt); }, T = setTimeout(fin, 5000); if (v.requestVideoFrameCallback) { v.requestVideoFrameCallback((_, m) => { mt = m.mediaTime; fin(); }); v.onseeked = () => setTimeout(fin, 700); } else v.onseeked = () => requestAnimationFrame(() => requestAnimationFrame(fin)); v.currentTime = Math.min(Math.max(0, s), Math.max(0, v.duration - .001)); });
  o.film = window.F ? await F.open(file) : null;
  // Bildrate aus aufeinanderfolgenden Bildern
  const rate = d => { const f = 1 / J.quant(d, .3); return [24, 25, 30, 48, 50, 60, 100, 120, 200, 240].reduce((a, b) => Math.abs(b - f) < Math.abs(a - f) ? b : a); };
  o.fps = o.film && o.film.takt.length > 2 ? rate(o.film.takt) : await (async () => { if (!v.requestVideoFrameCallback) return 30; const T = []; v.currentTime = Math.min(.1, v.duration / 4); await new Promise(res => { const t0 = performance.now(), cb = (_, m) => { T.push(m.mediaTime); if (T.length > 26 || performance.now() - t0 > 2500) { v.pause(); res(); } else v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); v.playbackRate = .25; v.play().catch(() => res()); setTimeout(res, 4000); }); v.pause(); v.playbackRate = 1; const d = []; for (let i = 1; i < T.length; i++) if (T[i] > T[i - 1] + .001) d.push(T[i] - T[i - 1]); return d.length < 3 ? 30 : rate(d); })();
  o.close = () => { v.removeAttribute('src'); v.load(); v.remove(); }; return o;
};
A.yuv = function (g, W, H) {
  const d = g.getImageData(0, 0, W, H).data, n = W * H, y = new Uint8Array(n), w2 = W >> 1, h2 = H >> 1, u = new Uint8Array(w2 * h2), v = new Uint8Array(w2 * h2);
  for (let i = 0, p = 0; i < n; i++, p += 4) y[i] = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8;
  for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) { const p = (j * 2 * W + i * 2) * 4, q = p + W * 4, r = d[p] + d[p + 4] + d[q] + d[q + 4], gg = d[p + 1] + d[p + 5] + d[q + 1] + d[q + 5], b = d[p + 2] + d[p + 6] + d[q + 2] + d[q + 6]; u[j * w2 + i] = 128 + ((-43 * r - 85 * gg + 128 * b) >> 10); v[j * w2 + i] = 128 + ((128 * r - 107 * gg - 21 * b) >> 10); }
  return { w: W, h: H, y, u, v };
};

/* Bilder der Reihe nach einlesen, Kamerabewegung und Kanten auf mehreren Kernen; Ergebnis wie beim Springen */
A.lesen = async function (vid, soll, ev, aus, melde) {
  const W = vid.W, H = vid.H, BL = 4, nW = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)), team = [], frei = [], warte = [], offen = new Map(), jobs = []; let id = 0, err = null;
  const mk = () => { const w = new Worker(new URL('bild-arbeiter.js', location.href)); w.onmessage = e => { const q = offen.get(e.data.id); offen.delete(e.data.id); const z = warte.shift(); if (z) z(w); else frei.push(w); e.data.fehler ? q.no(new Error(e.data.fehler)) : q.ok(e.data); }; w.onerror = e => { err = new Error(e.message || 'ARBEITER'); for (const q of offen.values()) q.no(err); offen.clear(); while (warte.length) warte.shift()(w); }; return w; };
  try {
    for (let i = 0; i < nW; i++) { const w = mk(); team.push(w); frei.push(w); }
    const los = async (bilder, kanten, vor) => { const w = frei.pop() || await new Promise(r => warte.push(r)); if (err) throw err; const k = ++id, p = new Promise((ok, no) => offen.set(k, { ok, no })); p.catch(() => { }); w.postMessage({ id: k, w: W, h: H, bilder, kanten, vor }, bilder); jobs.push(p); };
    let B = [], E = [], letzt = null, last = -1, n = 0; const bl = [];
    await vid.film.frames(soll, async (fr, t, i) => {
      window.F.draw(vid.g, fr, W, H, vid.film.rot); bl.push(new Promise(r => vid.canvas.toBlob(r, 'image/jpeg', .93))); const d = vid.g.getImageData(0, 0, W, H).data.buffer; aus.mt.push(t); n++;
      if (!B.length && letzt) { B.push(letzt); E.push(0); } B.push(d); E.push((n - 1) % ev === 0 ? n : 0);
      if (B.length > BL) { letzt = d.slice(0); const b = B, e = E, v = n > b.length; B = []; E = []; await los(b, e, v); } melde(i / soll.length); if (n % 8 === 0) { await bl[Math.max(0, n - 12)]; await pause(); } });
    if (B.length > 1 || B.length && !letzt) await los(B, E, !!letzt);
    for (const r of await Promise.all(jobs)) { aus.ms.push(...r.ms); aus.edges.push(...r.ed); } aus.blobs.push(...await Promise.all(bl)); if (aus.ms.length !== n - 1) throw new Error('PAARE');
  } finally { team.forEach(w => w.terminate()); }
};

/* ---------- Modelle ----------
   person.wasm und koerper.wasm sind TFLite-Modelle (MediaPipe Pose, Apache-2.0), rtm/m26a.wasm und m26b.wasm sind die zwei Hälften von RTMPose-m (ONNX, Apache-2.0); die Endung sorgt nur dafür, dass sie als Binärdatei ausgeliefert werden. */
let M = null, K = null, blaze = null, base = null; // M: Personensuche, K: RTMPose, blaze: Rückfall, falls RTMPose nicht lädt
async function bytes(url, on) { const r = await fetch(url); if (!r.ok) throw new Error('MODELL'); const rd = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; on(value.length); } const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; }
let L = null; const run = async (m, a, dims) => { const x = new L.Tensor(a, dims), r = await m.run(x), out = []; for (let q of (Array.isArray(r) ? r : Object.values(r))) { const dim = Array.from(q.type?.layout?.dimensions || q.shape || []); if (q.accelerator && q.accelerator !== 'wasm') q = await q.moveTo('wasm'); out.push({ dim, a: Float32Array.from(q.toTypedArray()) }); q.delete(); } try { x.delete(); } catch (e) { } return out; };
async function rtm(on) { // RTMPose-m (Halpe26) über onnxruntime-web
  const u = f => new URL('rtm/' + f, base).href, [k, ort] = await Promise.all([import(u('rtmpose.js')), import(u('ort.js'))]); await k.default.load([u('m26a.wasm'), u('m26b.wasm')], { ort, wasm: { mjs: u('ort-wasm.js'), wasm: u('ort-wasm.wasm') }, arbeiter: u('arbeiter.js'), rtm: u('rtmpose.js'), ortUrl: u('ort.js'), gpu: true, on }); return k.default;
}
async function rueckfall(on) { const m = await L.loadAndCompile(await bytes('modell/koerper.wasm', on), { accelerator: 'wasm' }); blaze = a => run(m, a, [1, 256, 256, 3]); }
A.models = async function (say) {
  if (M) return M; let got = 0; const tot = 31e6, on = n => { got += n; say('Erkennungsmodell laden', Math.min(.99, got / tot)); }; base = new URL('.', location.href).href; say('Erkennungsmodell laden', 0);
  const [bp, l, k] = await Promise.all([bytes('modell/person.wasm', on), import(new URL('rt/litert.js', base).href), rtm(on).catch(e => { console.warn('RTMPose nicht verfügbar', e); return null; })]); L = l;
  await L.loadLiteRt(new URL('rt/', base).href); const person = await L.loadAndCompile(bp, { accelerator: 'wasm' }); K = k; if (!K) { got = 0; await rueckfall(on); }
  return M = { person: a => run(person, a, [1, 224, 224, 3]), art: K ? 'rtmpose' : 'blazepose' };
};
const cut = (() => { const mk = n => { const c = document.createElement('canvas'); c.width = c.height = n; return c.getContext('2d', { willReadFrequently: true }); }, G = {}; return (img, n, cx, cy, s, ang, lo) => { const g = G[n] || (G[n] = mk(n)); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.imageSmoothingQuality = 'high'; g.translate(n / 2, n / 2); g.scale(n / s, n / s); g.rotate(-ang); g.translate(-cx, -cy); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, n, n).data, a = new Float32Array(n * n * 3); for (let i = 0, q = 0; i < d.length; i += 4) { a[q++] = lo ? d[i] / 127.5 - 1 : d[i] / 255; a[q++] = lo ? d[i + 1] / 127.5 - 1 : d[i + 1] / 255; a[q++] = lo ? d[i + 2] / 127.5 - 1 : d[i + 2] / 255; } return a; }; })();
const anchors = (() => { const o = []; for (const [f, n] of [[28, 2], [14, 2], [7, 6]]) for (let y = 0; y < f; y++) for (let x = 0; x < f; x++) for (let k = 0; k < n; k++) o.push([(x + .5) / f, (y + .5) / f]); return o; })(), sig = x => 1 / (1 + Math.exp(-x));
/* Personen im Bild: Kacheln in zwei Grössen */
A.persons = async function (img, W, H) {
  const T = [], add = s => { const nx = Math.max(1, Math.ceil((W - s) / (s * .6)) + 1), ny = Math.max(1, Math.ceil((H - s) / (s * .6)) + 1); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) T.push([s / 2 + (nx > 1 ? (W - s) * i / (nx - 1) : (W - s) / 2), s / 2 + (ny > 1 ? (H - s) * j / (ny - 1) : (H - s) / 2), s]); }; const m = Math.min(W, H); add(m); add(m * .55); let out = [];
  for (const [cx, cy, s] of T) { const r = await M.person(cut(img, 224, cx, cy, s, 0, true)), b = r.find(q => q.a.length === 27048).a, c = r.find(q => q.a.length === 2254).a; for (let i = 0; i < 2254; i++) { const p = sig(c[i]); if (p < .45) continue; const q = i * 12, [ax, ay] = anchors[i], X = k => cx + ((b[q + k] / 224 + ax) - .5) * s, Y = k => cy + ((b[q + k] / 224 + ay) - .5) * s, hx = X(4), hy = Y(5), sx = X(6), sy = Y(7), d = Math.hypot(sx - hx, sy - hy); out.push({ p, x: hx, y: hy, s: 2.5 * d, a: Math.atan2(sy - hy, sx - hx) + Math.PI / 2 }); } await pause(); }
  out.sort((a, b) => b.p - a.p); const keep = []; for (const o of out) if (keep.every(k => Math.hypot(k.x - o.x, k.y - o.y) > .22 * Math.max(k.s, o.s))) keep.push(o);
  const fin = []; for (const k of keep.slice(0, 8)) { const r = await A.pose(img, k); if (!r || r.flag < .5) continue; const q = r.pts, xs = q.filter(v => v[2] > .4).map(v => v[0]), ys = q.filter(v => v[2] > .4).map(v => v[1]); if (xs.length < 12) continue; const B = { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], roi: r.next, p: k.p }; B.h = B.box[3] - B.box[1]; if (B.h < 40 || fin.some(f => Math.hypot(f.roi.x - B.roi.x, f.roi.y - B.roi.y) < .25 * B.h)) continue; fin.push(B); }
  return fin.sort((a, b) => b.h - a.h);
};
/* Körperpunkte in einem Ausschnitt */
A.pose = (img, b) => K ? K.pose(img, b) : A.blaze(img, b);
A.blaze = async function (img, b) {
  const a = cut(img, 256, b.x, b.y, b.s, b.a, false), r = await blaze(a), L = r.find(q => q.a.length === 195).a, F = r.find(q => q.a.length === 1).a[0], hm = r.find(q => q.a.length === 159744).a, c = Math.cos(b.a) * b.s / 256, s = Math.sin(b.a) * b.s / 256, pts = [];
  for (let k = 0; k < 39; k++) { let x = L[k * 5], y = L[k * 5 + 1]; const hx = Math.floor(x / 4), hy = Math.floor(y / 4); if (hx >= 0 && hx < 64 && hy >= 0 && hy < 64) { let sw = 0, sx = 0, sy = 0, m = 0; for (let j = Math.max(0, hy - 3); j < Math.min(64, hy + 4); j++) for (let i = Math.max(0, hx - 3); i < Math.min(64, hx + 4); i++) { const w = sig(hm[(j * 64 + i) * 39 + k]); if (w > m) m = w; sw += w; sx += w * i; sy += w * j; } if (m > .5) { x = sx / sw * 4; y = sy / sw * 4; } } x -= 128; y -= 128; pts.push([b.x + c * x - s * y, b.y + s * x + c * y, sig(L[k * 5 + 3])]); }
  const h = pts[33], q = pts[34], d = Math.hypot(q[0] - h[0], q[1] - h[1]); return { pts: pts.slice(0, 33), flag: F, next: { x: h[0], y: h[1], s: 2.5 * d, a: Math.atan2(q[1] - h[1], q[0] - h[0]) + Math.PI / 2 } };
};

const vidScale = p => Math.hypot((p[11][0] + p[12][0] - p[23][0] - p[24][0]) / 2, (p[11][1] + p[12][1] - p[23][1] - p[24][1]) / 2);
/* ---------- vollständige Auswertung ---------- */
A.run = async function (vid, o, say) { // o: {tm, roi, kind, height, len, fpsReal, hand, back, stop()}
  await A.models(say); const f = vid.fps, slow = (o.fpsReal || f) / f, ta = Math.max(0, o.tm - (o.back || 3.6) * slow), t0 = vid.film ? vid.film.at(ta) : await vid.seek(ta), t1 = Math.min(vid.dur, o.tm + .8 * slow), N0 = Math.max(12, Math.min(520, Math.round((t1 - t0) * f)));
  const blobs = [], mt = [], ms = [], edges = [], ev = Math.max(1, Math.round(.05 * (o.fpsReal || f))); let pp = null, last = -1; const chk = () => { if (o.stop && o.stop()) throw new Error('STOPP'); };
  const blob = () => new Promise(r => vid.canvas.toBlob(r, 'image/jpeg', .93));
  const bild = async (t, i) => { if (t <= last + .2 / f) return; last = t; const [b, F] = [await blob(), A.yuv(vid.g, vid.W, vid.H)]; blobs.push(b); mt.push(t); const p = J.pyramid(F); if (pp) ms.push(J.matches(pp, p, null)); pp = p; if (i % ev === 0) edges.push({ i: blobs.length - 1, L: J.uprights(F) }); say('Bilder und Kamerabewegung', i / N0); chk(); if (i % 2 === 0) await pause(); }, soll = Array.from({ length: N0 }, (_, i) => t0 + (i + .5) / f);
  // Der Reihe nach entschlüsseln; geht das nicht, springt das Video wie früher zu jedem Bild
  const leer = () => { for (const a of [blobs, mt, ms, edges]) a.length = 0; pp = null; last = -1; }; let fertig = false;
  if (vid.film) try { await A.lesen(vid, soll, ev, { blobs, mt, ms, edges }, p => { say('Bilder und Kamerabewegung', p); chk(); }); fertig = true; } catch (e) { if (e.message === 'STOPP') throw e; console.warn('Einlesen durch Springen', e); vid.film = null; leer(); }
  if (!fertig) for (let i = 0; i < N0; i++) await bild(await vid.seek(soll[i]), i);
  const n = blobs.length; if (n < 10) throw new Error('KURZ'); const times = mt.map(t => (t - mt[0]) / slow), bmp = i => createImageBitmap(blobs[i]);
  const cam = J.camera(ms); cam.W = vid.W; cam.H = vid.H; cam.edges = edges; cam.dt = (times[n - 1] - times[0]) / (n - 1);
  // Verfolgung vom angeklickten Bild aus in beide Richtungen
  let seed = 0; mt.forEach((t, i) => { if (Math.abs(t - o.tm) < Math.abs(mt[seed] - o.tm)) seed = i; }); const poses = new Array(n).fill(null); let k = 0;
  if (K && K.useGpu === undefined) { const im = await bmp(seed); await K.testGpu(im, o.roi); im.close(); }
  if (K) { const P = await K.track(bmp, n, seed, o.roi, (o.fpsReal || f), async p => { say('Körper verfolgen', Math.min(1, p)); chk(); await pause(); }); P.forEach((p, i) => { poses[i] = p; }); }
  else for (const dir of [1, -1]) { let b = { ...o.roi }, miss = 0; for (let i = dir > 0 ? seed : seed - 1; i >= 0 && i < n; i += dir) { const im = await bmp(i); let r = await A.pose(im, b); if (r.flag < .5) r = await A.pose(im, { ...b, s: b.s * 1.4 }); im.close(); if (r.flag >= .5) { poses[i] = r.pts; miss = 0; const q = r.next; if (isFinite(q.s) && q.s > 40 && q.s < 1.3 * vid.H * (vid.H > vid.W ? 1 : 1) && q.x > 0 && q.x < vid.W) b = q; } else { miss++; b = { ...b, s: Math.min(b.s * 1.05, 900), a: 0 }; if (miss > Math.max(8, .3 * f)) { k += dir > 0 ? n - i - 1 : i; break; } } say('Körper verfolgen', ++k / n); chk(); } }
  // Sprünge verwerfen: Ausschnitt aus den guten Nachbarbildern neu setzen, sonst Lücke überbrücken
  const fill = []; { let bad = J.slips(poses, times, cam, o.height); const roiOf = p => { const m = (a, b) => [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2], h = m(23, 24), s = m(11, 12), l = Math.hypot(s[0] - h[0], s[1] - h[1]); return { x: h[0], y: h[1], l, a: Math.atan2(s[1] - h[1], s[0] - h[0]) + Math.PI / 2 }; };
    for (let r = 0; r < 2 && bad.size; r++) { const again = J.slips(poses, times, cam, o.height, bad); for (const i of [...bad.keys()]) if (!again.has(i)) bad.delete(i); for (const [i, w] of again) bad.set(i, w); }
    const good = i => poses[i] && !bad.has(i); for (const i of [...bad.keys()].sort((a, b) => a - b)) { let a = i - 1, b = i + 1; while (a >= 0 && !good(a)) a--; while (b < n && !good(b)) b++; if (a < 0 || b >= n || times[b] - times[a] > .3) continue; const g = J.bridge(poses, times, cam, i, a, b), q = roiOf(g), A0 = await bmp(a), ra = await A.pose(A0, { ...roiOf(poses[a]), s: 3.4 * vidScale(poses[a]) }); A0.close(); const s = ra.flag > .5 && isFinite(ra.next.s) ? ra.next.s : 3.4 * vidScale(poses[a]), im = await bmp(i); let done = false;
      for (const [k, sh] of [[1, 0], [1.12, 0], [1, -.06], [1, .06], [1.25, 0]]) { const r = await A.pose(im, { x: q.x + sh * s, y: q.y, s: s * k, a: q.a }); if (r.flag < .5) continue; poses[i] = r.pts; const rest = new Set(bad.keys()); rest.delete(i); if (!J.slips(poses, times, cam, o.height, rest).has(i)) { done = true; break; } } im.close();
      if (!done) poses[i] = g; bad.delete(i); fill.push({ i, neu: done }); say('Skelett prüfen', fill.length / (fill.length + bad.size)); chk(); } }
  const d = { frames: new Array(n), poses, times, cam, fill, opt: { height: o.height, len: o.len, kind: o.kind, hand: o.hand } }, tick = async (s, p) => { say(s, p); chk(); await pause(); };
  const load = async (a, b) => { for (let i = 0; i < n; i++) if (i < a || i >= b) d.frames[i] = undefined; for (let i = a; i < b; i++) if (!d.frames[i]) { const im = await bmp(i); vid.g.drawImage(im, 0, 0); im.close(); d.frames[i] = A.yuv(vid.g, vid.W, vid.H); await tick('Bilder vorbereiten', (i - a) / (b - a)); } };
  let r; try { r = await J.analyze(d, load, tick); } finally { d.frames = null; }
  const res = J.pack(d, r); res.name = vid.name.replace(/\.[^.]+$/, ''); res.W = vid.W; res.H = vid.H; res.frame = i => bmp(i); res.fresh = true; return res;
};
/* gespeicherte Beispiele: kleiner Film + Ergebnis */
A.example = async function (id, say) {
  const r = await (await fetch(`beispiele/${id}.json`)).json(), b = await (await fetch(`beispiele/${id}.mp4`)).blob(), v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none'; v.src = URL.createObjectURL(b); document.body.append(v); await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('FORMAT')); v.load(); });
  const n = r.clip[1] - r.clip[0], im = new Array(n); let busy = Promise.resolve(); const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext('2d');
  const grab = k => busy = busy.then(async () => { if (im[k]) return; await new Promise(res => { let d = false; const fin = () => { if (!d) { d = true; clearTimeout(T); res(); } }, T = setTimeout(fin, 900); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(fin); v.onseeked = () => setTimeout(fin, 50); v.currentTime = (k + .5) / r.clipFps; }); g.drawImage(v, 0, 0); im[k] = await createImageBitmap(c); });
  r.frame = async i => { const k = J.clamp(i - r.clip[0], 0, n - 1); if (!im[k]) await grab(k); return im[k]; }; r.preload = async () => { for (let k = 0; k < n; k++) { if (!im[k]) await grab(k); if (say) say(k / n); } v.remove(); }; r.keep = true; return r;
};
})();
