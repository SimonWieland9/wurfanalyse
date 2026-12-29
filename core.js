/* Rechenkern der Speerwurf-Analyse. Läuft im Browser und in Node, ohne Abhängigkeiten.
   Bilder: {w,h,y,u,v}  y: Helligkeit w*h, u/v: Farbe in halber Auflösung.
   Koordinaten: Bildpixel, x nach rechts, y nach unten. */
(function (root) {
'use strict';
const J = {};
/* Bildzahlen aus Zeiten: + .01 vor dem Runden, damit genaue Hälften (0.05 s bei 30 Bildern/s = 1.5) nicht durch Mikrosekunden kippen */
const G = 9.81, RAD = Math.PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const median = a => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const quant = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[clamp(Math.round(q * (s.length - 1)), 0, s.length - 1)]; };
const hyp = Math.hypot;
Object.assign(J, { median, quant, clamp });

/* ---------- kleine lineare Algebra ---------- */
function solve(A, b) { // Gauss, A: n×n (Array von Arrays)
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function lsq(rows, ys, ws) { // gewichtete kleinste Quadrate
  const n = rows[0].length, A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  for (let i = 0; i < rows.length; i++) { const w = ws ? ws[i] : 1, r = rows[i]; for (let a = 0; a < n; a++) { b[a] += w * r[a] * ys[i]; for (let c = 0; c < n; c++) A[a][c] += w * r[a] * r[c]; } }
  return solve(A, b);
}
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul = (a, b) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]; return o; };
const inv = m => { const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = 1 / (a * A + b * B + c * C); return [A * D, (c * h - b * i) * D, (b * f - c * e) * D, B * D, (a * i - c * g) * D, (c * d - a * f) * D, C * D, (b * g - a * h) * D, (a * e - b * d) * D]; };
const app = (m, x, y) => { const z = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / z, (m[3] * x + m[4] * y + m[5]) / z]; };
Object.assign(J, { mul, inv, app, I3, lsq });

