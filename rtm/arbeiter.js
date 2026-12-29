/* Eine Kopie von RTMPose je Arbeiter, damit mehrere Prozessorkerne gleichzeitig rechnen. */
let K;
onmessage = async e => { const m = e.data; try {
  if (m.lade) { const [k, ort] = await Promise.all([import(m.lade.rtm), import(m.lade.ort)]); K = k.default; await K.init(m.lade.modell, { ort, wasm: m.lade.wasm }); return postMessage({ id: m.id }); }
  postMessage({ id: m.id, P: await K.einmal(m.im, m.x, m.y, m.h, m.flip) }); m.im.close();
} catch (x) { postMessage({ id: m.id, fehler: String(x && x.message || x) }); } };
