/* Körpererkennung mit RTMPose-m (Halpe26, 256x192, Apache-2.0, OpenMMLab) über onnxruntime-web (MIT).
   Direkter Ersatz für A.pose: K.pose(bild, {x,y,s}) → { pts: 33 Punkte [x,y,sicherheit] in BlazePose-Reihenfolge, flag, next, streit }
   Jedes Bild wird auch gespiegelt ausgewertet. Beide Ergebnisse werden gemittelt; gehen sie weit auseinander, sinkt die Sicherheit des Punkts. */
const K = {}; export default K;
const W = 192, H = 256, SPL = 2, MEAN = [123.675, 116.28, 103.53], STD = [58.395, 57.12, 57.375];
const MIR = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 17, 18, 19, 21, 20, 23, 22, 25, 24];
// BlazePose-Index → Halpe26-Index (Hände und Gesichtsdetails gibt es nicht: nächster Punkt)
const MAP = [0, 1, 1, 1, 2, 2, 2, 3, 4, 0, 0, 5, 6, 7, 8, 9, 10, 9, 10, 9, 10, 9, 10, 11, 12, 13, 14, 15, 16, 24, 25, 20, 21];
let ort, S, SG, g; K.useGpu = undefined;
/* parts: URLs der Modellteile; o: {ort, wasm:{mjs,wasm}, gpu, on(bytes)} */
K.load = async function (parts, o) {
  if (S) return; ort = o.ort; ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = o.wasm; ort.env.logLevel = 'error';
  const B = await Promise.all(parts.map(async u => { const r = await fetch(u); if (!r.ok) throw new Error('MODELL'); const b = new Uint8Array(await r.arrayBuffer()); if (o.on) o.on(b.length); return b; }));
  const m = new Uint8Array(B.reduce((n, b) => n + b.length, 0)); let k = 0; for (const b of B) { m.set(b, k); k += b.length; }
  S = await ort.InferenceSession.create(m, { executionProviders: ['wasm'] });
  if (o.gpu && navigator.gpu) try { if (await navigator.gpu.requestAdapter()) SG = await ort.InferenceSession.create(m, { executionProviders: ['webgpu'] }); } catch (e) { SG = null; }
  const c = document.createElement('canvas'); c.width = W; c.height = H; g = c.getContext('2d', { willReadFrequently: true });
};
async function once(s, img, x, y, h, flip) { // Ausschnitt der Höhe h um (x,y), aufrecht
  const k = H / h, f = flip ? -1 : 1; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; g.setTransform(f * k, 0, 0, k, W / 2 - f * k * x, H / 2 - k * y); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, W, H).data, n = W * H, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) a[c * n + i] = (d[i * 4 + c] - MEAN[c]) / STD[c];
  const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', a, [1, 3, H, W]) }), X = await r.simcc_x.getData(), Y = await r.simcc_y.getData(), nx = W * SPL, ny = H * SPL, P = [];
  const peak = (A, o, N) => { let b = 0; for (let i = 1; i < N; i++) if (A[o + i] > A[o + b]) b = i; let q = b; if (b > 0 && b < N - 1) { const l = A[o + b - 1], c = A[o + b], u = A[o + b + 1], z = l - 2 * c + u; if (z < 0) q += Math.max(-.5, Math.min(.5, .5 * (l - u) / z)); } return [q / SPL, A[o + b]]; };
  for (let j = 0; j < 26; j++) { const q = flip ? MIR[j] : j, [u, a] = peak(X, q * nx, nx), [v, b] = peak(Y, q * ny, ny); P.push([x + f * (u - W / 2) / k, y + (v - H / 2) / k, Math.max(0, Math.min(a, b))]); }
  return P;
}
const hyp = Math.hypot, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
K.pose = async function (img, b) {
  const s = K.useGpu ? SG : S, y = b.y - .02 * b.s, A = await once(s, img, b.x, y, b.s, false), B = await once(s, img, b.x, y, b.s, true);
  const T = hyp(...(() => { const u = mid(A[5], A[6]), v = mid(A[11], A[12]); return [u[0] - v[0], u[1] - v[1]]; })()), L = Math.max(T, .14 * b.s);
  const P = A.map((p, j) => { const q = B[j], e = hyp(p[0] - q[0], p[1] - q[1]) / L, w = p[2] + q[2] || 1, sc = Math.min(p[2], q[2]) > .3 ? 1 : (p[2] + q[2]) / 2; return e > .25 ? [...(p[2] >= q[2] ? p : q).slice(0, 2), Math.min(.3, sc)] : [(p[0] * p[2] + q[0] * q[2]) / w, (p[1] * p[2] + q[1] * q[2]) / w, sc]; });
  const core = [5, 6, 11, 12, 13, 14, 15, 16], flag = core.reduce((a, j) => a + P[j][2], 0) / core.length, h = mid(P[11], P[12]), ys = P.slice(0, 17).concat(P.slice(20)).filter(p => p[2] > .3).map(p => p[1]);
  const box = ys.length > 6 ? 1.3 * (Math.max(...ys) - Math.min(...ys)) : 0, s1 = Math.max(4.6 * T, box), st = Math.min(b.s * 1.08, Math.max(b.s * .93, s1));
  return { pts: MAP.map(j => [...P[j]]), flag, next: { x: h[0], y: h[1], s: st, a: 0 }, streit: core.filter(j => P[j][2] <= .3).length };
};
/* GPU nur verwenden, wenn sie dasselbe liefert wie der Prozessor */
K.testGpu = async function (img, b) { if (!SG) return K.useGpu = false; K.useGpu = false; const a = await K.pose(img, b); try { K.useGpu = true; await K.pose(img, b); const t = performance.now(), c = await K.pose(img, b), dt = performance.now() - t; K.useGpu = dt < 1500 && c.pts.every((p, i) => hyp(p[0] - a.pts[i][0], p[1] - a.pts[i][1]) < .02 * b.s + 3); } catch (e) { K.useGpu = false; } return K.useGpu; };
/* Verfolgung ab Bild seed in beide Richtungen: Ausschnitt folgt einer vorhergesagten Bahn, Sprünge der Hüfte werden nicht übernommen */
K.track = async function (bmp, n, seed, roi, fps, tick) {
  const poses = new Array(n).fill(null); let k = 0;
  for (const dir of [1, -1]) { let b = { x: roi.x, y: roi.y, s: roi.s }, h = [], miss = 0;
    if (dir < 0 && poses[seed]) { const a = poses[seed]; h = [[seed, ...mid(a[23], a[24])]]; b = { ...b, x: h[0][1], y: h[0][2] }; }
    for (let i = dir > 0 ? seed : seed - 1; i >= 0 && i < n; i += dir) {
      const m = h.slice(-5), v = m.length > 1 ? [1, 2].map(c => (m[m.length - 1][c] - m[0][c]) / (m[m.length - 1][0] - m[0][0])) : [0, 0], o = m[m.length - 1], p = o ? { x: o[1] + v[0] * (i - o[0]), y: o[2] + v[1] * (i - o[0]), s: b.s } : b;
      const im = await bmp(i); let r = await K.pose(im, p); const ok = q => q.flag > .45 && (!o || hyp(q.next.x - p.x, q.next.y - p.y) < (.07 + .03 * miss) * p.s);
      if (!ok(r)) { const q = await K.pose(im, { ...p, s: p.s * 1.25 }); if (ok(q)) r = q; } if (im.close) im.close();
      if (ok(r)) { poses[i] = r.pts; h.push([i, r.next.x, r.next.y]); b = r.next; miss = 0; } else if (++miss > Math.max(8, .3 * fps)) break;
      if (tick) await tick(++k / n); } }
  return poses;
};