/* ---------- Kamerabewegung ---------- */
function shrink(y, w, h, W) { // auf Breite W (Flächenmittel ganzzahlig)
  const k = Math.max(1, Math.round(w / W)), nw = Math.floor(w / k), nh = Math.floor(h / k), o = new Float32Array(nw * nh);
  for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) { let s = 0; for (let b = 0; b < k; b++) { const q = (j * k + b) * w + i * k; for (let a = 0; a < k; a++) s += y[q + a]; } o[j * nw + i] = s / (k * k); }
  return { w: nw, h: nh, d: o, k };
}
function down(p) { const w = p.w >> 1, h = p.h >> 1, o = new Float32Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = 2 * j * p.w + 2 * i; o[j * w + i] = (p.d[q] + p.d[q + 1] + p.d[q + p.w] + p.d[q + p.w + 1]) / 4; } return { w, h, d: o }; }
J.yuv = function (d, W, H) { // RGBA → Helligkeit und Farbe
  const n = W * H, y = new Uint8Array(n), w2 = W >> 1, h2 = H >> 1, u = new Uint8Array(w2 * h2), v = new Uint8Array(w2 * h2);
  for (let i = 0, p = 0; i < n; i++, p += 4) y[i] = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8;
  for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) { const p = (j * 2 * W + i * 2) * 4, q = p + W * 4, r = d[p] + d[p + 4] + d[q] + d[q + 4], gg = d[p + 1] + d[p + 5] + d[q + 1] + d[q + 5], b = d[p + 2] + d[p + 6] + d[q + 2] + d[q + 6]; u[j * w2 + i] = 128 + ((-43 * r - 85 * gg + 128 * b) >> 10); v[j * w2 + i] = 128 + ((128 * r - 107 * gg - 21 * b) >> 10); }
  return { w: W, h: H, y, u, v };
};
J.pyramid = function (img) { const a = [shrink(img.y, img.w, img.h, 640)]; while (a.length < 4 && a[a.length - 1].w > 60) a.push(down(a[a.length - 1])); return a; };
function corners(p, box) {
  const { w, h, d } = p, C = 18, out = [];
  for (let cy = 8; cy + C < h - 8; cy += C) for (let cx = 8; cx + C < w - 8; cx += C) {
    let best = 60, bx = -1, by = 0;
    for (let y = cy; y < cy + C; y += 2) for (let x = cx; x < cx + C; x += 2) {
      if (box && x > box[0] && x < box[2] && y > box[1] && y < box[3]) continue;
      let a = 0, b = 0, c = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const q = (y + j) * w + x + i, gx = d[q + 1] - d[q - 1], gy = d[q + w] - d[q - w]; a += gx * gx; b += gx * gy; c += gy * gy; }
      const m = (a + c) / 2 - Math.sqrt((a - c) * (a - c) / 4 + b * b);
      if (m > best) { best = m; bx = x; by = y; }
    }
    if (bx >= 0) out.push([bx, by]);
  }
  return out;
}
const R = 5, NW = (2 * R + 1) * (2 * R + 1), T0 = new Float32Array(NW), GX = new Float32Array(NW), GY = new Float32Array(NW);
function lk(A, B, x, y, gx0, gy0) {
  let u = gx0 / 2 ** (A.length), v = gy0 / 2 ** (A.length), err = 0;
  for (let l = A.length - 1; l >= 0; l--) {
    u *= 2; v *= 2;
    const a = A[l], b = B[l], s = 2 ** l, px = x / s, py = y / s, w = a.w, h = a.h;
    if (px < R + 2 || py < R + 2 || px > w - R - 3 || py > h - R - 3) { continue; }
    let sxx = 0, sxy = 0, syy = 0, n = 0; const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
    const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy, d = a.d;
    const S = q => d[q] * w00 + d[q + 1] * w10 + d[q + w] * w01 + d[q + w + 1] * w11;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const q = (y0 + j) * w + x0 + i, gx = (S(q + 1) - S(q - 1)) / 2, gy = (S(q + w) - S(q - w)) / 2; T0[n] = S(q); GX[n] = gx; GY[n] = gy; n++; sxx += gx * gx; sxy += gx * gy; syy += gy * gy; }
    const det = sxx * syy - sxy * sxy; if (det < 1e-3) continue;
    for (let it = 0; it < 12; it++) {
      const X = px + u, Y = py + v; if (X < R + 1 || Y < R + 1 || X > w - R - 2 || Y > h - R - 2) return null;
      const X0 = Math.floor(X), Y0 = Math.floor(Y), fX = X - X0, fY = Y - Y0, a0 = (1 - fX) * (1 - fY), a1 = fX * (1 - fY), a2 = (1 - fX) * fY, a3 = fX * fY, e = b.d;
      let bx = 0, by = 0; n = 0; err = 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const q = (Y0 + j) * w + X0 + i, dd = T0[n] - (e[q] * a0 + e[q + 1] * a1 + e[q + w] * a2 + e[q + w + 1] * a3); bx += dd * GX[n]; by += dd * GY[n]; err += Math.abs(dd); n++; }
      const du = (syy * bx - sxy * by) / det, dv = (sxx * by - sxy * bx) / det; u += du; v += dv; if (du * du + dv * dv < 1e-4) break;
    }
  }
  return err / NW > 14 ? null : [x + u, y + v];
}
/* Punktpaare zwischen zwei Bildern (640er Auflösung) */
J.matches = function (A, B, box, guess) {
  const k = A[0].k, bx = box && box.map(v => v / k), out = [];
  for (const [x, y] of corners(A[0], bx)) { const r = lk(A, B, x, y, guess ? guess[0] : 0, guess ? guess[1] : 0); if (r) out.push([x, y, r[0], r[1]]); }
  return { pts: out, w: A[0].w, h: A[0].h, k };
};
// Drehmodell: [wx,wy,wz,zoom]
const rotH = (q, f, cx, cy) => {
  const [wx, wy, wz, z] = q, th = hyp(wx, wy, wz), s = th < 1e-9 ? 1 : Math.sin(th) / th, c = th < 1e-9 ? .5 : (1 - Math.cos(th)) / (th * th);
  const Rm = [1 - c * (wy * wy + wz * wz), -s * wz + c * wx * wy, s * wy + c * wx * wz, s * wz + c * wx * wy, 1 - c * (wx * wx + wz * wz), -s * wx + c * wy * wz, -s * wy + c * wx * wz, s * wx + c * wy * wz, 1 - c * (wx * wx + wy * wy)];
  const F = f * (1 + z);
  return mul([F, 0, cx, 0, F, cy, 0, 0, 1], mul(Rm, [1 / f, 0, -cx / f, 0, 1 / f, -cy / f, 0, 0, 1]));
};
function fitRot(P, f, cx, cy, q0, iters) {
  let q = q0 || [0, 0, 0, 0];
  for (let it = 0; it < iters; it++) {
    const H = rotH(q, f, cx, cy), A = [], b = [];
    for (const p of P) { const [X, Y] = app(H, p[0], p[1]), x = (X - cx) / f, y = (Y - cy) / f; A.push([-f * x * y, f * (1 + x * x), -f * y, X - cx], [-f * (1 + y * y), f * x * y, f * x, Y - cy]); b.push(p[2] - X, p[3] - Y); }
    const d = lsq(A, b); if (!d) return null; q = q.map((v, i) => v + d[i]);
  }
  return q;
}
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
J.fitMotion = function (m, f) {
  const P = m.pts, cx = m.w / 2, cy = m.h / 2; if (P.length < 8) return null;
  let best = null, bn = -1; seed = 7;
  for (let k = 0; k < 90; k++) {
    const s = [0, 1, 2].map(() => P[Math.floor(rnd() * P.length)]), q = fitRot(s, f, cx, cy, null, 1);
    if (!q || Math.abs(q[3]) > .1 || Math.abs(q[2]) > .1) continue;
    const H = rotH(q, f, cx, cy); let n = 0; for (const p of P) { const [X, Y] = app(H, p[0], p[1]), e = hyp(X - p[2], Y - p[3]); if (e < 1.2) n += 1 - e / 2.4; }
    if (n > bn) { bn = n; best = q; }
  }
  if (!best) return null;
  let q = best, inl = P;
  for (let r = 0; r < 3; r++) { const H = rotH(q, f, cx, cy); inl = P.filter(p => { const [X, Y] = app(H, p[0], p[1]); return hyp(X - p[2], Y - p[3]) < (r ? .8 : 1.3); }); if (inl.length < 6) return null; q = fitRot(inl, f, cx, cy, q, 2) || q; }
  const H = rotH(q, f, cx, cy); let e = 0; for (const p of P) { const [X, Y] = app(H, p[0], p[1]); e += Math.min(1.5, hyp(X - p[2], Y - p[3])); }
  return { q, H, inl: inl.length / P.length, n: P.length, err: e / P.length };
};
/* alle Paare → Drehung und Brennweite je Bild (volle Auflösung) */
const rotM = q => { const H = rotH([q[0], q[1], q[2], 0], 1, 0, 0); return H; };
const tr3 = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
J.camera = function (ms) {
  const N = ms.length + 1, w = ms[0].w, h = ms[0].h, k = ms[0].k, long = Math.max(w, h);
  const md = m => m.pts.length ? [median(m.pts.map(p => p[2] - p[0])), median(m.pts.map(p => p[3] - p[1]))] : [0, 0], D = ms.map(md), shift = D.map(d => hyp(...d));
  const net = D.reduce((a, d) => a + d[0], 0), fixed = quant(shift, .9) < .15 && Math.abs(net) < .012 * long;
  let f = .8 * long, fEst = false; const R = [I3], z = [1], qs = []; let bad = 0;
  if (!fixed) {
    const big = ms.map((m, i) => ({ m, s: Math.abs(D[i][0]) })).filter(o => o.m.pts.length > 25 && o.s > 1.2).sort((a, b) => b.s - a.s), pick = big.filter((_, i) => i % Math.max(1, Math.floor(big.length / 24)) === 0).slice(0, 24);
    if (pick.length >= 6) {
      const F = [.6, .68, .76, .84, .94, 1.06, 1.25, 1.5, 1.9, 2.5, 3.4], E = F.map(c => { let e = 0; for (const o of pick) { const r = J.fitMotion(o.m, c * long); e += r ? r.err : 1.5; } return e / pick.length; });
      let b = 0; E.forEach((e, i) => { if (e < E[b]) b = i; });
      if (Math.max(...E) - E[b] > .02) { f = F[b] * long; fEst = true; if (b > 0 && b < F.length - 1) { const x = [b - 1, b, b + 1].map(i => 1 / F[i]), y = [b - 1, b, b + 1].map(i => E[i]), c = lsq(x.map(v => [1, v, v * v]), y); if (c && c[2] > 0) f = long / clamp(-c[1] / 2 / c[2], x[2], x[0]); } if (f > 1.6 * long && E[2] - E[b] < .03) { f = .8 * long; fEst = false; } }
    }
    let last = [0, 0, 0, 0];
    for (const m of ms) { const r = J.fitMotion(m, f), good = r && r.inl > .15; if (good) { last = r.q; qs.push(r.inl); } else bad++; const q = good ? r.q : last; R.push(mul(rotM(q), R[R.length - 1])); z.push(z[z.length - 1] * (1 + (Math.abs(q[3]) > .0015 ? q[3] : 0))); }
  } else for (let i = 1; i < N; i++) { R.push(I3); z.push(1); }
  return { fixed, R, z, f: f * k, fRel: f / long, fEst, inl: fixed ? 1 : median(qs), bad, W: w * k, H: h * k };
};
/* ---------- Senkrechte Kanten (Masten, Pfosten, Gebäude): zeigen, wie schief die Kamera war ---------- */
J.uprights = function (img) { // → [x oben, y oben, x unten, y unten] in Bildpixeln
  const p = shrink(img.y, img.w, img.h, Math.max(img.w, img.h) > 1400 ? img.w / 2 : img.w), { w, h, d, k } = p, act = [], out = [], minL = Math.max(26, .045 * h), T = Math.tan(13 * RAD);
  const end = c => { if (c.y1 - c.y0 < minL || c.n < .75 * (c.y1 - c.y0)) return; let P = c.p; for (let r = 0; r < 3; r++) { const f = lsq(P.map(q => [1, q[1] - c.y0]), P.map(q => q[0])); if (!f) return; c.f = f; const e = P.map(q => Math.abs(q[0] - f[0] - f[1] * (q[1] - c.y0))); c.e = Math.sqrt(e.reduce((a, b) => a + b * b, 0) / e.length); const Q = P.filter((_, i) => e[i] < Math.max(.5, 2.5 * c.e)); if (Q.length === P.length) break; P = Q; } if (P.length < .7 * c.n || c.e > .4 || Math.abs(c.f[1]) > T) return; const L = c.y1 - c.y0, m = (k - 1) / 2; out.push([c.f[0] * k + m, c.y0 * k + m, (c.f[0] + c.f[1] * L) * k + m, c.y1 * k + m]); };
  for (let y = 2; y < h - 2; y++) {
    const q = y * w, C = []; let l = 0; for (let x = 3; x < w - 3; x++) { const g = d[q + x + 1] - d[q + x - 1], a = Math.abs(g); if (a < 9) continue; const b = Math.abs(d[q + x] - d[q + x - 2]), c = Math.abs(d[q + x + 2] - d[q + x]); if (a < b || a <= c || Math.abs(d[q + w + x] - d[q - w + x]) > .45 * a) continue; const z = b - 2 * a + c; C.push([x + (z < 0 ? clamp((b - c) / z / 2, -.5, .5) : 0), g > 0 ? 1 : -1, 0]); l++; }
    for (let i = act.length - 1; i >= 0; i--) { const c = act[i]; let b = null, e = 1.1; for (const o of C) if (!o[2] && o[1] === c.s) { const z = Math.abs(o[0] - c.x); if (z < e) { e = z; b = o; } } if (b) { b[2] = 1; c.x = b[0]; c.y1 = y; c.n++; c.p.push([b[0], y]); } else if (y - c.y1 > 3) { end(c); act.splice(i, 1); } }
    for (const o of C) if (!o[2]) act.push({ x: o[0], s: o[1], y0: y, y1: y, n: 1, p: [[o[0], y]] });
  }
  act.forEach(end); return out;
};
/* Lot aus diesen Kanten. E: [{i, L:[Kanten]}], ray(i,p): Sehstrahl in Bild-0-Koordinaten, d0: bisherige Schätzung, zp: Blickrichtung beim Abwurf */
J.plumb = function (E, poses, ray, d0, zp, near) { // near: Gewicht je Bild, denn die Kameradrehung driftet über Sekunden etwas
  const nrm = v => { const l = hyp(...v); return v.map(x => x / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const a1 = nrm(cross(d0, zp)), a2 = cross(a1, d0), S = []; // d = d0 + u·a1 + v·a2: u seitlich geneigt, v nach vorn oder hinten
  for (const { i, L } of E) { const p = poses[i], W = near ? near(i) : 1; if (W < .1) continue; let B = null; if (p) { const X = p.map(q => q[0]), Y = p.map(q => q[1]), m = .12 * (Math.max(...Y) - Math.min(...Y)); B = [Math.min(...X) - m, Math.min(...Y) - m, Math.max(...X) + m, Math.max(...Y) + m]; }
    for (const l of L) { const x = (l[0] + l[2]) / 2, y = (l[1] + l[3]) / 2; if (B && x > B[0] && x < B[2] && y > B[1] && y < B[3]) continue; const r = nrm(ray(i, [l[0], l[1]])), s = nrm(ray(i, [l[2], l[3]])), n = nrm(cross(r, s)), m = nrm([r[0] + s[0], r[1] + s[1], r[2] + s[2]]); S.push({ a: dot(n, a1), b: dot(n, a2), c: dot(n, d0), w: W * clamp((hyp(l[2] - l[0], l[3] - l[1]) / 260) ** 1.5, .02, 1), az: Math.atan2(dot(m, a1), dot(m, a2)) }); } }
  if (S.length < 6) return null; S.sort((a, b) => b.w - a.w); const Q = S.slice(0, 260), lim = .4 * RAD, sP = [6 * RAD, 6 * RAD], err = (q, u, v) => Math.abs(q.a * u + q.b * v + q.c); let best = null, bs = 0; seed = 11;
  const score = (u, v) => { let s = 0; const bin = {}; for (const q of Q) { const e = err(q, u, v) / lim; if (e < 1) { const k = Math.round(q.az / (1.2 * RAD)); bin[k] = (bin[k] || 0) + q.w * (1 - e * e); } } for (const k in bin) s += Math.min(1.5, bin[k]); return s * Math.exp(-((u / sP[0]) ** 2 + (v / sP[1]) ** 2) / 8); };
  for (let k = 0; k < 900; k++) { const p = Q[Math.floor(rnd() * Q.length)], q = Q[Math.floor(rnd() * Q.length)]; let D = p.a * q.b - p.b * q.a, u, v; if (Math.abs(D) > .02) { u = (-p.c * q.b + p.b * q.c) / D; v = (-p.a * q.c + p.c * q.a) / D; } else { v = 0; u = -p.c / p.a; } if (!(Math.abs(u) < 12 * RAD && Math.abs(v) < 14 * RAD)) continue; const s = score(u, v); if (s > bs) { bs = s; best = [u, v]; } }
  if (!best) return null; let I = Q, sg = 0; for (let r = 0; r < 4; r++) { I = Q.filter(q => err(q, ...best) < lim); if (I.length < 6) return null; const A = I.map(q => [q.a, q.b]), b = I.map(q => -q.c), w = I.map(q => q.w); A.push([1, 0], [0, 1]); b.push(0, 0); w.push((.25 * RAD / sP[0]) ** 2, (.25 * RAD / sP[1]) ** 2); best = lsq(A, b, w); if (!best) return null; }
  const bins = new Map(); for (const q of I) { const k = Math.round(q.az / (1.2 * RAD)); if (!bins.has(k)) bins.set(k, q); } let m = [[(.25 * RAD / sP[0]) ** 2, 0], [0, (.25 * RAD / sP[1]) ** 2]]; for (const q of bins.values()) { m[0][0] += q.a * q.a; m[0][1] += q.a * q.b; m[1][0] += q.a * q.b; m[1][1] += q.b * q.b; } const x = solve(m, [1, 0]); sg = x ? .25 * Math.sqrt(x[0]) : 9;
  const share = I.reduce((a, q) => a + q.w, 0) / Q.reduce((a, q) => a + q.w, 0), d = nrm([0, 1, 2].map(k => d0[k] + best[0] * a1[k] + best[1] * a2[k]));
  return { down: d, n: bins.size, seg: I.length, share, sig: sg, side: best[0] / RAD, ok: bins.size >= 3 && sg < .5 && share > .25 };
};
/* ---------- Lage der Wurfebene ----------
   Kamera im Ursprung, dreht nur. Anlauf und Wurf liegen in einer senkrechten Ebene im Abstand D.
   Je weiter weg der Körper, desto kleiner erscheint er: daraus folgen Richtung und Abstand der Ebene. */
J.geometry = function (poses, cam, o, ip) {
  const N = poses.length, cx = cam.W / 2, cy = cam.H / 2, ray = (i, p) => { const f = cam.f * cam.z[i], a = (p[0] - cx) / f, b = (p[1] - cy) / f, m = cam.R[i]; return [m[0] * a + m[3] * b + m[6], m[1] * a + m[4] * b + m[7], m[2] * a + m[5] * b + m[8]]; };
  const nrm = v => { const l = hyp(...v); return v.map(x => x / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const idx = []; for (let i = 0; i < N; i++) if (poses[i]) idx.push(i);
  // Lot: aus der Schwenkachse, sonst aus der Kamerahaltung
  const col = (i, k) => { const m = cam.R[i]; return [m[k * 3], m[k * 3 + 1], m[k * 3 + 2]]; }; // Kameraachse k von Bild i in Bild-0-Koordinaten
  const yMean = nrm(idx.reduce((a, i) => { const c = col(i, 1); return [a[0] + c[0], a[1] + c[1], a[2] + c[2]]; }, [0, 0, 0]));
  let down = yMean, panDeg = 0;
  { const z0 = col(idx[0], 2), z1 = col(idx[idx.length - 1], 2); panDeg = Math.acos(clamp(dot(z0, z1), -1, 1)) / RAD; }
  if (panDeg > 20) { // Achse, um die die Blickrichtung kreist: Normale der Blickrichtungen
    const Z = idx.map(i => col(i, 2)); let best = yMean; // minimiere die Streuung von z·a (gleiche Neigung) in der Nähe von yMean
    const ax1 = nrm(cross(yMean, col(idx[idx.length >> 1], 2))), ax2 = cross(yMean, ax1), A = [], b = []; const mz = [0, 1, 2].map(k => Z.reduce((a, z) => a + z[k], 0) / Z.length);
    for (const z of Z) { const d = [z[0] - mz[0], z[1] - mz[1], z[2] - mz[2]]; A.push([dot(d, ax1), dot(d, ax2)]); b.push(-dot(d, yMean)); } A.push([.12 * Math.sqrt(Z.length), 0], [0, .12 * Math.sqrt(Z.length)]); b.push(0, 0);
    const s = lsq(A, b); if (s && hyp(...s) < .2) best = nrm([0, 1, 2].map(k => yMean[k] + s[0] * ax1[k] + s[1] * ax2[k])); down = best;
  }
  const lot = cam.edges && o.level == null ? J.plumb(cam.edges, poses, ray, down, col(ip, 2), i => Math.exp(-(((i - ip) * (cam.dt || .017) / .3) ** 2) / 2)) : null; if (lot && lot.ok) down = lot.down; // gemessen statt geschätzt
  let e1, e3; const basis = () => { const z = col(ip, 2); e1 = nrm(cross(down, z)); e3 = cross(e1, down); }; basis(); // e1 rechts, e3 vorwärts
  const pol = r => { const x = dot(r, e1), y = dot(r, down), z = dot(r, e3), h = hyp(x, z); return [Math.atan2(x, z), y / h]; };
  const mp = (p, a, b) => [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2], ang = (i, a, b) => { const u = nrm(ray(i, a)), v = nrm(ray(i, b)); return Math.asin(clamp(hyp(...cross(u, v)), 0, 1)); };
  const obs = []; for (const i of idx) { const p = poses[i]; if (Math.min(p[11][2], p[12][2], p[23][2], p[24][2], Math.max(p[27][2], p[28][2])) < .5) continue; const sh = mp(p, 11, 12), hp = mp(p, 23, 24), s = ang(i, sh, hp) + Math.max(ang(i, p[23], p[25]) + ang(i, p[25], p[27]), ang(i, p[24], p[26]) + ang(i, p[26], p[28])), hy = [p[27], p[28], p[29], p[30], p[31], p[32]].reduce((a, q) => q[1] > a[1] ? q : a); obs.push({ i, az: pol(ray(i, hp))[0], s, el: pol(ray(i, hy))[1], ex: pol(ray(i, hy))[0] }); }
  if (obs.length < 6) throw new Error('KEIN_KOERPER');
  const azP = obs.reduce((a, q) => Math.abs(q.i - ip) < Math.abs(a.i - ip) ? q : a).az, lo = Math.min(...obs.map(q => q.az)), hi = Math.max(...obs.map(q => q.az)), nb = clamp(Math.round((hi - lo) / (3 * RAD)), 1, 14), bins = Array.from({ length: nb }, () => []);
  for (const q of obs) bins[clamp(Math.floor((q.az - lo) / (hi - lo + 1e-9) * nb), 0, nb - 1)].push(q);
  const sm = median(obs.map(q => q.s)), A = [], b = [], w = []; for (const B of bins) if (B.length > 2) { const az = median(B.map(q => q.az)), v = quant(B.map(q => q.s), .7); A.push([Math.cos(az), Math.sin(az)]); b.push(v); w.push(1 / (.05 * sm) ** 2); }
  A.push([-Math.sin(azP), Math.cos(azP)]); b.push(0); w.push(1 / ((hi - lo > 25 * RAD ? .45 : .2) * sm) ** 2);
  const c = lsq(A, b, w); let tp = Math.atan2(c[1], c[0]); tp = clamp(tp, azP - 62 * RAD, azP + 62 * RAD); if (o.yaw != null) tp = azP + o.yaw * RAD;
  const c1 = A.slice(0, -1).map((r, i) => b[i] / (r[0] * Math.cos(tp) + r[1] * Math.sin(tp))); const D = BODY * o.height / median(c1.length ? c1 : [sm]);
  // Boden waagrecht: Fusspunkte (jeweils tiefster Fuss) auf einer Geraden
  const gx = [], gy = []; for (let k = 0; k < obs.length; k += 1) { const q = obs[k], near = obs.filter(r => Math.abs(r.i - q.i) <= 4); const X = D * Math.tan(q.ex - tp), Y = D * q.el / Math.cos(q.ex - tp); if (near.every(r => D * r.el / Math.cos(r.ex - tp) <= Y + .02)) { gx.push(X); gy.push(Y); } }
  let roll = 0, slope = 0; if (gx.length >= 3 && Math.max(...gx) - Math.min(...gx) > 2.5) { let ii = gx.map((_, i) => i), r = null; for (let k = 0; k < 4 && ii.length >= 3; k++) { r = lsq(ii.map(i => [1, gx[i]]), ii.map(i => gy[i])); const e = ii.map(i => Math.abs(gy[i] - r[0] - r[1] * gx[i])), l = Math.max(.08, 2.2 * median(e)); const n = ii.filter((_, k) => e[k] <= l); if (n.length === ii.length) break; ii = n; } slope = Math.atan(r[1]) / RAD; roll = clamp(slope, -7, 7) * RAD; }
  if (lot && lot.ok) roll = 0; if (o.level != null) roll = o.level * RAD;
  const zz = [0, 1, 2].map(k => Math.sin(tp) * e1[k] + Math.cos(tp) * e3[k]), xx0 = [0, 1, 2].map(k => Math.cos(tp) * e1[k] - Math.sin(tp) * e3[k]), xx = [0, 1, 2].map(k => Math.cos(roll) * xx0[k] + Math.sin(roll) * down[k]), yy = [0, 1, 2].map(k => -Math.sin(roll) * xx0[k] + Math.cos(roll) * down[k]);
  const M = [], I = []; const g = { D, yaw: (tp - azP) / RAD, roll: roll / RAD, slope, panDeg, lot, azRange: (hi - lo) / RAD, dir: 1, M, I };
  g.build = dir => { g.dir = dir; for (let i = 0; i < N; i++) { const f = cam.f * cam.z[i], B = [...xx, ...yy, ...zz], Q = mul(mul(B, tr3(cam.R[i])), [1 / f, 0, -cx / f, 0, 1 / f, -cy / f, 0, 0, 1]); M[i] = mul([D * dir, 0, 0, 0, -D, 0, 0, 0, 1], Q); I[i] = inv(M[i]); } };
  g.build(1); g.m = (i, x, y) => app(M[i], x, y); g.px = (i, X, Y) => app(I[i], X, Y);
  g.loc = (i, X, Y, th) => { const a = app(I[i], X - .3 * Math.cos(th), Y - .3 * Math.sin(th)), b = app(I[i], X + .3 * Math.cos(th), Y + .3 * Math.sin(th)); return { th: Math.atan2(-(b[1] - a[1]), b[0] - a[0]), k: hyp(b[0] - a[0], b[1] - a[1]) / .6 }; };
  return g;
};

/* ---------- Vordergrund: Bild minus Hintergrund aus zeitlich entfernten Bildern ---------- */
J.foreground = function (frames, G, t, gaps, roi, k = 1) { // k: Rasterweite in Pixeln
  const F = frames[t], { w, h } = F, x0 = clamp(roi[0] | 0, 0, w - 2 * k) & ~1, y0 = clamp(roi[1] | 0, 0, h - 2 * k) & ~1, W = Math.max(2, Math.floor((clamp(roi[2] | 0, x0 + 2 * k, w) - x0) / k)), H = Math.max(2, Math.floor((clamp(roi[3] | 0, y0 + 2 * k, h) - y0) / k)), W2 = W >> 1, H2 = H >> 1, w2 = w >> 1, h2 = h >> 1;
  const src = []; for (const g of gaps) { const q = t + g; if (q >= 0 && q < frames.length && frames[q]) src.push(q); }
  const n = src.length, D = new Int16Array(W * H), U = new Int16Array(W2 * H2), V = new Int16Array(W2 * H2);
  const T = src.map(q => mul(inv(G[q]), G[t])), a = new Int16Array(n), bu = new Int16Array(n), bv = new Int16Array(n);
  const med = (r, c) => { for (let i = 1; i < c; i++) { const v = r[i]; let j = i - 1; while (j >= 0 && r[j] > v) { r[j + 1] = r[j]; j--; } r[j + 1] = v; } return c % 2 ? r[c >> 1] : (r[(c >> 1) - 1] + r[c >> 1]) >> 1; };
  // Kachelweise und erst bei Bedarf: die Suche entlang einer Linie braucht nur einen kleinen Teil der Fläche. Abbildung je Zeile, alle 16 Rasterpunkte exakt, dazwischen linear
  const cell = 16, TS = 32, TX = Math.max(1, W >> 5), TY = Math.max(1, H >> 5), da = new Uint8Array(TX * TY), nc = Math.ceil(2 * TS / cell) + 2, PX = src.map(() => new Float32Array(nc)), PY = src.map(() => new Float32Array(nc)), Y8 = src.map(q => frames[q].y), U8 = src.map(q => frames[q].u), V8 = src.map(q => frames[q].v), Fy = F.y, Fu = F.u, Fv = F.v, act = new Uint8Array(W * H); // act 1: hier bewegt sich etwas
  const kachel = (tx, ty) => {
    da[ty * TX + tx] = 1; const i0 = tx * TS, i1 = tx === TX - 1 ? W : i0 + TS, j0 = ty * TS, j1 = ty === TY - 1 ? H : j0 + TS, b0 = i0 / cell, b1 = Math.ceil(i1 / cell), m2 = Math.min(W2, (i1 + 1) >> 1);
    for (let j = j0; j < j1; j++) {
      const Y = y0 + j * k; for (let s = 0; s < n; s++) { const m = T[s], ax = PX[s], ay = PY[s]; for (let c = b0; c <= b1; c++) { const X = x0 + c * cell * k, z = m[6] * X + m[7] * Y + m[8]; ax[c - b0] = (m[0] * X + m[1] * Y + m[2]) / z; ay[c - b0] = (m[3] * X + m[4] * Y + m[5]) / z; } }
      for (let i = i0; i < i1; i++) {
        let c = 0; const b = (i >> 4) - b0, f = (i & 15) / cell, e = 1 - f;
        for (let s = 0; s < n; s++) { const ax = PX[s], ay = PY[s], px = ax[b] * e + ax[b + 1] * f, py = ay[b] * e + ay[b + 1] * f; if (px < 0 || py < 0 || px >= w - 1 || py >= h - 1) continue; const xi = px | 0, yi = py | 0, fx = px - xi, fy = py - yi, q = yi * w + xi, d = Y8[s]; a[c++] = (d[q] * (1 - fx) + d[q + 1] * fx) * (1 - fy) + (d[q + w] * (1 - fx) + d[q + w + 1] * fx) * fy; }
        if (c) D[j * W + i] = Fy[Y * w + x0 + i * k] - med(a, c);
      }
      if (!(j & 1) && (j >> 1) < H2) for (let i = i0 >> 1; i < m2; i++) {
        let c = 0; const ii = 2 * i, b = (ii >> 4) - b0, f = (ii & 15) / cell, e = 1 - f;
        for (let s = 0; s < n; s++) { const ax = PX[s], ay = PY[s], px = (ax[b] * e + ax[b + 1] * f) >> 1, py = (ay[b] * e + ay[b + 1] * f) >> 1; if (px < 0 || py < 0 || px >= w2 || py >= h2) continue; const q = py * w2 + px; bu[c] = U8[s][q]; bv[c++] = V8[s][q]; }
        if (c) { const q = (Y >> 1) * w2 + ((x0 + ii * k) >> 1), o = (j >> 1) * W2 + i; U[o] = Fu[q] - med(bu, c); V[o] = Fv[q] - med(bv, c); }
      }
    }
    for (let j = j0; j < j1; j++) { const r = Math.min(H2 - 1, j >> 1) * W2; for (let i = i0; i < i1; i++) { const q = j * W + i, c = r + Math.min(W2 - 1, i >> 1); if (D[q] > 4 || D[q] < -4 || U[c] > 3 || U[c] < -3 || V[c] > 3 || V[c] < -3) act[q] = 1; } }
  };
  // Umgebung von (x,y) im Raster bis Abstand r bereitstellen
  const bereit = (x, y, r) => { const a = Math.min(TX - 1, Math.max(0, x - r) >> 5), b = Math.min(TX - 1, Math.max(0, x + r) >> 5), c = Math.min(TY - 1, Math.max(0, y - r) >> 5), d = Math.min(TY - 1, Math.max(0, y + r) >> 5); for (let v = c; v <= d; v++) for (let u = a; u <= b; u++) if (!da[v * TX + u]) kachel(u, v); };
  const voll = () => { for (let v = 0; v < TY; v++) for (let u = 0; u < TX; u++) if (!da[v * TX + u]) kachel(u, v); return g; };
  const g = { x0, y0, W, H, W2, H2, D, U, V, k, F, act, bereit, voll }; return g;
};
/* Kanten im Hintergrund (Dächer, Bahnlinien) schlagen bei kleinsten Lagefehlern durch: Unterschied um einen Teil der dortigen Kante kürzen */
J.calm = function (g) { if (g.voll) g.voll(); const f = (D, W, H, S, w, x0, y0, st, km) => { const B = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) B[y * W + x] = S[(y0 + y * st) * w + x0 + x * st] - D[y * W + x]; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, e = hyp(B[i + 1] - B[i - 1], B[i + W] - B[i - W]) / 2 / st * km, d = D[i]; if (d) D[i] = d > e ? d - e : d < -e ? d + e : 0; } }, F = g.F; f(g.D, g.W, g.H, F.y, F.w, g.x0, g.y0, g.k, 1.2); f(g.U, g.W2, g.H2, F.u, F.w >> 1, g.x0 >> 1, g.y0 >> 1, g.k, .8); f(g.V, g.W2, g.H2, F.v, F.w >> 1, g.x0 >> 1, g.y0 >> 1, g.k, .8); };
function bil(a, w, h, x, y) { const xi = x | 0, yi = y | 0; if (x < 0 || y < 0 || xi >= w - 1 || yi >= h - 1) return NaN; const fx = x - xi, fy = y - yi, q = yi * w + xi; return (a[q] * (1 - fx) + a[q + 1] * fx) * (1 - fy) + (a[q + w] * (1 - fx) + a[q + w + 1] * fx) * fy; }
/* Stärke einer dünnen Linie im Punkt (x,y) quer zur Normalen (nx,ny); NaN ausserhalb */
function ridge(g, x, y, nx, ny, r) {
  r = Math.max(1.15, r / g.k); const X = (x - g.x0) / g.k, Y = (y - g.y0) / g.k; if (X < 0 || Y < 0 || X >= g.W || Y >= g.H) return NaN; if (g.bereit) g.bereit(X, Y, r + 4); if (!g.act[(Y | 0) * g.W + (X | 0)]) return 0; const ax = nx * r, ay = ny * r;
  const c = bil(g.D, g.W, g.H, X, Y), a = bil(g.D, g.W, g.H, X + ax, Y + ay), b = bil(g.D, g.W, g.H, X - ax, Y - ay);
  if (c !== c || a !== a || b !== b) return NaN;
  let p = c - a, q = c - b, v = p * q > 0 ? Math.min(Math.abs(p), Math.abs(q)) : 0;
  const ax2 = nx * (r + .7) / 2, ay2 = ny * (r + .7) / 2, x2 = X / 2, y2 = Y / 2;
  for (const ch of [g.U, g.V]) { const e = bil(ch, g.W2, g.H2, x2, y2), s = bil(ch, g.W2, g.H2, x2 + ax2, y2 + ay2), t = bil(ch, g.W2, g.H2, x2 - ax2, y2 - ay2); p = e - s; q = e - t; if (p * q > 0) { const m = 1.4 * Math.min(Math.abs(p), Math.abs(q)); if (m > v) v = m; } }
  return v;
}
const SAT = 22;
/* bestes Fenster der Länge L auf der Geraden durch (cx,cy) mit Winkel th; s in Pixel relativ zu (cx,cy) */
function maskOf(g, body) { // Körper als Raster
  if (!body || !body.length) return null; if (g.mask && g.mb === body) return g.mask; const m = new Uint8Array(g.W * g.H);
  for (const c of body) { const R = c[4], x0 = clamp(((Math.min(c[0], c[2]) - R - g.x0) / g.k) | 0, 0, g.W - 1), x1 = clamp(((Math.max(c[0], c[2]) + R - g.x0) / g.k + 1) | 0, 0, g.W - 1), y0 = clamp(((Math.min(c[1], c[3]) - R - g.y0) / g.k) | 0, 0, g.H - 1), y1 = clamp(((Math.max(c[1], c[3]) + R - g.y0) / g.k + 1) | 0, 0, g.H - 1), one = [c]; for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (inBody(one, g.x0 + i * g.k, g.y0 + j * g.k)) m[j * g.W + i] = 1; }
  g.mask = m; g.mb = body; return m;
}
function lineProfile(g, cx, cy, th, s0, s1, step, r, body) { const mask = maskOf(g, body);
  const c = Math.cos(th), s = -Math.sin(th), n = Math.floor((s1 - s0) / step) + 1, o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const k = s0 + i * step, x = cx + c * k, y = cy + s * k; let v = ridge(g, x, y, -s, c, r); if (v === v && mask && mask[(((y - g.y0) / g.k) | 0) * g.W + (((x - g.x0) / g.k) | 0)]) v = -1; o[i] = v; }
  return o; // NaN: ausserhalb, -1: vom Körper verdeckt
}
function windowScore(o, a, n, flank) { // a: Startindex, n: Länge
  let s = 0, m = 0, f = 0, k = 0, out = 0;
  for (let i = a; i < a + n; i++) { const v = i >= 0 && i < o.length ? o[i] : NaN; if (v !== v) out++; else if (v >= 0) { s += v > SAT ? SAT : v; m++; } }
  for (let i = 1; i <= flank; i++) { for (const q of [a - i, a + n - 1 + i]) { const v = q >= 0 && q < o.length ? o[q] : NaN; if (v === v && v >= 0) { f += v > SAT ? SAT : v; k++; } } }
  if (m < n * .35 || out > n * .45) return -1;
  return (s / m - (k ? .6 * f / k : 0)) / SAT * Math.sqrt(m / n);
}
function inBody(B, x, y) { for (const c of B) { const [x1, y1, x2, y2, r] = c, dx = x2 - x1, dy = y2 - y1, t = clamp(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy + 1e-6), 0, 1), ex = x - x1 - t * dx, ey = y - y1 - t * dy; if (ex * ex + ey * ey < r * r) return true; } return false; }
/* Körper als Kapseln (Glieder ohne Wurfunterarm-Hand) */
J.bodyMask = function (p, s) {
  if (!p) return []; const seg = (a, b, r) => [p[a][0], p[a][1], p[b][0], p[b][1], r * s], m = (a, b) => [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2], sh = m(11, 12), hp = m(23, 24), hd = m(7, 8);
  return [[sh[0], sh[1], hp[0], hp[1], .2 * s], [hd[0], hd[1], hd[0], hd[1] - .05 * s, .15 * s], seg(11, 13, .08), seg(13, 15, .07), seg(12, 14, .08), seg(14, 16, .07), seg(23, 25, .11), seg(25, 27, .09), seg(24, 26, .11), seg(26, 28, .09)];
};

