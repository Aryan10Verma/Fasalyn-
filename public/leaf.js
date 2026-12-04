/* Leaf disease check: EfficientNet-B0 trained on PlantVillage, run in the browser with onnxruntime-web.
   The photo never leaves the browser. Probabilities are temperature-scaled; below the threshold the app abstains. */
(function () {
  const ORT = 'vendor/ort/';  // onnxruntime-web 1.20.1 (MIT), wasm build, bundled so it works offline
  let meta = null, session = null, loading = null;
  const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load the model runtime. Check the internet connection.')); document.head.appendChild(s); });
  async function load() {
    if (session) return { meta, session };
    if (!loading) loading = (async () => {
      meta = await (await fetch('models/leaf_meta.json')).json();
      if (!window.ort) await loadScript(ORT + 'ort.wasm.min.js');
      window.ort.env.wasm.wasmPaths = new URL(ORT, location.href).href;
      window.ort.env.wasm.numThreads = 1;
      // The model is stored in two parts (each under 10 MB) and joined here.
      const parts = await Promise.all((meta.parts || ['models/leaf.onnx']).map(async u => { const r = await fetch(u); if (!r.ok) throw new Error('Leaf model file missing: ' + u); return new Uint8Array(await r.arrayBuffer()); }));
      const buf = new Uint8Array(parts.reduce((n, a) => n + a.length, 0)); let o = 0; parts.forEach(a => { buf.set(a, o); o += a.length; });
      session = await window.ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
      return { meta, session };
    })();
    return loading;
  }
  function pixels(img, S) {
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, s = Math.min(w, h);
    g.drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, S, S);
    const d = g.getImageData(0, 0, S, S).data, x = new Float32Array(3 * S * S);
    for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) x[k * S * S + i] = (d[i * 4 + k] / 255 - meta.mean[k]) / meta.std[k];
    return x;
  }
  async function classify(img) {
    const { meta, session } = await load();
    const S = meta.size, t = new window.ort.Tensor('float32', pixels(img, S), [1, 3, S, S]);
    const out = await session.run({ [session.inputNames[0]]: t });
    const raw = Array.from(out[session.outputNames[0]].data), maxLogit = Math.max(...raw);
    const z = raw.map(v => v / meta.temperature), mx = Math.max(...z);
    const e = z.map(v => Math.exp(v - mx)), sum = e.reduce((a, b) => a + b, 0);
    const r = e.map((v, i) => ({ label: meta.labels[i], p: v / sum })).sort((a, b) => b.p - a.p);
    r.unknown = meta.oodMaxLogit != null && maxLogit < meta.oodMaxLogit;
    return r;
  }
  window.LeafModel = { load, classify, meta: () => meta };
})();
