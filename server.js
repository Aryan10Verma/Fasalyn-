// Fasalyn · VcoderZz precision farming: backend API + website. Zero dependencies, Node 18+.
//   node server.js        → http://localhost:3000
// Secrets live in .env (never in the browser code):  GEMINI_API_KEY=...   SENSOR_TOKEN=...
const http = require('http');
const fs = require('fs');
const path = require('path');

// ---------- .env (simple KEY=value lines; real environment variables win)
const ENV_FILE = path.join(__dirname, '.env');
if (fs.existsSync(ENV_FILE)) {
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] == null) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
let GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODELS = (process.env.GEMINI_MODEL || 'gemini-3.5-flash,gemini-flash-latest,gemini-flash-lite-latest').split(',').map(s => s.trim()).filter(Boolean);
const SENSOR_TOKEN = process.env.SENSOR_TOKEN || '';

const { create, FILES } = require('./public/engine.js');
const soil = require('./public/soil.js');
const sensor = require('./public/sensor.js');

const PUBLIC = path.join(__dirname, 'public');
const MODELS = path.join(__dirname, 'models');
const DATA = path.join(__dirname, 'data');
const data = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, JSON.parse(fs.readFileSync(path.join(MODELS, f + '.json'), 'utf8'))]));
const engine = create(data);

// ---------- soil sensor store (one JSON file, fine for a few devices)
const STORE = path.join(DATA, 'sensor_readings.json');
let store = {};
try { store = JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch (e) { store = {}; }
const saveStore = () => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(STORE + '.tmp', JSON.stringify(store)); fs.renameSync(STORE + '.tmp', STORE); };
const cleanId = s => String(s || '').replace(/[^\w.-]/g, '').slice(0, 64);

function sensorReadings(q) {
  const id = cleanId(q.deviceId);
  const real = id && store[id];
  const readings = real ? store[id].readings : sensor.simulate((q.state || '') + (q.district || 'demo'));
  return { deviceId: real ? id : (id || 'demo-probe'), source: real ? 'device' : 'simulated', meta: real ? store[id].meta : { state: q.state, district: q.district },
    readings, warnings: sensor.assess(readings), cadenceDays: sensor.CADENCE_DAYS, caveat: sensor.CAVEAT, vars: sensor.VARS, devices: Object.keys(store) };
}
function sensorIngest(b, headers) {
  if (SENSOR_TOKEN && headers['x-sensor-token'] !== SENSOR_TOKEN) return { error: 'Missing or wrong x-sensor-token header.', status: 401 };
  const id = cleanId(b.deviceId);
  if (!id) return { error: 'deviceId is required (letters, digits, dot, dash, underscore).' };
  const err = sensor.validate(b);
  if (err.length) return { error: err.join('; ') };
  const r = { takenAt: b.takenAt ? new Date(b.takenAt).toISOString() : new Date().toISOString() };
  for (const v of sensor.VARS) if (b[v.key] != null) r[v.key] = +b[v.key];
  const dev = (store[id] ||= { meta: {}, readings: [] });
  if (b.state) dev.meta.state = String(b.state).slice(0, 60);
  if (b.district) dev.meta.district = String(b.district).slice(0, 60);
  dev.readings = dev.readings.filter(x => x.takenAt !== r.takenAt).concat(r).sort((a, z) => Date.parse(a.takenAt) - Date.parse(z.takenAt)).slice(-500);
  saveStore();
  return { ok: true, deviceId: id, stored: r, warnings: sensor.assess(dev.readings) };
}

