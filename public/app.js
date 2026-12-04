{
// ---------------------------------------------------------------- helpers
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Fasalyn mark: a sprout over two field rows, on a lime disc.
const LOGO = (px = 32) => `<svg class="logo" width="${px}" height="${px}" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#d6f35a"/><path d="M6 22.5c6.5-2.6 13.5-2.6 20 0M8.5 26.6c4.8-1.7 10.2-1.7 15 0" stroke="#1d3117" stroke-width="1.9" fill="none" stroke-linecap="round"/><path d="M16 20.5v-8" stroke="#1d3117" stroke-width="1.9" stroke-linecap="round"/><path d="M16 15.2c-.6-3.9-3.4-6.3-7.6-6.3.1 4 3 6.6 7.6 6.3z" fill="#1d3117"/><path d="M16 13.2c.6-3.9 3.4-6.3 7.6-6.3-.1 4-3 6.6-7.6 6.3z" fill="#1d3117"/></svg>`;
const fmt = n => Math.round(n).toLocaleString('en-IN');
const ha = n => n >= 1e5 ? (n / 1e5).toFixed(n >= 1e6 ? 1 : 2).replace(/\.?0+$/, '') + ' lakh ha' : fmt(n) + ' ha';
const rs = n => '₹' + fmt(n);
const pct = (a, b) => ((a / b - 1) * 100);
const signed = (x, d = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
const view = $('#view');
const S = { state: 'Punjab', district: 'Ludhiana', season: 'Rabi', mode: 'true', crop: null, weight: 0.5, prices: {}, page: 'overview', year: null };
let META = null, CALL = null, ENGINE = null, NDVI = [];
try { S.soil = JSON.parse(localStorage.getItem('terra.soil') || 'null'); } catch (e) { S.soil = null; }
const saveSoil = v => { S.soil = v; try { localStorage.setItem('terra.soil', JSON.stringify(v)); } catch (e) { /* private mode */ } };
const NUTRIENT = ['P_LIMIT', 'N_LIMIT', 'S_LIMIT', 'PH_LOCKUP'], ROOT = ['ROOT_PATHOGEN', 'FUNGAL_DEFENCE'];
const SOIL_DEMO = { crop: 'Wheat', date: '2026-01-12', example: true, status: 'flags', flags: [{ flag: 'P_LIMIT', label: 'Phosphorus limitation' }, { flag: 'PH_LOCKUP', label: 'Possible pH lock-up of phosphorus' }] };
function soilNote(keys, tail) {
  const sv = S.soil || SOIL_DEMO;
  const f = sv.status === 'flags' ? sv.flags.filter(x => keys.includes(x.flag)) : [];
  if (!f.length) return '';
  const short = f.map(x => esc(x.label.replace(' of phosphorus', ''))).join('; ');
  return `<div class="ctxnote"><span class="dk"><b>Soil enzyme note</b> (${esc(sv.crop || 'sample')}, ${esc(sv.date || '')}${sv.example ? ', illustrative example' : ''}): ${f.map(x => esc(x.label)).join('; ')}. ${tail} </span><span class="mb"><b>Soil enzyme note:</b> ${short.charAt(0) + short.slice(1).replace(/; P/g, '; p')}. Context only. </span><a href="#soil"><span class="dk">Open the soil check</span><span class="mb">Open soil check</span></a></div>`;
}
const observers = [];
// ---------------------------------------------------------------- translucent graph card in the empty map area (desktop)
function viz(title, sub, draw, cls = '', h = 0) {
  view.querySelectorAll('.vizcard').forEach(x => x.remove());
  const d = document.createElement('aside'); d.className = 'vizcard ' + cls; d.setAttribute('aria-hidden', 'true');
  d.innerHTML = `<h3>${title}</h3><p>${sub}</p><div class="chart vz"${h ? ` style="height:${h}px"` : ''}></div>`;
  view.appendChild(d); mount(d.querySelector('.vz'), draw);
}
const VZ = { lime: '#C7E840', ink: '#E3E4D2', mute: 'rgba(227,228,210,.55)', grid: 'rgba(227,228,210,.14)', warn: '#E07A38' };
function vBars(items, opt = {}) { // items: [{label, v, hi}] horizontal bars
  return (W, H) => {
    const L = opt.L || 96, R = 44, n = items.length, rh = Math.min(26, (H - 8) / n), mx = opt.max || Math.max(...items.map(i => i.v)) * 1.05;
    let s = '';
    (opt.marks || []).forEach(m => { const x = L + m.v / mx * (W - L - R); s += `<line x1="${x}" x2="${x}" y1="0" y2="${n * rh}" stroke="${m.c || VZ.mute}" stroke-dasharray="3 3"/><text x="${x}" y="${n * rh + 12}" text-anchor="middle" style="fill:${m.c || VZ.mute};font-size:10px">${m.t}</text>`; });
    items.forEach((it, i) => { const y = i * rh + rh / 2, w = Math.max(2, it.v / mx * (W - L - R));
      s += `<text x="${L - 8}" y="${y + 4}" text-anchor="end" style="fill:${it.hi ? VZ.lime : VZ.ink};font-size:11px">${esc(it.label)}</text><rect x="${L}" y="${y - rh * 0.3}" width="${w}" height="${rh * 0.6}" rx="${rh * 0.3}" fill="${it.c || (it.hi ? VZ.lime : VZ.ink)}" opacity="${it.hi ? 0.9 : 0.45}"/><text x="${L + w + 6}" y="${y + 4}" style="fill:${VZ.mute};font-size:10px">${it.t != null ? it.t : it.v}</text>`; });
    return s;
  };
}
function vLines(xs, series, opt = {}) { // series: [{name, c, vals}]
  return (W, H) => {
    const L = 34, R = 56, T = 8, B = 18, all = series.flatMap(x => x.vals).filter(v => v != null);
    const ticks = niceTicks(opt.min != null ? opt.min : Math.min(...all), opt.max != null ? opt.max : Math.max(...all), 3), lo = ticks[0], hi = ticks[ticks.length - 1];
    const x = i => L + i / Math.max(1, xs.length - 1) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    let s = (opt.bands || []).map(b => `<rect x="${L}" width="${W - L - R}" y="${y(Math.min(hi, b.to))}" height="${Math.max(0, y(Math.max(lo, b.from)) - y(Math.min(hi, b.to)))}" fill="${b.c}" opacity=".16"/>`).join('');
    s += ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${VZ.grid}"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end" style="font-size:10px;fill:${VZ.mute}">${opt.fmt ? opt.fmt(v) : v}</text>`).join('');
    const every = Math.ceil(xs.length / 6);
    xs.forEach((t, i) => { if (i % every === 0 || i === xs.length - 1) s += `<text x="${x(i)}" y="${H - 3}" text-anchor="middle" style="font-size:10px;fill:${VZ.mute}">${t}</text>`; });
    series.forEach(se => { const pts = se.vals.map((v, i) => v == null ? null : [x(i), y(v)]).filter(Boolean); if (!pts.length) return;
      if (se.area) s += `<path d="M${pts[0][0]},${y(lo)} ${pts.map(p => 'L' + p.join(',')).join(' ')} L${pts[pts.length - 1][0]},${y(lo)}Z" fill="${se.c}" opacity=".18"/>`;
      s += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + p.join(',')).join(' ')}" fill="none" stroke="${se.c}" stroke-width="2"/><circle cx="${pts[pts.length - 1][0]}" cy="${pts[pts.length - 1][1]}" r="3.5" fill="${se.c}"/><text x="${pts[pts.length - 1][0] + 8}" y="${pts[pts.length - 1][1] + 4}" style="font-size:10.5px;fill:${se.c}">${se.name}</text>`; });
    return s;
  };
}


function niceTicks(lo, hi, n = 4) {
  const span = hi - lo || 1, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0);
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, t = [];
  for (let v = a; v <= b + step / 2; v += step) t.push(+v.toFixed(6));
  return t;
}
// Draw an SVG chart at real pixel size, redraw on resize.
function mount(el, draw) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.appendChild(svg);
  const go = () => { const W = el.clientWidth, H = el.clientHeight; if (W && H) svg.innerHTML = draw(W, H, el); };
  const ro = new ResizeObserver(go); ro.observe(el); observers.push(ro); go();
}
function tip(el, x, y, text) { let t = el.querySelector('.tip'); if (!t) { t = document.createElement('div'); t.className = 'tip'; el.appendChild(t); } t.style.left = x + 'px'; t.style.top = y + 'px'; t.textContent = text; }

// ---------------------------------------------------------------- data access
async function boot() {
  let server = false;
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 2500);
    const r = await fetch('api/health', { signal: ctl.signal });
    server = r.ok && (r.headers.get('content-type') || '').includes('json');
  } catch (e) { server = false; }
  if (server) {
    CALL = async (name, q = {}, post) => {
      const r = post ? await fetch('api/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(q) })
        : await fetch('api/' + name + '?' + new URLSearchParams(Object.entries(q).filter(([, v]) => v != null && v !== '')));
      const j = await r.json(); if (!r.ok || j?.error) throw new Error(j.error || r.statusText); return j;
    };
  } else {
    // No backend reachable: run the same engine in the browser on the same model files.
    const names = Object.entries(FarmEngine.FILES), data = {}; let got = 0;
    await Promise.all(names.map(async ([k, f]) => {
      const r = await fetch('models/' + f + '.json'); if (!r.ok) throw new Error('missing ' + f);
      const rd = r.body.getReader(), parts = [];
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; $('#loadTxt').textContent = `Loading models · ${(got / 1e6).toFixed(1)} MB`; $('#loadBar').style.width = Math.min(100, got / 5.4e4) + '%'; }
      data[k] = JSON.parse(await new Blob(parts).text());
    }));
    ENGINE = FarmEngine.create(data);
    ENGINE.leaf = () => ({ error: 'The leaf disease model is not installed yet.' });
    ENGINE.soil = q => SoilEngine.evaluate(q);
    ENGINE.soilRules = () => ({ rules: SoilEngine.RULES, signals: SoilEngine.SIGNALS, stoich: SoilEngine.STOICH, limits: SoilEngine.LIMITS, advice: SoilEngine.ADVICE, examples: SoilEngine.EXAMPLES });
    ENGINE.sensorReadings = q => { const readings = SensorEngine.simulate((q.state || '') + (q.district || 'demo')); return { deviceId: 'demo-probe', source: 'simulated', meta: {}, readings, warnings: SensorEngine.assess(readings), cadenceDays: SensorEngine.CADENCE_DAYS, caveat: SensorEngine.CAVEAT, vars: SensorEngine.VARS, devices: [] }; };
    ENGINE.chatStatus = () => ({ ready: false });
    ENGINE.chat = () => ({ error: 'The assistant needs the Fasalyn server.' });
    CALL = async (name, q = {}) => { const o = ENGINE[name](q); if (o && o.error) throw new Error(o.error); return o; };
  }
  META = await CALL('meta');
  $('#status').textContent = server ? 'Backend online · 3 models' : 'Models running in browser';
  $('#loading').hidden = true;
  setupChrome();
  setupChat();
  window.addEventListener('hashchange', route);
  await route();
}

// ---------------------------------------------------------------- chrome: picker, season, map
function setupChrome() {
  const fillPicker = () => {
    $('#pkS').innerHTML = Object.keys(META.states).map(s => `<option ${s === S.state ? 'selected' : ''}>${esc(s)}</option>`).join('');
    $('#pkD').innerHTML = Object.keys(META.states[S.state]).map(d => `<option ${d === S.district ? 'selected' : ''}>${esc(d)}</option>`).join('');
  };
  fillPicker();
  $('#locBtn').onclick = e => { e.stopPropagation(); $('#picker').hidden = !$('#picker').hidden; };
  document.addEventListener('click', e => { if (!$('#picker').hidden && !e.target.closest('#picker')) $('#picker').hidden = true; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#picker').hidden = true; });
  $('#pkS').onchange = e => { S.state = e.target.value; S.district = Object.keys(META.states[S.state])[0]; fillPicker(); changed(); };
  $('#pkD').onchange = e => { S.district = e.target.value; changed(); $('#picker').hidden = true; };
  const seg = (id, key, attr) => {
    const set = () => document.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle('on', b.dataset[attr] === S[key]));
    $('#' + id).onclick = e => { const b = e.target.closest('button'); if (!b) return; S[key] = b.dataset[attr]; set(); key === 'mode' ? drawMap() : changed(); };
    set();
  };
  seg('seasonSeg', 'season', 's'); seg('modeSeg', 'mode', 'm');
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(drawMap, 120); });
}
function changed() { S.crop = null; S.year = null; S.prices = {}; route(); }

function seasonQuarter() { return S.season === 'Rabi' ? 'Q1' : 'Q3'; }
// Background: the design's photos. True colour = aerial farmland photo, NDVI = NDVI parcel map.
function drawMap() {
  document.body.dataset.mode = S.mode;
  document.querySelectorAll('#modeSeg button, #ovMode button').forEach(b => b.classList.toggle('on', b.dataset.m === S.mode));
}
const NDVI_PAGES = ['satellite', 'climate', 'sensor', 'leaf', 'soil', 'models'];

// ---------------------------------------------------------------- router
const PAGES = {};
async function route() {
  const name = location.hash.slice(1) || 'home';
  S.page = PAGES[name] ? name : 'home';
  document.body.classList.toggle('is-home', S.page === 'home');
  document.body.className = document.body.className.replace(/\bp-\w+/g, '').trim() + ' p-' + S.page;
  $('#srcBadge').hidden = true; $('#pageTtl').hidden = S.page !== 'leaf'; $('#pageTtl').textContent = 'Leaf check';
  $('#picker').hidden = true;
  document.querySelectorAll('.rail a').forEach(a => a.classList.toggle('on', a.dataset.p === S.page));
  $('#locD').textContent = S.district; $('#locS').textContent = S.state;
  observers.splice(0).forEach(o => o.disconnect());
  try { NDVI = await CALL('ndvi', { state: S.state, district: S.district }); } catch (e) { NDVI = []; }
  if (S.page !== S.lastPage) S.mode = NDVI_PAGES.includes(S.page) ? 'ndvi' : 'true';
  S.lastPage = S.page;
  drawMap();
  window.scrollTo(0, 0);
  view.innerHTML = '';
  try { await PAGES[S.page](); } catch (e) { view.innerHTML = `<section class="sheet paper"><p class="err">${esc(e.message)}</p></section>`; }
  const sh = view.querySelector('.sheet'); if (sh) sh.scrollTop = 0;
}