/* ---------- Speer ---------- */
const BODY = .72; // Schulter bis Knöchel im Bild, Anteil der Körpergrösse; an Speerwürfen mit bekannter Speerlänge geeicht
const LTIP = .385; // Anteil Griffmitte→Spitze an der Speerlänge
/* freie Suche: beste Strecken der Länge L (px) in einem Gebiet */
let PS = null, PM = null, PO = null;
J.findFree = function (g, L, th0, th1, r, body, top) {
  const cand = [], step = Math.max(3, L / 55), dr = clamp(L / 75, 2, 1.15 * r), n = Math.round(L / step), fl = Math.round(n * .12), diag = hyp(g.W, g.H) * g.k / 2, cx = g.x0 + g.W * g.k / 2, cy = g.y0 + g.H * g.k / 2;
  for (let th = th0; th <= th1 + 1e-6; th += 1.5 * RAD) {
    const nx = Math.sin(th), ny = Math.cos(th); // Normale
    for (let rho = -diag; rho <= diag; rho += dr) {
      const px = cx + nx * rho, py = cy + ny * rho;
      const o = lineProfile(g, px, py, th, -diag, diag, step, r, body);
      let any = 0; for (const v of o) if (v > 6) any++; if (any < n * .3) continue;
      const N = o.length; if (!PS || PS.length < N + 1) { PS = new Float32Array(N + 64); PM = new Int32Array(N + 64); PO = new Int32Array(N + 64); }
      PS[0] = PM[0] = PO[0] = 0; for (let i = 0; i < N; i++) { const v = o[i], out = v !== v, c = !out && v >= 0; PS[i + 1] = PS[i] + (c ? (v > SAT ? SAT : v) : 0); PM[i + 1] = PM[i] + (c ? 1 : 0); PO[i + 1] = PO[i] + (out ? 1 : 0); }
      const cl = i => i < 0 ? 0 : i > N ? N : i; let b = -1, bi = 0;
      for (let a = -Math.round(n * .4); a < N - n * .6; a += 2) { const A = cl(a), B = cl(a + n), m = PM[B] - PM[A], ou = PO[B] - PO[A] + n - (B - A); if (m < n * .35 || ou > n * .45) continue; const A2 = cl(a - fl), B2 = cl(a + n + fl), k = PM[A] - PM[A2] + PM[B2] - PM[B], f = PS[A] - PS[A2] + PS[B2] - PS[B], q = ((PS[B] - PS[A]) / m - (k ? .6 * f / k : 0)) / SAT * Math.sqrt(m / n); if (q > b) { b = q; bi = a; } }
      if (b > .12) { const k = -diag + (bi + n / 2) * step; cand.push({ x: px + Math.cos(th) * k, y: py - Math.sin(th) * k, th, q: b }); }
    }
  }
  cand.sort((a, b) => b.q - a.q); const out = [];
  for (const c of cand) { if (out.every(o => hyp(o.x - c.x, o.y - c.y) > L * .12 || Math.abs(o.th - c.th) > 6 * RAD)) out.push(c); if (out.length >= top) break; }
  return out;
};
/* örtliche Verfeinerung um (x,y,th): Mitte der Strecke */
J.refine = function (g, c, L, r, body, span) {
  let b = { ...c, q: -1 }; const levels = span.fine ? [[span.th, span.p, span.s], [.7 * RAD, 1.2, 4], [.2 * RAD, .4, 1.5]] : [[span.th, span.p, span.s], [.7 * RAD, 1.2, 4]];
  levels.forEach(([dt, dp, ds], l) => {
    const c0 = { ...b }, nT = l ? 2 : Math.max(3, Math.round(dt / RAD)), nP = l ? 2 : Math.max(3, Math.round(dp / Math.max(1.5, .4 * r))), step = l ? Math.max(1.5, L / 180) : Math.max(3, L / 60), n = Math.round(L / step), fl = Math.round(n * .12);
    b = { ...c0, q: -1 };
    for (let i = -nT; i <= nT; i++) for (let k = -nP; k <= nP; k++) {
      const th = c0.th + dt * i / nT, nx = Math.sin(th), ny = Math.cos(th), px = c0.x + nx * dp * k / nP, py = c0.y + ny * dp * k / nP;
      const o = lineProfile(g, px, py, th, -L / 2 - ds - L * .15, L / 2 + ds + L * .15, step, r, body), mid = (o.length - n) / 2, m = Math.round(ds / step);
      for (let a = -m; a <= m; a++) { const q = windowScore(o, Math.round(mid) + a, n, fl); if (q > b.q) { const s = (Math.round(mid) + a - mid) * step; b = { x: px + Math.cos(th) * s, y: py - Math.sin(th) * s, th, q }; } }
    }
    if (b.q < 0) b = { ...c0, q: -1 };
  });
  return b;
};
/* Speer in der Hand: beste Winkel je Bild */
J.carryScores = function (g, hand, A, r, body, mpx, head) { // A: [{th: Bildwinkel, L: Bildlänge}]
  const res = [], dp = clamp(A[A.length >> 1].L / 85, 2, 1.1 * r), hd = head && hyp(head[0] - hand[0], head[1] - hand[1]) / mpx, useHead = head && hd > .3 && hd < 1.1;
  for (const { th, L: L1 } of A) {
    let b = { q: 0, x: hand[0], y: hand[1], th, L: L1 }; const nx = Math.sin(th), ny = Math.cos(th), P = .13 * mpx, step = Math.max(3, L1 / 55);
    for (let p = -P; p <= P + .1; p += dp) {
      const px = hand[0] + nx * p, py = hand[1] + ny * p, o = lineProfile(g, px, py, th, -L1 * .95, L1 * .7, step, r, body), z0 = L1 * .95 / step; let bonus = 0;
      if (useHead) { const d = ((head[0] - px) * nx + (head[1] - py) * ny) / mpx; bonus = .1 * Math.exp(-((d / .16) ** 2)); }
      for (const fr of [1, .86, .72, .6, .5]) { const L = L1 * fr, n = Math.round(L / step), fl = Math.round(n * .1), off = (LTIP - .5) * L; for (let a = -Math.round(.12 * mpx / step); a <= .12 * mpx / step; a += 2) { const q = windowScore(o, Math.round(z0 + off / step - n / 2 + a), n, fl) - .005 * Math.abs(p / mpx * 100) - .001 * Math.abs(a * step / mpx * 100) - (1 - fr) * .15 + bonus; if (q > b.q) { const s = off + a * step; b = { q, x: px + Math.cos(th) * s, y: py - Math.sin(th) * s, th, L }; } } }
    }
    res.push(b);
  }
  return res;
};
J.viterbi = function (S, ths, dt, rate) { // S[t][k].q → Folge k; rate: übliche Winkeländerung rad/s
  const K = ths.length, N = S.length; let c = S[0] ? S[0].map(s => s.q) : new Array(K).fill(0); const back = [];
  for (let t = 1; t < N; t++) { const nc = new Array(K), b = new Int16Array(K); for (let k = 0; k < K; k++) { let m = -1e9, mi = 0; for (let j = Math.max(0, k - 14); j < Math.min(K, k + 15); j++) { const d = (ths[k] - ths[j]) / (rate * dt), v = c[j] - .05 * Math.min(d * d, 60); if (v > m) { m = v; mi = j; } } nc[k] = m + (S[t] ? S[t][k].q : 0); b[k] = mi; } back.push(b); c = nc; }
  let k = 0; c.forEach((v, i) => { if (v > c[k]) k = i; }); const o = new Array(N); o[N - 1] = k; for (let t = N - 1; t > 0; t--) { k = back[t - 1][k]; o[t - 1] = k; } return o;
};
/* Flugbahn durch Kandidaten: gleichförmig + Schwerkraft, in Metern (x vorwärts, y nach oben) */
J.fitFlight = function (pts, g = G) { // pts: {t,x,y,th,w}; g in Einheiten der Ebene
  const n = pts.length; if (n < 2) return null; const t0 = pts[0].t, w = pts.map(p => p.w || 1), A = pts.map(p => [1, p.t - t0]);
  const X = lsq(A, pts.map(p => p.x), w), Y = lsq(A, pts.map(p => p.y + g / 2 * (p.t - t0) ** 2), w), T = n > 2 ? lsq(A, pts.map(p => p.th), w) : [(pts[0].th + pts[1].th) / 2, 0];
  if (!X || !Y || !T) return null;
  const at = t => ({ x: X[0] + X[1] * (t - t0), y: Y[0] + Y[1] * (t - t0) - g / 2 * (t - t0) ** 2, th: T[0] + T[1] * (t - t0), vx: X[1], vy: Y[1] - g * (t - t0), om: T[1] });
  let sw = 0, se = 0; pts.forEach((p, i) => { const q = at(p.t); sw += w[i]; se += w[i] * ((q.x - p.x) ** 2 + (q.y - p.y) ** 2); });
  return { at, rms: Math.sqrt(se / sw), n };
};
J.linkFlight = function (C, dt, ball, start, vis) { // C: [{t, list:[{x,y,th,q}]}] in Metern
  let best = null;
  for (let a = 0; a < C.length; a++) for (let b = a + 1; b < Math.min(C.length, a + 7); b++) for (const p of C[a].list) for (const q of C[b].list) {
    const T = C[b].t - C[a].t, vx = (q.x - p.x) / T, vy = (q.y - p.y + G / 2 * T * T) / T, v = hyp(vx, vy); if (v < (ball ? 11 : 9) || v > 42 || vx < 6) continue;
    const dir = Math.atan2(vy - G * T / 2, vx); if (!ball && (dir < 10 * RAD || dir > 60 * RAD || Math.abs(dir - (p.th + q.th) / 2) > 16 * RAD || Math.abs(p.th - q.th) > (2 + 90 * T) * RAD)) continue; if (ball && (dir < -12 * RAD || dir > 70 * RAD)) continue; if (start) { const d = start(C[a].t, p.x - vx * 0, p.y, vx, vy); if (!d) continue; }
    let s = 0; const inl = [];
    for (const c of C) { const h = c.t - C[a].t, X = p.x + vx * h, Y = p.y + vy * h - G / 2 * h * h, TH = p.th + (q.th - p.th) * h / T; let m = 0, mc = null; for (const k of c.list) { if (ball) { const d = hyp(k.x - X, k.y - Y), lim = .07 + .015 * Math.min(6, Math.abs(h) / dt); if (d < lim) { let u = k.q * (1 - d / lim / 2); const a = k.px, b = p.px; if (a.l2 > 2 * b.l2 || b.l2 > 2 * a.l2 || a.l1 > 2.2 * b.l1 || b.l1 > 2.2 * a.l1) u *= .4; if (a.l1 > 1.7 * a.l2 && Math.abs(Math.sin(k.th - Math.atan2(vy - G * h, vx))) > .45) u *= .25; if (u > m) { m = u; mc = k; } } continue; } const cs = Math.cos(k.th), sn = Math.sin(k.th), dx = k.x - X, dy = k.y - Y, al = dx * cs + dy * sn, pe = -dx * sn + dy * cs; if (Math.abs(al) < .3 && Math.abs(pe) < .1 + .02 * Math.abs(h) / dt && Math.abs(k.th - TH) < 6 * RAD) { const u = k.q * (1 - Math.abs(al) / .6); if (u > m) { m = u; mc = k; } } } if (mc) { s += m; inl.push({ t: c.t, i: c.i, ...mc }); } else if (h > 0 && vis && vis(c.i, X, Y)) s -= ball ? .6 : .2; }
    if (inl.length >= 2 && (!best || s > best.s)) best = { s, inl };
  }
  return best;
};