// ---------- assistant (Gemini), grounded in this app's own numbers and fixed advice tables
const LANG = { en: 'English', hi: 'Hindi (Devanagari script)', ta: 'Tamil (Tamil script)' };
function facts(ctx = {}) {
  const st = ctx.state, di = ctx.district, season = ctx.season === 'Kharif' ? 'Kharif' : 'Rabi';
  const f = { app: 'Fasalyn crop advisory for 103 districts in Uttar Pradesh, Punjab, Maharashtra, Assam and Kerala', district: di, state: st, season, page: ctx.page };
  try {
    const meta = engine.meta();
    if (meta.states[st]?.[di]) {
      f.forecastYear = meta.nextYear;
      f.yieldForecasts = meta.states[st][di].filter(c => meta.seasonOf[c] === season).map(c => { const y = engine.yield({ state: st, district: di, crop: c }); return y.error ? null : { crop: c, p20: y.p20, p50: y.p50, p80: y.p80, unit: 'kg/ha', threeYearAvg: y.inputs.priorMean }; }).filter(Boolean);
      const rec = engine.recommend({ state: st, district: di, season, weight: 0.5 });
      f.cropRanking = rec.ranking.map(r => ({ crop: r.crop, mspRsPerQuintal: r.price, scoreRsPerHa: r.score, revenueBadYear: r.revenueP20, revenueMedian: r.revenueP50 }));
      f.cropRankingNote = 'score = price × (0.5 × P50 + 0.5 × P20), gross revenue before costs';
      f.likelyMainCropNextYear = rec.typical;
      f.ndvi2020 = engine.ndvi({ state: st, district: di }).map(r => ({ quarter: r.quarter_2020, ndvi: r.ndvi_mean }));
      const w = engine.weather({ state: st, district: di });
      if (w.length) f.weatherAverages2010to2017 = { monsoonRainMm: Math.round(w.reduce((s, r) => s + r.kharif_rain_mm, 0) / w.length), rabiRainMm: Math.round(w.reduce((s, r) => s + r.rabi_rain_mm, 0) / w.length) };
    }
  } catch (e) { /* facts stay partial */ }
  f.modelTestResults = engine.meta().metrics;
  if (ctx.soil) f.lastSoilEnzymeCheck = { status: ctx.soil.status, flags: (ctx.soil.flags || []).map(x => x.label).slice(0, 10), crop: ctx.soil.crop, illustrativeExample: !!ctx.soil.example };
  const s = sensorReadings({ deviceId: ctx.deviceId, state: st, district: di });
  f.soilSensor = { source: s.source, latest: s.readings[s.readings.length - 1], warnings: s.warnings.map(w => ({ code: w.code, what: w.what })), caveat: sensor.CAVEAT };
  f.leafModel = 'EfficientNet-B0 trained on PlantVillage (38 classes, lab photos of single leaves; no wheat or rice). It runs on the Leaf check page in the browser; you cannot see the user\'s photo. Tell users to upload a photo there, and to confirm any disease with their KVK before spraying.';
  return f;
}
const ADVICE_TABLES = { soilEnzymeAdvice: soil.ADVICE, soilSensorAdvice: sensor.ADVICE };
function systemPrompt(lang) {
  return [
    `You are the help assistant inside Fasalyn, a crop advisory web app used by farmers and KVK staff in India. Always answer in ${LANG[lang] || LANG.en}, in plain words a farmer understands.`,
    'Use only the FACTS and ADVICE TABLES given below for any number, forecast, price, warning or farming advice. Quote numbers exactly and say where they come from (for example "the yield model", "MSP", "the soil sensor").',
    'If the answer is not in them, say you do not have that information and suggest asking the local Krishi Vigyan Kendra (KVK). Never invent fertiliser or pesticide doses, chemical names, prices, yields or diagnoses. Never claim to have seen a photo.',
    'You may explain what the app shows and what its terms mean (P20/P50/P80, NDVI, MSP, risk dial, enzyme ratios, EC, sensor warnings) and how to use each page.',
    'If the soil sensor data source is "simulated", say it is demo data. If the soil enzyme check is an illustrative example, say so.',
    'Never show internal codes such as EC_WATCH or N_LOW; say what they mean in plain words.',
    'Keep answers short: 2 to 6 sentences or a short list. No markdown headings or tables; **bold** and simple - lists are fine.',
  ].join('\n');
}
const HITS = new Map(); // simple per-address limit so an open server can't burn the key
const limited = ip => { const now = Date.now(), h = (HITS.get(ip) || []).filter(t => now - t < 6e5); h.push(now); HITS.set(ip, h); return h.length > 30; };
async function chat(b, headers, ip) {
  if (limited(ip)) return { error: 'Too many questions in a short time. Wait a few minutes.', status: 429 };
  if (!GEMINI_KEY) return { error: 'The assistant is not configured. Add GEMINI_API_KEY to the .env file next to server.js and restart.', status: 503 };
  const lang = LANG[b.lang] ? b.lang : 'en';
  const msgs = (Array.isArray(b.messages) ? b.messages : []).slice(-8).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.text || '').slice(0, 1200) }] })).filter(m => m.parts[0].text);
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return { error: 'Send a question.' };
  const sys = systemPrompt(lang) + '\n\nFACTS (JSON):\n' + JSON.stringify(facts(b.context || {})) + '\n\nADVICE TABLES (JSON, fixed text you may paraphrase):\n' + JSON.stringify(ADVICE_TABLES);
  let last;
  for (const model of GEMINI_MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: msgs, generationConfig: { temperature: 0.2, maxOutputTokens: 1200 } }),
        signal: AbortSignal.timeout(45000),
      });
      const j = await r.json();
      if (r.ok) {
        const text = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
        if (text) return { text, lang, model };
        last = 'empty answer';
      } else last = j.error?.message || r.statusText;
    } catch (e) { last = e.message; }
  }
  return { error: 'The assistant could not answer right now (' + String(last).slice(0, 120) + '). Try again in a minute.', status: 502 };
}