// crops of this district and season that the yield model can forecast, largest area first
async function forecastable() {
  const d = await CALL('district', { state: S.state, district: S.district });
  const list = META.states[S.state][S.district].filter(c => META.seasonOf[c] === S.season);
  const areaOf = c => (d.mix.find(m => m.crop === c) || {}).area || 0;
  const ok = [];
  for (const c of list.sort((a, b) => areaOf(b) - areaOf(a))) {
    try { ok.push({ crop: c, f: await CALL('yield', { state: S.state, district: S.district, crop: c, year: META.nextYear }), area: areaOf(c) }); } catch (e) { /* not forecastable */ }
  }
  return { d, ok };
}

// ---------------------------------------------------------------- charts
function historyChart(f, dark) {
  return (W, H, el) => {
    const L = 46, R = 18, T = 18, B = 26;
    const pts = f.history.filter(h => h.year < f.year);
    const x0 = Math.min(...pts.map(p => p.year), f.year - 1), x1 = f.year;
    const vals = [...pts.map(p => p.yield), f.p20, f.p80];
    const ticks = niceTicks(Math.min(...vals) * 0.92, Math.max(...vals) * 1.04, 3);
    const lo = ticks[0], hi = ticks[ticks.length - 1];
    const x = v => L + (v - x0) / (x1 - x0) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const ink = dark ? 'rgba(241,243,234,.9)' : 'var(--ink)', grid = dark ? 'rgba(255,255,255,.1)' : 'var(--line)', txt = dark ? 'rgba(241,243,234,.55)' : 'var(--mute)';
    const last = pts[pts.length - 1];
    let s = `<defs><linearGradient id="ga${dark ? 1 : 0}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#d6f35a" stop-opacity=".35"/><stop offset="1" stop-color="#d6f35a" stop-opacity="0"/></linearGradient></defs>`;
    ticks.forEach(v => s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${grid}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" style="fill:${txt}">${fmt(v)}</text>`);
    for (let yr = x0; yr <= x1; yr++) if (W > 420 || yr % 2 === x1 % 2) s += `<text x="${x(yr)}" y="${H - 6}" text-anchor="middle" style="fill:${txt}">${yr === x1 ? 'Next' : "'" + String(yr).slice(2)}</text>`;
    if (pts.length) {
      s += `<path d="M${x(pts[0].year)},${y(lo)} ${pts.map(p => `L${x(p.year)},${y(p.yield)}`).join(' ')} L${x(last.year)},${y(lo)}Z" fill="url(#ga${dark ? 1 : 0})"/>`;
      s += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + x(p.year) + ',' + y(p.yield)).join(' ')}" fill="none" stroke="${ink}" stroke-width="1.6"/>`;
      s += `<path d="M${x(last.year)},${y(last.yield)} L${x(x1)},${y(f.p80)} L${x(x1)},${y(f.p20)}Z" fill="#d6f35a" opacity=".45"/>`;
      s += `<line x1="${x(last.year)}" y1="${y(last.yield)}" x2="${x(x1)}" y2="${y(f.p50)}" stroke="${ink}" stroke-dasharray="3 4"/>`;
      s += pts.map(p => `<circle cx="${x(p.year)}" cy="${y(p.yield)}" r="2.6" fill="${ink}"/>`).join('');
    }
    s += `<circle cx="${x(x1)}" cy="${y(f.p50)}" r="6" fill="#d6f35a" stroke="${dark ? '#1a2410' : 'var(--paper-solid)'}" stroke-width="2"/>`;
    tip(el, x(x1) - 30, y(f.p50) - 4, `${f.year} · ${fmt(f.p50)} kg/ha`);
    return s;
  };
}

// ---------------------------------------------------------------- overview
PAGES.overview = async () => {
  const [{ d, ok }, rec] = await Promise.all([forecastable(), CALL('recommend', { state: S.state, district: S.district, season: S.season, year: META.nextYear, weight: 0.5 }, true)]);
  const q = NDVI.find(r => r.quarter_2020 === seasonQuarter());
  const main = ok.find(o => o.crop === S.crop) || ok[0];
  if (main) S.crop = main.crop;
  const f = main?.f, top = rec.ranking[0];
  const vs = f ? pct(f.p50, f.inputs.priorMean) : 0;
  const mixTotal = d.mix.reduce((s, m) => s + m.area, 0);
  const mixTop = d.mix.slice(0, 5), mixRest = mixTotal - mixTop.reduce((s, m) => s + m.area, 0);
  const cols = ['#C7E840', '#BECE80', '#8F937C', '#5d6247', '#454935', 'rgba(255,255,255,.2)'];
  let say;
  if (f) {
    say = `${esc(main.crop)} should land near <b>${fmt(f.p50)} kg/ha</b> next ${S.season.toLowerCase()}, ${Math.abs(vs) < 1 ? 'in line with' : vs > 0 ? `${vs.toFixed(1)}% above` : `${(-vs).toFixed(1)}% below`} its three-year average.`;
    if (top) say += '<span class="dk">' + (top.crop === main.crop ? ` It is also the strongest ${S.season} pick here once risk is counted.` : ` For income, <b>${esc(top.crop)}</b> ranks first once risk is counted.`) + '</span>';
  } else say = `No ${S.season} crop in ${esc(S.district)} has the three-year history the forecast needs. Try the other season.`;

  view.innerHTML = `<section class="ov">
    ${q ? `<div class="fmark" aria-hidden="true"><span class="ftag"><i></i>${esc(S.district)} sample field · NDVI ${q.ndvi_mean.toFixed(2)} (${seasonQuarter()} 2020)</span><div class="fbox"><b></b><u></u><s></s></div></div>` : ''}
    <div class="mmap"><img class="mimg" src="img/aerial-card.webp" alt=""><img class="mimg n" src="img/ndvi-card.webp" alt="">
      ${q ? `<span class="mtag"><i></i>NDVI ${q.ndvi_mean.toFixed(2)} (${seasonQuarter()} 2020)</span>` : ''}
      <div class="mname"><div><h1>${esc(S.district)}</h1><p>${esc(S.state)} · ${ha(d.areaLatest)} sown</p></div>
      <div class="seg mseg" id="ovMode"><button data-m="true" class="${S.mode === 'true' ? 'on' : ''}">True</button><button data-m="ndvi" class="${S.mode === 'ndvi' ? 'on' : ''}">NDVI</button></div></div></div>
    <div class="foot">
      <div class="hero">
        <h1>${esc(S.district)}</h1>
        <p class="where">${esc(S.state)} · ${S.season} ${META.nextYear} outlook · ${ha(d.areaLatest)} sown in ${d.year}</p>
        <div class="say glass">${say}<br><a class="cta" href="#yield">Open the yield analysis <i>→</i></a></div>
      </div>
      ${f ? `<div class="card glass ycard"><h3>${esc(main.crop)} yield, kg/ha <a href="#yield" style="color:var(--glass-mute)">Details</a></h3>
        <p class="sub">Recorded 2010–${META.latestYear}, then the model's P20–P80 range</p>
        <div class="chart" id="ovChart" style="height:170px"></div>
        <div class="row" id="ovCrops">${ok.slice(0, 4).map(o => `<button class="opt" style="color:inherit;background:${o.crop === main.crop ? 'rgba(255,255,255,.16)' : 'transparent'};border-color:rgba(255,255,255,.14)" data-c="${esc(o.crop)}">${esc(o.crop)}</button>`).join('')}</div>
      </div>` : ''}
    </div>
    <aside class="side">
      <div class="chips">
        <div class="chip paper"><small>${f ? esc(main.crop) + ', P50' : 'Forecast'}</small><strong>${f ? fmt(f.p50) : '—'}</strong><em>${f ? `kg/ha · ${fmt(f.p20)}–${fmt(f.p80)}` : 'no history'}</em></div>
        <div class="chip paper"><small>Greenness, ${seasonQuarter()}<span class="dk"> 2020</span></small><strong>${q ? q.ndvi_mean.toFixed(2) : '—'}</strong><em>${q ? `<span class="dk">NDVI · </span>${Math.round(q.vegetation_fraction * 100)}% vegetated` : 'no reading'}</em></div>
        <div class="chip paper"><small>Season rain</small><strong>${f ? fmt(f.inputs.rain3yr) : '—'}<span style="font-size:14px"> mm</span></strong><em>3-year average</em></div>
        <div class="chip paper"><small>Max temp<span class="dk">erature</span></small><strong>${f ? f.inputs.temp3yr.toFixed(1) : '—'}<span style="font-size:14px"> °C</span></strong><em>Season mean<span class="dk">, 3 years</span></em></div>
      </div>
      <div class="card paper"><h3>Best ${S.season} bets <a href="#advisor">Advisor →</a></h3><p class="sub dk">Revenue at MSP, balanced for risk</p>
        ${rec.ranking.length ? rec.ranking.slice(0, 3).map((r, i) => `<div class="rk" style="grid-template-columns:18px minmax(0,1fr) auto"><span class="n">${i + 1}</span><span>${esc(r.crop)}</span><span class="v">${rs(r.score)}</span></div>`).join('') : '<p class="note">Nothing to rank this season.</p>'}
      </div>
      <div class="card paper dko"><h3>Crop mix, ${d.year} <a href="#climate">History →</a></h3><p class="sub">Share of sown area</p>
        <div style="display:flex;height:10px;border-radius:10px;overflow:hidden;margin:6px 0 10px">${mixTop.map((m, i) => `<i style="flex:${m.area};background:${cols[i]}"></i>`).join('')}${mixRest > 0 ? `<i style="flex:${mixRest};background:var(--line)"></i>` : ''}</div>
        ${mixTop.map((m, i) => `<div style="display:flex;justify-content:space-between;font-size:13px;padding:2px 0"><span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${cols[i]};margin-right:8px;outline:1px solid var(--line)"></i>${esc(m.crop)}</span><span style="color:var(--mute)">${Math.round(m.area / mixTotal * 100)}%</span></div>`).join('')}
      </div>
      <div class="card paper dko" id="ovSensor"><h3>Soil sensor <a href="#sensor">Readings →</a></h3><p class="sub" style="margin:0">Checking the probe…</p></div>
      <div class="card paper dko"><h3>Soil enzymes <a href="#soil">Open →</a></h3><p class="sub" style="margin:0">${S.soil ? (S.soil.status === 'abstain' ? 'Last check: not sure, retest advised' : S.soil.status === 'clear' ? 'Last check: no stress pattern flagged' : 'Last check: ' + S.soil.flags.map(f => esc(f.label)).join(', ')) + (S.soil.example ? ' (illustrative example)' : '') : 'No rhizosphere sample entered yet'}</p></div>
      <div class="card paper mtools"><h3>More tools</h3><div class="row">${[['satellite', 'Satellite & fields'], ['climate', 'Climate record'], ['soil', 'Soil enzymes'], ['models', 'Models & data']].map(([h, n]) => `<a class="opt" href="#${h}">${n}</a>`).join('')}</div></div>
    </aside></section>`;
  if (f) mount($('#ovChart'), historyChart(f, true));
  { const Q = ['Q1', 'Q2', 'Q3', 'Q4'].map(k => NDVI.find(r => r.quarter_2020 === k));
    if (Q.some(Boolean)) viz('Greenness through 2020', `${esc(S.district)} · NDVI and EVI by quarter, Sentinel-2`, vLines(['Jan–Mar', 'Apr–Jun', 'Jul–Sep', 'Oct–Dec'], [{ name: 'NDVI', c: VZ.lime, area: true, vals: Q.map(r => r ? r.ndvi_mean : null) }, { name: 'EVI', c: VZ.ink, vals: Q.map(r => r ? r.evi_mean : null) }], { min: 0, max: 1 }), 'vz-ov'); }
  $('#ovMode').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.mode = b.dataset.m; drawMap(); };
  CALL('sensorReadings', { deviceId: S.device, state: S.state, district: S.district }).then(d => {
    const el = $('#ovSensor'); if (!el) return; const last = d.readings[d.readings.length - 1];
    el.querySelector('.sub').innerHTML = (d.warnings.length ? d.warnings.slice(0, 3).map(w => `<span class="${w.severity === 'warning' ? 'dn' : ''}">${esc(w.what)}</span>`).join('<br>') : 'No warnings') + `<br><span style="color:var(--faint)">${d.source === 'device' ? esc(d.deviceId) : 'Demo feed'}${last ? ' · ' + dshort(last.takenAt) : ''}</span>`;
  }).catch(() => {});
  view.querySelectorAll('#ovCrops button').forEach(b => b.onclick = () => { S.crop = b.dataset.c; route(); });
};

// ---------------------------------------------------------------- yield
PAGES.yield = async () => {
  const { ok } = await forecastable();
  if (!ok.length) { view.innerHTML = sheet('Yield forecast', `No ${S.season} forecast for ${esc(S.district)}`, `<p>None of this district's ${S.season} crops has three straight years of history with at least 1,000 ha sown. Switch the season at the top.</p>`); return; }
  if (!ok.find(o => o.crop === S.crop)) S.crop = ok[0].crop;
  const year = S.year || META.nextYear;
  const [f, bt, sens] = await Promise.all([
    CALL('yield', { state: S.state, district: S.district, crop: S.crop, year }),
    CALL('backtest', { state: S.state, district: S.district, crop: S.crop }),
    CALL('sensitivity', { state: S.state, district: S.district, crop: S.crop, year }),
  ]);
  const actual = f.history.find(h => h.year === f.year);
  const span = [Math.min(f.p20, f.inputs.priorMean) * 0.94, Math.max(f.p80, f.inputs.priorMean) * 1.04];
  const at = v => ((v - span[0]) / (span[1] - span[0]) * 100).toFixed(1) + '%';
  const hits = bt.filter(b => b.actual >= b.p20 && b.actual <= b.p80).length;
  const errM = bt.length ? bt.reduce((s, b) => s + Math.abs(b.actual - b.p50), 0) / bt.length : 0;
  const errN = bt.length ? bt.reduce((s, b) => s + Math.abs(b.actual - b.naive), 0) / bt.length : 0;
  const years = [META.nextYear, ...bt.map(b => b.year).reverse()];

  view.innerHTML = sheet('Yield forecast', `${esc(S.crop)} in ${esc(S.district)}`, `
    <div class="row">${ok.map(o => `<button class="opt ${o.crop === S.crop ? 'on' : ''}" data-c="${esc(o.crop)}">${esc(o.crop)}</button>`).join('')}</div>
    <div class="figure blk">
      <div><p class="kicker">${f.year === META.nextYear ? `Next ${S.season.toLowerCase()}, ${f.year}` : `Backtest, ${f.year}`}</p><div class="num">${fmt(f.p50)}<small>kg/ha</small></div></div>
      <div class="rangebar"><div class="track"></div><div class="band" style="left:${at(f.p20)};width:calc(${at(f.p80)} - ${at(f.p20)})"></div>
        <div class="tick" style="left:${at(f.inputs.priorMean)}"></div><span class="avg" style="left:${at(f.inputs.priorMean)}">3-yr avg ${fmt(f.inputs.priorMean)}</span>
        ${actual ? `<div class="tick" style="left:${at(actual.yield)};background:var(--rust)"></div>` : ''}
        <div class="dot" style="left:${at(f.p50)}"></div>
        <span class="lo" style="left:${at(f.p20)}">P20 ${fmt(f.p20)}</span><span class="hi" style="left:${at(f.p80)}">P80 ${fmt(f.p80)}</span></div>
    </div>
    <div class="stats">
      <div><small>vs 3-<span class="dk">year average</span><span class="mb">yr avg</span></small><b>${signed(pct(f.p50, f.inputs.priorMean))}%</b></div>
      <div><small>Last season</small><b>${fmt(f.inputs.priorYield)}</b></div>
      <div><small>Area last season</small><b>${ha(f.inputs.areaLastYear)}</b></div>
      ${actual ? `<div><small>Actual ${f.year}</small><b class="${actual.yield >= f.p20 && actual.yield <= f.p80 ? 'hit' : 'miss'}">${fmt(actual.yield)}</b></div>` : `<div><small>Range width</small><b>${fmt(f.p80 - f.p20)}</b></div>`}
    </div>

    <p class="kicker dko">Season</p>
    <div class="row dko">${years.map(y => `<button class="opt ${y === f.year ? 'on' : ''}" data-y="${y}">${y === META.nextYear ? 'Next season' : y}</button>`).join('')}</div>
    <section class="blk"><h2>Eight seasons in one line</h2><p><span class="dk">Recorded yield, then the forecast fan. The dashed line runs from last season to the median.</span><span class="mb">Recorded yield and ${f.year} forecast fan.</span></p>
    <div class="chart tall" id="hChart"></div></section>
    <p class="kicker mbo">Season</p>
    <div class="row mbo">${years.map(y => `<button class="opt ${y === f.year ? 'on' : ''}" data-y="${y}">${y === META.nextYear ? 'Next season' : y}</button>`).join('')}</div>

    <h2>If the rain changes</h2><p>Usual rain ${fmt(f.inputs.rain3yr)} mm. Drag to try a season.</p>
    <div class="chart" id="sChart"></div>
    <div class="sliders">
      <div class="ctl"><label for="rRain">Season rain</label><output id="oRain"></output><input type="range" id="rRain" min="40" max="160" step="10" value="100"></div>
      <div class="ctl"><label for="rTemp">Max temperature</label><output id="oTemp"></output><input type="range" id="rTemp" min="-2" max="3" step="0.5" value="0"></div>
    </div>
    <div class="callout" id="scen"></div>

    ${more('How accurate is this forecast?', `<p class="note">Each year forecast only from the years before it, then checked.</p>
    <div class="scroll"><table><tr><th>Year</th><th>Forecast</th><th>P20–P80</th><th>Actual</th><th>Error</th><th>3-yr avg error</th></tr>
      ${bt.map(b => { const inR = b.actual >= b.p20 && b.actual <= b.p80; return `<tr><td>${b.year}</td><td>${fmt(b.p50)}</td><td>${fmt(b.p20)}–${fmt(b.p80)}</td><td class="${inR ? 'hit' : 'miss'}">${fmt(b.actual)}</td><td>${fmt(Math.abs(b.actual - b.p50))}</td><td>${fmt(Math.abs(b.actual - b.naive))}</td></tr>`; }).join('')}
    </table></div>
    ${bt.length ? `<p class="note" style="margin-top:10px">Inside the range in ${hits} of ${bt.length} years. Average miss ${fmt(errM)} kg/ha, against ${fmt(errN)} for simply using the 3-year average.</p>` : '<p class="note">Not enough history to backtest this crop.</p>'}`)}`);

  mount($('#hChart'), historyChart(f, false));
  Promise.all(ok.map(o => CALL('yield', { state: S.state, district: S.district, crop: o.crop, year: META.nextYear }).then(y => ({ crop: o.crop, y })).catch(() => null))).then(L => {
    L = L.filter(x => x && !x.y.error); if (!L.length || !$('#hChart')) return;
    const pc = v => v * 100;
    viz(`Every ${S.season.toLowerCase()} crop, ${META.nextYear}`, 'Forecast range P20–P80 as % of its 3-year average · dot = median', (W, H) => {
      const Lx = 110, Rx = 40, n = L.length, rh = Math.min(30, (H - 20) / n), vals = L.flatMap(x => [x.y.p20 / x.y.inputs.priorMean, x.y.p80 / x.y.inputs.priorMean]);
      const lo = Math.min(0.8, ...vals) - 0.02, hi = Math.max(1.2, ...vals) + 0.02, X = v => Lx + (v - lo) / (hi - lo) * (W - Lx - Rx);
      let s = `<line x1="${X(1)}" x2="${X(1)}" y1="0" y2="${n * rh}" stroke="${VZ.mute}" stroke-dasharray="3 3"/><text x="${X(1)}" y="${n * rh + 13}" text-anchor="middle" style="font-size:10px;fill:${VZ.mute}">3-yr avg</text>`;
      L.forEach((x, i) => { const yy = i * rh + rh / 2, a = x.y.p20 / x.y.inputs.priorMean, b = x.y.p80 / x.y.inputs.priorMean, m = x.y.p50 / x.y.inputs.priorMean, hiC = x.crop === S.crop;
        s += `<text x="${Lx - 8}" y="${yy + 4}" text-anchor="end" style="font-size:11px;fill:${hiC ? VZ.lime : VZ.ink}">${esc(x.crop)}</text><rect x="${X(a)}" y="${yy - 4}" width="${Math.max(2, X(b) - X(a))}" height="8" rx="4" fill="${hiC ? VZ.lime : VZ.ink}" opacity="${hiC ? .85 : .4}"/><circle cx="${X(m)}" cy="${yy}" r="4.5" fill="${VZ.ink}" stroke="#12140A" stroke-width="1.5"/><text x="${X(b) + 6}" y="${yy + 4}" style="font-size:10px;fill:${VZ.mute}">${signed(pct(x.y.p50, x.y.inputs.priorMean))}%</text>`; });
      return s;
    });
  });
  const sChart = $('#sChart');
  let cur = { pct: 100, f };
  const drawSens = () => (W, H, el) => {
    const L = 46, R = 14, T = 16, B = 26, P = sens.rain;
    const vals = P.flatMap(p => [p.p20, p.p80]).concat(cur.f.p20, cur.f.p80);
    const ticks = niceTicks(Math.min(...vals) * 0.95, Math.max(...vals) * 1.03, 3), lo = ticks[0], hi = ticks[ticks.length - 1];
    const x = v => L + (v - 40) / 120 * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    let s = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('');
    [40, 70, 100, 130, 160].forEach(v => s += `<text x="${x(v)}" y="${H - 6}" text-anchor="middle">${v}%</text>`);
    s += `<path d="${P.map((p, i) => (i ? 'L' : 'M') + x(p.pct) + ',' + y(p.p80)).join(' ')} ${[...P].reverse().map(p => 'L' + x(p.pct) + ',' + y(p.p20)).join(' ')}Z" fill="#d6f35a" opacity=".45"/>`;
    s += `<path d="${P.map((p, i) => (i ? 'L' : 'M') + x(p.pct) + ',' + y(p.p50)).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="1.6"/>`;
    s += `<line x1="${x(cur.pct)}" x2="${x(cur.pct)}" y1="${T}" y2="${H - B}" stroke="var(--ink)" stroke-dasharray="2 3"/><circle cx="${x(cur.pct)}" cy="${y(cur.f.p50)}" r="5.5" fill="var(--ink)" stroke="#d6f35a" stroke-width="2.5"/>`;
    tip(el, x(cur.pct), y(cur.f.p50) - 4, `${fmt(cur.f.p50)} kg/ha`);
    return s;
  };
  mount(sChart, drawSens());
  const scen = async () => {
    const p = +$('#rRain').value, dt = +$('#rTemp').value;
    $('#oRain').textContent = `${p}% · ${fmt(f.inputs.rain3yr * p / 100)} mm`; $('#oTemp').textContent = `${dt > 0 ? '+' : ''}${dt} °C`;
    const g = await CALL('yield', { state: S.state, district: S.district, crop: S.crop, year: f.year, rain: f.inputs.rain3yr * p / 100, temp: f.inputs.temp3yr + dt });
    cur = { pct: p, f: g };
    sChart.querySelector('svg').innerHTML = drawSens()(sChart.clientWidth, sChart.clientHeight, sChart);
    const dv = pct(g.p50, f.p50);
    $('#scen').innerHTML = Math.abs(dv) < 0.5 ? `At ${p}% rain and ${dt > 0 ? '+' : ''}${dt} °C the median stays near <b>${fmt(g.p50)} kg/ha</b>. This crop's history here is not very sensitive to that change.`
      : `At ${p}% rain and ${dt > 0 ? '+' : ''}${dt} °C the median moves to <b>${fmt(g.p50)} kg/ha</b>, ${signed(dv)}% against the normal-season forecast. Bad-year floor: ${fmt(g.p20)}.`;
  };
  $('#rRain').oninput = $('#rTemp').oninput = scen; scen();
  view.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { S.crop = b.dataset.c; route(); });
  view.querySelectorAll('[data-y]').forEach(b => b.onclick = () => { S.year = +b.dataset.y; route(); });
};

