/* Guitar music theory + practice-exercise logic. No DOM: runs in the browser (window.Theory) and in Node (require). */
(function (root, factory) {
  const T = factory();
  if (typeof module === 'object' && module.exports) module.exports = T;
  else root.Theory = T;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // String index 0 = string 6 (low E) ... index 5 = string 1 (high E). MIDI numbers.
  const STANDARD = [40, 45, 50, 55, 59, 64];          // E2 A2 D3 G3 B3 E4
  const FRETS = 22;
  const NATURAL_PCS = [0, 2, 4, 5, 7, 9, 11];
  const ALL_PCS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

  const mod12 = n => ((n % 12) + 12) % 12;
  const isNatural = pc => NATURAL_PCS.includes(mod12(pc));
  const stringNumber = s => 6 - s;                     // index -> printed string number
  const stringIndex = n => 6 - n;                      // printed string number -> index
  const midiAt = (s, f, tuning = STANDARD) => tuning[s] + f;
  const pcAt = (s, f, tuning = STANDARD) => mod12(tuning[s] + f);
  const key = p => p.s + '-' + p.f;

  /* ---------- Note names (enharmonics resolve to the same pitch class) ---------- */
  const BASES = { C:0, D:2, E:4, F:5, G:7, A:9, B:11,
                  Do:0, Re:2, Mi:4, Fa:5, Sol:7, La:9, Si:11,
                  'דו':0, 'רה':2, 'מי':4, 'פה':5, 'סול':7, 'לה':9, 'סי':11 };
  const BASE_KEYS = Object.keys(BASES).sort((a, b) => b.length - a.length);
  function pcFromName(name){
    if (typeof name !== 'string') return null;
    const n = name.trim();
    for (const b of BASE_KEYS){
      if (!n.startsWith(b)) continue;
      const acc = n.slice(b.length);
      if (!/^[#♯b♭]*$/.test(acc)) continue;
      let pc = BASES[b];
      for (const ch of acc) pc += (ch === '#' || ch === '♯') ? 1 : -1;
      return mod12(pc);
    }
    return null;
  }

  /* ---------- Positions ---------- */
  function normCfg(cfg = {}){
    const tuning = cfg.tuning || STANDARD;
    const lo = Math.max(0, cfg.lo == null ? 0 : cfg.lo);
    const hi = Math.min(FRETS, cfg.hi == null ? FRETS : cfg.hi);
    const strings = (cfg.strings ? [...cfg.strings] : [0, 1, 2, 3, 4, 5]).filter(s => s >= 0 && s < tuning.length).sort();
    return { tuning, lo, hi, strings, pool: cfg.pool === 'all' ? 'all' : 'nat', choices: cfg.choices || 0 };
  }
  // Every place a pitch class sounds within the allowed strings and frets (open strings included when lo = 0).
  function positionsOf(pc, cfg){
    const c = normCfg(cfg), out = [];
    for (const s of c.strings) for (let f = c.lo; f <= c.hi; f++)
      if (pcAt(s, f, c.tuning) === mod12(pc)) out.push({ s, f });
    return out;
  }
  function poolPcs(cfg){
    const c = normCfg(cfg);
    return (c.pool === 'all' ? ALL_PCS : NATURAL_PCS).filter(pc => positionsOf(pc, c).length > 0);
  }

  /* ---------- Octaves ---------- */
  const OCTAVE_RULES = [
    { id:'6-4', from:6, to:4, octaves:1 },
    { id:'5-3', from:5, to:3, octaves:1 },
    { id:'4-2', from:4, to:2, octaves:1 },
    { id:'3-1', from:3, to:1, octaves:1 },
    { id:'6-1', from:6, to:1, octaves:2 },
  ];
  // Fret offset for a rule, derived from the tuning (standard tuning: +2, +2, +3, +3, 0).
  const ruleOffset = (rule, tuning = STANDARD) =>
    tuning[stringIndex(rule.from)] + 12 * rule.octaves - tuning[stringIndex(rule.to)];
  const semitones = (a, b, tuning = STANDARD) => midiAt(b.s, b.f, tuning) - midiAt(a.s, a.f, tuning);
  const isOctave = (a, b, tuning = STANDARD) => { const d = semitones(a, b, tuning); return d !== 0 && d % 12 === 0; };
  // Pairs of positions of one note joined by the chosen rules, both ends inside the fret range.
  function octaveLinks(pc, ruleIds, cfg){
    const c = normCfg(cfg), out = [];
    for (const rule of OCTAVE_RULES){
      if (ruleIds && !ruleIds.includes(rule.id)) continue;
      const a = stringIndex(rule.from), b = stringIndex(rule.to), off = ruleOffset(rule, c.tuning);
      for (let f = c.lo; f <= c.hi; f++){
        if (pcAt(a, f, c.tuning) !== mod12(pc)) continue;
        const g = f + off;
        if (g >= c.lo && g <= c.hi) out.push({ rule: rule.id, a: { s:a, f }, b: { s:b, f:g } });
      }
    }
    return out;
  }

  /* ---------- Exercises ---------- */
  const pick = (arr, rng) => arr[Math.floor(rng() * arr.length) % arr.length];
  function choicesFor(pc, cfg, rng = Math.random){
    const c = normCfg(cfg);
    const pool = c.pool === 'all' ? ALL_PCS.slice() : NATURAL_PCS.slice();
    if (!pool.includes(pc)) pool.push(pc);
    let list = pool;
    if (c.choices && c.choices < pool.length){
      const others = pool.filter(p => p !== pc);
      for (let i = others.length - 1; i > 0; i--){ const j = Math.floor(rng() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
      list = [pc, ...others.slice(0, c.choices - 1)];
    }
    return list.sort((a, b) => a - b);
  }
  // type: 'find' (tap one position), 'findAll' (tap every position), 'guess' (name the marked position).
  function makeExercise(type, cfg, rng = Math.random, prev = null){
    const c = normCfg(cfg);
    const pcs = poolPcs(c);
    if (!pcs.length) return null;
    if (type === 'guess'){
      let spots = [];
      for (const pc of pcs) spots = spots.concat(positionsOf(pc, c));
      if (prev && prev.pos && spots.length > 1) spots = spots.filter(p => key(p) !== key(prev.pos));
      const pos = pick(spots, rng), pc = pcAt(pos.s, pos.f, c.tuning);
      return { type, pc, pos, choices: choicesFor(pc, c, rng) };
    }
    const cands = prev && pcs.length > 1 ? pcs.filter(p => p !== prev.pc) : pcs;
    const pc = pick(cands, rng);
    return { type: type === 'findAll' ? 'findAll' : 'find', pc, targets: positionsOf(pc, c) };
  }
  const isTarget = (ex, pos) => ex.targets.some(t => t.s === pos.s && t.f === pos.f);
  const checkFind = (ex, pos) => isTarget(ex, pos);
  // found: Set of "s-f" keys already found. Returns hit | again (already found) | miss, plus done.
  function checkFindAll(ex, found, pos){
    const k = key(pos);
    if (!isTarget(ex, pos)) return { result:'miss', done: found.size >= ex.targets.length };
    if (found.has(k)) return { result:'again', done: found.size >= ex.targets.length };
    return { result:'hit', done: found.size + 1 >= ex.targets.length };
  }
  // answer: a pitch class or a note name in any notation; enharmonic spellings count as the same note.
  function checkGuess(ex, answer){
    const pc = typeof answer === 'number' ? mod12(answer) : pcFromName(answer);
    return pc === ex.pc;
  }

  return { STANDARD, FRETS, NATURAL_PCS, ALL_PCS, mod12, isNatural, stringNumber, stringIndex, midiAt, pcAt, key,
           pcFromName, normCfg, positionsOf, poolPcs, OCTAVE_RULES, ruleOffset, semitones, isOctave, octaveLinks,
           choicesFor, makeExercise, checkFind, checkFindAll, checkGuess };
});