// ---------- routes
const GET = {
  soilRules: () => ({ rules: soil.RULES, signals: soil.SIGNALS, stoich: soil.STOICH, limits: soil.LIMITS, advice: soil.ADVICE, examples: soil.EXAMPLES }),
  sensorReadings, chatStatus: () => ({ ready: !!GEMINI_KEY, languages: Object.keys(LANG) }),
};
for (const k of ['health', 'meta', 'yield', 'backtest', 'sensitivity', 'recommend', 'ndvi', 'weather', 'chipDistricts', 'chipSample', 'chipStats', 'district']) GET[k] = q => engine[k](q);
const POST = {
  recommend: b => engine.recommend(b), cropland: b => engine.cropland(b), soil: b => soil.evaluate(b), chat,
  sensorIngest: (b, h) => sensorIngest(b, h),
  leaf: () => ({ error: 'Leaf disease model not installed. Add the trained EfficientNet-B0 weights (ONNX) to models/ to enable it.', status: 501 }),
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.mjs': 'text/javascript; charset=utf-8', '.onnx': 'application/octet-stream' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(obj)); };
const readBody = req => new Promise((ok, bad) => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e6) req.destroy(); }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { bad(e); } }); });
// Static files, with byte ranges so the home video plays in every browser (Safari needs them).
const file = (res, f, req) => {
  const type = TYPES[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
  const m = req && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    let a = m[1] ? +m[1] : size - +m[2], z = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (a > z || a >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${a}-${z}/${size}`, 'Content-Length': z - a + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'max-age=300' });
    return fs.createReadStream(f, { start: a, end: z }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'max-age=300' }); fs.createReadStream(f).pipe(res);
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, x-sensor-token', 'Access-Control-Allow-Methods': 'GET,POST' }); return res.end(); }
  const m = url.pathname.match(/^\/api\/(\w+)$/);
  if (m) {
    const table = req.method === 'POST' ? POST : GET, fn = Object.hasOwn(table, m[1]) && table[m[1]];
    if (!fn) return send(res, 404, { error: 'unknown endpoint' });
    try {
      const out = await fn(req.method === 'POST' ? await readBody(req) : Object.fromEntries(url.searchParams), req.headers, req.socket.remoteAddress);
      return send(res, Number.isInteger(out?.status) ? out.status : out?.error ? 400 : 200, out);
    } catch (e) { return send(res, 400, { error: e.message }); }
  }
  if (url.pathname.startsWith('/models/') && /\.(json|onnx)$/.test(url.pathname)) {
    const f = path.join(MODELS, path.basename(url.pathname));
    if (fs.existsSync(f)) return file(res, f, req);
  }
  let f = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!f.startsWith(PUBLIC) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUBLIC, 'index.html');
  file(res, f, req);
});
const listen = () => server.listen(process.env.PORT || 3000, () => console.log(`Fasalyn running on http://localhost:${process.env.PORT || 3000} · assistant ${GEMINI_KEY ? 'on' : 'off (no GEMINI_API_KEY)'} · sensor token ${SENSOR_TOKEN ? 'required' : 'not set'}`));
// First run in a terminal with no key yet: ask for it once and save it to .env.
if (!GEMINI_KEY && process.stdin.isTTY && !process.env.NO_SETUP) require('./setup.js').run().then(k => { GEMINI_KEY = k; listen(); });
else listen();