// ---------------------------------------------------------------- advisor
PAGES.advisor = async () => {
  view.innerHTML = sheet('Crop advisor', `What to sow in ${esc(S.district)}`, `<p class="note">Ranking…</p>`);
  const body = view.querySelector('.body');
  const render = async () => {
    const r = await CALL('recommend', { state: S.state, district: S.district, season: S.season, year: META.nextYear, weight: S.weight, prices: S.prices }, true);
    if (!r.ranking.length) { body.innerHTML = `<p>No ${S.season} crop here has enough recent history to forecast. Switch the season at the top.</p>`; return; }
    const top = r.ranking[0], best = [...r.ranking].sort((a, b) => b.revenueP50 - a.revenueP50)[0], safest = [...r.ranking].sort((a, b) => b.revenueP20 - a.revenueP20)[0];
    const max0 = Math.max(...r.ranking.map(x => x.revenueP80)) * 1.03, min0 = Math.min(...r.ranking.map(x => x.revenueP20)) * 0.85;
    const sc = v => ((v - min0) / (max0 - min0) * 100).toFixed(2);
    const w = S.weight;
    body.innerHTML = `
      <div class="figure blk pick" style="grid-template-columns:minmax(0,1fr)">
        <div><p class="kicker">Top pick for ${S.season} ${META.nextYear}</p><div class="num" style="white-space:normal">${esc(top.crop)}</div>
      <p class="why">${best.crop === top.crop && safest.crop === top.crop ? `${esc(top.crop)} earns the most in a normal year and holds up best in a bad one<span class="dk">, so it leads at every setting of the dial</span>.`
        : `${esc(best.crop)} earns most in a normal year (${rs(best.revenueP50)}/ha). ${esc(safest.crop)} holds up best in a bad year<span class="dk"> (${rs(safest.revenueP20)}/ha). With the dial where it is, ${esc(top.crop)} comes out ahead</span>.`}</p></div>
      </div>
      ${soilNote(NUTRIENT, 'Shown for context only. It is not part of the score, because the yield model was never trained with enzyme data.')}
      <div class="dial"><div class="ctl"><label for="wDial">Risk dial</label><output>${w === 0 ? 'protect the bad year' : w === 1 ? 'chase the median' : `${Math.round((1 - w) * 100)}% bad<span class="dk"> year</span> · ${Math.round(w * 100)}% median`}</output>
        <input type="range" id="wDial" min="0" max="1" step="0.1" value="${w}" style="--v:${w * 100}%"></div><div class="dlab"><span>100% bad year (P20)</span><span>Balanced</span><span>100% median (P50)</span></div></div>

      <h2>Revenue per hectare</h2><p class="dk">Bar runs from a bad year (P20) to a good one (P80). Dot is the score, line is the median.</p>
      <div class="rank">${r.ranking.map((x, i) => `<div class="rk"><span class="n">${i + 1}</span><span>${esc(x.crop)}</span>
        <span class="bar"><i style="left:${sc(x.revenueP20)}%;width:${sc(x.revenueP80) - sc(x.revenueP20)}%"></i><u style="left:${sc(x.revenueP50)}%"></u><b style="left:${sc(x.score)}%"></b></span>
        <span class="v">${rs(x.score)}</span></div>`).join('')}</div>
      <p class="note">Score = price × (${w.toFixed(1)} × P50 + ${(1 - w).toFixed(1)} × P20). Gross revenue, before input costs.</p>

      ${more('Return against risk', '<p class="note">Up is more money in a normal year. Right is a bigger drop in a bad year.</p><div class="chart tall" id="frontier"></div>')}

      ${r.typical ? `<h2>What the district will likely sow</h2>
        <div class="callout"><b>${esc(r.typical.crop)}</b> is the most likely main crop next year. Last year it was ${esc(r.typical.lastYear)}.
        <div class="votes">${Object.entries(r.typical.votes).flatMap(([c, n]) => Array(n).fill(c)).map(c => `<span class="${c === r.typical.crop ? 'on' : ''}">${esc(c)}</span>`).join('')}</div></div>` : ''}

      <h2>Prices</h2><p>MSP per quintal. Type your mandi price to re-rank.</p>
      <div class="prices">${r.ranking.map(x => `<label>${esc(x.crop)}<input type="number" min="1" step="50" value="${x.price}" data-c="${esc(x.crop)}"></label>`).join('')}</div>
      ${Object.keys(S.prices).length ? '<button class="opt" id="resetP" style="margin-top:10px">Back to MSP</button>' : ''}
      ${r.skipped.length ? `<p class="note" style="margin-top:14px">Not ranked: ${r.skipped.map(s => `${esc(s.crop)} (${esc(s.reason)})`).join(', ')}.</p>` : ''}`;

    mount($('#frontier'), (W, H, el) => {
      const L = 56, R = 16, T = 14, B = 34, pts = r.ranking.map(x => ({ c: x.crop, risk: x.revenueP50 - x.revenueP20, ret: x.revenueP50 }));
      const xt = niceTicks(0, Math.max(...pts.map(p => p.risk)) * 1.15, 3), yt = niceTicks(Math.min(...pts.map(p => p.ret)) * 0.85, Math.max(...pts.map(p => p.ret)) * 1.08, 3);
      const x = v => L + v / xt[xt.length - 1] * (W - L - R - 90), y = v => T + (yt[yt.length - 1] - v) / (yt[yt.length - 1] - yt[0]) * (H - T - B);
      let s = yt.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v >= 1000 ? Math.round(v / 1000) + 'k' : v}</text>`).join('');
      s += xt.map(v => `<text x="${x(v)}" y="${H - 16}" text-anchor="middle">${v >= 1000 ? Math.round(v / 1000) + 'k' : v}</text>`).join('');
      s += `<text x="${W - R}" y="${H - 2}" text-anchor="end">drop in a bad year, ₹/ha →</text>`;
      pts.forEach(p => { const isTop = p.c === top.crop; s += `<circle cx="${x(p.risk)}" cy="${y(p.ret)}" r="${isTop ? 8 : 5}" fill="${isTop ? '#d6f35a' : 'var(--ink)'}" stroke="${isTop ? 'var(--ink)' : 'none'}" stroke-width="1.5"/><text x="${x(p.risk) + 12}" y="${y(p.ret) + 4}" style="fill:var(--ink);font-size:12px">${esc(p.c)}</text>`; });
      return s;
    });
    viz('Return against risk', 'Each dot a crop · up = more ₹/ha in a normal year · right = bigger drop in a bad year', (W, H) => {
      const Lx = 46, Rx = 90, T = 10, B = 22, P = r.ranking.map(x => ({ c: x.crop, risk: x.revenueP50 - x.revenueP20, ret: x.revenueP50 }));
      const xt = niceTicks(0, Math.max(...P.map(p => p.risk)) * 1.15, 3), yt = niceTicks(Math.min(...P.map(p => p.ret)) * 0.85, Math.max(...P.map(p => p.ret)) * 1.08, 3);
      const X = v => Lx + v / xt[xt.length - 1] * (W - Lx - Rx), Y = v => T + (yt[yt.length - 1] - v) / (yt[yt.length - 1] - yt[0]) * (H - T - B);
      let s = yt.map(v => `<line x1="${Lx}" x2="${W - Rx}" y1="${Y(v)}" y2="${Y(v)}" stroke="${VZ.grid}"/><text x="${Lx - 6}" y="${Y(v) + 3}" text-anchor="end" style="font-size:10px;fill:${VZ.mute}">₹${Math.round(v / 1000)}k</text>`).join('');
      s += xt.map(v => `<text x="${X(v)}" y="${H - 4}" text-anchor="middle" style="font-size:10px;fill:${VZ.mute}">₹${Math.round(v / 1000)}k</text>`).join('');
      P.forEach(p => { const t = p.c === top.crop; s += `<circle cx="${X(p.risk)}" cy="${Y(p.ret)}" r="${t ? 8 : 5}" fill="${t ? VZ.lime : VZ.ink}" opacity="${t ? 1 : .7}"/><text x="${X(p.risk) + 11}" y="${Y(p.ret) + 4}" style="font-size:11px;fill:${t ? VZ.lime : VZ.ink}">${esc(p.c)}</text>`; });
      return s;
    });
    $('#wDial').onchange = e => { S.weight = +e.target.value; render(); };
    $('#wDial').oninput = e => { e.target.style.setProperty('--v', e.target.value * 100 + '%'); body.querySelector('.ctl output').textContent = '…'; };
    body.querySelectorAll('.prices input').forEach(i => i.onchange = () => { const v = +i.value; if (v > 0) { S.prices[i.dataset.c] = v; render(); } });
    if ($('#resetP')) $('#resetP').onclick = () => { S.prices = {}; render(); };
  };
  try { await render(); } catch (e) { body.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
};

// ---------------------------------------------------------------- satellite
PAGES.satellite = async () => {
  const chipDs = await CALL('chipDistricts');
  const here = chipDs.find(c => c.district === S.district);
  const chipD = S.chipD || (here ? here.district : chipDs[0].district);
  S.chipD = chipD;
  const stats = await CALL('chipStats', { district: chipD });
  const Q = ['Q1', 'Q2', 'Q3', 'Q4'].map(k => NDVI.find(r => r.quarter_2020 === k));
  const have = Q.filter(Boolean);
  const peak = have.length ? have.reduce((a, b) => b.ndvi_mean > a.ndvi_mean ? b : a) : null, low = have.length ? have.reduce((a, b) => b.ndvi_mean < a.ndvi_mean ? b : a) : null;
  const QN = { Q1: 'Jan–Mar', Q2: 'Apr–Jun', Q3: 'Jul–Sep', Q4: 'Oct–Dec' };
  const F = [['ndvi_mean', 'NDVI', -0.2, 0.9], ['ndvi_std', 'NDVI spread', 0, 0.35], ['ndwi_mean', 'NDWI, water', -0.8, 0.3], ['ndmi_mean', 'NDMI, moisture', -0.4, 0.5], ['nir_reflectance', 'NIR', 0, 0.5], ['swir1_reflectance', 'SWIR1', 0, 0.5]];
  view.innerHTML = sheet('Satellite & fields', `${esc(S.district)} from orbit`, `
    <p><span class="dk">Sentinel-2 readings: district greenness through 2020, and a cropland model trained on 6,862 field chips from 2021.</span><span class="mb">Sentinel-2 greenness through 2020 and cropland model on 6,862 chips.</span></p>
    <div class="satimg mb"><img src="img/ndvi-card.webp" alt="NDVI satellite map"></div>
    <section class="blk"><h2>A year of greenness</h2><p>${peak ? `Greenest in ${peak.quarter_2020}<span class="dk"> (${QN[peak.quarter_2020]}) at NDVI</span><span class="mb"> at</span> ${peak.ndvi_mean.toFixed(2)}, lowest in ${low.quarter_2020} at ${low.ndvi_mean.toFixed(2)}.` : 'No 2020 readings for this district.'}</p>
    ${have.length ? `<div class="chart" id="ndviChart" style="height:200px"></div></section>
    <div class="q4">${Q.map((r, i) => r ? `<div><small>${r.quarter_2020} · ${QN[r.quarter_2020]}</small><b>${r.ndvi_mean.toFixed(2)}</b><small><span class="dk">EVI ${r.evi_mean.toFixed(2)} · </span>${Math.round(r.vegetation_fraction * 100)}% green</small><div class="bar"><i style="width:${r.vegetation_fraction * 100}%"></i></div></div>` : `<div><small>Q${i + 1}</small><b>—</b></div>`).join('')}</div>` : ''}

    <h2>Field check</h2><p>How much of a 2.5 km patch is farmland.</p>
    <div class="row" id="chipDs">${chipDs.map(c => `<button class="opt ${c.district === chipD ? 'on' : ''}" data-d="${esc(c.district)}">${esc(c.district)}</button>`).join('')}</div>
    <div class="big2" style="margin:18px 0 6px"><div class="num" id="cl">—</div><div><p class="kicker" id="clRange" style="margin:0"></p><p class="kicker" id="clTruth" style="margin:0"></p></div></div>
    <div class="row" style="margin-bottom:6px"><button class="opt" id="loadChip">Load another real chip</button>
      <select id="chipSeason" class="opt" aria-label="Chip season"><option>Rabi</option><option>Zaid</option><option>Kharif</option></select></div>
    ${more('Adjust the satellite readings', `<div class="sliders">${F.map(([k, n, a, b]) => `<div class="ctl"><label for="f_${k}">${n}</label><output id="o_${k}"></output><input type="range" id="f_${k}" min="${a}" max="${b}" step="0.005"></div>`).join('')}</div>`)}
    ${stats.length ? more(`${esc(chipD)} by season`, `
    <div class="scroll"><table><tr><th>Season</th><th>Chips</th><th>NDVI</th><th>NDMI</th><th>Cropland</th></tr>${stats.map(s => `<tr><td>${esc(s.season)}</td><td>${s.n}</td><td>${s.ndvi.toFixed(2)}</td><td>${s.ndmi.toFixed(2)}</td><td>${Math.round(s.cropland * 100)}%</td></tr>`).join('')}</table></div>`) : ''}`);

  if (have.length) mount($('#ndviChart'), (W, H, el) => {
    const L = 34, R = 18, T = 14, B = 24, ys = [0, 0.25, 0.5, 0.75, 1];
    const x = i => L + i / 3 * (W - L - R), y = v => T + (1 - v) * (H - T - B);
    let s = ys.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
    const line = k => Q.map((r, i) => r ? `${i && Q[i - 1] ? 'L' : 'M'}${x(i)},${y(r[k])}` : '').join(' ');
    s += `<path d="${line('ndvi_p90')}" fill="none" stroke="var(--faint)" stroke-dasharray="3 4"/>`;
    s += `<path d="${line('ndvi_mean')}" fill="none" stroke="var(--ink)" stroke-width="1.8"/>`;
    Q.forEach((r, i) => { s += `<text x="${x(i)}" y="${H - 4}" text-anchor="middle">${'Q' + (i + 1)}</text>`; if (r) s += `<circle cx="${x(i)}" cy="${y(r.ndvi_mean)}" r="${r === peak ? 6 : 3.5}" fill="${r === peak ? '#d6f35a' : 'var(--ink)'}" stroke="var(--ink)" stroke-width="${r === peak ? 1.5 : 0}"/>`; });
    const p90 = Q.find(Boolean); if (p90) s += `<text x="${W - R}" y="${y(Q[3]?.ndvi_p90 ?? p90.ndvi_p90) - 8}" text-anchor="end">90th percentile</text>`;
    return s;
  });

  Promise.all(chipDs.map(c => CALL('chipStats', { district: c.district }).then(st => ({ d: c.district, st })))).then(L => {
    const items = L.map(({ d, st }) => { const n = st.reduce((a, b) => a + b.n, 0); return { label: d, v: n ? Math.round(st.reduce((a, b) => a + b.cropland * b.n, 0) / n * 100) : 0, hi: d === chipD }; }).sort((a, b) => b.v - a.v);
    items.forEach(i => i.t = i.v + '%');
    if ($('#chipDs')) viz('How much of the land is farmed', 'Cropland share in 2.5 km Sentinel-2 field chips, 2021 · ESA WorldCover labels', vBars(items, { max: 100, L: 92 }), '', Math.min(300, items.length * 21 + 6));
  }).catch(() => {});
  let truth = null, timer;
  const predict = async () => {
    const b = { season: $('#chipSeason').value }; F.forEach(([k]) => { b[k] = +$('#f_' + k).value; $('#o_' + k).textContent = (+b[k]).toFixed(3); });
    const r = await CALL('cropland', b, true);
    $('#cl').innerHTML = `${Math.round(r.cropland * 100)}<small>% cropland</small>`;
    $('#clRange').textContent = `Likely ${Math.round(r.p20 * 100)}–${Math.round(r.p80 * 100)}% across the 25 closest chips`;
    $('#clTruth').textContent = truth != null ? `WorldCover label for this chip: ${Math.round(truth * 100)}%` : 'Edited values, no label to compare';
  };
  const load = async () => { const c = await CALL('chipSample', { district: chipD }); F.forEach(([k]) => $('#f_' + k).value = c[k]); $('#chipSeason').value = c.season; truth = c.cropland_fraction; predict(); };
  F.forEach(([k]) => $('#f_' + k).oninput = () => { truth = null; clearTimeout(timer); timer = setTimeout(predict, 60); });
  $('#chipSeason').onchange = () => { truth = null; predict(); };
  $('#loadChip').onclick = load;
  view.querySelectorAll('#chipDs button').forEach(b => b.onclick = () => { S.chipD = b.dataset.d; route(); });
  load();
};

// ---------------------------------------------------------------- climate
PAGES.climate = async () => {
  const [w, d] = await Promise.all([CALL('weather', { state: S.state, district: S.district }), CALL('district', { state: S.state, district: S.district })]);
  if (!w.length) { view.innerHTML = sheet('Climate record', esc(S.district), '<p>No weather record for this district.</p>'); return; }
  const avg = k => w.reduce((s, r) => s + r[k], 0) / w.length;
  const kAvg = avg('kharif_rain_mm'), rAvg = avg('rabi_rain_mm');
  const wet = w.reduce((a, b) => b.kharif_rain_mm > a.kharif_rain_mm ? b : a), dry = w.reduce((a, b) => b.kharif_rain_mm < a.kharif_rain_mm ? b : a);
  const changes = w.filter((r, i) => i && r.dominant_crop !== w[i - 1].dominant_crop).length;
  const cc = {}; w.forEach(r => cc[r.dominant_crop] = (cc[r.dominant_crop] || 0) + 1);
  const topCrop = Object.entries(cc).sort((a, b) => b[1] - a[1])[0][0];
  view.innerHTML = sheet('Climate record', `${w[0].year}–${w[w.length - 1].year} in ${esc(S.district)}`, `
    <p>INDmet district weather by season<span class="dk">, and the crop that covered the most land each year</span>.</p>
    <div class="stats"><div><small>Monsoon rain, avg</small><b>${fmt(kAvg)} mm</b></div><div><small>Rabi rain, avg</small><b>${fmt(rAvg)} mm</b></div><div><small>Monsoon max<span class="dk"> temp</span></small><b>${avg('kharif_tmax_c').toFixed(1)} °C</b></div><div><small>Rabi min<span class="dk"> temp</span></small><b>${avg('rabi_tmin_c').toFixed(1)} °C</b></div></div>
    <section class="blk"><h2>Monsoon rain, Jun–Sep</h2><p><span class="dk">Wettest ${wet.year} at ${fmt(wet.kharif_rain_mm)} mm, driest ${dry.year} at ${fmt(dry.kharif_rain_mm)} mm (${signed(pct(dry.kharif_rain_mm, kAvg), 0)}% on average).</span><span class="mb">Wettest ${wet.year} (${fmt(wet.kharif_rain_mm)} mm), driest ${dry.year} (${fmt(dry.kharif_rain_mm)} mm).</span></p>
    <div class="chart" id="kChart"></div></section>
    <div class="rabi dko"><div><h3>Rabi rain, Oct–Mar</h3><p>${fmt(rAvg)} mm seasonal average · Dominant crop: ${esc(topCrop)} (${w[0].year}–${w[w.length - 1].year})</p></div><span class="badge">${w.length} yrs recorded</span></div>
    ${more('Rabi rain by year', '<div class="chart" id="rChart" style="height:180px"></div>')}
    ${more('Temperature by year', '<div class="chart" id="tChart" style="height:200px"></div>')}
    <h2>Main crop by year</h2><p>${changes ? `The main crop changed ${changes} time${changes > 1 ? 's' : ''} in ${w.length} years.` : `The same crop led every year.`}</p>
    <div class="votes">${w.map(r => `<span>${r.year} · ${esc(r.dominant_crop)}</span>`).join('')}</div>
    ${more(`What was sown in ${d.year}`, `<div class="scroll"><table><tr><th>Crop</th><th>Season</th><th>Area</th><th>Share</th></tr>${d.mix.slice(0, 10).map(m => `<tr><td>${esc(m.crop)}</td><td>${m.season}</td><td>${ha(m.area)}</td><td>${(m.area / d.areaLatest * 100).toFixed(1)}%</td></tr>`).join('')}</table></div>`)}`);
  const bars = (key, mean) => (W, H, el) => {
    const L = 44, R = 10, T = 12, B = 24, vals = w.map(r => r[key]);
    const ticks = niceTicks(0, Math.max(...vals) * 1.08, 3), hi = ticks[ticks.length - 1];
    const bw = (W - L - R) / w.length, y = v => T + (1 - v / hi) * (H - T - B);
    let s = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('');
    w.forEach((r, i) => { const v = r[key], up = v >= mean; s += `<rect x="${L + i * bw + bw * 0.22}" y="${y(v)}" width="${bw * 0.56}" height="${y(0) - y(v)}" rx="${Math.min(6, bw * 0.2)}" fill="${up ? 'var(--ink)' : 'var(--faint)'}" opacity="${up ? 0.9 : 0.55}"/><text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">'${String(r.year).slice(2)}</text>`; });
    s += `<line x1="${L}" x2="${W - R}" y1="${y(mean)}" y2="${y(mean)}" stroke="#9cbc3a" stroke-width="2"/><text x="${W - R}" y="${y(mean) - 6}" text-anchor="end">average</text>`;
    return s;
  };
  mount($('#kChart'), bars('kharif_rain_mm', kAvg));
  viz('Temperature by year', `${esc(S.district)} · INDmet seasonal means, °C`, vLines(w.map(r => "'" + String(r.year).slice(2)), [{ name: 'Monsoon max', c: VZ.warn, vals: w.map(r => r.kharif_tmax_c) }, { name: 'Rabi max', c: '#E8C547', vals: w.map(r => r.rabi_tmax_c) }, { name: 'Rabi min', c: VZ.lime, vals: w.map(r => r.rabi_tmin_c) }], { fmt: v => v + '°' }));
  mount($('#rChart'), bars('rabi_rain_mm', rAvg));
  mount($('#tChart'), (W, H) => {
    const L = 34, R = 70, T = 12, B = 24, keys = [['kharif_tmax_c', 'Monsoon max', 'var(--rust)'], ['rabi_tmax_c', 'Rabi max', 'var(--sun)'], ['kharif_tmin_c', 'Monsoon min', 'var(--ink)'], ['rabi_tmin_c', 'Rabi min', 'var(--faint)']];
    const vals = w.flatMap(r => keys.map(k => r[k[0]])), ticks = niceTicks(Math.min(...vals) - 1, Math.max(...vals) + 1, 3), lo = ticks[0], hi = ticks[ticks.length - 1];
    const x = i => L + i / (w.length - 1) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    let s = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
    w.forEach((r, i) => s += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">'${String(r.year).slice(2)}</text>`);
    const ends = keys.map(k => ({ k, yy: y(w[w.length - 1][k[0]]) })).sort((a, b) => a.yy - b.yy);
    for (let i = 1; i < ends.length; i++) if (ends[i].yy - ends[i - 1].yy < 13) ends[i].yy = ends[i - 1].yy + 13;
    keys.forEach(([k, n, c]) => { s += `<path d="${w.map((r, i) => (i ? 'L' : 'M') + x(i) + ',' + y(r[k])).join(' ')}" fill="none" stroke="${c}" stroke-width="1.8"/>`; });
    ends.forEach(({ k, yy }) => s += `<text x="${W - R + 6}" y="${yy + 4}" style="fill:var(--ink)">${k[1]}</text>`);
    return s;
  });
};

// ---------------------------------------------------------------- leaf
PAGES.leaf = async () => {
  let meta = null;
  try { meta = await (await fetch('models/leaf_meta.json')).json(); } catch (e) { /* model files missing */ }
  const M = meta && meta.metrics;
  const th0 = S.leafTh || (meta ? Math.round(meta.threshold * 100) : 70);
  const name = l => l.healthy ? `${l.crop}, healthy` : `${l.crop}: ${l.cond}`;
  view.innerHTML = sheet('Leaf check', 'Point a phone at one leaf', `
    <p>Names the disease from a photo of one leaf, and says when it is not sure, so a farmer goes to an expert instead of buying the wrong spray. The model runs in this browser. Your photo is not uploaded.</p>
    <label class="drop" id="drop" for="leafFile"><span><i class="ms up" aria-hidden="true">upload_file</i><b>Drop a leaf photo here or tap to choose</b><small>One leaf, daylight, plain background</small></span></label>
    <input type="file" id="leafFile" accept="image/*" hidden>
    ${meta ? `<p class="kicker" style="margin-top:12px">Or try a sample leaf</p><div class="row" id="leafSamples">${meta.samples.map((x, i) => `<button class="opt samp" data-i="${i}"><img src="${x.src}" alt="">${esc(x.title)}</button>`).join('')}</div>` : ''}
    <div id="leafOut">${meta ? `<div class="callout"><b>Works best on photos like the training set:</b> one leaf on a plain background. Field photos with soil, hands or many leaves are less reliable.</div>` : `<div class="callout warnc"><i class="ms" aria-hidden="true">warning</i><span><b>Leaf model files are missing.</b> Put leaf.onnx and leaf_meta.json in the models folder.</span></div>`}</div>
    ${soilNote(ROOT, 'This adds context to a leaf diagnosis. It never changes the leaf model\'s probabilities.')}
    ${meta ? `<div class="dial"><div class="ctl"><label for="leafTh">Say "not sure" below</label><output id="leafThO">${th0}%</output><input type="range" id="leafTh" min="40" max="95" step="5" value="${th0}" style="--v:${(th0 - 40) / 55 * 100}%"></div></div>
    ${more('How good is it?', `<p class="note">EfficientNet-B0, fine-tuned on ${fmt(M.trainN)} PlantVillage photos, checked on ${fmt(M.testN)} photos it never saw.</p>
      <div class="stats"><div><small>Right first guess</small><b>${(M.top1 * 100).toFixed(1)}%</b></div><div><small>Answers at ${Math.round(meta.threshold * 100)}%</small><b>${(M.coverage * 100).toFixed(1)}%</b></div><div><small>Right when it answers</small><b>${(M.accAnswered * 100).toFixed(1)}%</b></div><div><small>Calibration error</small><b>${(M.eceAfter * 100).toFixed(1)}%</b></div></div>
      <p class="note">Probabilities are temperature-scaled (T = ${meta.temperature.toFixed(2)}) on a held-out set, so 80% means right about 80% of the time on photos like these. PlantVillage photos are lab shots of single leaves, and photos of the same leaf can sit in both training and test sets, so expect lower accuracy on field photos. It has no wheat or rice classes.</p>`)}
    ${more(`Crops and diseases it knows (${meta.labels.length})`, `<div class="votes">${meta.labels.map(l => `<span>${esc(name(l))}</span>`).join('')}</div>`)}` : ''}`);
  if (!meta) return;
  { const by = {}; meta.labels.forEach(l => { by[l.crop] = by[l.crop] || { d: 0, h: 0 }; l.healthy ? by[l.crop].h++ : by[l.crop].d++; });
    const items = Object.entries(by).map(([c, x]) => ({ label: c.replace(' (maize)', ''), v: x.d, t: x.d ? x.d + (x.d > 1 ? ' diseases' : ' disease') : 'healthy only', hi: /Tomato|Potato|Corn/.test(c) })).sort((a, b) => b.v - a.v);
    viz('What the leaf model knows', `${meta.labels.length} classes across ${items.length} crops · PlantVillage`, vBars(items, { L: 84, max: 10 }), '', Math.min(330, items.length * 19 + 6)); }
  let last = null;
  const render = () => {
    if (!last) return;
    const th = +$('#leafTh').value / 100, top = last[0], sure = top.p >= th && !last.unknown;
    $('#leafOut').innerHTML = `<div class="verdict leafv"><p class="head">${sure ? (top.label.healthy ? `Looks like a healthy ${esc(top.label.crop.toLowerCase())} leaf` : `Looks like ${esc(top.label.cond.toLowerCase())} on ${esc(top.label.crop.toLowerCase())}`) : 'Not sure'}</p>
      <p style="margin:0 0 10px">${sure ? (top.label.healthy ? 'No disease pattern the model knows.' : 'Confirm with your KVK or an agronomist before any spray.') : last.unknown ? 'This does not look like the close-up single-leaf photos the model learned from. Retake it: one leaf filling the frame, daylight, plain background. If the leaf looks sick, show it to your KVK.' : `The best guess is only ${Math.round(top.p * 100)}% likely. Show the leaf to your KVK or an agronomist, or retake the photo: one leaf, daylight, plain background.`}</p>
      ${last.unknown ? '' : last.slice(0, 3).map((r, i) => `<div class="cmp"><span>${esc(name(r.label))}</span><i class="${i === 0 && sure ? 'me' : ''}" style="width:${Math.max(1, r.p * 100)}%"></i><span>${Math.round(r.p * 100)}%</span></div>`).join('')}</div>`;
  };
  const run = async src => {
    $('#drop').innerHTML = `<img alt="Your leaf photo" src="${src}">`;
    $('#leafOut').innerHTML = '<p class="note">Loading the model (16 MB, first time only)…</p>';
    try {
      const img = new Image(); img.src = src; await img.decode();
      const r = await LeafModel.classify(img);
      last = r.map(x => ({ label: x.label, p: x.p })); last.unknown = r.unknown; render();
    } catch (e) { $('#leafOut').innerHTML = `<div class="callout warnc"><i class="ms" aria-hidden="true">warning</i><span>${esc(e.message || String(e))}</span></div>`; }
  };
  $('#leafTh').oninput = e => { S.leafTh = +e.target.value; $('#leafThO').textContent = e.target.value + '%'; e.target.style.setProperty('--v', (e.target.value - 40) / 55 * 100 + '%'); render(); };
  $('#leafFile').onchange = e => { const f = e.target.files[0]; if (f && f.type.startsWith('image/')) run(URL.createObjectURL(f)); };
  view.querySelectorAll('#leafSamples button').forEach(b => b.onclick = () => run(meta.samples[+b.dataset.i].src));
  const dz = $('#drop');
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f && f.type.startsWith('image/')) run(URL.createObjectURL(f)); };
};