/* ---------- Körper ---------- */
const mid = (p, a, b) => [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2];
J.bodyScale = function (poses, height) { // Pixel pro Meter aus der Körpergrösse
  const a = []; for (const p of poses) { if (!p) continue; const v = Math.min(p[11][2], p[12][2], p[23][2], p[24][2]); if (v < .4) continue; const sh = mid(p, 11, 12), hp = mid(p, 23, 24), d = (i, j) => hyp(p[i][0] - p[j][0], p[i][1] - p[j][1]); a.push(hyp(sh[0] - hp[0], sh[1] - hp[1]) + Math.max(d(23, 25) + d(25, 27), d(24, 26) + d(26, 28))); }
  return quant(a, .75) / (.78 * height);
};
/* Flug aus Spitze und Ende gemeinsam: E: [{t, ux,uy, s, sg, w}] mit Ortsmesswert entlang u; Länge L frei oder vorgegeben */
J.fitEnds = function (E, PQ, g, L0, sL) { // PQ: Querlage [{t,nx,ny,d,w}]
  const t0 = E[0].t; let w = E.map(e => e.w), x = null; const row = e => [e.ux, e.ux * (e.t - t0), e.uy, e.uy * (e.t - t0), e.sg / 2], rhs = e => e.s + g / 2 * (e.t - t0) ** 2 * e.uy;
  for (let it = 0; it < 12; it++) {
    const A = E.map(row), b = E.map(rhs), W = w.map(v => v / .03 ** 2); for (const p of PQ) { A.push([p.nx, p.nx * (p.t - t0), p.ny, p.ny * (p.t - t0), 0]); b.push(p.d + g / 2 * (p.t - t0) ** 2 * p.ny); W.push(p.w / .015 ** 2); } A.push([0, 0, 0, 0, 1]); b.push(L0); W.push(1 / sL ** 2);
    x = lsq(A, b, W); if (!x) return null; const e = E.map((q, i) => Math.abs(row(q).reduce((a, v, k) => a + v * x[k], 0) - rhs(q))); w = E.map((q, i) => q.w / Math.max(1, e[i] / .025)); if (it === 11) { x.e = e; x.w = w; }
  }
  const ok = x.e.filter(e => e < .06).length; return { x, L: x[4], ok, rms: Math.sqrt(x.e.reduce((a, e, i) => a + x.w[i] * e * e, 0) / x.w.reduce((a, b) => a + b, 0)), t0 };
};
/* örtliches Polynom 2. Grades: Wert und Ableitung */
J.smooth = function (t, v, half, order) {
  const n = t.length, o = new Array(n), d = new Array(n);
  for (let i = 0; i < n; i++) { const A = [], y = [], w = []; for (let k = 0; k < n; k++) { const h = t[k] - t[i]; if (Math.abs(h) <= half * 1.0001 && v[k] === v[k] && v[k] != null) { A.push(order === 1 ? [1, h] : [1, h, h * h]); y.push(v[k]); w.push((1 - Math.abs(h / half / 1.05) ** 3) ** 3); } } const r = A.length >= (order === 1 ? 3 : 4) ? lsq(A, y, w) : null; o[i] = r ? r[0] : (v[i] ?? NaN); d[i] = r ? r[1] : NaN; }
  return [o, d];
};
/* Ausreisser einzelner Körperpunkte durch Nachbarn ersetzen (Referenzebene) */
J.despike = function (v, lim) { const n = v.length, o = [...v]; for (let i = 0; i < n; i++) { const a = []; for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) if (v[k] === v[k]) a.push(v[k]); const m = median(a); if (Math.abs(v[i] - m) > lim) o[i] = NaN; } return o; };
J.angle = (a, b, c) => { const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]]; return Math.acos(clamp((u[0] * v[0] + u[1] * v[1]) / (hyp(...u) * hyp(...v) + 1e-9), -1, 1)) / RAD; };
Object.assign(J, { ridge, lineProfile, windowScore, LTIP, RAD, solve });

/* Ball: kleine, schnelle Flecken im Vordergrund (auch als Wischspur) */
J.findBlobs = function (g, mpx, body, top) {
  if (g.voll) g.voll(); const { W, H, D, U, V, W2, H2 } = g, K = g.k; mpx /= K; const big = W * H > 9e5 ? 2 : 1, w = Math.floor(W / big), h = Math.floor(H / big), m = new Uint8Array(w * h), T = 13;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = i * big, y = j * big, q = y * W + x; let v = Math.abs(D[q]); const c = Math.min(H2 - 1, y >> 1) * W2 + Math.min(W2 - 1, x >> 1), u = 1.5 * Math.max(Math.abs(U[c]), Math.abs(V[c])); if (u > v) v = u; if (v > T && !(body && inBody(body, g.x0 + x * K, g.y0 + y * K))) m[j * w + i] = Math.min(255, v); }
  const seen = new Uint8Array(w * h), st = new Int32Array(w * h), out = [], amin = Math.max(5, (.03 * mpx / big) ** 2), amax = (.42 * mpx / big) ** 2;
  for (let s = 0; s < w * h; s++) if (m[s] && !seen[s]) {
    let n = 0, sp = 0, sx = 0, sy = 0, sw = 0, xx = 0, yy = 0, xy = 0; st[sp++] = s; seen[s] = 1;
    while (sp) { const q = st[--sp], x = q % w, y = (q / w) | 0, v = m[q]; n++; sw += v; sx += v * x; sy += v * y; xx += v * x * x; yy += v * y * y; xy += v * x * y; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const k = Y * w + X; if (m[k] && !seen[k]) { seen[k] = 1; st[sp++] = k; } } }
    if (n < amin || n > amax) continue; const cx = sx / sw, cy = sy / sw, a = xx / sw - cx * cx, c = yy / sw - cy * cy, b = xy / sw - cx * cy, d = Math.sqrt((a - c) ** 2 / 4 + b * b), l1 = Math.sqrt(Math.max(.1, (a + c) / 2 + d)) * 4 * big, l2 = Math.sqrt(Math.max(.05, (a + c) / 2 - d)) * 4 * big;
    if (l1 > .95 * mpx || l2 > .3 * mpx) continue; const mean = sw / n, fill = n * big * big / (l1 * l2 * .785 + 1);
    out.push({ x: g.x0 + cx * big * K, y: g.y0 + cy * big * K, l1: l1 * K, l2: l2 * K, th: -.5 * Math.atan2(2 * b, a - c), n: n * big * big, q: Math.min(1, mean / 45) * clamp(fill, .2, 1) });
  }
  out.sort((a, b) => b.q - a.q); return out.slice(0, top);
};

/* ---------- Gesamtauswertung ----------
   d: {frames (nur im Fenster gefüllt), poses, times (s), cam, opt:{height,len,kind:'speer'|'ball',dir,hand,yaw,level}} */
J.peaks = function (d, geo, wr) { // Kandidaten für den Abwurf: Hand schwingt von hinten über die Schulter nach vorn
  const { poses, times: t } = d, N = poses.length, dt = (t[N - 1] - t[0]) / (N - 1), n = () => new Array(N).fill(NaN), out = [], b = Math.round(.16 / dt + .01);
  for (const w of wr ? [wr] : [15, 16]) {
    const X = n(), Y = n(); for (let i = 0; i < N; i++) { const p = poses[i]; if (!p) continue; const h = geo.m(i, ...mid(p, 11, 12)), q = geo.m(i, p[w][0], p[w][1]); X[i] = q[0] - h[0]; Y[i] = q[1] - h[1]; }
    const [, vx] = J.smooth(t, X, Math.max(.05, 2.2 * dt));
    for (let i = 2; i < N - 1; i++) { const v = vx[i]; if (!(v > 4 && v < 30 && v >= (vx[i - 1] || 0) && v > (vx[i + 1] || 0))) continue; let back = 0, up = -1; for (let k = Math.max(0, i - b); k <= i; k++) if (X[k] === X[k]) back = Math.min(back, X[k]); for (let k = i - 1; k <= Math.min(N - 1, i + Math.max(2, Math.round(.035 / dt + .01))); k++) if (Y[k] === Y[k]) up = Math.max(up, Y[k]); out.push({ i, v, w, back, up, s: v * clamp(-back / .35, .1, 1) * clamp((up + .15) / .4, .1, 1) }); }
  }
  return out.sort((a, b) => b.s - a.s);
};
J.peak = (d, geo, wr) => J.peaks(d, geo, wr)[0];
/* ---------- Sprünge im Skelett ----------
   Jeder Punkt muss zu seiner Bahn in den Nachbarbildern passen (Kamerabewegung herausgerechnet). */
