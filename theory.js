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

  /* ---------- Chord shapes ---------- */
  // Playable voicings of a chord along the neck. For each 4-fret window (the first one includes open strings) the best
  // shape is chosen: one note per string, played strings contiguous, root in the bass, every chord tone present
  // (the fifth may be dropped from 4-note chords), at most 4 fingers (a barre on the lowest fret counts as one).
  // Returns [{ frets:[f or null per string index 0..5], lo, hi }] sorted by position.
  function chordVoicings(root, ints, opts = {}){
    const tuning = opts.tuning || STANDARD, maxF = opts.frets == null ? FRETS : opts.frets, span = opts.span || 3;
    const pcs = ints.map(i => mod12(root + i));
    const fifth = ints.includes(7) ? mod12(root + 7) : -1;
    const required = pcs.filter(pc => !(pcs.length > 3 && pc === fifth));
    const minStrings = Math.min(4, Math.max(3, pcs.length));
    const score = v => {
      const played = []; v.forEach((f, s) => { if (f != null) played.push(s); });
      if (played.length < (pcs.length <= 2 ? 2 : 3)) return -Infinity;
      if (played[played.length - 1] - played[0] + 1 !== played.length) return -Infinity;      // no muted string in between
      if (mod12(tuning[played[0]] + v[played[0]]) !== mod12(root)) return -Infinity;           // root in the bass
      const have = new Set(played.map(s => mod12(tuning[s] + v[s])));
      if (!required.every(pc => have.has(pc))) return -Infinity;
      const fretted = played.map(s => v[s]).filter(f => f > 0);
      let fingers = 0, stretch = 0;
      if (fretted.length){
        const mn = Math.min(...fretted);
        fingers = fretted.filter(f => f > mn).length + 1;
        stretch = Math.max(...fretted) - mn;
      }
      if (fingers > 4) return -Infinity;
      const oddOpen = v[played[0]] > 0 && v[played[0] + 1] === 0 ? 25 : 0;                  // fretted bass with an open string right above it
      return -oddOpen + played.length * 10 + (played.length >= minStrings ? 5 : 0) + (played[played.length - 1] === tuning.length - 1 ? 3 : 0) - fingers - stretch;
    };
    const found = [];
    for (let w = 0; w + span <= maxF; w++){
      const lo = w === 0 ? 0 : w, hi = w + span;
      const opt = tuning.map(o => { const a = [null]; for (let f = lo; f <= hi; f++) if (pcs.includes(mod12(o + f))) a.push(f); return a; });
      let best = null, bestScore = -Infinity;
      const cur = new Array(tuning.length);
      (function rec(s){
        if (s === tuning.length){ const sc = score(cur); if (sc > bestScore){ bestScore = sc; best = cur.slice(); } return; }
        for (const f of opt[s]){ cur[s] = f; rec(s + 1); }
      })(0);
      if (best) found.push(best);
    }
    // drop duplicates and shapes contained in a fuller shape
    const uniq = [];
    for (const v of found) if (!uniq.some(u => u.join() === v.join())) uniq.push(v);
    const contains = (big, small) => small.every((f, s) => f == null || big[s] === f);
    const kept = uniq.filter(v => !uniq.some(u => u !== v && contains(u, v) && u.filter(f => f != null).length > v.filter(f => f != null).length));
    return kept.map(v => {
      const fr = v.filter(f => f != null && f > 0);
      return { frets: v, lo: fr.length ? Math.min(...fr) : 0, hi: fr.length ? Math.max(...fr) : 0 };
    }).sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  }

  return { chordVoicings, STANDARD, FRETS, NATURAL_PCS, ALL_PCS, mod12, isNatural, stringNumber, stringIndex, midiAt, pcAt, key,
           pcFromName, normCfg, positionsOf, poolPcs, OCTAVE_RULES, ruleOffset, semitones, isOctave, octaveLinks,
           choicesFor, makeExercise, checkFind, checkFindAll, checkGuess };
});