// ---------------------------------------------------------------- models
PAGES.models = async () => {
  const M = META.metrics;
  let LM = null; try { LM = await (await fetch('models/leaf_meta.json')).json(); } catch (e) { /* no leaf model */ }
  const cmp = (label, me, base, lowerBetter, unit) => {
    const mx = Math.max(me, base) * 1.1;
    return `<div class="cmp"><span>${label}</span><i class="me" style="width:${me / mx * 100}%"></i><span>${me}${unit}</span></div><div class="cmp"><span class="note">Simple baseline</span><i style="width:${base / mx * 100}%"></i><span class="note">${base}${unit}</span></div>
      <p class="note" style="margin:4px 0 0">${(lowerBetter ? me < base : me > base) ? 'Beats the baseline.' : 'Slightly behind the baseline. Worth fixing before judging.'}</p>`;
  };
  view.innerHTML = sheet('Models & data', 'What is under the hood', `
    <p>Three k-nearest-neighbour models from the team notebook, an EfficientNet-B0 leaf model, and one rule-based soil diagnostic. Each was tested on data it never saw and compared with the simplest sensible guess.</p>
    <h2>Yield forecast</h2><p>Test: ${M.yield.test}. Trained on ${fmt(M.yield.train)} rows, k = 25.</p>
    ${cmp('Average miss', M.yield.mae, M.yield.baselineMae, true, ' kg/ha')}
    <div class="callout">The P20–P80 range should catch 60% of real yields. It caught ${M.yield.coverage}%, so the range is a bit too narrow.</div>
    <h2>Main crop</h2><p>Test: ${M.crop.test}. Trained on ${M.crop.train} district-years, k = 5.</p>
    ${cmp('Accuracy', M.crop.acc, M.crop.baselineAcc, false, '%')}
    <h2>Cropland share</h2><p>Test: ${M.cropland.test}. Trained on ${fmt(M.cropland.train)} chips, k = 25.</p>
    ${cmp('Average miss', M.cropland.mae, M.cropland.baselineMae, true, ' pts')}
    ${LM ? `<h2>Leaf disease</h2><p>EfficientNet-B0 fine-tuned on ${fmt(LM.metrics.trainN)} PlantVillage photos (38 classes), tested on ${fmt(LM.metrics.testN)} unseen photos. Runs in the browser.</p>
    ${cmp('Accuracy', +(LM.metrics.top1 * 100).toFixed(1), +(LM.metrics.baseline * 100).toFixed(1), false, '%')}
    <div class="callout">After temperature scaling, calibration error is ${(LM.metrics.eceAfter * 100).toFixed(1)}% (was ${(LM.metrics.eceBefore * 100).toFixed(1)}%). At the ${Math.round(LM.threshold * 100)}% threshold it answers ${(LM.metrics.coverage * 100).toFixed(1)}% of photos and is right on ${(LM.metrics.accAnswered * 100).toFixed(1)}% of those. Lab photos only, so field accuracy will be lower.</div>` : ''}
    <h2>Soil enzymes (Module 4)</h2><p>Rule-based, not trained, so there is no test score yet.</p>
    <div class="callout">Rhizosphere ÷ control ratios are checked against a rule table with placeholder thresholds, plus ln(BG) : ln(NAG+LAP) : ln(AP) stoichiometry against the 1 : 1 : 1 global reference. It abstains without a control, with the wrong phosphatase for the pH, with a sample older than 48 h or badly stored, or when signals contradict. Validation plan: a KVK pilot with paired samples, scoring precision per flag against the later agronomist diagnosis.</div>
    <h2>Data</h2>
    <div class="scroll"><table><tr><th>Table</th><th>Rows</th><th>Years</th></tr>
      <tr><td>District crop yield + INDmet weather</td><td>9,329</td><td>2010–2017</td></tr>
      <tr><td>Sentinel-2 field chips (CropSight)</td><td>6,862</td><td>2021</td></tr>
      <tr><td>District weather + main crop</td><td>817</td><td>2010–2017</td></tr>
      <tr><td>Sentinel-2 district NDVI</td><td>412</td><td>2020</td></tr></table></div>
    <p class="note" style="margin-top:8px">Rice yields are milled rice and cotton is lint, so paddy and kapas MSP are converted. Sugarcane, castor and linseed are not priced.</p>
    <h2>API</h2><p>Run <code>node server.js</code>. Without the server, this page runs the same engine in the browser.</p>
    <div class="scroll"><table>
      ${[['GET', '/api/yield', 'state, district, crop, year, rain?, temp?'], ['GET', '/api/backtest', 'state, district, crop'], ['GET', '/api/sensitivity', 'state, district, crop'], ['POST', '/api/recommend', 'state, district, season, weight, prices'], ['POST', '/api/cropland', 'season + 6 spectral values'], ['GET', '/api/ndvi', 'state, district'], ['GET', '/api/weather', 'state, district'], ['GET', '/api/district', 'state, district'], ['POST', '/api/soil', 'paired enzyme assays, pH, dates, storage, control'], ['GET', '/api/soilRules', 'rule table, advice, examples'], ['POST', '/api/sensorIngest', 'deviceId, n, p, k, ph, ec, moisture, temp, takenAt? (x-sensor-token)'], ['GET', '/api/sensorReadings', 'deviceId? state, district'], ['POST', '/api/chat', 'lang (en, hi, ta), messages, context. Key stays on the server'], ['GET', '/models/leaf-0.onnx, leaf-1.onnx', 'leaf model in two parts, runs in the browser (photo stays on the device)']].map(r => `<tr><td>${r[0]}</td><td style="text-align:left"><code>${r[1]}</code></td><td style="text-align:left;white-space:normal">${r[2]}</td></tr>`).join('')}
    </table></div>
    <h2>Team</h2><p>VcoderZz: Aryan Verma, Aaryan Arora, Lohitha Deepti.</p>`);
  const G = [['Yield, avg miss kg/ha', M.yield.mae, M.yield.baselineMae, true], ['Main crop, accuracy %', M.crop.acc, M.crop.baselineAcc, false], ['Cropland, avg miss pts', M.cropland.mae, M.cropland.baselineMae, true]];
  if (LM) G.push(['Leaf, accuracy %', +(LM.metrics.top1 * 100).toFixed(1), +(LM.metrics.baseline * 100).toFixed(1), false]);
  viz('Each model against a simple guess', 'Test results on data the model never saw · lime = model, grey = baseline', (W, H) => {
    const gh = (H - 6) / G.length; let s = '';
    G.forEach(([n, me, base, lower], i) => { const y0 = i * gh, mx = Math.max(me, base) * 1.08, bw = v => Math.max(2, v / mx * (W - 70)), win = lower ? me < base : me > base;
      s += `<text x="0" y="${y0 + 12}" style="font-size:11px;fill:${VZ.ink}">${n} <tspan style="fill:${win ? VZ.lime : VZ.warn}">${win ? '· beats baseline' : '· behind baseline'}</tspan></text>`;
      s += `<rect x="0" y="${y0 + 18}" width="${bw(me)}" height="8" rx="4" fill="${VZ.lime}" opacity=".9"/><text x="${bw(me) + 6}" y="${y0 + 26}" style="font-size:10px;fill:${VZ.ink}">${me}</text>`;
      s += `<rect x="0" y="${y0 + 30}" width="${bw(base)}" height="8" rx="4" fill="${VZ.ink}" opacity=".35"/><text x="${bw(base) + 6}" y="${y0 + 38}" style="font-size:10px;fill:${VZ.mute}">${base}</text>`; });
    return s;
  });
};

