// Soil sensor: readings every 3 days from a field probe, checked against fixed thresholds.
// Thresholds follow common ICAR soil-test ratings where they exist; the rest are placeholders
// to tune per soil and crop. Probe N, P, K come in mg/kg and are converted to kg/ha (×2.24,
// 15 cm layer at bulk density ~1.5 g/cm³) to compare with those ratings.
(function (root) {
  const KG = 2.24;
  const VARS = [
    { key: 'n', name: 'Nitrogen', unit: 'mg/kg', low: 280 / KG, high: 560 / KG, lowCode: 'N_LOW', note: 'available N; low below 280 kg/ha' },
    { key: 'p', name: 'Phosphorus', unit: 'mg/kg', low: 10 / KG, high: 25 / KG, lowCode: 'P_LOW', note: 'Olsen P; low below 10 kg/ha' },
    { key: 'k', name: 'Potassium', unit: 'mg/kg', low: 108 / KG, high: 280 / KG, lowCode: 'K_LOW', note: 'available K; low below 108 kg/ha' },
    { key: 'ph', name: 'pH', unit: '', low: 5.5, high: 8.5, lowCode: 'PH_ACID', highCode: 'PH_ALKALINE', note: 'below 5.5 strongly acid, above 8.5 alkaline or sodic' },
    { key: 'ec', name: 'Salinity (EC)', unit: 'dS/m', high: 2.0, watch: 1.0, highCode: 'EC_HIGH', note: '1:2 soil:water; above 1 watch, above 2 harmful to sensitive crops' },
    { key: 'moisture', name: 'Moisture', unit: '%', low: 15, high: 45, lowCode: 'DRY', highCode: 'WET', note: 'volumetric; placeholder band, depends on soil texture' },
    { key: 'temp', name: 'Soil temperature', unit: '°C', high: 35, highCode: 'HOT', note: 'root zone; placeholder' },
  ];
  const CADENCE_DAYS = 3, OVERDUE_DAYS = 4;
  const TREND = { moistureDrop: 10, ecRise: 0.4, nDropPct: 25 };
  const ADVICE = {
    N_LOW: 'Nitrogen reads low. Confirm with a lab soil test, then follow your state recommendation for the crop stage. Split doses work better than one large dose.',
    P_LOW: 'Phosphorus reads low. Check pH first, since P locks up in very acid or alkaline soil. Confirm with an Olsen P test before adding P. Ask your KVK for the dose.',
    K_LOW: 'Potassium reads low. Confirm with a lab soil test before applying potash, at the dose your KVK gives.',
    PH_ACID: 'Soil is strongly acid. Liming may help. The lime requirement comes from a lab test, so ask your KVK.',
    PH_ALKALINE: 'Soil is alkaline or sodic. Gypsum and organic matter are the usual fixes, dosed from a lab test. Ask your KVK.',
    EC_HIGH: 'Salinity is high enough to hurt sensitive crops. Check irrigation water quality, leach with good water if drainage allows, and prefer salt-tolerant crops.',
    EC_WATCH: 'Salinity is creeping up. Keep an eye on irrigation water and the next readings.',
    DRY: 'Soil is dry. Irrigate if the crop stage needs it. Mulch helps hold moisture.',
    WET: 'Soil is waterlogged. Open drains and avoid irrigating until it dries. Watch for root rot.',
    HOT: 'Root-zone soil is very hot. Irrigating in the evening and mulching lower soil temperature.',
    MOISTURE_FALL: 'Moisture fell fast since the last reading. A dry spell or a drainage change is likely. Plan the next irrigation.',
    EC_RISE: 'Salinity rose sharply in 3 days. Check whether the irrigation water source changed.',
    N_FALL: 'Nitrogen dropped sharply since the last reading, often after heavy rain or irrigation (leaching). Confirm before topping up.',
    OVERDUE: 'No reading for more than 4 days. Check the probe battery, its connection and whether it is still in the soil.',
  };
  const CAVEAT = 'Low-cost NPK probes estimate N, P and K mostly from conductivity. Use them for trends and confirm with a lab soil test before any fertiliser decision.';

  function assess(readings, now = Date.now()) {
    const rs = [...readings].sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt));
    const out = [];
    if (!rs.length) return out;
    const last = rs[rs.length - 1], prev = rs[rs.length - 2];
    const add = (code, severity, what) => out.push({ code, severity, what, advice: ADVICE[code] });
    for (const v of VARS) {
      const x = last[v.key];
      if (x == null || !Number.isFinite(+x)) continue;
      const f = (+x).toFixed(v.key === 'ec' ? 2 : ['ph', 'moisture', 'temp', 'p'].includes(v.key) ? 1 : 0) + (v.unit ? ' ' + v.unit : '');
      if (v.low != null && x < v.low && v.lowCode) add(v.lowCode, 'warning', `${v.name} ${f}, below ${(+v.low).toFixed(v.key === 'ph' ? 1 : 0)}`);
      else if (v.high != null && x > v.high && v.highCode) add(v.highCode, 'warning', `${v.name} ${f}, above ${v.high}`);
      else if (v.watch != null && x > v.watch) add('EC_WATCH', 'watch', `${v.name} ${f}, above ${v.watch}`);
    }
    if (prev) {
      if (prev.moisture - last.moisture >= TREND.moistureDrop) add('MOISTURE_FALL', 'watch', `Moisture fell ${Math.round(prev.moisture - last.moisture)} points in one interval`);
      if (last.ec - prev.ec >= TREND.ecRise) add('EC_RISE', 'watch', `EC rose ${(last.ec - prev.ec).toFixed(2)} dS/m in one interval`);
      if (prev.n > 0 && (prev.n - last.n) / prev.n * 100 >= TREND.nDropPct) add('N_FALL', 'watch', `Nitrogen fell ${Math.round((prev.n - last.n) / prev.n * 100)}% in one interval`);
    }
    const age = (now - Date.parse(last.takenAt)) / 864e5;
    if (age > OVERDUE_DAYS) add('OVERDUE', 'warning', `Last reading ${Math.floor(age)} days ago`);
    return out;
  }
  function band(v, x) {
    if (x == null) return '';
    if (v.low != null && x < v.low) return 'low';
    if (v.high != null && x > v.high) return 'high';
    if (v.watch != null && x > v.watch) return 'watch';
    return 'ok';
  }
  function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) % 2147483646 + 1; }
  // Demo feed: 20 readings, one every 3 days, ending today. A dry spell with rising salt in the last week.
  function simulate(seed, now = Date.now(), n = 20) {
    let s = hash(seed); const r = () => (s = s * 16807 % 2147483647) / 2147483647;
    const base = { n: 140 + r() * 70, p: 5 + r() * 5, k: 70 + r() * 45, ph: 6.6 + r() * 1.4, ec: 0.45 + r() * 0.3, moisture: 30 + r() * 8, temp: 24 + r() * 5 };
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = new Date(now - (n - 1 - i) * CADENCE_DAYS * 864e5 - 3 * 36e5);
      const late = Math.max(0, i - (n - 4)); // last 3 readings: dry spell
      const rainKick = i === 8 ? 12 : 0;
      out.push({
        takenAt: t.toISOString(),
        n: +(base.n - i * 1.2 - (i === 9 ? 35 : 0) + (r() - 0.5) * 14).toFixed(0),
        p: +(base.p + (r() - 0.5) * 2).toFixed(1),
        k: +(base.k + (r() - 0.5) * 10).toFixed(0),
        ph: +(base.ph + (r() - 0.5) * 0.15).toFixed(2),
        ec: +(base.ec + late * 0.28 + (r() - 0.5) * 0.08).toFixed(2),
        moisture: +(base.moisture + rainKick - late * 7 + (r() - 0.5) * 3).toFixed(1),
        temp: +(base.temp + i * 0.25 + late * 1.5 + (r() - 0.5) * 1.2).toFixed(1),
      });
    }
    return out;
  }
  function validate(b) {
    const err = [];
    for (const v of VARS) if (b[v.key] != null && !Number.isFinite(+b[v.key])) err.push(`${v.key} must be a number`);
    const lim = { ph: [0, 14], moisture: [0, 100], ec: [0, 50], temp: [-20, 80], n: [0, 5000], p: [0, 2000], k: [0, 5000] };
    for (const [k, [a, z]] of Object.entries(lim)) if (b[k] != null && (+b[k] < a || +b[k] > z)) err.push(`${k} out of range ${a}–${z}`);
    if (!VARS.some(v => b[v.key] != null)) err.push('no readings in body');
    if (b.takenAt && !Number.isFinite(Date.parse(b.takenAt))) err.push('takenAt must be an ISO date');
    return err;
  }
  const lib = { VARS, ADVICE, CAVEAT, CADENCE_DAYS, OVERDUE_DAYS, TREND, assess, band, simulate, validate };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib; else root.SensorEngine = lib;
})(typeof window !== 'undefined' ? window : globalThis);