J.stab = function (cam) { const cx = cam.W / 2, cy = cam.H / 2; return { to: (i, x, y) => { const f = cam.f * cam.z[i], m = cam.R[i], a = (x - cx) / f, b = (y - cy) / f, X = m[0] * a + m[3] * b + m[6], Y = m[1] * a + m[4] * b + m[7], Z = m[2] * a + m[5] * b + m[8]; return [Math.atan2(X, Z) * cam.f, Y / hyp(X, Z) * cam.f]; }, from: (i, u, v) => { const f = cam.f * cam.z[i], m = cam.R[i], t = u / cam.f, X = Math.sin(t), Z = Math.cos(t), Y = v / cam.f, a = m[0] * X + m[1] * Y + m[2] * Z, b = m[3] * X + m[4] * Y + m[5] * Z, c = m[6] * X + m[7] * Y + m[8] * Z; return [cx + f * a / c, cy + f * b / c]; } }; };
const PTS = [[[11, 12], .15], [[23, 24], .15], [[25], .3], [[26], .3], [[27], .42], [[28], .42]]; // Punkt, erlaubte Abweichung in m
J.slips = function (poses, times, cam, height, skip) { // → schlechte Bilder
  const N = poses.length, st = J.stab(cam), ok = i => i >= 0 && i < N && poses[i] && !(skip && skip.has(i)), dt = (times[N - 1] - times[0]) / (N - 1), n = Math.max(3, Math.round(.085 / dt + .01)), P = poses.map((p, i) => p && PTS.map(([k]) => { const x = k.reduce((a, j) => a + p[j][0], 0) / k.length, y = k.reduce((a, j) => a + p[j][1], 0) / k.length; return st.to(i, x, y); }));
  const size = median(poses.map((p, i) => { if (!p) return NaN; const q = P[i]; return hyp(q[0][0] - q[1][0], q[0][1] - q[1][1]) + (hyp(q[1][0] - q[2][0], q[1][1] - q[2][1]) + hyp(q[2][0] - q[4][0], q[2][1] - q[4][1]) + hyp(q[1][0] - q[3][0], q[1][1] - q[3][1]) + hyp(q[3][0] - q[5][0], q[3][1] - q[5][1])) / 2; }).filter(x => x === x)) / (.76 * height), bad = new Map(); // px pro m
  const fit = (T, V, w) => lsq(T.map(x => [1, x, x * x]), V, w);
  for (let i = 0; i < N; i++) { if (!poses[i]) continue; const id = []; for (let d = 1; d < 3 * n && id.length < 2 * n; d++) { if (ok(i - d)) id.push(i - d); if (ok(i + d)) id.push(i + d); } if (id.length < 5 || !id.some(k => k < i) || !id.some(k => k > i)) continue; let worst = 0;
    PTS.forEach(([ks, lim], j) => { const swap = j > 1 ? (j ^ 1) : j, T = id.map(k => (times[k] - times[i]) * 10), r = [0, 1].map(c => { const V = id.map(k => P[k][j][c]); let w = V.map(() => 1), f = null; for (let q = 0; q < 6; q++) { f = fit(T, V, w); if (!f) return P[i][j][c]; w = V.map((v, m) => { const e = Math.abs(v - f[0] - f[1] * T[m] - f[2] * T[m] * T[m]) / (.05 * size); return 1 / (1 + e * e); }); } return f[0]; }); const e = q => hyp(P[i][q][0] - r[0], P[i][q][1] - r[1]) / size; worst = Math.max(worst, Math.min(e(j), e(swap)) / lim); });
    const c = Math.max(poses[i][25][2] + poses[i][27][2], poses[i][26][2] + poses[i][28][2]) / 2, h = Math.min(poses[i][23][2], poses[i][11][2], poses[i][12][2]); if (c < .25 || h < .1) worst = Math.max(worst, 1.01); if (worst > 1) bad.set(i, worst); }
  return bad;
};
J.bridge = function (poses, times, cam, i, a, b) { const st = J.stab(cam), f = (times[i] - times[a]) / (times[b] - times[a]); return poses[a].map((p, k) => { const q = poses[b][k], u = st.to(a, p[0], p[1]), v = st.to(b, q[0], q[1]), r = st.from(i, u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f); return [r[0], r[1], .3 * Math.min(p[2], q[2])]; }); };
/* Links/Rechts-Vertauschungen zwischen den Bildern beheben (Arme und Beine getrennt) */
J.unswap = function (poses, geo) {
  const sets = [[13, 14, 15, 16, 17, 18, 19, 20, 21, 22], [25, 26, 27, 28, 29, 30, 31, 32]], idx = []; poses.forEach((p, i) => { if (p) idx.push(i); }); let n = 0;
  const M = idx.map(i => poses[i].map((p, k) => k > 10 ? geo.m(i, p[0], p[1]) : null)), out = poses.map(p => p && p.map(q => [...q]));
  sets.forEach((S, s) => {
    const J1 = s ? [25, 27, 31] : [13, 15], c = [[0, 0]], bk = [], hip = k => mid(M[k], 23, 24);
    for (let k = 1; k < idx.length; k++) { const g = idx[k] - idx[k - 1], h0 = hip(k - 1), h1 = hip(k), cost = (a, b) => { let e = 0; for (const j of J1) for (const o of [0, 1]) { const p = M[k - 1][j + (o ^ a)], q = M[k][j + (o ^ b)]; e += Math.min(.8, hyp(p[0] - h0[0] - q[0] + h1[0], p[1] - h0[1] - q[1] + h1[1])); } return e / g; }, r = [0, 1].map(b => { const v = [0, 1].map(a => c[k - 1][a] + cost(a, b)); return v[0] <= v[1] ? [v[0] + b * .06, 0] : [v[1] + b * .06, 1]; }); c.push(r.map(x => x[0])); bk.push(r.map(x => x[1])); }
    let st = c[c.length - 1][0] <= c[c.length - 1][1] ? 0 : 1; for (let k = idx.length - 1; k >= 0; k--) { if (st) { n++; const p = out[idx[k]]; for (let q = 0; q < S.length; q += 2) [p[S[q]], p[S[q + 1]]] = [p[S[q + 1]], p[S[q]]]; } if (k) st = bk[k - 1][st]; }
  });
  return { poses: out, n };
};
J.plan = function (d) { // Geometrie, Wurfrichtung und Kandidaten für den Abwurf; ohne Bilddaten
  const { cam, opt: o } = d, N = d.poses.length, idx = []; for (let i = 0; i < N; i++) if (d.poses[i]) idx.push(i); if (idx.length < 8) throw new Error('KEIN_KOERPER');
  const dt = (d.times[N - 1] - d.times[0]) / (N - 1), late = idx[Math.floor(idx.length * .75)]; let geo = J.geometry(d.poses, cam, o, late);
  const hx = idx.map(i => geo.m(i, ...mid(d.poses[i], 23, 24))[0]), dir = o.dir || (hx[Math.floor(hx.length * .9)] >= hx[Math.floor(hx.length * .05)] ? 1 : -1); geo.build(dir);
  if (!d.unswapped) { const u = J.unswap(d.poses, geo); d.poses = u.poses; d.unswapped = u.n; } const wr = o.hand === 'l' ? 15 : o.hand === 'r' ? 16 : 0;
  const make = c => { const g = J.geometry(d.poses, cam, o, c.i); g.build(dir); return { geo: g, peak: c.i, vHand: c.v, wrist: c.w, dir }; };
  let P = J.peaks(d, geo, wr); const best = P[0] ? P[0].s : 0, L = []; if (o.release != null) L.push({ i: clamp(o.release, 1, N - 2), v: 0, w: wr || (P[0] ? P[0].w : 16) }); else for (const p of P) if (p.s > Math.max(2, .2 * best) && L.length < 6 && L.every(q => Math.abs(q.i - p.i) * dt > .09)) L.push(p);
  return { list: L, make, dir, none: () => ({ ...make({ i: late, v: 0, w: wr || (P[0] ? P[0].w : 16) }), noThrow: true }) };
};
/* kompletter Ablauf. load(i0,i1): lädt Bilder ins Fenster */
J.analyze = async function (d, load, tick) {
  const N = d.poses.length, dt = (d.times[N - 1] - d.times[0]) / (N - 1), pl = J.plan(d); let best = null; const win = p => [Math.max(0, p - Math.round(1.05 / dt + .01)), Math.min(N, p + Math.round(.45 / dt + .01))];
  for (const c of pl.list) { const p = pl.make(c); await load(...win(p.peak)); const r = await J.track(d, p, tick, 'flug'); if (J.debug) J.debug(p, r); const s = r.fit ? r.link.s * (d.opt.kind === 'ball' ? 1 : .4 + r.check.mq) : 0; if (s && (!best || s > best.s * 1.15)) best = { s, r, p }; if (r.fit && (r.check.mq > .45 || d.opt.kind === 'ball' && r.link.s > 2.5)) break; }
  let r; if (best) { r = best.r; await load(...win(best.p.peak)); } else { const p = pl.none(); r = null; let e = N; while (e > 1 && !d.poses[e - 1]) e--; await load(Math.max(0, e - Math.round(1.5 / dt + .01)), e); r = { ...await J.track(d, p, tick, 'nichts') }; }
  if (d.opt.kind !== 'ball') await J.track(d, r, tick, 'hand', r); r.tried = pl.list.map(c => c.i); return r;
};
J.track = async function (d, plan, tick, mode, prev) {
  const { frames, poses, times: t, cam } = d, o = d.opt, N = frames.length, { geo, wrist: wr, dir } = plan, ball = o.kind === 'ball', len = ball ? 2.6 : o.len;
  const W = cam.imgW || frames.find(f => f).w, H = cam.imgH || frames.find(f => f).h, dt = (t[N - 1] - t[0]) / (N - 1), say = tick || (async () => { }), out = prev || { dt, ...plan }, has = i => !!poses[i], pk = plan.peak;
  const lastBody = i => { for (let k = 0; k < N; k++) { if (has(i - k)) return i - k; } return pk; };
  const scl = i => { const p = poses[i], h = geo.m(i, ...mid(p, 23, 24)); return geo.loc(i, h[0], h[1], Math.PI / 2).k; }; // px pro m am Körper
  const handAt = i => { const p = poses[i], el = wr - 2, s = scl(i), dx = p[wr][0] - p[el][0], dy = p[wr][1] - p[el][1], l = hyp(dx, dy) || 1; return [p[wr][0] + dx / l * .07 * s, p[wr][1] + dy / l * .07 * s]; };
  const gapsOf = l => [...new Set(l.map(x => Math.round(x / dt + .01)).filter(x => x))], avail = i => i >= 0 && i < N && !!frames[i], rad = s => clamp(.015 * s + 1.6, 2.2, 8);
  const fg = (i, roi, gaps, k = 1) => { let g = gaps.filter(k => avail(i + k)); if (g.length < 4) { const alt = gapsOf([-1.2, -1, -.8, -.6, -.45, -.3, -.2, .2, .3, .45, .6, .8]).filter(k => avail(i + k)); g = [...new Set([...g, ...alt])]; } return J.foreground(frames, geo.H0 || (geo.H0 = geo.M.map(m => mul(geo.I[pk], m))), i, g, roi, k); };
  const bmc = new Map(), bm = i => { if (!has(i)) return null; if (!bmc.has(i)) bmc.set(i, J.bodyMask(poses[i], scl(i))); return bmc.get(i); }, jav = prev ? prev.jav : new Array(N).fill(null), win = []; for (let i = 0; i < N; i++) if (avail(i)) win.push(i); const w0 = win[0], w1 = win[win.length - 1];
  const toM = (c, i) => { const A = geo.m(i, c.x, c.y), B = geo.m(i, c.x + 20 * Math.cos(c.th || 0), c.y - 20 * Math.sin(c.th || 0)); return { x: A[0], y: A[1], th: Math.atan2(B[1] - A[1], B[0] - A[0]), q: c.q }; };
  // 1) Speer in der Hand
  const ths = []; for (let a = -50; a <= 85; a += 1.5) ths.push(a * RAD);
  if (mode === 'hand') {
    const c1 = Math.min(w1, plan.noThrow ? w1 : plan.used && plan.used.length ? plan.used[0] : pk + 1), S = [], ids = []; for (let i = w0; i <= c1; i++) { ids.push(i); if (!has(i)) { S.push(null); continue; }
      const h = handAt(i), hm = geo.m(i, ...h), s = scl(i), A = ths.map(th => { const l = geo.loc(i, hm[0], hm[1], th); return { th: l.th, L: l.k * len }; }), L = Math.max(...A.map(a => a.L)), g = fg(i, [h[0] - L * .8, h[1] - L * .75, h[0] + L * .8, h[1] + L * .75], gapsOf([-.75, -.5, -.3, .3, .5, .75]), clamp(Math.round(L / 150), 1, 4));
      J.calm(g); S.push(J.carryScores(g, h, A, rad(s), J.bodyMask(poses[i], s), s, mid(poses[i], 7, 8))); await say('Speer in der Hand', ids.length / (c1 - w0 + 1)); }
    if (S.length > 1) { const seq = J.viterbi(S, ths, dt, 110 * RAD); ids.forEach((i, k) => { if (S[k]) { let c = S[k][seq[k]]; if (k && k < ids.length - 1 && S[k - 1] && S[k + 1]) { const A = S[k], a = A[Math.max(0, seq[k] - 1)].q, b = c.q, e = A[Math.min(ths.length - 1, seq[k] + 1)].q, m = a - 2 * b + e; if (m < 0) c = { ...c, th: c.th + clamp((a - e) / m / 2, -.6, .6) * (A[Math.min(ths.length - 1, seq[k] + 1)].th - c.th) }; } if (c.q > 0 && (!jav[i] || jav[i].held && jav[i].q < c.q)) jav[i] = { ...c, held: true }; } }); }
    // Spitze und Ende vom Griff aus suchen. In der Rückhalte zeigt der Speer oft schräg zur Kamera und erscheint kürzer.
    const E = []; for (const i of ids) { const j = jav[i]; if (!j || !j.held || !(j.q > .3) || !has(i)) continue; const s = scl(i), q = toM(j, i), L = (prev.Lm || len) * geo.loc(i, q.x, q.y, j.held ? q.th : q.th).k, hl = L * .85, h = handAt(i), body = J.bodyMask(poses[i], s), g = fg(i, [h[0] - hl, h[1] - hl, h[0] + hl, h[1] + hl], gapsOf([-.75, -.5, -.3, .3, .5, .75])), c = J.refine(g, j, j.L, rad(s), body, { th: 1.5 * RAD, p: Math.max(3, .03 * s), s: 3, fine: true }), m = c.q > .1 ? c : j, d = (h[0] - m.x) * Math.cos(m.th) - (h[1] - m.y) * Math.sin(m.th), H = { x: m.x + Math.cos(m.th) * d, y: m.y - Math.sin(m.th) * d, th: m.th };
      const T = J.tips(g, H, L, rad(s), { body }), z = (e, a) => e && e.w > .3 && !e.rand && Math.abs(e.s) / L / a > .35 && Math.abs(e.s) / L / a < 1.12 ? { f: Math.abs(e.s) / L / a, w: e.w } : null; E.push({ i, j, H, L, a: z(T.tip, GRIFF), b: z(T.tail, 1 - GRIFF) }); if (J.dbg) console.log('hand', i, (m.th / RAD).toFixed(0), j.q.toFixed(2), (j.L / L).toFixed(2), T.tip && (T.tip.s / L / GRIFF).toFixed(2) + ' ' + T.tip.w.toFixed(2), T.tail && (-T.tail.s / L / (1 - GRIFF)).toFixed(2) + ' ' + T.tail.w.toFixed(2)); await say('Speer bis zur Spitze', (i - w0) / (c1 - w0 + 1)); }
    { const mitt = (i, k) => { const l = []; for (const e of E) if (Math.abs(t[e.i] - t[i]) < .13) for (const n of k) if (e[n]) l.push(e[n].f); return l.length > 2 ? median(l) : null; }, nah = n => { const l = E.filter(e => e[n]); return i => { let b = null; for (const e of l) if (!b || Math.abs(t[e.i] - t[i]) < Math.abs(t[b.i] - t[i])) b = e; return b && l.length > 4 && Math.abs(t[b.i] - t[i]) < .6 ? mitt(b.i, [n]) ?? b[n].f : null; }; }, nA = nah('a'), nB = nah('b'); for (const e of E) { const both = mitt(e.i, ['a', 'b']), w = (n) => { const m = mitt(e.i, [n]) ?? both, v = e[n]; return v && (m == null || Math.abs(v.f / m - 1) < .12) ? v.f : m; }, a = w('a') ?? w('b') ?? nA(e.i) ?? nB(e.i), b = w('b') ?? a; if (a == null) continue; const p = a * GRIFF * e.L, n = b * (1 - GRIFF) * e.L, d = (p - n) / 2; jav[e.i] = { ...e.j, th: e.H.th, x: e.H.x + Math.cos(e.H.th) * d, y: e.H.y - Math.sin(e.H.th) * d, L: p + n, enden: 1 }; } }
    return out;
  }
  // 2) Flug
  const toPx = (q, i) => { const P = geo.px(i, q.x, q.y), l = geo.loc(i, q.x, q.y, q.th); return { x: P[0], y: P[1], th: l.th, k: l.k }; };
  const f0 = clamp(pk - Math.round(.05 / dt + .01), w0, w1), f1 = Math.min(w1, pk + Math.round((ball ? .3 : .4) / dt + .01)), C = [], gF = ball ? gapsOf([-.35, -.22, -.12, .12, .22, .35]) : gapsOf([-.6, -.4, -.25, -.16, .16, .25, .4]);
  const spk = has(pk) ? geo.m(pk, ...mid(poses[pk], 11, 12)) : null, hpk = spk && [spk[0] + .35, spk[1] + .45];
  for (let i = f0; i <= f1 && hpk && mode !== 'nichts'; i++) {
    const T = Math.max(0, i - pk) * dt, X = [hpk[0] - (ball ? .9 : 2.1), hpk[0] + T * 38 + (ball ? 1.2 : 2.1)], Y = [hpk[1] - (ball ? .9 : 1.7) - T * 4, hpk[1] + T * 26 + (ball ? .9 : 1.5)], P = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => geo.px(i, X[a], Y[b])), roi = [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
    if (roi[0] > W - 20 || roi[2] < 20 || roi[3] < 20) continue; const l = geo.loc(i, hpk[0] + T * 22, hpk[1] + T * 14, 35 * RAD), g = fg(i, roi, gF, ball ? clamp(Math.round(l.k / 150), 1, 3) : clamp(Math.round(l.k / 52), 1, 4)), body = bm(i);
    let list; if (ball) list = J.findBlobs(g, l.k, body, 14); else { const a = geo.loc(i, hpk[0] + 1 + T * 22, hpk[1] + T * 14, 12 * RAD).th, b = geo.loc(i, hpk[0] + 1 + T * 22, hpk[1] + T * 14, 62 * RAD).th, un = x => a < -2 && x > 2 ? x - 2 * Math.PI : x; list = J.findFree(g, l.k * len, Math.min(a, b), Math.max(a, b), rad(l.k), body, 6); }
    C.push({ i, t: t[i], g, list: list.map(c => ({ ...toM(c, i), px: c })) }); await say(ball ? 'Ball im Flug' : 'Speer im Flug', (i - f0) / (f1 - f0 + 1));
  }
  out.cands = C.map(c => ({ i: c.i, list: c.list }));
  const near = (ta, x, y, vx, vy) => { const h = ta - t[pk]; // Bahn muss durch die Gegend der Hand laufen
    let b = 9; for (let k = -.05; k <= .05; k += .01) { const s = k - h, X = x + vx * s, Y = y + vy * s; b = Math.min(b, hyp(X - hpk[0], Y - hpk[1])); } return b < (ball ? .8 : 1.5); };
  const link = hpk && mode !== 'nichts' ? J.linkFlight(C, dt, ball, near, (i, X, Y) => { const p = geo.px(i, X, Y), m = ball ? 12 : 60; return p[0] > m && p[0] < W - m && p[1] > m && p[1] < H - m; }) : null; let fit = null, used = [], kap = 1;
  if (link && ball && link.inl.length >= (dt > .025 ? 2 : 3)) {
    let P = link.inl.map(p => ({ ...p, w: p.q })).filter(p => p.i >= pk - 1); const g = p => { const m = has(p.i) ? geo.m(p.i, ...handAt(p.i)) : null; return m ? hyp(m[0] - p.x, m[1] - p.y) : 9; };
    while (P.length > 3 && g(P[0]) < .16) P.shift(); { const l = median(P.map(p => p.px.l2)); if (P.length > 2) for (const p of P) p.w *= Math.max(.02, Math.exp(-((Math.log(p.px.l2 / l) / .4) ** 2))); } /* Fleck deutlich grösser oder kleiner als der Ball: Hand oder verdeckt */ fit = J.fitFlight(P); for (let k = 0; k < 4 && P.length > 3; k++) { const e = P.map(p => { const q = fit.at(p.t); return hyp(q.x - p.x, q.y - p.y); }), m = e.indexOf(Math.max(...e)); if (e[m] < Math.max(.06, 2.6 * median(e))) break; P = P.filter((_, j) => j !== m); fit = J.fitFlight(P); } used = P.map(p => p.i); for (const p of P) jav[p.i] = { x: p.px.x, y: p.px.y, q: p.q, ball: true, r: Math.max(4, p.px.l2 / 2) };
  }
  if (link && !ball) {
    // Speerlänge im Bild: Spitze oder Ende verschwinden leicht vor hellem oder unruhigem Hintergrund. Darum wird die Messung mit der Erwartung aus Körpergrösse und Abstand verrechnet.
    const blend = L => { const q = L / len; return Math.abs(geo.yaw) > 20 ? L : Math.abs(q - 1) > .1 ? len : len * (1 + (q - 1) * .64); };
    let meas = new Map(), Lm = len, g = G; fit = J.fitFlight(link.inl.map(p => ({ ...p, w: p.q }))); const cache = new Map();
    const inside = (c, L) => { const a = L / 2, dx = Math.abs(Math.cos(c.th) * a), dy = Math.abs(Math.sin(c.th) * a); return c.x - dx > 4 && c.x + dx < W - 4 && c.y - dy > 4 && c.y + dy < H - 4; };
    const i0 = Math.max(w0, link.inl[0].i - Math.round(.08 / dt + .01), pk - Math.round(.1 / dt + .01)), i1 = Math.min(w1, link.inl[link.inl.length - 1].i + Math.round(.08 / dt + .01));
    const measure = (i, P, L, sp) => { const hl = L * .8 + sp.p + 14, n = [P.x - hl, P.y - hl, P.x + hl, P.y + hl]; let q = cache.get(i); const ok = q && !(n[0] < q.x0 - 9 && q.x0 > 1 || n[1] < q.y0 - 9 && q.y0 > 1 || n[2] > q.x0 + q.W + 9 && q.x0 + q.W * q.k < W - 3 || n[3] > q.y0 + q.H + 9 && q.y0 + q.H < H - 3); if (!ok) { q = fg(i, [n[0] - 25, n[1] - 25, n[2] + 25, n[3] + 25], gF); cache.set(i, q); } let m = { ...J.refine(q, P, L, rad(P.k), bm(i), sp), g: q, k0: P.k };
      if (m.q > .1) { const e = J.ends(q, m, L, rad(P.k), .2), a = e.tip, b = e.tail; let d = null; if (a && b && a.w > .3 && b.w > .3) { const l = (a.s - b.s) / L; if (l > .84 && l < 1.17) { d = (a.s + b.s) / 2; m.Lpx = a.s - b.s; } } if (d == null && a && a.w > .5 && (!b || b.w < .4)) d = a.s - L / 2; if (d == null && b && b.w > .5 && (!a || a.w < .4)) d = b.s + L / 2; if (d != null) { m.x += Math.cos(m.th) * d; m.y -= Math.sin(m.th) * d; } }
      return m; };
    const kLoc = (m, i) => { const q = toM(m, i); return geo.loc(i, q.x, q.y, q.th).k; };
    const grip = (m, i) => { const q = toM(m, i), a = (.5 - LTIP) * Lm; return [q.x + Math.cos(q.th) * a, q.y + Math.sin(q.th) * a]; };
    const contact = () => { let b = -1; out.gaps = {}; for (let i = i0; i <= Math.min(i1, pk + Math.round(.09 / dt + .01) + 1); i++) { const m = meas.get(i); if (!m || !has(i) || m.q < .12) continue; const h = geo.m(i, ...handAt(i)), q = grip(m, i), d = hyp(h[0] - q[0], h[1] - q[1]); out.gaps[i] = d; if (d < .3) b = i; } return b; };
    const refit = () => {
      const lc = contact(); out.lastContact = lc; const P = [...meas].filter(([i, m]) => m.q > .14 && inside(m, Lm * kLoc(m, i) * .94)).map(([i, m]) => ({ i, t: t[i], ...toM(m, i), w: m.q })).sort((a, b) => a.i - b.i); if (P.length < 2) return false;
      const st = lc >= 0 ? lc + 1 : Math.max(pk, link.inl[0].i); let Q = P.filter(p => p.i >= st).slice(0, Math.max(5, Math.round(.22 / dt + .01))); if (Q.length < 2) Q = P.slice(-Math.max(2, Q.length)); let f = J.fitFlight(Q, g);
      for (let k = 0; k < 6 && Q.length > 3; k++) { const e = Q.map(p => { const q = f.at(p.t); return hyp(q.x - p.x, q.y - p.y); }), m = e.indexOf(Math.max(...e)); if (e[m] <= Math.max(.05, 3 * median(e))) break; Q = Q.filter((_, j) => j !== m); f = J.fitFlight(Q, g); }
      while (Q.length > 4) { const R0 = Q.slice(1), h = J.fitFlight(R0, g), q = h.at(Q[0].t); if (hyp(q.x - Q[0].x, q.y - Q[0].y) > Math.max(.07, 4 * h.rms)) { Q = R0; f = h; } else break; }
      fit = f; used = Q.map(p => p.i); return true;
    };
    const pass = async (fine, wide) => { meas = new Map(); for (let i = i0; i <= i1; i++) { const P = toPx(fit.at(t[i]), i), L = Lm * P.k, hl = L * .5; if (P.x < -hl * .2 || P.x > W + hl * .2 || P.y < -hl * .2 || P.y > H + hl * .2) continue; const m = measure(i, P, L, { th: (wide ? 5 : 2.5) * RAD, p: Math.max(4, (wide ? .14 : .07) * P.k), s: (wide ? .3 : .12) * P.k, fine }); if (m.q > .1) meas.set(i, m); await say('Flugbahn', (i - i0) / (i1 - i0 + 1)); } };
    await pass(false, true); { const l = [...meas].filter(([, m]) => m.Lpx).map(([i, m]) => m.Lpx / kLoc(m, i)); if (l.length >= 3) { Lm = blend(clamp(median(l), .8 * len, 1.25 * len)); g = G * Lm / len; await pass(false, false); } } refit();
    for (let k = 0; k < 3; k++) {
      const id = [...meas.keys()].filter(i => i >= (used[0] ?? pk) && meas.get(i).q > .14 && inside(meas.get(i), Lm * kLoc(meas.get(i), i) * 1.0)).slice(0, Math.max(4, Math.round(.2 / dt + .01))); if (id.length < 2) break; const u = median(id.map(i => meas.get(i).k0)), ms = id.map(i => ({ ...meas.get(i), k: u / kLoc(meas.get(i), i) }));
      const pr = J.stackProfile(ms, Lm * 1.04 * u, rad(u)); if (!pr || !(pr.L / u > .75 * len && pr.L / u < 1.3 * len)) break; const old = Lm; Lm = blend(pr.L / u); g = G * Lm / len; out.Lok = true; out.prof = pr;
      id.forEach((i, q) => { const m = ms[q], d = (pr.sh[q] + (pr.a - pr.b) / 2) / m.k; meas.set(i, { ...meas.get(i), x: m.x + Math.cos(m.th) * d, y: m.y - Math.sin(m.th) * d }); });
      if (!refit()) break; if (k && Math.abs(Lm - old) < .006 * Lm) break; if (k < 2) await pass(true, false);
    }
    if (Math.abs(geo.yaw) > 20 && used.length > 2) { // Kamera schräg zum Wurf: die Länge im Bild kann stark von der Erwartung abweichen, darum mehrere Längen probieren
      let b = null; for (const z of [.7, .8, .9, 1, 1.12, 1.25, 1.4, 1.55, 1.7]) { const l = []; let w = 0; for (const i of used) { const m = meas.get(i); if (!m) continue; const P = toPx(fit.at(t[i]), i), k = kLoc(m, i), L = Lm * z * k, h = L * .75 + 20, x0 = m.x - h, y0 = m.y - h, q = m.g, gg = q && x0 >= q.x0 - 5 && y0 >= q.y0 - 5 && m.x + h <= q.x0 + q.W + 5 && m.y + h <= q.y0 + q.H + 5 ? q : fg(i, [x0, y0, m.x + h, m.y + h], gF), T = J.tips(gg, m, L, rad(k)), A = T.tip, B = T.tail; if (A && B && !A.rand && !B.rand && Math.min(A.w, B.w) > .3) { const r = (A.s - B.s) / L; if (r > .84 && r < 1.16) { l.push(r * z); w += Math.min(A.w, B.w) * (1 - 2 * Math.abs(r - 1)); } } } if (J.dbg) console.log('Länge', z, l.length, w.toFixed(2), median(l)); if (l.length >= 3 && (!b || w > b.w)) b = { w, q: median(l) }; }
      if (b && Math.abs(b.q - 1) > .04) { Lm *= b.q; g = G * Lm / len; cache.clear(); await pass(true, true); out.Lok = true; refit(); }
    }
    { // Speerlänge direkt aus Bildern, in denen Spitze und Ende beide klar zu sehen sind; das geht vor der Erwartung aus der Körpergrösse
      const l = []; for (const i of used) { const m = meas.get(i); if (!m || !m.g) continue; const k = kLoc(m, i), T = J.tips(m.g, m, Lm * k, rad(k)), a = T.tip, b = T.tail; if (J.dbg) console.log(i, (Lm).toFixed(3), a && [a.s / k / len, a.w, a.rand], b && [b.s / k / len, b.w, b.rand]); if (!a || !b || Math.min(a.w, b.w) < .3) continue; const q = (a.s - b.s) / k / len; if (Math.abs(geo.yaw) > 20 || q > .86 && q < 1.16) l.push(q); }
      if (l.length) { const q = median(l), mad = median(l.map(x => Math.abs(x - q))), se = hyp(.012, 1.5 * mad / Math.sqrt(l.length), l.length < 2 ? .03 : l.length < 3 ? .015 : 0), w = 1 / se ** 2, w0 = Math.abs(geo.yaw) > 20 ? 0 : 1 / .06 ** 2; out.direkt = { n: l.length, q, se }; if (se < .04) { Lm = len * (q * w + w0) / (w + w0); g = G * Lm / len; out.Lok = true; refit(); } }
    }
    { // Feinbestimmung: Spitze und Ende einzeln, auch wenn nur eines davon im Bild ist
      const s0 = used[0] ?? pk, build = f => { const E = [], Q = [], T = []; for (let i = Math.max(s0, out.lastContact ?? 0); i <= i1 && t[i] - t[s0] < .24; i++) { const P = toPx(f.at(t[i]), i), L = Lm * P.k; if (P.x < -L * .3 || P.x > W + L * .3 || P.y < -L * .3 || P.y > H + L * .3) continue; const old = meas.get(i); if (!old || old.q < .12) continue; const m = { ...old, ...(Math.hypot(old.x - P.x, old.y - P.y) > .5 * L ? P : {}) }; const dd = (m.x - P.x) * Math.cos(m.th) - (m.y - P.y) * Math.sin(m.th), c = { x: m.x - Math.cos(m.th) * dd, y: m.y + Math.sin(m.th) * dd, th: m.th }; if (!m.g) continue; const e = J.tips(m.g, c, L, rad(P.k)); { let e2; for (const k of ['tip', 'tail']) if (!e[k] || e[k].w < .3 || Math.abs(Math.abs(e[k].s) / L - .5) > .13) { e2 = e2 || J.ends(m.g, c, L, rad(P.k)); e[k] = e2[k] && { ...e2[k], w: e2[k].w * .35 }; } } const q = toM(c, i), u = [Math.cos(q.th), Math.sin(q.th)], n = [-u[1], u[0]]; for (const [k, sg] of [['tip', 1], ['tail', -1]]) if (e[k]) { const p = geo.m(i, c.x + Math.cos(c.th) * e[k].s, c.y - Math.sin(c.th) * e[k].s); E.push({ i, t: t[i], ux: u[0], uy: u[1], s: p[0] * u[0] + p[1] * u[1], sg, w: e[k].w }); } Q.push({ i, t: t[i], nx: n[0], ny: n[1], d: q.x * n[0] + q.y * n[1], w: m.q }); T.push({ i, t: t[i], th: q.th, w: m.q }); } return { E, Q, T }; };
      const solid = out.Lok && used.length >= 4; for (let k = 0; k < 2; k++) { const { E, Q, T } = build(fit), nf = new Set(E.map(e => e.i)).size; if (E.length < 4 || nf < 2) break; const r = J.fitEnds(E, Q, g, solid ? Lm : (Lm + len) / 2, solid ? .02 : .12); if (!r || r.ok < 3) break; const th = lsq(T.map(p => [1, p.t - r.t0]), T.map(p => p.th), T.map(p => p.w)) || [fit.at(r.t0).th, 0], X = r.x, G1 = g; if (Math.abs(r.L / (Math.abs(geo.yaw) > 20 ? Lm : len) - 1) > .3) break; if (!solid) { Lm = blend(r.L); g = G * Lm / len; }
        const keep = fit; fit = { at: tt => { const h = tt - r.t0; return { x: X[0] + X[1] * h, y: X[2] + X[3] * h - G1 / 2 * h * h, th: th[0] + th[1] * h, vx: X[1], vy: X[3] - G1 * h, om: th[1] }; }, rms: r.rms, n: nf, ends: E.length, ok: r.ok }; out.fit0 = keep; used = [...new Set(E.map(e => e.i))].sort((a, b) => a - b); }
      for (const i of used) { const P = toPx(fit.at(t[i]), i), m = meas.get(i); if (m) { const d = (m.x - P.x) * Math.cos(m.th) - (m.y - P.y) * Math.sin(m.th); meas.set(i, { ...m, x: m.x - Math.cos(m.th) * d, y: m.y + Math.sin(m.th) * d }); } }
    }
    kap = len / Lm; out.Lm = Lm; for (const [i, m] of meas) if (i >= (used[0] ?? pk) || m.q > (jav[i] ? jav[i].q : 0)) jav[i] = { x: m.x, y: m.y, th: m.th, q: m.q, held: i < (used[0] ?? pk), L: Lm * kLoc(m, i) }; for (const [i, m] of meas) if (m.g && jav[i] && jav[i].x === m.x) jav[i] = J.reach(m.g, jav[i], rad(m.k0));
  }
  if (fit) { // Plausibilität: sonst gilt der Wurf als nicht gefunden
    const q = fit.at(t[used[0] ?? pk]), v = hyp(q.vx, q.vy) * kap, a = Math.atan2(q.vy, q.vx) / RAD, th = q.th / RAD; const mq = median(used.map(i => jav[i] ? jav[i].q : 0)); out.check = { v, a, th, rms: fit.rms, mq };
    const bad = v < 11 || v > 42 || a < (ball ? -8 : 10) || a > 62 || fit.rms > (ball ? .12 : .075) / Math.cos(Math.min(60, Math.abs(geo.yaw)) * RAD) ** 1.5 || (!ball && (th < -5 || th > 65 || Math.abs(th - a) > 18 || mq < .4 || link.s < 1.5)) || ball && link.s < 1.1; if (bad) { fit = null; out.reject = true; for (const i of used) if (jav[i] && !jav[i].held) jav[i] = null; }
  }
  Object.assign(out, { fit, used, kap, jav, ball, link: link && { s: link.s, n: link.inl.length, i: link.inl.map(p => p.i) } });
  return out;
};
/* ---------- Kennwerte ---------- */
J.report = function (d, r) {
  const { poses, times: t, opt: o } = d, N = poses.length, g = r.geo, k = r.kap, dt = r.dt, nan = () => new Array(N).fill(NaN), P = poses.map((p, i) => p && p.map(q => { const m = g.m(i, q[0], q[1]); return [m[0] * k, m[1] * k, q[2]]; }));
  const wr = r.wrist, el = wr - 2, sh = wr - 4, fr = wr === 16 ? 0 : 1, F = { hip: 23 + fr, knee: 25 + fr, ank: 27 + fr, heel: 29 + fr, toe: 31 + fr }; // Stemmbein: Gegenseite der Wurfhand
  const S = { t, hx: nan(), hy: nan(), trunk: nan(), knee: nan(), elbow: nan(), jav: nan(), javQ: nan(), ax: nan(), low: nan() };
  for (let i = 0; i < N; i++) { const p = P[i]; if (!p) continue; const h = mid(p, 23, 24), s = mid(p, 11, 12); S.hx[i] = h[0]; S.hy[i] = h[1]; S.trunk[i] = Math.atan2(h[0] - s[0], s[1] - h[1]) / RAD; const sure = (...k) => k.every(j => p[j][2] > .3); if (sure(F.hip, F.knee, F.ank)) S.knee[i] = J.angle(p[F.hip], p[F.knee], p[F.ank]); if (sure(sh, el, wr)) S.elbow[i] = J.angle(p[sh], p[el], p[wr]); S.ax[i] = (p[F.ank][0] + p[F.heel][0] + p[F.toe][0]) / 3; S.low[i] = Math.min(...[27, 28, 29, 30, 31, 32].map(j => p[j][1])); }
  if (!r.ball) for (let i = 0; i < N; i++) { const j = r.jav[i]; if (!j || !(j.q > .3)) continue; const a = g.m(i, j.x - 20 * Math.cos(j.th), j.y + 20 * Math.sin(j.th)), b = g.m(i, j.x + 20 * Math.cos(j.th), j.y - 20 * Math.sin(j.th)); S.jav[i] = Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD; S.javQ[i] = j.q; }
  const [hx, v] = J.smooth(t, J.despike(S.hx, .5), Math.max(.15, 3 * dt)); S.v = v; for (const n of ['trunk', 'knee', 'elbow']) S[n] = J.smooth(t, J.despike(S[n], 35), Math.max(.04, 1.6 * dt), 1)[0];
  const [, va] = J.smooth(t, J.despike(S.ax, .6), Math.max(.034, 1.6 * dt), 1);
  // hinterer Fuss: Spitze, Ferse und Knöchel gemittelt
  const bk = 1 - fr, bx = nan(), by = nan(); for (let i = 0; i < N; i++) if (P[i]) { bx[i] = (P[i][27 + bk][0] + P[i][29 + bk][0] + P[i][31 + bk][0]) / 3; by[i] = Math.min(P[i][29 + bk][1], P[i][31 + bk][1]); }
  const [, vh] = J.smooth(t, J.despike(bx, .6), Math.max(.034, 1.6 * dt), 1);
  const at = (a, tt) => { let i = 0; while (i < N - 2 && t[i + 1] < tt) i++; const f = clamp((tt - t[i]) / (t[i + 1] - t[i]), 0, 1), x = a[i], y = a[i + 1]; return x !== x ? y : y !== y ? x : x * (1 - f) + y * f; };
  const R = { S, P, fps: 1 / dt, yaw: g.yaw, D: g.D * k, scale: k, ball: r.ball, found: !!r.fit, warn: [], dir: r.dir }; const K = R.K = {};
  const first = r.used && r.used.length ? r.used[0] : null, tr = r.fit ? (!r.ball && r.lastContact >= 0 && first - r.lastContact <= 2 ? (t[first] + t[r.lastContact]) / 2 : t[first]) : null; R.tr = tr; R.ir = tr == null ? null : t.reduce((b, x, i) => Math.abs(x - tr) < Math.abs(t[b] - tr) ? i : b, 0);
  const scErr = r.ball || !r.fit ? .06 : .03, yw = Math.min(70, Math.abs(g.yaw)) * RAD, dirErr = Math.tan(yw) * .07;
  if (r.fit) {
    const q = r.fit.at(tr), vx = q.vx * k, vy = q.vy * k, n = r.used.length, T = t[r.used[n - 1]] - t[first]; K.v0 = hyp(vx, vy); K.vx = vx; K.vy = vy; K.angle = Math.atan2(vy, vx) / RAD; if (!r.ball) { K.att = q.th / RAD; K.aoa = K.att - K.angle; }
    const fe = .03 / Math.max(.03, T) / Math.sqrt(Math.max(1, n - 1)); K.v0e = hyp(K.v0 * scErr, K.v0 * dirErr, fe); K.anglee = hyp(g.lot && g.lot.ok ? .8 : 1.6, fe / K.v0 / RAD * .7, Math.sin(2 * K.angle * RAD) / 2 * dirErr / RAD); K.aoae = hyp(.7, fe / K.v0 / RAD * .7, dirErr * 6);
    const lows = []; for (let i = 0; i < N; i++) if (Math.abs(t[i] - tr) < .2 && S.low[i] === S.low[i]) lows.push(S.low[i]); const ground = quant(lows, .15) - .04; const a = r.ball ? 0 : (.5 - LTIP) * o.len; K.h0 = q.y * k + a * Math.sin(q.th) - ground; R.ground = ground;
    // Stemmkontakt: letztes Aufsetzen des vorderen Fusses vor dem Abwurf
    let i = R.ir; while (i > 1 && !(Math.abs(va[i]) < 1.8) && t[R.ir] - t[i] < .09) i--; if (Math.abs(va[i]) < 1.8) { while (i > 1 && Math.abs(va[i - 1]) < 1.8) i--; if (tr - t[i] > .03 && tr - t[i] < .4) { R.ib = i; K.tb = tr - t[i]; } }
    // Aufsetzen des hinteren Fusses: Beginn der letzten Standphase vor dem Stemmkontakt
    if (R.ib != null) { let e = R.ib; const st = j => Math.abs(vh[j]) < 2 && by[j] - ground < .3; while (e > 1 && !st(e) && t[R.ib] - t[e] < .3) e--; if (st(e)) { let a = e; while (a > 1 && (st(a - 1) || a > 2 && st(a - 2))) a--; const low = Math.min(...by.slice(a, e + 1)); while (a < e && by[a] > low + .05) a++; const T = t[R.ib] - t[a]; if (T > .06 && T < .5) { R.ih = a; K.tc = T; K.tce = 1.2 * dt; } } }
  }
  const end = R.ib != null ? t[R.ib] : tr != null ? tr - .12 : t[N - 1]; let m = -1; for (let i = 0; i < N; i++) if (t[i] <= end && v[i] === v[i] && t[i] > t[0] + .1) { if (v[i] > m) { m = v[i]; R.im = i; } } if (m > 0) K.vmax = m;
  const mean = (a, b) => { const x = at(hx, a), y = at(hx, b); return (y - x) / (b - a); }; const t0 = t[poses.findIndex(p => p)]; if (tr == null) { for (let i = 0; i < N; i++) if (P[i] && t[i] + .8 <= t[N - 1]) { const q = mean(t[i], t[i] + .8); if (q > (K.vrun || 0) && q < 12) K.vrun = q; } } else if (end - t0 > .5) K.vrun = mean(Math.max(t0 + .05, end - 1), end); if (tr != null) { K.vb = at(v, end - .02); K.vr = at(v, tr); K.loss = 1 - K.vr / K.vb; K.trunkR = at(S.trunk, tr); K.kneeR = at(S.knee, tr); K.elbowR = at(S.elbow, tr); if (R.ib != null) { K.trunkB = at(S.trunk, t[R.ib]); K.kneeB = at(S.knee, t[R.ib]); if (!r.ball) K.javB = S.jav[R.ib]; } }
  K.vrune = hyp((K.vrun || 0) * (r.fit && !r.ball ? .04 : .07), (K.vrun || 0) * .4 * dirErr);
  const w = R.warn; if (Math.abs(g.yaw) > 20) w.push(['schraeg', Math.round(Math.abs(g.yaw))]); if (1 / dt < 45) w.push(['fps', Math.round(1 / dt + .01)]); if (r.fit && r.used.length < 4) w.push(['wenig', r.used.length]); if (r.fit && !r.ball && Math.abs(k - 1) > .12) w.push(['massstab', Math.round((k - 1) * 100)]); R.quality = Math.abs(g.yaw) > 38 ? 0 : Math.abs(g.yaw) > 20 || (r.fit && r.used.length < 3) ? 1 : 2;
  return R;
};
/* Neigung der Kamera im Bild i: um wie viel Grad die Senkrechte in der Bildmitte schief liegt; plus: Kamera nach rechts gekippt */
J.lotInfo = function (g, i, cam) { if (i == null || !g.I[i]) return null; const x = cam.W / 2, y = cam.H / 2, m = app(g.M[i], x, y), a = app(g.I[i], m[0], m[1] + .5), b = app(g.I[i], m[0], m[1] - .5); return { deg: +(-Math.atan2(a[0] - b[0], b[1] - a[1]) / RAD).toFixed(2), by: g.lot && g.lot.ok ? 'kanten' : 'boden', n: g.lot ? g.lot.n : 0, sig: g.lot ? +g.lot.sig.toFixed(2) : null, share: g.lot ? +g.lot.share.toFixed(2) : null }; };
/* Ergebnis zum Anzeigen, Speichern und Korrigieren */
J.pack = function (d, r) {
  const R = J.report(d, r), fin = a => a.map(x => x === x && x != null ? +x.toFixed(3) : null), S = R.S;
  return { kind: d.opt.kind || 'speer', opt: { height: d.opt.height, len: d.opt.len }, n: d.poses.length, times: d.times.map(x => +x.toFixed(5)), found: R.found, K: R.K, S: { v: fin(S.v), trunk: fin(S.trunk), knee: fin(S.knee), elbow: fin(S.elbow), jav: fin(S.jav), hx: fin(S.hx) }, tr: R.tr, ir: R.ir, ib: R.ib ?? null, ih: R.ih ?? null, im: R.im ?? null, yaw: R.yaw, dist: R.D, quality: R.quality, warn: R.warn, fps: R.fps, kap: r.kap, dir: r.dir, wrist: r.wrist, used: r.used || [], ground: R.ground ?? null, lastContact: r.lastContact ?? -1, lot: J.lotInfo(r.geo, R.ir ?? r.peak, d.cam), fill: d.fill || [],
    poses: d.poses, jav: r.jav.map(j => j && { x: j.x, y: j.y, th: j.th, q: j.q, held: !!j.held, enden: j.enden, L: j.L, r: j.r }), I: r.geo.I };
};
/* nach Korrekturen von Hand: Flugbahn neu anpassen. e.jav[i].fix = von Hand gesetzt */
J.refit = function (e) {
  const ball = e.kind === 'ball', t = e.times, M = e.I.map(m => m && inv(m)), pos = i => { const j = e.jav[i], c = app(M[i], j.x, j.y); if (ball) return { x: c[0], y: c[1], th: 0, L: 0 }; const h = j.L / 2, a = app(M[i], j.x + Math.cos(j.th) * h, j.y - Math.sin(j.th) * h), b = app(M[i], j.x - Math.cos(j.th) * h, j.y + Math.sin(j.th) * h); return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, th: Math.atan2(a[1] - b[1], a[0] - b[0]), L: hyp(a[0] - b[0], a[1] - b[1]) }; };
  if (!ball) for (let i = 0; i < e.n; i++) if (e.jav[i] && e.jav[i].fix && M[i] && e.S.jav) e.S.jav[i] = pos(i).th / RAD;
  const id = []; for (let i = e.ir; i < e.n; i++) if (e.jav[i] && t[i] - t[e.ir] < .24 && (e.jav[i].fix || e.jav[i].q > .14)) id.push(i); if (id.length < 2) return false;
  const P = id.map(i => ({ i, t: t[i], w: e.jav[i].fix ? 4 : e.jav[i].q, ...pos(i) })); let kap = e.kap; const fx = P.filter(p => e.jav[p.i].fix && p.L); if (fx.length) kap = e.opt.len / median(fx.map(p => p.L)); const old = e.kap;
  let Q = P, f = J.fitFlight(Q, G / kap); for (let k = 0; k < 5 && Q.length > 3; k++) { const r = Q.map(p => { const q = f.at(p.t); return e.jav[p.i].fix ? 0 : hyp(q.x - p.x, q.y - p.y); }), m = r.indexOf(Math.max(...r)); if (r[m] < Math.max(.06, 3 * median(r))) break; Q = Q.filter((_, j) => j !== m); f = J.fitFlight(Q, G / kap); } if (!f) return false;
  const q = f.at(t[e.ir]), K = e.K, vx = q.vx * kap, vy = q.vy * kap, z = kap / old; e.kap = kap; for (const n of ['vmax', 'vrun', 'vb', 'vr', 'vrune']) if (K[n]) K[n] *= z; e.S.v = e.S.v.map(v => v == null ? v : v * z);
  K.v0 = hyp(vx, vy); K.vx = vx; K.vy = vy; K.angle = Math.atan2(vy, vx) / RAD; if (!ball) { K.att = q.th / RAD; K.aoa = K.att - K.angle; } const at = (a, i) => a[i] ?? null; K.vr = at(e.S.v, e.ir); K.trunkR = at(e.S.trunk, e.ir); K.kneeR = at(e.S.knee, e.ir); K.elbowR = at(e.S.elbow, e.ir); if (K.vb) K.loss = 1 - K.vr / K.vb; if (e.ib != null) K.tb = t[e.ir] - t[e.ib];
  if (e.ground == null) { const lows = []; for (let i = 0; i < e.n; i++) if (e.poses[i] && Math.abs(t[i] - t[e.ir]) < .2) lows.push(Math.min(...[27, 28, 29, 30, 31, 32].map(k => app(M[i], e.poses[i][k][0], e.poses[i][k][1])[1]))); e.ground = quant(lows, .15) * kap - .04; } else e.ground *= z; K.h0 = q.y * kap + (ball ? 0 : (.5 - LTIP) * e.opt.len * Math.sin(q.th)) - e.ground;
  if (K.v0e == null) { K.v0e = K.v0 * (ball ? .06 : .04); K.anglee = 1.5; K.aoae = 1.5; } e.tr = t[e.ir]; e.used = Q.map(p => p.i); e.found = true; e.manual = true; return true;
};
/* Längsprofile der Flugbilder übereinanderlegen: Lage je Bild und Speerlänge (Spitze bis Ende) in Pixel */
J.ends = function (g, m, L, r, wf = .13) { // m: Mitte und Winkel, L: erwartete Länge; Lage von Spitze und Ende entlang der Geraden
  const half = Math.round(L * .5), win = Math.round(L * wf), a = Math.round(L * .1), b = Math.max(4, Math.round(L * .06)), S = half + win + a + 4 + Math.round(L * .2), o = lineProfile(g, m.x, m.y, m.th, -S, S, 1, r, null), sat = 34, out = {};
  const v = i => { const q = o[i + S]; return q === q && q !== undefined ? Math.min(q, sat) : NaN; };
  for (const sg of [1, -1]) { let best = 0, bk = NaN; for (let k = half - win; k <= half + win; k++) { let si = 0, ni = 0, so = 0, no = 0; for (let q = 1; q <= a; q++) { const x = v(sg * (k - q)); if (x === x) { si += x; ni++; } } for (let q = 0; q < b; q++) { const x = v(sg * (k + q)); if (x === x) { so += x; no++; } } if (ni < a * .8 || no < b * .8) continue; const d = si / ni - so / no; if (d > best) { best = d; bk = k; } } if (best > 6) { // dünnes Ende: weiter nach aussen, solange die Linie sichtbar bleibt
      const bg = []; for (let k = bk + Math.round(L * .15); k <= S; k++) { const x = v(sg * k); if (x === x) bg.push(x); } const lo = bg.length > 10 ? median(bg) : 2, sd = bg.length > 10 ? 1.5 * median(bg.map(x => Math.abs(x - lo))) : 1.5, th = Math.max(lo + 3, lo + 2.5 * sd); let k = bk, miss = 0, last = bk; while (k < bk + L * .14 && miss < 5) { const x = [-1, 0, 1].map(q => v(sg * (k + q))).filter(q => q === q); if (!x.length) break; if (x.reduce((a, b) => a + b, 0) / x.length > th) { last = k; miss = 0; } else miss++; k++; } bk = last; }
    out[sg > 0 ? 'tip' : 'tail'] = best > 6 ? { s: sg * bk, w: Math.min(1, best / 20) } : null; }
  return out;
};
const GRIFF = .43; // Spitze bis Griffmitte, Anteil der sichtbaren Speerlänge
/* Spitze und Ende einzeln in voller Auflösung: der Linie von der Mitte nach aussen folgen (der Speer biegt sich leicht) und dort aufhören, wo sie sich nicht mehr von der Umgebung abhebt.
   Vergleichswert sind parallele Linien daneben, damit Laub, Zäune und Wolken den dünnen Speer nicht verlängern oder abschneiden. */