// ---------------------------------------------------------------- home (landing)
PAGES.home = async () => {
  const nd = Object.values(META.states).reduce((s, d) => s + Object.keys(d).length, 0);
  const card = (href, media, label, title) => `<a class="acard" href="${href}">${media}<span class="mk" aria-hidden="true">→</span><span class="eb">${label}</span><strong>${title}</strong></a>`;
  view.innerHTML = `<div class="land">
  <section class="vhero">
    <video class="vbg" autoplay muted loop playsinline preload="auto" poster="img/hero-poster.webp" aria-hidden="true"><source src="img/hero.mp4" type="video/mp4"><source src="img/hero.webm" type="video/webm"></video>
    <header class="vnav"><a class="brand" href="#home" aria-label="Fasalyn home">${LOGO(30)}Fasalyn</a>
      <nav class="vlinks"><a href="#tools">Tools</a><a href="#overview">Field map</a><a href="#sensor">Soil sensor</a><a href="#models">Methodology</a></nav>
      <a class="vcta" href="#overview">Open workspace</a></header>
    <div class="vin">
      <a class="vnews" href="#sensor"><span>New: soil sensor warnings every 3 days</span><b>See it <i>→</i></b></a>
      <h1>Know your field<br>before you sow.</h1>
      <p>Yield forecasts, soil warnings and crop advice for ${nd} districts. <br>Ask in हिन्दी, English or தமிழ்.</p>
      <div class="vbtns"><a class="vgo" href="#overview">Open the field map <i>→</i></a><button class="vlink" id="vAsk" type="button">Ask Fasalyn</button></div>
    </div>
    <div class="vfoot">Uttar Pradesh · Punjab · Maharashtra · Assam · Kerala</div>
  </section>
  <main class="lmain" id="tools">
    <div class="shead"><div><div class="eyebrow dark">Workspace</div><h2>Explore the atlas.</h2></div><span class="eyebrow dark plain">Pick a tool</span></div>
    <div class="acards">
      ${card('#overview', '<canvas data-t="true" aria-hidden="true"></canvas>', 'District view', 'Field map')}
      ${card('#yield', '<img src="img/hero.webp" alt="" style="object-position:70% 85%">', 'Next season', 'Yield forecast')}
      ${card('#advisor', '<canvas data-t="ndvi" aria-hidden="true"></canvas>', 'What to sow', 'Crop advisor')}
      ${card('#sensor', '<img src="img/field.webp" alt="">', 'Every 3 days', 'Soil sensor')}
      ${card('#satellite', '<img src="img/terrain.webp" alt="">', 'From orbit', 'Satellite')}
      ${card('#soil', '<canvas data-t="ndvi" data-s="soil" aria-hidden="true"></canvas>', 'Root health', 'Soil enzymes')}
    </div>
    <section class="panel" style="margin-top:28px"><form id="lf"><div class="eyebrow dark">Next season</div><h3>Yield forecast</h3>
      <div class="fields"><label>State<select id="lfS">${Object.keys(META.states).map(s => `<option ${s === S.state ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
      <label>District<select id="lfD"></select></label>
      <label class="full">Season<select id="lfSe">${['Rabi', 'Kharif'].map(s => `<option ${s === S.season ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>
      <button class="limebtn dark">Open the field map</button></form>
      <div class="res" id="lres" aria-live="polite"><div class="eyebrow dark">Calculating…</div></div></section>
  </main>
  <footer class="lfoot"><a class="brand" href="#home">${LOGO(26)}Fasalyn</a><span>VcoderZz · Aryan Verma, Aaryan Arora, Lohitha Deepti</span><a href="#models">Methodology</a></footer></div>`;
  const vid = view.querySelector('.vbg');
  if (vid && matchMedia('(prefers-reduced-motion: reduce)').matches) { vid.removeAttribute('autoplay'); vid.pause(); }
  else if (vid) vid.play().catch(() => {});
  $('#vAsk').onclick = () => { const f = $('#askFab'); if (f && !CHAT.open) f.click(); };
  view.querySelectorAll('.acard canvas').forEach(c => Terrain.draw(c, { seed: (c.dataset.s || '') + S.district, ndvi: 0.6, mode: c.dataset.t, focus: null }));
  const fillD = () => { $('#lfD').innerHTML = Object.keys(META.states[$('#lfS').value]).map(d => `<option ${d === S.district ? 'selected' : ''}>${esc(d)}</option>`).join(''); };
  const preview = async () => {
    S.state = $('#lfS').value; S.district = $('#lfD').value; S.season = $('#lfSe').value; S.crop = null;
    document.querySelectorAll('#seasonSeg button').forEach(b => b.classList.toggle('on', b.dataset.s === S.season));
    $('#lres').innerHTML = '<div class="eyebrow dark">Calculating…</div>';
    const { ok } = await forecastable();
    const m = ok[0];
    $('#lres').innerHTML = m ? `<div class="eyebrow dark">${esc(m.crop)} · median</div><div class="val">${fmt(m.f.p50)}<small>kg/ha</small></div><p style="color:#455742;margin:0">Likely ${fmt(m.f.p20)}–${fmt(m.f.p80)} kg/ha</p>`
      : `<div class="eyebrow dark">${esc(S.district)} · ${S.season}</div><div class="val" style="font-size:44px">No forecast</div><p style="color:#455742;margin:0">Not enough history. Try the other season.</p>`;
  };
  fillD();
  $('#lfS').onchange = () => { S.district = Object.keys(META.states[$('#lfS').value])[0]; fillD(); preview(); };
  $('#lfD').onchange = $('#lfSe').onchange = preview;
  $('#lf').onsubmit = e => { e.preventDefault(); location.hash = 'overview'; };
  preview();
};

// ---------------------------------------------------------------- soil enzymes (Module 4)
PAGES.soil = async () => {
  const cfg = await CALL('soilRules');
  const EN = SoilEngine.ENZYMES;
  const crops = Object.keys(META.seasonOf).sort();
  const today = new Date(), pad = n => String(n).padStart(2, '0');
  const local = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const blank = { crop: S.crop || 'Wheat', stage: 'Vegetative', sampledAt: local(new Date(today - 864e5)), assayedAt: local(today), storage: 'cold4', rootZone: true, pH: '', method: 'pNP', control: 'healthy', olsenP: 'unknown', enz: {} };
  const opt = (v, list) => list.map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('');
  const groups = [...new Set(EN.map(e => e.group))];
  const cond = r => r.when.map(([k, op, t]) => k === 'flag' ? `${(cfg.rules.find(x => x.flag === op) || {}).label || op} flagged` : k === 'olsenP' ? `soil test P ${t}` : `${cfg.signals[k]} ${op} ${t}×`).join(' and ');

  view.innerHTML = sheet('Soil enzyme stress diagnostic · Module 4', 'What the <i>rhizosphere</i> says', `
    <p>Compares enzyme activity near the roots with a healthy control to flag nutrient shortage, root disease or toxicity. Rule-based: it says when it is not sure.</p>
    <h2>Try an example</h2><p class="illus">Made-up values, not real farm data.</p>
    <div class="row" id="exs">${cfg.examples.map(e => `<button class="opt" data-x="${e.id}" title="${esc(e.blurb)}">${esc(e.title)}</button>`).join('')}<button class="opt" data-x="blank">Blank form</button></div>
    <div id="soilOut"></div>
    <h2>Sample</h2>
    <form id="sf" class="soilgrid" onsubmit="return false">
      <div><label for="s_crop">Crop</label><select class="fld" id="s_crop">${opt(blank.crop, crops.map(c => [c, c]))}</select></div>
      <div><label for="s_stage">Growth stage</label><select class="fld" id="s_stage">${opt(blank.stage, ['Seedling', 'Vegetative', 'Tillering', 'Flowering', 'Grain fill', 'Maturity'].map(c => [c, c]))}</select></div>
      <div><label for="s_ph">Soil pH</label><input class="fld" id="s_ph" type="number" step="0.1" min="3" max="11" placeholder="e.g. 7.8"></div>
      <div><label for="s_samp">Sampled</label><input class="fld" id="s_samp" type="datetime-local"></div>
      <div><label for="s_assay">Assayed</label><input class="fld" id="s_assay" type="datetime-local"></div>
      <div><label for="s_storage">Storage</label><select class="fld" id="s_storage">${opt('cold4', [['cold4', 'Kept at 4 °C'], ['room', 'Room temperature'], ['frozen', 'Frozen'], ['dried', 'Oven-dried']])}</select></div>
      <div><label for="s_control">Control sample</label><select class="fld" id="s_control">${opt('healthy', [['healthy', 'Healthy plot'], ['bulk', 'Unplanted bulk soil'], ['none', 'No control']])}</select></div>
      <div><label for="s_method">Assay</label><select class="fld" id="s_method">${opt('pNP', [['pNP', 'Colorimetric (pNP)'], ['MUB', 'Fluorometric (MUB)']])}</select></div>
      <div><label for="s_olsen">Olsen P soil test</label><select class="fld" id="s_olsen">${opt('unknown', [['unknown', 'Not tested'], ['low', 'Low'], ['adequate', 'Adequate']])}</select></div>
      <label class="chk"><input type="checkbox" id="s_root" checked> Soil taken within 1–3 mm of feeder roots</label>
    </form>
    <h2>Enzyme assays</h2><p>Same unit for both. Leave blank what was not measured.</p>
    <div class="scroll"><table class="etab"><tr><th>Enzyme</th><th>Rhizosphere</th><th>Control</th><th>Ratio</th></tr>
      ${groups.map(g => `<tr class="grp"><td colspan="4">${g}</td></tr>` + EN.filter(e => e.group === g).map(e => `<tr><td>${e.name}</td><td><input type="number" min="0" step="any" id="e_${e.key}_r" aria-label="${e.name}, rhizosphere"></td><td><input type="number" min="0" step="any" id="e_${e.key}_c" aria-label="${e.name}, control"></td><td class="rt" id="rt_${e.key}">—</td></tr>`).join('')).join('')}
    </table></div>
    <p class="note">Phosphatase isoform: acid below pH ${cfg.limits.acidBelow}, alkaline above ${cfg.limits.alkalineAbove}, both in between.</p>
    ${more('The rule table', `<p class="note">Every threshold is a literature-derived placeholder, to be tuned in a KVK pilot. Ratios are rhizosphere ÷ control.</p>
    <div class="scroll"><table><tr><th>Flag</th><th style="text-align:left">Fires when</th><th>Confidence</th></tr>
      ${cfg.rules.map(r => `<tr><td>${esc(r.label)}</td><td style="text-align:left;white-space:normal">${esc(cond(r))}</td><td>${r.conf}</td></tr>`).join('')}
      <tr><td>Stoichiometry</td><td style="text-align:left;white-space:normal">ln(BG) : ln(NAG+LAP) : ln(AP) against ${esc(cfg.stoich.reference)}. A share of ${cfg.stoich.lean} or more "suggests" limitation; it never confirms.</td><td>context</td></tr>
    </table></div>`)}
    ${more('Sampling rules', `<ol class="steps"><li>Take soil within 1–3 mm of feeder roots, and a control from a healthy plot or unplanted bulk soil with the same soil type and moisture.</li><li>Keep both at 4 °C. Never freeze or oven-dry.</li><li>Assay within 24–48 hours, both samples in the same run and unit.</li><li>Sample at the same growth stage when comparing over time.</li><li>Measure the phosphatase that matches the soil pH.</li></ol>`)}
    ${more('Links to the other modules', `<p class="note">A nutrient flag appears as a note beside the crop advisor's ranking. It does not enter the score, because the yield model was never trained with enzyme data. A root-pathogen flag appears beside the leaf check as context. It never changes the leaf model's probabilities.</p>`)}
    ${more('Checking it, and its limits', `<p class="note">It cannot be backtested on the yield data, because there are no enzyme readings there. The plan is a small KVK pilot with paired samples: score each flag against the later agronomist diagnosis or soil test, and report precision per flag.</p>
    <ul class="steps" style="list-style:none">${['Lab cost and turnaround: most assays need a lab, and results take a day or more.', 'Enzyme activity moves with temperature and moisture at sampling.', 'Growth stage changes root exudates, so compare like with like.', 'Few field rapid kits exist: mostly phosphatase. Dehydrogenase usually needs a lab.', 'It is a decision-support signal, not a diagnosis.'].map(t => `<li style="grid-template-columns:1fr">${t}</li>`).join('')}</ul>`)}`, true);

  const fill = inp => {
    $('#s_crop').value = crops.includes(inp.crop) ? inp.crop : crops[0]; $('#s_stage').value = inp.stage; $('#s_ph').value = inp.pH;
    $('#s_samp').value = inp.sampledAt; $('#s_assay').value = inp.assayedAt; $('#s_storage').value = inp.storage; $('#s_control').value = inp.control;
    $('#s_method').value = inp.method; $('#s_olsen').value = inp.olsenP; $('#s_root').checked = inp.rootZone !== false;
    EN.forEach(e => { $(`#e_${e.key}_r`).value = inp.enz[e.key]?.r ?? ''; $(`#e_${e.key}_c`).value = inp.enz[e.key]?.c ?? ''; });
  };
  const read = () => ({ crop: $('#s_crop').value, stage: $('#s_stage').value, pH: $('#s_ph').value, sampledAt: $('#s_samp').value, assayedAt: $('#s_assay').value,
    storage: $('#s_storage').value, control: $('#s_control').value, method: $('#s_method').value, olsenP: $('#s_olsen').value, rootZone: $('#s_root').checked,
    enz: Object.fromEntries(EN.map(e => [e.key, { r: $(`#e_${e.key}_r`).value, c: $(`#e_${e.key}_c`).value }])) });
  const share = (lab, v, s) => { const at = x => Math.max(0, Math.min(100, (x - 0.2) / 0.3 * 100)); return `<div class="share"><span>${lab}</span><span class="tr"><i style="width:${at(v)}%"></i><u style="left:${at(1 / 3)}%"></u><s style="left:${at(s)}%"></s></span><span>${(v * 100).toFixed(1)}%</span></div>`; };
  let exampleId = null, t;
  const run = async () => {
    const inp = read();
    EN.forEach(e => { const r = parseFloat(inp.enz[e.key].r), c = parseFloat(inp.enz[e.key].c), el = $('#rt_' + e.key);
      if (r >= 0 && c > 0) { const q = r / c; el.textContent = q.toFixed(2) + '×'; el.className = 'rt ' + (q >= 1.5 ? 'up' : q <= 0.67 ? 'dn' : ''); } else { el.textContent = '—'; el.className = 'rt'; } });
    let o;
    try { o = await CALL('soil', inp, true); } catch (e) { $('#soilOut').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
    { const items = EN.map(e => { const r = parseFloat(inp.enz[e.key].r), c = parseFloat(inp.enz[e.key].c); return r >= 0 && c > 0 ? { label: e.name.replace(/\s*\(.*$/, '').replace('phosphatase', 'phosph.').replace('aminopeptidase', 'amino.').slice(0, 18), v: +(r / c).toFixed(2), c: r / c >= 1.5 ? VZ.lime : r / c <= 0.67 ? VZ.warn : VZ.ink, hi: r / c >= 1.5 || r / c <= 0.67 } : null; }).filter(Boolean);
      items.forEach(i => i.t = i.v + '×');
      if (items.length) viz('Root zone ÷ healthy control', 'Enzyme activity ratio · above 1.5× or below 0.67× counts as a signal', vBars(items, { L: 112, max: Math.max(2.2, ...items.map(i => i.v)) * 1.05, marks: [{ v: 0.67, t: '0.67×', c: VZ.warn }, { v: 1, t: '1×' }, { v: 1.5, t: '1.5×', c: VZ.lime }] }), '', Math.min(330, items.length * 20 + 20));
      else view.querySelectorAll('.vizcard').forEach(x => x.remove()); }
    const ex = cfg.examples.find(e => e.id === exampleId);
    const head = o.status === 'abstain' ? 'Not sure. Retest or contact your KVK.' : o.status === 'flags' ? (o.flags.length === 1 ? 'One stress pattern suggested' : `${o.flags.length} stress patterns suggested`) : 'No stress pattern flagged';
    $('#soilOut').innerHTML = `<div class="verdict ${o.status === 'abstain' ? 'abstain' : ''}">
      ${ex ? `<p class="illus" style="margin:0 0 6px">Illustrative example: ${esc(ex.title)}. Not real farm data.</p>` : ''}
      <p class="head">${head}</p>
      ${o.status === 'abstain' ? `<ul style="margin:6px 0 8px;padding-left:18px">${o.abstain.map(a => `<li>${esc(a)}</li>`).join('')}</ul><p style="margin:0">${esc(o.advice)}</p>` : ''}
      ${o.status === 'clear' ? '<p style="margin:0">No rule fired. That is not proof the soil is healthy, only that this sample shows none of the patterns in the table.</p>' : ''}
      ${o.flags.map(f => `<div class="flag"><div class="t">${esc(f.label)} <span class="conf ${f.conf}">${f.conf} confidence</span></div><div class="ev">${f.evidence.map(esc).join(' · ')}</div><div class="adv">${esc(f.advice)}</div></div>`).join('')}
      ${o.stoich ? `<div style="margin-top:14px"><b style="font-size:14px">Enzyme stoichiometry</b> <span class="note">ln(BG) ${o.stoich.lnC} : ln(NAG+LAP) ${o.stoich.lnN} : ln(AP) ${o.stoich.lnP}</span>
        ${share('Carbon (BG)', o.stoich.c, cfg.stoich.lean)}${share('Nitrogen', o.stoich.n, cfg.stoich.lean)}${share('Phosphorus', o.stoich.p, cfg.stoich.lean)}
        <p class="note" style="margin:4px 0 0">${esc(o.stoich.text)} Green line: 1 : 1 : 1 reference. Dashed: the ${cfg.stoich.lean} placeholder.</p></div>` : ''}
      ${o.notes.length ? `<p class="note" style="margin:12px 0 0">${o.notes.map(esc).join(' ')}</p>` : ''}
    </div>`;
    saveSoil({ status: o.status, flags: o.flags.map(f => ({ flag: f.flag, label: f.label })), crop: inp.crop, date: (inp.sampledAt || '').slice(0, 10), example: !!ex });
  };
  const queue = () => { clearTimeout(t); t = setTimeout(run, 200); };
  view.querySelectorAll('#sf input, #sf select, .etab input').forEach(el => el.addEventListener('input', () => { exampleId = null; markEx(); queue(); }));
  const markEx = () => view.querySelectorAll('#exs button').forEach(b => b.classList.toggle('on', b.dataset.x === exampleId));
  $('#exs').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.x === 'blank') { exampleId = null; fill(blank); } else { exampleId = b.dataset.x; fill(cfg.examples.find(x => x.id === exampleId).input); } markEx(); run(); };
  exampleId = 'a'; fill(cfg.examples[0].input); markEx(); run();
};

// ---------------------------------------------------------------- soil sensor (field probe, every 3 days)
try { S.device = localStorage.getItem('terra.device') || ''; } catch (e) { S.device = ''; }
const dshort = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const dlong = t => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const vfmt = (v, x) => x == null ? '—' : (+x).toFixed(v.key === 'ec' ? 2 : ['ph', 'p', 'moisture', 'temp'].includes(v.key) ? 1 : 0);
function sensorChart(v, rows) {
  return (W, H, el) => {
    const pts = rows.filter(r => r[v.key] != null).map(r => [Date.parse(r.takenAt), +r[v.key]]);
    if (pts.length < 2) return '';
    const lines = [v.low, v.high, v.watch].filter(x => x != null);
    const ys = pts.map(p => p[1]).concat(lines);
    let lo = Math.min(...ys), hi = Math.max(...ys); const pad = (hi - lo) * 0.12 || 1; lo -= pad; hi += pad;
    const L = 4, R = 4, T = 6, B = 16, t0 = pts[0][0], t1 = pts[pts.length - 1][0];
    const X = t => L + (t - t0) / (t1 - t0 || 1) * (W - L - R), Y = y => T + (1 - (y - lo) / (hi - lo)) * (H - T - B);
    const okLo = v.low != null ? Y(v.low) : H - B, okHi = v.high != null ? Y(v.high) : T;
    let s = `<rect x="${L}" y="${okHi}" width="${W - L - R}" height="${Math.max(0, okLo - okHi)}" fill="var(--leaf)" opacity=".09"/>`;
    for (const [val, dash] of [[v.low, ''], [v.high, ''], [v.watch, '3 3']]) if (val != null) s += `<line x1="${L}" x2="${W - R}" y1="${Y(val)}" y2="${Y(val)}" stroke="var(--rust)" stroke-width="1" stroke-dasharray="${dash}" opacity=".6"/>`;
    s += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('')}" fill="none" stroke="var(--ink)" stroke-width="1.6"/>`;
    s += pts.map((p, i) => { const b = SensorEngine.band(v, p[1]); return `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${i === pts.length - 1 ? 4 : 2.4}" fill="${b === 'ok' ? 'var(--ink)' : 'var(--rust)'}"/>`; }).join('');
    s += `<text x="${L}" y="${H - 3}">${dshort(t0)}</text><text x="${W - R}" y="${H - 3}" text-anchor="end">${dshort(t1)}</text>`;
    el.onmousemove = e => { const bx = el.getBoundingClientRect(), mx = e.clientX - bx.left; const p = pts.reduce((a, q) => Math.abs(X(q[0]) - mx) < Math.abs(X(a[0]) - mx) ? q : a); tip(el, X(p[0]), Y(p[1]), `${dshort(p[0])} · ${vfmt(v, p[1])} ${v.unit}`); };
    el.onmouseleave = () => el.querySelector('.tip')?.remove();
    return s;
  };
}
const BRIEF = { EC_WATCH: 'Keep an eye on irrigation water.', DRY: 'Soil is dry. Irrigate if needed.', WET: 'Soil is waterlogged. Open drains.', EC_HIGH: 'Salinity can hurt sensitive crops. Check irrigation water.' };
PAGES.sensor = async () => {
  const d = await CALL('sensorReadings', { deviceId: S.device, state: S.state, district: S.district });
  const rows = d.readings, last = rows[rows.length - 1], VARS = d.vars;
  const now = Date.now(), age = last ? (now - Date.parse(last.takenAt)) / 864e5 : null;
  const next = last ? Date.parse(last.takenAt) + d.cadenceDays * 864e5 : null;
  const warn = d.warnings.filter(w => w.severity === 'warning'), watch = d.warnings.filter(w => w.severity === 'watch');
  const head = !d.warnings.length ? 'Nothing to act on' : warn.length ? (warn.length === 1 ? 'One warning' : `${warn.length} warnings`) + (watch.length ? `, ${watch.length} to watch` : '') : (watch.length === 1 ? 'One thing to watch' : `${watch.length} things to watch`);
  const sb = $('#srcBadge'); sb.hidden = false; sb.textContent = d.source === 'device' ? 'Live device' : 'Simulated demo'; sb.className = 'pill glass srcb ' + d.source;
  const bandTxt = { low: 'Low', high: 'High', watch: 'Watch', ok: 'In range', '': '' };
  const origin = location.origin.startsWith('http') ? location.origin : 'http://localhost:3000';
  view.innerHTML = sheet('Soil sensor · <span class="dk">one reading </span>every 3 days', 'What the <i>probe</i> reads', `
    <p class="monoline mb">${esc(d.deviceId)} · Last ${last ? dlong(last.takenAt) : '—'}</p>
    <div class="sstat">
      <span class="src ${d.source}">${d.source === 'device' ? 'Live device' : 'Simulated demo'}</span>
      <span><b>${esc(d.deviceId)}</b>${d.source === 'device' && d.meta?.district ? ' · ' + esc(d.meta.district) : ' · ' + esc(S.district)}</span>
      <span>Last reading ${last ? dlong(last.takenAt) : '—'}</span>
      <span>${next ? (age > d.cadenceDays + 1 ? '<b class="dn">Overdue</b>' : 'Next due ' + dshort(next)) : ''}</span>
    </div>
    ${d.devices.length ? `<div class="row" id="devs" style="margin:10px 0 0"><button class="opt ${!S.device ? 'on' : ''}" data-d="">Demo feed</button>${d.devices.map(x => `<button class="opt ${x === S.device ? 'on' : ''}" data-d="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}
    ${d.source === 'simulated' ? `<p class="illus" style="margin:12px 0 0">Demo data. No probe has reported yet.</p>` : ''}
    <div class="verdict" style="margin-top:14px">
      <p class="head">${head}</p>
      ${d.warnings.length ? d.warnings.map(w => `<div class="flag"><div class="t"><span class="dk">${esc(w.what)}</span><span class="mb">${esc(w.what.replace(/ \([^)]*\)/, '').replace(/,.*$/, ''))}</span> <span class="conf ${w.severity === 'warning' ? 'warn' : ''}">${w.severity}</span></div><div class="adv"><span class="dk">${esc(w.advice)}</span><span class="mb">${esc(BRIEF[w.code] || w.advice.split('. ')[0].replace(/\.?$/, '.'))}</span></div></div>`).join('') : '<p style="margin:0">Every reading is inside its band and nothing moved sharply since the last one.</p>'}
    </div>
    <h2 class="dko">Latest reading</h2>
    <div class="tiles">${VARS.map(v => { const x = last?.[v.key], b = SensorEngine.band(v, x); return `<div class="tile ${b}${['n', 'p', 'k', 'ph'].includes(v.key) ? '' : ' dko'}"><small>${esc(v.name)}</small><strong>${vfmt(v, x)}<span>${esc(v.unit)}</span></strong><em>${bandTxt[b]}</em><div class="chart spark" data-k="${v.key}"></div></div>`; }).join('')}</div>
    ${more('Recent readings', `<div class="scroll"><table><tr><th>Taken</th>${VARS.map(v => `<th>${esc(v.key === 'moisture' ? 'Moist.' : v.key === 'temp' ? 'Temp' : v.key.toUpperCase())}</th>`).join('')}</tr>
      ${rows.slice(-8).reverse().map(r => `<tr><td>${dshort(r.takenAt)}</td>${VARS.map(v => `<td class="${SensorEngine.band(v, r[v.key]) === 'ok' || r[v.key] == null ? '' : 'dn'}">${vfmt(v, r[v.key])}</td>`).join('')}</tr>`).join('')}
    </table></div>`)}
    ${more('Thresholds', `<p class="note">N, P and K follow common soil-test ratings (kg/ha converted to mg/kg). Moisture and temperature bands are placeholders.</p>
    <div class="scroll"><table><tr><th>Reading</th><th>Low below</th><th>High above</th><th style="text-align:left">Basis</th></tr>
      ${VARS.map(v => `<tr><td>${esc(v.name)}</td><td>${v.low != null ? vfmt(v, v.low) : '—'}</td><td>${v.high != null ? vfmt(v, v.high) : '—'}${v.watch != null ? ` <span class="note">(watch ${v.watch})</span>` : ''}</td><td style="text-align:left;white-space:normal">${esc(v.note)}</td></tr>`).join('')}
      <tr><td>Trends</td><td colspan="3" style="text-align:left;white-space:normal">Moisture down ${SensorEngine.TREND.moistureDrop} points, EC up ${SensorEngine.TREND.ecRise} dS/m, or N down ${SensorEngine.TREND.nDropPct}% between two readings. No reading for over ${SensorEngine.OVERDUE_DAYS} days counts as overdue.</td></tr>
    </table></div>`)}
    ${more('Connect the probe', `<p class="note">The device posts one reading every 3 days, for example an ESP32 with an RS485 7-in-1 probe.</p>
    <pre class="code">curl -X POST ${esc(origin)}/api/sensorIngest \\
  -H "Content-Type: application/json" \\
  -H "x-sensor-token: YOUR_SENSOR_TOKEN" \\
  -d '{"deviceId":"farm-01","state":"${esc(S.state)}","district":"${esc(S.district)}",
       "n":142,"p":6.1,"k":96,"ph":7.4,"ec":0.62,"moisture":27.5,"temp":26.8}'</pre>
    <ol class="steps"><li>Set <code>SENSOR_TOKEN</code> in the server's <code>.env</code> and flash the same token to the device.</li><li>Use one <code>deviceId</code> per probe. <code>takenAt</code> is optional; the server stamps the time if it is missing.</li><li>N, P, K in mg/kg, EC in dS/m, moisture in %, temperature in °C. Send only what the probe measures.</li><li>The answer carries the warnings for that device, so the board can also blink an LED or send an SMS.</li></ol>`)}
    <p class="note" style="margin-top:14px">${esc(d.caveat)}</p>`, true);
  view.querySelectorAll('.spark').forEach(el => mount(el, sensorChart(VARS.find(v => v.key === el.dataset.k), rows)));
  { const mv = VARS.find(v => v.key === 'moisture'), rs = rows.slice(-20), xs = rs.map(r => dshort(r.takenAt).replace(/\s.*$/, '') + ' ' + new Date(r.takenAt).toLocaleString('en', { month: 'short' }));
    if (mv && rs.length) viz('Soil moisture, last 60 days', `${esc(d.deviceId)} · one reading every 3 days · shaded = dry and waterlogged bands`, vLines(rs.map(r => new Date(r.takenAt).getDate() + '/' + (new Date(r.takenAt).getMonth() + 1)), [{ name: 'Moisture %', c: VZ.lime, area: true, vals: rs.map(r => r.moisture) }], { min: 0, max: Math.max(50, ...rs.map(r => r.moisture || 0)), bands: [{ from: 0, to: mv.low, c: VZ.warn }, ...(mv.high != null ? [{ from: mv.high, to: 100, c: '#5B9BD5' }] : [])] })); }
  const dv = $('#devs'); if (dv) dv.onclick = e => { const b = e.target.closest('button'); if (!b) return; S.device = b.dataset.d; try { localStorage.setItem('terra.device', S.device); } catch (er) { /* private mode */ } route(); };
};

// ---------------------------------------------------------------- assistant (server-side key; three languages)
const CHAT_L = {
  en: { name: 'English', short: 'EN', title: 'Ask Fasalyn', ph: 'Ask about this district, the forecast or a warning', send: 'Send', foot: 'Answers use this app\'s data and fixed advice. For treatment and doses, check with your KVK.',
    hello: 'Ask me about the forecast, the crop advisor, the soil sensor or anything on these pages.', sugg: ['Which crop is best this season?', 'Explain the sensor warnings', 'What does P20 to P80 mean?'],
    off: 'The assistant runs on the Fasalyn server, which keeps the API key private. Start it with node server.js and a GEMINI_API_KEY in .env.', wait: 'Thinking…' },
  hi: { name: 'हिन्दी', short: 'हिं', title: 'Fasalyn से पूछें', ph: 'इस ज़िले, पूर्वानुमान या चेतावनी के बारे में पूछें', send: 'भेजें', foot: 'जवाब इसी ऐप के आँकड़ों और तय सलाह से आते हैं। इलाज और मात्रा के लिए अपने KVK से पूछें।',
    hello: 'पूर्वानुमान, फ़सल सलाह, मिट्टी सेंसर या इन पन्नों की किसी भी बात के बारे में पूछें।', sugg: ['इस मौसम में कौन सी फ़सल सबसे अच्छी है?', 'सेंसर की चेतावनियाँ समझाइए', 'P20 से P80 का क्या मतलब है?'],
    off: 'सहायक Fasalyn सर्वर पर चलता है, जो API key को निजी रखता है। .env में GEMINI_API_KEY डालकर node server.js चलाएँ।', wait: 'सोच रहा है…' },
  ta: { name: 'தமிழ்', short: 'த', title: 'Fasalyn-இடம் கேளுங்கள்', ph: 'இந்த மாவட்டம், கணிப்பு அல்லது எச்சரிக்கை பற்றி கேளுங்கள்', send: 'அனுப்பு', foot: 'பதில்கள் இந்த செயலியின் தரவு மற்றும் நிலையான ஆலோசனையிலிருந்து வருகின்றன. சிகிச்சை, அளவுக்கு உங்கள் KVK-ஐ அணுகவும்.',
    hello: 'கணிப்பு, பயிர் ஆலோசனை, மண் சென்சார் அல்லது இந்தப் பக்கங்களில் உள்ள எதைப் பற்றியும் கேளுங்கள்.', sugg: ['இந்தப் பருவத்தில் எந்தப் பயிர் சிறந்தது?', 'சென்சார் எச்சரிக்கைகளை விளக்குங்கள்', 'P20 முதல் P80 என்றால் என்ன?'],
    off: 'உதவியாளர் Fasalyn சர்வரில் இயங்குகிறது, அது API key-ஐ ரகசியமாக வைக்கிறது. .env-இல் GEMINI_API_KEY சேர்த்து node server.js இயக்கவும்.', wait: 'யோசிக்கிறது…' },
};
const CHAT = { open: false, lang: 'en', msgs: [], busy: false, ready: null };
try { CHAT.lang = CHAT_L[localStorage.getItem('terra.lang')] ? localStorage.getItem('terra.lang') : 'en'; } catch (e) { /* private mode */ }
async function setupChat() {
  try { CHAT.ready = (await CALL('chatStatus')).ready; } catch (e) { CHAT.ready = false; }
  const fab = document.createElement('button'); fab.className = 'askfab glass'; fab.id = 'askFab'; fab.setAttribute('aria-haspopup', 'dialog');
  const box = document.createElement('section'); box.className = 'askbox paper'; box.id = 'askBox'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Assistant');
  document.body.append(fab, box);
  $('#askTop').onclick = () => fab.click();
  const L = () => CHAT_L[CHAT.lang];
  // Escape first, then allow only **bold** and simple list lines.
  const md = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split('\n').map(l => /^\s*[-*•]\s+/.test(l) ? '<span class="li">' + l.replace(/^\s*[-*•]\s+/, '') + '</span>' : l).join('<br>').replace(/(<br>)+(<span class="li">)/g, '$2').replace(/(<\/span>)<br>/g, '$1');
  const bubbles = () => CHAT.msgs.map(m => `<div class="msg ${m.role}${m.err ? ' err' : ''}">${m.role === 'assistant' && !m.err ? md(m.text) : esc(m.text).replace(/\n/g, '<br>')}</div>`).join('');
  const draw = () => {
    fab.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 5h16v11H9l-5 4z"/></svg><span>${esc(L().title)}</span>`;
    box.innerHTML = `<header><b>${esc(L().title)}</b><div class="lang" role="group" aria-label="Language">${Object.entries(CHAT_L).map(([k, v]) => `<button data-l="${k}" class="${k === CHAT.lang ? 'on' : ''}" title="${v.name}">${v.name}</button>`).join('')}</div><button class="x" aria-label="Close">×</button></header>
      <div class="log" id="askLog" aria-live="polite"><div class="msg assistant intro">${esc(L().hello)}</div>${bubbles()}${CHAT.busy ? `<div class="msg assistant wait">${esc(L().wait)}</div>` : ''}</div>
      ${CHAT.ready ? '' : `<p class="offnote">${esc(L().off)}</p>`}
      ${!CHAT.msgs.length ? `<div class="sugg">${L().sugg.map(s => `<button class="opt" ${CHAT.ready ? '' : 'disabled'}>${esc(s)}</button>`).join('')}</div>` : ''}
      <form id="askF"><textarea id="askQ" rows="1" maxlength="1000" placeholder="${esc(L().ph)}" ${CHAT.ready ? '' : 'disabled'}></textarea><button class="limebtn" ${CHAT.ready && !CHAT.busy ? '' : 'disabled'}>${esc(L().send)}</button></form>
      <p class="foot">${esc(L().foot)}</p>`;
    const lg = $('#askLog'); lg.scrollTop = lg.scrollHeight;
  };
  const ask = async q => {
    q = q.trim(); if (!q || CHAT.busy || !CHAT.ready) return;
    CHAT.msgs.push({ role: 'user', text: q }); CHAT.busy = true; draw();
    try {
      const o = await CALL('chat', { lang: CHAT.lang, messages: CHAT.msgs.filter(m => !m.err).slice(-8), context: { state: S.state, district: S.district, season: S.season, page: S.page, soil: S.soil, deviceId: S.device } }, true);
      CHAT.msgs.push({ role: 'assistant', text: o.text });
    } catch (e) { CHAT.msgs.push({ role: 'assistant', text: e.message, err: true }); }
    CHAT.busy = false; draw(); $('#askQ')?.focus();
  };
  fab.onclick = () => { CHAT.open = !CHAT.open; box.hidden = !CHAT.open; fab.classList.toggle('on', CHAT.open); if (CHAT.open) { draw(); $('#askQ')?.focus(); } };
  box.addEventListener('click', e => {
    if (e.target.closest('.x')) { CHAT.open = false; box.hidden = true; fab.classList.remove('on'); fab.focus(); return; }
    const lb = e.target.closest('.lang button'); if (lb) { CHAT.lang = lb.dataset.l; try { localStorage.setItem('terra.lang', CHAT.lang); } catch (er) { /* private */ } draw(); return; }
    const sb = e.target.closest('.sugg button'); if (sb) ask(sb.textContent);
  });
  box.addEventListener('submit', e => { e.preventDefault(); const t = $('#askQ'); const q = t.value; t.value = ''; ask(q); });
  box.addEventListener('keydown', e => { if (e.target.id === 'askQ' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); box.querySelector('form').requestSubmit(); } if (e.key === 'Escape') box.querySelector('.x').click(); });
  draw();
}

const more = (title, html) => `<details class="more"><summary>${title}</summary><div>${html}</div></details>`;
function sheet(kicker, title, html, wide) {
  return `<section class="sheet paper${wide ? ' wide' : ''}"><header><div><p class="kicker">${kicker}</p><h1>${title}</h1></div></header><div class="body">${html}</div></section>`;
}

boot().catch(e => { $('#loadTxt').textContent = 'Could not start: ' + e.message; });
}
