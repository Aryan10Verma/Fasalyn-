// Module 4: soil enzyme stress diagnostic. Rule-based, not trained.
// Works on rhizosphere ÷ control ratios. Every threshold below is a literature-derived
// PLACEHOLDER to be tuned in a KVK pilot; none has been validated for these crops or regions.
(function (root) {
  const ENZYMES = [
    { key: 'acp', name: 'Acid phosphatase', group: 'Phosphorus' },
    { key: 'alp', name: 'Alkaline phosphatase', group: 'Phosphorus' },
    { key: 'bg', name: 'β-glucosidase', group: 'Carbon' },
    { key: 'nag', name: 'NAG (β-N-acetylglucosaminidase)', group: 'Nitrogen' },
    { key: 'lap', name: 'LAP (leucine aminopeptidase)', group: 'Nitrogen' },
    { key: 'ure', name: 'Urease', group: 'Nitrogen' },
    { key: 'ars', name: 'Arylsulfatase', group: 'Sulfur' },
    { key: 'chi', name: 'Chitinase', group: 'Fungal defence' },
    { key: 'glu', name: 'β-1,3-glucanase', group: 'Fungal defence' },
    { key: 'pox', name: 'Peroxidase', group: 'Oxidative stress' },
    { key: 'ppo', name: 'Polyphenol oxidase', group: 'Oxidative stress' },
    { key: 'dha', name: 'Dehydrogenase (microbial respiration)', group: 'Respiration' },
  ];
  // Derived signals used by the rules
  const SIGNALS = {
    phos: 'Phosphatase matching the soil pH', nag_lap: 'NAG + LAP', chi_glu: 'Chitinase or glucanase (higher)', pox_ppo: 'Peroxidase or PPO (higher)',
    bg: 'β-glucosidase', ars: 'Arylsulfatase', ure: 'Urease', dha: 'Dehydrogenase',
  };
  // The rules config table: all conditions must hold. t = ratio threshold (rhizosphere ÷ control).
  const RULES = [
    { flag: 'P_LIMIT', label: 'Phosphorus limitation', when: [['phos', '>=', 1.5]], conf: 'medium' },
    { flag: 'N_LIMIT', label: 'Nitrogen limitation', when: [['nag_lap', '>=', 1.5]], conf: 'medium' },
    { flag: 'S_LIMIT', label: 'Sulfur limitation', when: [['ars', '>=', 1.5]], conf: 'low' },
    { flag: 'LOW_ACTIVITY', label: 'Low microbial carbon cycling', when: [['bg', '<=', 0.6]], conf: 'low' },
    { flag: 'ROOT_PATHOGEN', label: 'Possible root infection', when: [['chi_glu', '>=', 1.8], ['dha', '<=', 0.7]], conf: 'medium' },
    { flag: 'FUNGAL_DEFENCE', label: 'Fungal defence response', when: [['chi_glu', '>=', 1.8], ['dha', '>', 0.7]], conf: 'low' },
    { flag: 'OXIDATIVE_TOXICITY', label: 'Possible toxicity or salinity', when: [['pox_ppo', '>=', 1.8], ['dha', '<=', 0.7]], conf: 'medium' },
    { flag: 'METAL_TOXICITY', label: 'Possible heavy-metal stress', when: [['ure', '<=', 0.5], ['dha', '<=', 0.7]], conf: 'low' },
    { flag: 'HYPOXIA', label: 'Possible waterlogging or compaction', when: [['dha', '<=', 0.5], ['chi_glu', '<', 1.8], ['pox_ppo', '<', 1.8]], conf: 'medium' },
    { flag: 'PH_LOCKUP', label: 'Possible pH lock-up of phosphorus', when: [['flag', 'P_LIMIT'], ['olsenP', '=', 'adequate']], conf: 'medium' },
  ];
  const STOICH = { reference: '1 : 1 : 1 (Sinsabaugh et al. 2008, 2009)', lean: 0.38, against: 0.31 };
  const LIMITS = { maxHours: 48, noteHours: 24, acidBelow: 6.5, alkalineAbove: 7.5 };
  // Fixed advice, keyed by flag. Never generated.
  const ADVICE = {
    P_LIMIT: 'Check soil pH and an Olsen P soil test before adding fertiliser. If available P is low, apply phosphorus at the dose your state soil-test recommendation gives. Phosphate-solubilising bacteria (PSB) are an option. Ask your KVK for the dose.',
    PH_LOCKUP: 'The soil test shows enough phosphorus, but roots may not be getting it. Correct the pH first: lime for acid soil, gypsum for sodic or alkaline soil, as ICAR / TNAU soil-test guidance sets out. Organic matter and P solubilisers help release bound P.',
    N_LIMIT: 'Confirm with a soil nitrogen test and the crop stage. Split nitrogen doses as your state recommendation says. FYM, compost or a legume in the rotation improve the supply over time.',
    S_LIMIT: 'Get a soil sulphur test, especially for oilseeds and pulses. Gypsum and single super phosphate are common sulphur sources. Take the dose from the soil test through your KVK.',
    LOW_ACTIVITY: 'Microbial activity looks low. Add organic matter such as FYM, compost or crop residue, and avoid burning residue.',
    ROOT_PATHOGEN: 'Pull up a few plants and look for brown, soft or rotting roots. Take roots to your KVK or plant clinic for a diagnosis before any fungicide. Improve drainage. Trichoderma seed or soil treatment is a common preventive step.',
    FUNGAL_DEFENCE: 'Plants may be reacting to fungal pressure. Watch for wilting or root browning. No treatment is needed without symptoms or a lab result.',
    OXIDATIVE_TOXICITY: 'Test soil EC for salinity. If irrigation water comes from sewage, industrial or brackish sources, test for heavy metals too. For salinity, leach with good-quality water and use gypsum on sodic soils as ICAR / TNAU guidance sets out.',
    METAL_TOXICITY: 'Get soil and irrigation water tested for heavy metals at a NABL-accredited lab or through your KVK. Avoid untreated wastewater for irrigation.',
    HYPOXIA: 'Check for waterlogging or compaction: standing water, crusting or a hard pan. Improve drainage and avoid working the soil when wet.',
    ABSTAIN: 'Not sure. Retest following the sampling rules, or contact your KVK.',
  };

  const num = v => (v === '' || v == null || !Number.isFinite(+v)) ? null : +v;
  function evaluate(inp) {
    const abstain = [], notes = [];
    const E = inp.enz || {};
    const pH = num(inp.pH);
    // --- abstain checks
    if (!inp.control || inp.control === 'none') abstain.push('No control sample. Ratios need a paired healthy-plot or bulk-soil sample of the same soil type and moisture.');
    if (inp.storage === 'frozen' || inp.storage === 'dried') abstain.push(`The sample was ${inp.storage === 'frozen' ? 'frozen' : 'oven-dried'}. Both change enzyme activity, so keep samples at 4 °C.`);
    if (inp.storage === 'room') abstain.push('The sample was not kept at 4 °C.');
    const t0 = Date.parse(inp.sampledAt), t1 = Date.parse(inp.assayedAt);
    const hours = Number.isFinite(t0) && Number.isFinite(t1) ? (t1 - t0) / 3.6e6 : null;
    if (hours == null) abstain.push('Sampling and assay times are missing.');
    else if (hours < 0) abstain.push('The assay time is before the sampling time.');
    else if (hours > LIMITS.maxHours) abstain.push(`The sample was ${Math.round(hours)} h old at assay. Assay within ${LIMITS.maxHours} h.`);
    else if (hours > LIMITS.noteHours) notes.push(`Assayed ${Math.round(hours)} h after sampling. Within limits, but sooner is better.`);
    let need = [];
    if (pH == null) abstain.push('Soil pH is missing, so the right phosphatase cannot be chosen.');
    else {
      need = pH < LIMITS.acidBelow ? ['acp'] : pH > LIMITS.alkalineAbove ? ['alp'] : ['acp', 'alp'];
      const missing = need.filter(k => num(E[k]?.r) == null || num(E[k]?.c) == null);
      if (missing.length) abstain.push(`At pH ${pH} the ${need.map(k => k === 'acp' ? 'acid' : 'alkaline').join(' and ')} phosphatase is needed${missing.length < need.length ? ' (one is missing)' : ''}. The wrong isoform gives false negatives.`);
    }
    if (inp.rootZone === false) notes.push('Soil was not taken 1–3 mm from feeder roots, so it may read like bulk soil. Treat flags with extra caution.');
    if (inp.stage) notes.push(`Compare only with samples taken at the same growth stage (${inp.stage}).`);

    // --- ratios
    const ratio = {};
    for (const { key } of ENZYMES) {
      const r = num(E[key]?.r), c = num(E[key]?.c);
      if (r != null && c != null && c > 0 && r >= 0) ratio[key] = r / c;
      else if (r != null && c == null && inp.control !== 'none') notes.push(`${ENZYMES.find(e => e.key === key).name}: no control value, so it was skipped.`);
    }
    const sig = { ...ratio };
    const phos = need.map(k => ratio[k]).filter(v => v != null);
    if (phos.length) sig.phos = Math.max(...phos);
    if (num(E.nag?.r) != null && num(E.lap?.r) != null && num(E.nag?.c) != null && num(E.lap?.c) != null && (+E.nag.c + +E.lap.c) > 0) sig.nag_lap = (+E.nag.r + +E.lap.r) / (+E.nag.c + +E.lap.c);
    const mx = ks => { const v = ks.map(k => ratio[k]).filter(x => x != null); return v.length ? Math.max(...v) : undefined; };
    if (mx(['chi', 'glu']) != null) sig.chi_glu = mx(['chi', 'glu']);
    if (mx(['pox', 'ppo']) != null) sig.pox_ppo = mx(['pox', 'ppo']);

    // --- stoichiometry on rhizosphere activities
    let stoich = null;
    const apR = need.length ? Math.max(...need.map(k => num(E[k]?.r) ?? 0)) : 0;
    const bgR = num(E.bg?.r), nlR = num(E.nag?.r) != null && num(E.lap?.r) != null ? +E.nag.r + +E.lap.r : null;
    if (bgR > 1 && nlR > 1 && apR > 1) {
      const c = Math.log(bgR), n = Math.log(nlR), p = Math.log(apR), s = c + n + p;
      stoich = { lnC: +c.toFixed(2), lnN: +n.toFixed(2), lnP: +p.toFixed(2), c: c / s, n: n / s, p: p / s };
      stoich.lean = stoich.p >= STOICH.lean && stoich.p >= stoich.n ? 'P' : stoich.n >= STOICH.lean ? 'N' : stoich.c >= STOICH.lean ? 'C' : null;
      stoich.text = stoich.lean === 'P' ? 'Suggests phosphorus limitation relative to carbon and nitrogen.' : stoich.lean === 'N' ? 'Suggests nitrogen limitation relative to carbon and phosphorus.' : stoich.lean === 'C' ? 'Leans toward carbon acquisition; no nutrient limitation suggested.' : 'Close to the global 1 : 1 : 1 reference.';
    } else notes.push('Stoichiometry skipped: it needs β-glucosidase, NAG, LAP and the matching phosphatase, each above 1 in the assay unit.');

    // --- rules
    const flags = [], untested = [];
    const ctx = { olsenP: inp.olsenP || 'unknown' };
    const test = ([k, op, t]) => {
      if (k === 'flag') return flags.some(f => f.flag === op);
      if (k === 'olsenP') return ctx.olsenP === t;
      const v = sig[k]; if (v == null) return undefined;
      return op === '>=' ? v >= t : op === '<=' ? v <= t : op === '>' ? v > t : op === '<' ? v < t : false;
    };
    for (const rule of RULES) {
      const res = rule.when.map(test);
      if (res.some(r => r === undefined)) { untested.push(rule.label); continue; }
      if (res.every(Boolean)) {
        const ev = rule.when.filter(([k]) => k !== 'flag' && k !== 'olsenP').map(([k, op, t]) => `${SIGNALS[k]} ${sig[k].toFixed(2)}× (rule ${op} ${t})`);
        if (rule.flag === 'PH_LOCKUP') ev.push('soil test shows adequate P');
        let conf = rule.conf;
        if (inp.rootZone === false && conf === 'medium') conf = 'low';
        flags.push({ flag: rule.flag, label: rule.label, conf, evidence: ev, advice: ADVICE[rule.flag] });
      }
    }
    const pFlag = flags.find(f => f.flag === 'P_LIMIT');
    if (pFlag && stoich) pFlag.evidence.push(stoich.lean === 'P' ? 'stoichiometry agrees' : 'stoichiometry does not lean to P');

    // --- contradictions → abstain
    if (pFlag && stoich && stoich.p < STOICH.against) abstain.push('Phosphatase says phosphorus is short, but the enzyme stoichiometry points away from phosphorus. The signals contradict each other.');
    if (sig.dha != null && sig.bg != null && sig.dha <= 0.5 && sig.bg >= 1.5) abstain.push('Respiration (dehydrogenase) fell sharply while carbon cycling (β-glucosidase) rose. That combination is unlikely and suggests an assay or sampling problem.');
    if (need.length === 2 && ratio.acp != null && ratio.alp != null && ((ratio.acp >= 1.5 && ratio.alp <= 0.67) || (ratio.alp >= 1.5 && ratio.acp <= 0.67))) abstain.push('Acid and alkaline phosphatase moved in opposite directions. The phosphorus signal contradicts itself.');
    if (sig.dha == null) notes.push('Dehydrogenase not measured: root-infection, toxicity and waterlogging patterns could not be checked.');

    const status = abstain.length ? 'abstain' : flags.length ? 'flags' : 'clear';
    return { status, flags: status === 'abstain' ? [] : flags, abstain, advice: status === 'abstain' ? ADVICE.ABSTAIN : null, ratios: ratio, signals: sig, stoich, notes, untested, hours, need };
  }

  const EXAMPLES = [
    { id: 'a', title: 'Wheat on alkaline soil', blurb: 'Alkaline phosphatase up, soil test says P is adequate', input: {
      crop: 'Wheat', stage: 'Tillering', sampledAt: '2026-01-12T08:00', assayedAt: '2026-01-13T10:00', storage: 'cold4', rootZone: true, pH: 8.2, method: 'pNP', control: 'healthy', olsenP: 'adequate',
      enz: { alp: { r: 520, c: 210 }, bg: { r: 160, c: 150 }, nag: { r: 42, c: 40 }, lap: { r: 88, c: 85 }, ure: { r: 55, c: 52 }, ars: { r: 38, c: 36 }, chi: { r: 18, c: 17 }, glu: { r: 95, c: 90 }, pox: { r: 900, c: 860 }, ppo: { r: 520, c: 500 }, dha: { r: 74, c: 70 } } } },
    { id: 'b', title: 'Paddy after heavy rain', blurb: 'Dehydrogenase collapses, no defence or oxidative signal', input: {
      crop: 'Rice', stage: 'Tillering', sampledAt: '2026-08-04T07:30', assayedAt: '2026-08-04T16:00', storage: 'cold4', rootZone: true, pH: 6.1, method: 'pNP', control: 'healthy', olsenP: 'unknown',
      enz: { acp: { r: 300, c: 290 }, bg: { r: 120, c: 140 }, nag: { r: 35, c: 38 }, lap: { r: 70, c: 75 }, ure: { r: 40, c: 45 }, ars: { r: 30, c: 31 }, chi: { r: 16, c: 15 }, glu: { r: 80, c: 82 }, pox: { r: 1000, c: 950 }, ppo: { r: 560, c: 540 }, dha: { r: 24, c: 66 } } } },
    { id: 'c', title: 'Chickpea with patchy wilting', blurb: 'Chitinase and glucanase up, respiration down', input: {
      crop: 'Chickpea', stage: 'Flowering', sampledAt: '2026-02-03T09:00', assayedAt: '2026-02-04T09:00', storage: 'cold4', rootZone: true, pH: 7.1, method: 'MUB', control: 'healthy', olsenP: 'unknown',
      enz: { acp: { r: 300, c: 290 }, alp: { r: 210, c: 200 }, bg: { r: 130, c: 140 }, nag: { r: 50, c: 44 }, lap: { r: 90, c: 86 }, ure: { r: 48, c: 50 }, ars: { r: 33, c: 34 }, chi: { r: 46, c: 19 }, glu: { r: 190, c: 92 }, pox: { r: 1100, c: 1000 }, ppo: { r: 560, c: 540 }, dha: { r: 38, c: 68 } } } },
    { id: 'd', title: 'Neutral soil, no control', blurb: 'Only acid phosphatase measured at pH 7.0 and no control sample', input: {
      crop: 'Maize', stage: 'Vegetative', sampledAt: '2026-07-20T08:00', assayedAt: '2026-07-23T11:00', storage: 'cold4', rootZone: true, pH: 7.0, method: 'pNP', control: 'none', olsenP: 'unknown',
      enz: { acp: { r: 640, c: '' }, bg: { r: 170, c: '' }, nag: { r: 45, c: '' }, lap: { r: 92, c: '' }, dha: { r: 60, c: '' } } } },
  ];

  const lib = { ENZYMES, RULES, SIGNALS, STOICH, LIMITS, ADVICE, EXAMPLES, evaluate };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib; else root.SoilEngine = lib;
})(typeof window !== 'undefined' ? window : globalThis);