J.tips = function (g, m, L, r, hand) { // hand: { body } → m ist der Griff, der Speer kann stark verkürzt erscheinen
  const c = Math.cos(m.th), s = -Math.sin(m.th), nx = -s, ny = c, mask = hand ? maskOf(g, hand.body) : null, out = {}, rr = [r, Math.max(1.2, r * .6)], B = Math.max(3, 2.2 * r), par = [-3, -2, -1, 1, 2, 3].map(k => k * B), lim = .012 * L + 1.5;
  const val = (k, o) => { let b = NaN; for (const q of rr) { const v = ridge(g, m.x + c * k + nx * o, m.y + s * k + ny * o, nx, ny, q); if (v === v && !(b > v)) b = v; } return b; };
  for (const sg of [1, -1]) {
    const soll = hand ? sg > 0 ? GRIFF : 1 - GRIFF : .5, S = Math.round(L * (soll + .22)), k0 = Math.round(L * (hand ? .05 : .12)); let o = 0, dr = 0; const V = [], N = [], O = []; // V: Linie, N: Umgebung
    for (let k = k0; k <= S; k++) { if (mask) { const x = m.x + c * sg * k + nx * o, y = m.y + s * sg * k + ny * o; if (mask[(((y - g.y0) / g.k) | 0) * g.W + (((x - g.x0) / g.k) | 0)]) { V.push(-1); N.push(0); O.push(o); continue; } } let b = NaN, bo = o + dr, w = 0; for (let q = -1; q <= 1; q += .5) { const z = o + dr + q; if (Math.abs(z) > lim) continue; const v = val(sg * k, z), u = v - Math.abs(q) * 1.2; if (v === v && (b !== b || u > w)) { b = v; w = u; bo = z; } }
      if (b !== b) break; if (b > 8) { dr = .95 * dr + .05 * clamp(bo - o, -.3, .3); o = o + .35 * (bo - o); } V.push(Math.min(b, 40)); O.push(o); let a = 0, n = 0; for (const z of par) { const v = Math.max(val(sg * k, o + z - .5) || 0, val(sg * k, o + z + .5) || 0); a += Math.min(v, 40); n++; } N.push(a / n); }
    const n = V.length, w = Math.max(3, Math.round(L * .02)), sm = (A, w) => A.map((_, i) => { let a = 0, c = 0; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) { a += A[j]; c++; } return a / c; }), U = sm(N, w * 2); let C = 0, best = -1, bk = -1;
    for (let i = 0; i < n; i++) { if (V[i] < 0) continue; C += clamp(V[i] - U[i] * 1.6 - 3 - 80 * clamp((k0 + i) / L - soll, 0, .1), -6, 8); if (C >= best) { best = C; bk = i; } }
    const out_ = n - 1 - bk; let q = 0; if (bk > w * 2 && out_ >= Math.max(4, .05 * L)) { const a = Math.max(4, Math.round(.08 * L)), z = Math.round(.06 * L), av = (A, i, j) => { let e = 0, c = 0; for (let k = Math.max(0, i); k < Math.min(n, j); k++) if (V[k] >= 0) { e += A[k]; c++; } return c ? e / c : 0; }; q = clamp((av(V, bk - a, bk + 1) - av(V, bk + 2, bk + 2 + z)) / 14, 0, 1) * clamp(1.4 - av(U, bk - z, bk + z) / 14, .1, 1); }
    out[sg > 0 ? 'tip' : 'tail'] = bk < 0 ? null : { s: sg * (k0 + bk + .5), o: O[bk], w: q, rand: out_ < Math.max(4, .05 * L) };
  }
  return out;
};
/* gezeichneten Speer bis zu den sichtbaren äussersten Punkten führen; ist nur ein Punkt klar, bleibt die Länge und der Speer rutscht dorthin */
J.reach = function (g, j, r) {
  const T = J.tips(g, j, j.L, r), ok = e => e && e.w > .3 && Math.abs(Math.abs(e.s) / j.L - .5) < .11 ? e : null, a = ok(T.tip), b = ok(T.tail); if (!a && !b) return j;
  const c = Math.cos(j.th), n = -Math.sin(j.th), P = e => [j.x + c * e.s - n * e.o, j.y + n * e.s + c * e.o];
  if (a && b) { const l = (a.s - b.s) / j.L; if (l > .92 && l < 1.08) { const p = P(a), q = P(b); return { ...j, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, th: Math.atan2(-(p[1] - q[1]), p[0] - q[0]), L: hyp(p[0] - q[0], p[1] - q[1]), enden: 2 }; } if (Math.abs(a.w - b.w) < .3) return j; }
  const e = a && (!b || a.w > b.w) ? a : b, d = e === a ? e.s - j.L / 2 : e.s + j.L / 2; return { ...j, x: j.x + c * d, y: j.y + n * d, enden: 1 };
};
J.stackProfile = function (ms, L, r) {
  if (ms.length < 2) return null; const half = Math.round(L * .85), n = 2 * half + 1, sat = 40, mx = Math.round(L * .22);
  const P = ms.map(m => { const z = m.k || 1, o = J.lineProfile(m.g, m.x, m.y, m.th, -half / z, (half + .01) / z, 1 / z, r, null), p = new Float32Array(n); for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) if (o[k] === o[k]) { a += Math.min(o[k], sat); c++; } p[i] = c ? a / c : NaN; } return p; });
  const sh = ms.map(() => 0); let T = null;
  for (let it = 0; it < 6; it++) {
    T = new Float32Array(n); for (let i = 0; i < n; i++) { const a = []; P.forEach((p, k) => { const v = p[i + sh[k]]; if (v === v && v !== undefined) a.push(v); }); T[i] = a.length > ms.length * .3 ? median(a) : NaN; }
    let ch = 0; P.forEach((p, k) => { let b = -1e9, bs = 0; for (let d = -mx; d <= mx; d++) { let e = 0, c = 0; for (let i = 0; i < n; i += 2) { const v = p[i + d], q = T[i]; if (v === v && v !== undefined && q === q) { e -= Math.abs(v - q); c++; } } if (c > n * .25 && e / c > b) { b = e / c; bs = d; } } if (bs !== sh[k]) ch++; sh[k] = bs; }); const m = Math.round(median(sh)); for (let k = 0; k < sh.length; k++) sh[k] -= m; if (!ch) break;
  }
  const bgv = []; for (let i = 0; i < n; i++) { const k = Math.abs(i - half) / L; if (k > .66 && T[i] === T[i]) bgv.push(T[i]); }
  const pl = []; for (let i = 0; i < n; i++) if (Math.abs(i - half) < .33 * L && T[i] === T[i]) pl.push(T[i]);
  const lo = bgv.length > 8 ? median(bgv) : 1.5, hi = median(pl), sd = bgv.length > 8 ? median(bgv.map(v => Math.abs(v - lo))) * 1.5 : 1, th = Math.max(lo + .16 * (hi - lo), lo + 3 * sd, 3.5); if (!(hi > th + 4)) return null;
  const edge = sgn => { for (let k = Math.round(L * .3); k < half - 6; k++) { const i = half + sgn * k; let c = 0; for (let q = 0; q < 8; q++) { const v = T[i + sgn * q]; if (!(v >= th)) c++; } if (c >= 7) return k; } return NaN; };
  const a = edge(1), b = edge(-1); return { L: a + b, a, b, sh, p: Array.from(T), half, th };
};
/* ---------- Weite ----------
   Wurfparabel mal Beiwert. Der Beiwert fasst Luftkräfte und Messfehler zusammen. Er startet mit einem Richtwert und passt sich an gemessene Weiten an. */
