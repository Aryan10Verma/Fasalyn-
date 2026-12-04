// Model engine shared by the Node backend and the browser.
// It is the notebook's k-NN code (models.js / yield.js / crop.js / satellite.js) plus the
// trained *_model.json files, wrapped as plain functions. Same inputs give the same numbers.
(function (root) {
  const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
  function neighbors(model, row) {
    const { numeric, categories, scales, rows, k, target } = model;
    if (!numeric.every(key => Number.isFinite(row[key])) || !categories.every(key => typeof row[key] === 'string')) throw Error('Incomplete model input');
    const d = rows.map(r => {
      let x = categories.reduce((s, key) => s + (r[key] === row[key] ? 0 : 4), 0);
      numeric.forEach((key, i) => { x += ((r[key] - row[key]) / scales[i]) ** 2; });
      return [x, r[target]];
    });
    return d.sort((a, b) => a[0] - b[0]).slice(0, k).map(p => p[1]);
  }
  function quantile(values, q) {
    const s = [...values].sort((a, b) => a - b), pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return s[lo] + (pos - lo) * (s[hi] - s[lo]);
  }
  function vote(values) {
    const c = new Map();
    for (const x of values) c.set(x, (c.get(x) || 0) + 1);
    return [...c.keys()].sort((a, b) => c.get(b) - c.get(a) || a.localeCompare(b))[0];
  }

  // MSP, Rs per quintal: Kharif 2025-26, Rabi 2026-27. Rice = milled (paddy / 0.67), cotton = lint (kapas / 0.34).
  const MSP = {
    Rice: Math.round(2369 / 0.67), Wheat: 2585, Maize: 2400, Barley: 2150, Chickpea: 5875, Pigeonpea: 8000,
    'Minor Pulses': 7800, Groundnut: 7263, Sesamum: 9846, 'Rapeseed & Mustard': 6200, Soybean: 5328,
    Sunflower: 7721, Safflower: 6540, 'Kharif Sorghum': 3699, 'Rabi Sorghum': 3749, 'Pearl Millet': 2775,
    'Finger Millet': 4886, Cotton: Math.round(7710 / 0.34),
  };
  const METRICS = {
    yield: { test: '786 district-crop rows, 2017', mae: 395.2, baselineMae: 382.2, coverage: 48.5, target: 60, train: 3183 },
    crop: { test: '102 districts, 2017', acc: 95.1, baselineAcc: 96.1, train: 408 },
    cropland: { test: '1,520 chips (Bathinda, Latur held out)', mae: 21.34, baselineMae: 23.46, train: 5342 },
  };

  function create(D) {
    const { history, weather, ndvi, chips, yieldModel, croplandModel, cropModel } = D;
    const key = (s, d, c, y) => s + '|' + d + '|' + c + '|' + y;
    const index = new Map(history.map(r => [key(r.state, r.district, r.crop, r.year), r]));
    const LATEST = Math.max(...history.map(r => r.year)), NEXT = LATEST + 1;
    const cat = {};
    for (const r of history) ((cat[r.state] ||= {})[r.district] ||= new Set()).add(r.crop);
    const seasonOf = {};
    for (const r of history) seasonOf[r.crop] = r.season;

    function features(state, district, crop, year) {
      const prev = [1, 2, 3].map(l => index.get(key(state, district, crop, year - l)));
      if (prev.some(r => !r || r.yield_kg_per_ha <= 0) || prev[0].area_ha < 1000) return null;
      return { state, district, crop, year, priorMean: mean(prev.map(r => r.yield_kg_per_ha)), priorYield: prev[0].yield_kg_per_ha,
        logArea: Math.log(prev[0].area_ha), rain: mean(prev.map(r => r.season_rain_mm)), temp: mean(prev.map(r => r.season_tmax_c)) };
    }
    const seriesOf = (s, d, c) => history.filter(r => r.state === s && r.district === d && r.crop === c).sort((a, b) => a.year - b.year)
      .map(r => ({ year: r.year, yield: r.yield_kg_per_ha, rain: r.season_rain_mm, tmax: r.season_tmax_c, tmin: r.season_tmin_c, area: r.area_ha }));

    function yieldForecast({ state, district, crop, year = NEXT, rain, temp }) {
      year = +year;
      const x = features(state, district, crop, year);
      if (!x) return { error: `Not enough history for ${crop} in ${district}. The model needs the 3 previous years and at least 1,000 ha sown last year.` };
      const input = { ...x };
      if (Number.isFinite(rain)) input.rain = rain;
      if (Number.isFinite(temp)) input.temp = temp;
      const ratios = neighbors(yieldModel, input);
      const [p20, p50, p80] = [0.2, 0.5, 0.8].map(q => quantile(ratios, q) * x.priorMean);
      return { state, district, crop, year, season: seasonOf[crop], p20: Math.round(p20), p50: Math.round(p50), p80: Math.round(p80),
        inputs: { priorMean: Math.round(x.priorMean), priorYield: x.priorYield, areaLastYear: Math.round(Math.exp(x.logArea)),
          rain3yr: Math.round(x.rain), temp3yr: +x.temp.toFixed(2), rainUsed: Math.round(input.rain), tempUsed: +input.temp.toFixed(2) },
        history: seriesOf(state, district, crop) };
    }

    function backtest({ state, district, crop }) {
      const out = [];
      for (let y = 2013; y <= LATEST; y++) {
        const f = yieldForecast({ state, district, crop, year: y });
        const a = index.get(key(state, district, crop, y));
        if (!f.error && a) out.push({ year: y, p20: f.p20, p50: f.p50, p80: f.p80, actual: a.yield_kg_per_ha, naive: f.inputs.priorMean });
      }
      return out;
    }

    function sensitivity({ state, district, crop, year = NEXT }) {
      const base = yieldForecast({ state, district, crop, year });
      if (base.error) return base;
      const r0 = base.inputs.rain3yr, pts = [];
      for (let m = 0.4; m <= 1.61; m += 0.1) {
        const f = yieldForecast({ state, district, crop, year, rain: r0 * m });
        pts.push({ pct: Math.round(m * 100), rain: Math.round(r0 * m), p20: f.p20, p50: f.p50, p80: f.p80 });
      }
      return { base, rain: pts };
    }

    function typical(state, district, year = NEXT) {
      const ix = new Map(weather.map(r => [r.state + '|' + r.district + '|' + r.year, r]));
      const prior = [1, 2, 3].map(l => ix.get(state + '|' + district + '|' + (year - l)));
      if (prior.some(p => !p)) return null;
      const x = { state, district, previous: prior[0].dominant_crop };
      for (const k of cropModel.numeric) x[k] = mean(prior.map(p => p[k]));
      const v = neighbors(cropModel, x), votes = {};
      v.forEach(c => votes[c] = (votes[c] || 0) + 1);
      return { crop: vote(v), lastYear: prior[0].dominant_crop, votes };
    }

    function recommend({ state, district, season = 'Rabi', year = NEXT, weight = 0.5, prices = {} }) {
      weight = +weight; year = +year;
      if (!(weight >= 0 && weight <= 1)) return { error: 'weight must be between 0 and 1' };
      const ranking = [], skipped = [];
      for (const crop of [...(cat[state]?.[district] || [])]) {
        if (seasonOf[crop] !== season) continue;
        const price = Number.isFinite(prices[crop]) ? prices[crop] : MSP[crop];
        if (!price) { skipped.push({ crop, reason: 'no MSP' }); continue; }
        const rows = seriesOf(state, district, crop);
        const ok = rows.some(r => r.year >= year - 5 && r.year < year && r.area >= 1000);
        const f = ok && yieldForecast({ state, district, crop, year });
        if (!f || f.error) { skipped.push({ crop, reason: 'too little recent history' }); continue; }
        const p = price / 100;
        ranking.push({ crop, price, p20: f.p20, p50: f.p50, p80: f.p80, area: rows[rows.length - 1].area,
          revenueP20: Math.round(p * f.p20), revenueP50: Math.round(p * f.p50), revenueP80: Math.round(p * f.p80),
          score: Math.round(p * (weight * f.p50 + (1 - weight) * f.p20)) });
      }
      ranking.sort((a, b) => b.score - a.score);
      return { state, district, season, year, weight, ranking, skipped, typical: typical(state, district, year) };
    }

    function cropland(b) {
      const row = { season: b.season };
      for (const k of croplandModel.numeric) row[k] = Number(b[k]);
      const v = neighbors(croplandModel, row);
      return { cropland: +mean(v).toFixed(4), p20: +quantile(v, 0.2).toFixed(4), p80: +quantile(v, 0.8).toFixed(4), k: v.length };
    }

    const chipDistricts = [...new Set(chips.map(c => c.state + '|' + c.district))].map(s => { const [state, district] = s.split('|'); return { state, district }; });
    function chipStats(district) {
      const pool = chips.filter(c => c.district === district);
      const by = {};
      for (const c of pool) (by[c.season] ||= []).push(c);
      return Object.entries(by).map(([season, cs]) => ({ season, n: cs.length, ndvi: +mean(cs.map(c => c.ndvi_mean)).toFixed(3), ndmi: +mean(cs.map(c => c.ndmi_mean)).toFixed(3), cropland: +mean(cs.map(c => c.cropland_fraction)).toFixed(3) }));
    }

    const api = {
      health: () => ({ ok: true, engine: 'k-NN (notebook models)', models: ['yield', 'dominant_crop', 'cropland'], rows: { yield: yieldModel.rows.length, cropland: croplandModel.rows.length, dominant_crop: cropModel.rows.length } }),
      meta: () => ({ nextYear: NEXT, latestYear: LATEST, msp: MSP, metrics: METRICS, seasonOf,
        states: Object.fromEntries(Object.entries(cat).sort().map(([s, ds]) => [s, Object.fromEntries(Object.entries(ds).sort().map(([d, cs]) => [d, [...cs].sort()]))])) }),
      yield: q => yieldForecast({ ...q, rain: q.rain != null && q.rain !== '' ? +q.rain : undefined, temp: q.temp != null && q.temp !== '' ? +q.temp : undefined }),
      backtest: backtest,
      sensitivity: sensitivity,
      recommend: recommend,
      cropland: cropland,
      ndvi: q => ndvi.filter(r => r.state === q.state && r.district === q.district),
      weather: q => weather.filter(r => r.state === q.state && r.district === q.district).sort((a, b) => a.year - b.year),
      chipDistricts: () => chipDistricts,
      chipSample: q => { const p = chips.filter(c => !q.district || c.district === q.district); return p.length ? { ...p[Math.floor(Math.random() * p.length)] } : { error: 'no chips for that district' }; },
      chipStats: q => chipStats(q.district),
      district: q => {
        const crops = [...(cat[q.state]?.[q.district] || [])];
        const lastYear = history.filter(r => r.state === q.state && r.district === q.district && r.year === LATEST);
        const area = lastYear.reduce((s, r) => s + r.area_ha, 0);
        const mix = lastYear.map(r => ({ crop: r.crop, area: r.area_ha, season: r.season })).sort((a, b) => b.area - a.area);
        return { state: q.state, district: q.district, crops, areaLatest: Math.round(area), mix, year: LATEST };
      },
    };
    return api;
  }

  const FILES = { history: '01_district_yield', chips: '02_satellite_field_chips', weather: '03_weather_crop_recommendation', ndvi: '04_district_satellite_ndvi_2020', yieldModel: 'yield_model', croplandModel: 'cropland_model', cropModel: 'dominant_crop_model' };
  const lib = { create, FILES, MSP, METRICS, neighbors, quantile, vote };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib; else root.FarmEngine = lib;
})(typeof window !== 'undefined' ? window : globalThis);