J.vacuum = (v, deg, h) => { const a = deg * RAD, x = v * Math.cos(a), y = v * Math.sin(a); return x * (y + Math.sqrt(y * y + 2 * G * Math.max(0, h))) / G; };
J.distModel = function (list, kind) { // list: gespeicherte Würfe; Speer und Ball getrennt
  const c0 = kind === 'ball' ? .85 : .93, s0 = kind === 'ball' ? .15 : .09, s = .07, R = list.filter(d => d.kind === kind && d.weite > 5 && d.quality !== 0 && d.v0 > 5 && d.angle != null).map(d => d.weite / J.vacuum(d.v0, d.angle, d.h0 ?? 1.8)).filter(r => r > .5 && r < 1.4);
  const w0 = 1 / (s0 * s0), w = 1 / (s * s), W = w0 + w * R.length; return { c: (c0 * w0 + w * R.reduce((a, b) => a + b, 0)) / W, n: R.length, rel: Math.sqrt(1 / W + s * s) };
};
J.distance = function (m, v, deg, h) { if (!(v > 5) || deg == null) return null; const d = J.vacuum(v, deg, h ?? 1.8) * m.c; return { d, e: d * m.rel / m.c }; };
if (typeof module !== 'undefined') module.exports = J; else root.J = J;
})(typeof self !== 'undefined' ? self : this);
