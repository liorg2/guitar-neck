// Run: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./theory.js');

// Deterministic RNG for repeatable exercise tests
function seeded(seed){ return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
const NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const nameAt = (stringNo, f) => NAMES[T.pcAt(T.stringIndex(stringNo), f)];

test('open strings are E A D G B E (strings 6 to 1)', () => {
  assert.deepEqual([6, 5, 4, 3, 2, 1].map(n => nameAt(n, 0)), ['E','A','D','G','B','E']);
});

test('known fretted notes', () => {
  assert.equal(nameAt(6, 1), 'F');
  assert.equal(nameAt(6, 3), 'G');
  assert.equal(nameAt(5, 3), 'C');
  assert.equal(nameAt(2, 1), 'C');
  assert.equal(nameAt(3, 2), 'A');
  assert.equal(nameAt(1, 5), 'A');
  assert.equal(nameAt(4, 7), 'A');
});

test('fret 12 repeats the open string one octave up', () => {
  for (let s = 0; s < 6; s++){
    assert.equal(T.pcAt(s, 12), T.pcAt(s, 0));
    assert.equal(T.midiAt(s, 12) - T.midiAt(s, 0), 12);
  }
});

test('positionsOf: every C in frets 0-3, open strings included when in range', () => {
  const c = T.positionsOf(0, { lo:0, hi:3 }).map(p => T.stringNumber(p.s) + ':' + p.f).sort();
  assert.deepEqual(c, ['2:1', '5:3']);
  const e = T.positionsOf(4, { lo:0, hi:3 }).map(p => T.stringNumber(p.s) + ':' + p.f).sort();
  assert.deepEqual(e, ['1:0', '4:2', '6:0']);
  assert.deepEqual(T.positionsOf(4, { lo:1, hi:3 }).map(p => T.stringNumber(p.s) + ':' + p.f), ['4:2']);
});

test('positionsOf respects the selected strings', () => {
  const only6 = T.positionsOf(7, { strings:[0], lo:0, hi:12 });
  assert.deepEqual(only6, [{ s:0, f:3 }]);
});

test('enharmonic names resolve to the same pitch class', () => {
  assert.equal(T.pcFromName('C#'), T.pcFromName('Db'));
  assert.equal(T.pcFromName('C♯'), T.pcFromName('D♭'));
  assert.equal(T.pcFromName('דו♯'), T.pcFromName('רה♭'));
  assert.equal(T.pcFromName('Sol♯'), T.pcFromName('La♭'));
  assert.equal(T.pcFromName('E#'), T.pcFromName('F'));
  assert.equal(T.pcFromName('Cb'), T.pcFromName('B'));
  assert.equal(T.pcFromName('Bb'), 10);
  assert.equal(T.pcFromName('סול'), 7);
  assert.equal(T.pcFromName('H'), null);
});

test('octave rule offsets match the table (+2, +2, +3, +3, 0)', () => {
  const got = Object.fromEntries(T.OCTAVE_RULES.map(r => [r.id, T.ruleOffset(r)]));
  assert.deepEqual(got, { '6-4':2, '5-3':2, '4-2':3, '3-1':3, '6-1':0 });
});

test('every octave link joins the same note exactly 1 or 2 octaves apart', () => {
  for (let pc = 0; pc < 12; pc++){
    const links = T.octaveLinks(pc, null, { lo:0, hi:22 });
    assert.ok(links.length > 0);
    for (const l of links){
      const rule = T.OCTAVE_RULES.find(r => r.id === l.rule);
      assert.equal(T.pcAt(l.a.s, l.a.f), pc);
      assert.equal(T.pcAt(l.b.s, l.b.f), pc);
      assert.ok(T.isOctave(l.a, l.b));
      assert.equal(T.semitones(l.a, l.b), 12 * rule.octaves);
      assert.equal(T.stringNumber(l.a.s), rule.from);
      assert.equal(T.stringNumber(l.b.s), rule.to);
    }
  }
});

test('octave links for E: 6:0 -> 4:2 and 6:0 -> 1:0', () => {
  const links = T.octaveLinks(4, null, { lo:0, hi:3 }).map(l => `${l.rule} ${T.stringNumber(l.a.s)}:${l.a.f}->${T.stringNumber(l.b.s)}:${l.b.f}`);
  assert.ok(links.includes('6-4 6:0->4:2'));
  assert.ok(links.includes('6-1 6:0->1:0'));
  // both ends stay inside the range
  assert.deepEqual(T.octaveLinks(4, ['6-4'], { lo:1, hi:3 }), []);
});

test('octaveLinks only returns the chosen rules', () => {
  const ids = new Set(T.octaveLinks(9, ['4-2'], { lo:0, hi:22 }).map(l => l.rule));
  assert.deepEqual([...ids], ['4-2']);
});

test('isOctave rejects unison and non-octaves', () => {
  assert.equal(T.isOctave({ s:0, f:5 }, { s:1, f:0 }), false);   // same A, unison
  assert.equal(T.isOctave({ s:0, f:0 }, { s:2, f:1 }), false);
  assert.equal(T.isOctave({ s:0, f:0 }, { s:0, f:12 }), true);
});

test('find exercise: targets lie in the chosen strings/frets and validate taps', () => {
  const rng = seeded(7);
  for (let i = 0; i < 200; i++){
    const cfg = { strings:[1, 2, 5], lo:2, hi:7, pool: i % 2 ? 'all' : 'nat' };
    const ex = T.makeExercise('find', cfg, rng);
    assert.ok(ex.targets.length > 0);
    if (cfg.pool === 'nat') assert.ok(T.isNatural(ex.pc));
    for (const t of ex.targets){
      assert.ok(cfg.strings.includes(t.s) && t.f >= 2 && t.f <= 7);
      assert.equal(T.pcAt(t.s, t.f), ex.pc);
      assert.equal(T.checkFind(ex, t), true);
    }
    // same note on a string that is not selected does not count
    const outside = T.positionsOf(ex.pc, { strings:[0, 3, 4], lo:2, hi:7 })[0];
    if (outside) assert.equal(T.checkFind(ex, outside), false);
  }
});

test('find exercise does not repeat the previous note', () => {
  const rng = seeded(3);
  let prev = null;
  for (let i = 0; i < 100; i++){
    const ex = T.makeExercise('find', { lo:0, hi:12 }, rng, prev);
    if (prev) assert.notEqual(ex.pc, prev.pc);
    prev = ex;
  }
});

test('find-all: hits, repeats and misses; done after the last one', () => {
  const ex = { type:'findAll', pc:4, targets: T.positionsOf(4, { lo:0, hi:3 }) };   // 3 E's incl. 2 open strings
  const found = new Set();
  assert.equal(T.checkFindAll(ex, found, { s:0, f:1 }).result, 'miss');
  let r = T.checkFindAll(ex, found, { s:0, f:0 }); assert.deepEqual(r, { result:'hit', done:false }); found.add('0-0');
  assert.equal(T.checkFindAll(ex, found, { s:0, f:0 }).result, 'again');
  r = T.checkFindAll(ex, found, { s:2, f:2 }); assert.equal(r.done, false); found.add('2-2');
  r = T.checkFindAll(ex, found, { s:5, f:0 }); assert.deepEqual(r, { result:'hit', done:true });
});

test('guess exercise: position in range, answer among choices, enharmonic answers accepted', () => {
  const rng = seeded(11);
  for (let i = 0; i < 200; i++){
    const cfg = { strings:[0, 1, 2, 3, 4, 5], lo:0, hi:5, pool:'all', choices: i % 2 ? 4 : 0 };
    const ex = T.makeExercise('guess', cfg, rng);
    assert.equal(T.pcAt(ex.pos.s, ex.pos.f), ex.pc);
    assert.ok(ex.pos.f >= 0 && ex.pos.f <= 5);
    assert.ok(ex.choices.includes(ex.pc));
    assert.equal(new Set(ex.choices).size, ex.choices.length);
    assert.equal(ex.choices.length, cfg.choices || 12);
    assert.equal(T.checkGuess(ex, ex.pc), true);
    assert.equal(T.checkGuess(ex, ex.pc + 1), false);
  }
  const ex = { type:'guess', pc:1 };
  assert.equal(T.checkGuess(ex, 'C#'), true);
  assert.equal(T.checkGuess(ex, 'Db'), true);
  assert.equal(T.checkGuess(ex, 'רה♭'), true);
  assert.equal(T.checkGuess(ex, 'D'), false);
});

test('natural-only pool never asks for sharps/flats', () => {
  const rng = seeded(5);
  for (let i = 0; i < 200; i++){
    const ex = T.makeExercise('guess', { lo:0, hi:12, pool:'nat', choices:4 }, rng);
    assert.ok(T.isNatural(ex.pc));
    assert.ok(ex.choices.every(T.isNatural));
  }
});

test('no exercise when nothing fits the selection', () => {
  // string 1 fret 1 is F only; in the natural pool F exists, so restrict to fret 1 on string 2 (C) with all pcs -> still fine
  assert.ok(T.makeExercise('find', { strings:[5], lo:1, hi:1 }, Math.random));
  // fret 1 on string 6 is F (natural); fret 2 on string 6 is F# -> natural pool has nothing there
  assert.equal(T.makeExercise('find', { strings:[0], lo:2, hi:2, pool:'nat' }, Math.random), null);
});

// Chord shapes: tab string written low E -> high e, 'x' = muted
const tab = v => v.frets.map(f => f == null ? 'x' : String(f)).join(' ');
const shapes = (root, ints) => T.chordVoicings(root, ints).map(tab);

test('C major shapes along the neck include the CAGED forms', () => {
  const c = shapes(0, [0, 4, 7]);
  for (const want of ['x 3 2 0 1 0', 'x 3 5 5 5 3', '8 7 5 5 5 8', '8 10 10 9 8 8', 'x x 10 12 13 12'])
    assert.ok(c.includes(want), want + ' missing from ' + c.join(' | '));
});

test('open chords come first', () => {
  assert.equal(shapes(7, [0, 4, 7])[0], '3 2 0 0 0 3');      // G
  assert.equal(shapes(9, [0, 3, 7])[0], 'x 0 2 2 1 0');      // Am
  assert.equal(shapes(4, [0, 3, 7])[0], '0 2 2 0 0 0');      // Em
  assert.equal(shapes(2, [0, 4, 7])[0], 'x x 0 2 3 2');      // D
  assert.equal(shapes(5, [0, 4, 7])[0], '1 3 3 2 1 1');      // F barre
});

test('every shape is a valid voicing of the chord', () => {
  const chords = [[0,4,7],[0,3,7],[0,4,7,10],[0,4,7,11],[0,3,7,10],[0,5,7],[0,3,6],[0,7]];
  for (let root = 0; root < 12; root++) for (const ints of chords){
    const vs = T.chordVoicings(root, ints);
    assert.ok(vs.length >= 2, `root ${root} ${ints}: only ${vs.length} shapes`);
    const pcs = ints.map(i => (root + i) % 12);
    for (const v of vs){
      const played = v.frets.map((f, s) => f == null ? null : s).filter(s => s != null);
      assert.equal(T.pcAt(played[0], v.frets[played[0]]), root % 12, 'root in bass');
      for (const s of played) assert.ok(pcs.includes(T.pcAt(s, v.frets[s])), 'only chord tones');
      assert.equal(played[played.length - 1] - played[0] + 1, played.length, 'contiguous strings');
      assert.ok(v.hi - v.lo <= 3, 'fits in 4 frets');
    }
    for (let i = 1; i < vs.length; i++) assert.ok(vs[i].lo >= vs[i - 1].lo, 'sorted by position');
  }
});

test('octave exercise: targets are octaves of the marked note on the named string', () => {
  const rng = seeded(21);
  for (let i = 0; i < 200; i++){
    const cfg = { lo:0, hi: 3 + (i % 10), strings:[0,1,2,3,4,5], pool: i % 2 ? 'all' : 'nat' };
    const ex = T.makeExercise('octave', cfg, rng);
    assert.ok(ex.targets.length > 0);
    assert.notEqual(ex.string, ex.pos.s);
    for (const t of ex.targets){
      assert.equal(t.s, ex.string);
      assert.ok(T.isOctave(ex.pos, t));
      assert.ok(t.f >= cfg.lo && t.f <= cfg.hi);
      assert.equal(T.checkFind(ex, t), true);
    }
    // the same note on a different string is not accepted
    const other = T.positionsOf(ex.pc, cfg).find(p => p.s !== ex.string && p.s !== ex.pos.s);
    if (other) assert.equal(T.checkFind(ex, other), false);
  }
});

test('interval exercise: target is exactly the interval above the marked note', () => {
  const rng = seeded(8);
  for (let i = 0; i < 200; i++){
    const easy = i % 2 === 0;
    const cfg = { lo:0, hi:7, pool:'all', choices: easy ? 4 : 0 };
    const ex = T.makeExercise('interval', cfg, rng);
    if (easy) assert.ok(T.EASY_INTERVALS.includes(ex.semi));
    for (const t of ex.targets){
      assert.equal(T.semitones(ex.pos, t), ex.semi);
      assert.equal(T.pcAt(t.s, t.f), ex.pc);
    }
    assert.equal(T.INTERVALS.find(x => x.semi === ex.semi).he, ex.name);
  }
  // fixed case: C on string 5 fret 3, major third -> E (string 4 fret 2 or string 5 fret 7)
  const ex = T.makeExercise('interval', { lo:3, hi:3, strings:[1], pool:'all', intervals:[4] }, Math.random);
  assert.equal(ex, null);   // E is not reachable inside fret 3 on string 5 only
  const ex2 = T.makeExercise('interval', { lo:2, hi:7, strings:[1, 2], pool:'nat', intervals:[4] }, () => 0);
  assert.equal(T.semitones(ex2.pos, ex2.targets[0]), 4);
});

test('weighted pick favours heavier items', () => {
  const rng = seeded(4), counts = { a:0, b:0 };
  for (let i = 0; i < 2000; i++) counts[T.pickWeighted(['a', 'b'], x => x === 'a' ? 9 : 1, rng)]++;
  assert.ok(counts.a > counts.b * 5);
  // smart practice: a note with many mistakes comes up more often in find exercises
  const seen = {};
  for (let i = 0; i < 1000; i++){
    const ex = T.makeExercise('find', { lo:0, hi:12, weightPc: pc => pc === 7 ? 20 : 1 }, rng);
    seen[ex.pc] = (seen[ex.pc] || 0) + 1;
  }
  assert.ok(seen[7] > 500);
});

test('a custom note set (a scale) limits questions and answer choices', () => {
  const rng = seeded(13), pent = [9, 0, 2, 4, 7];        // A minor pentatonic
  for (let i = 0; i < 100; i++){
    const g = T.makeExercise('guess', { lo:5, hi:8, pcs:pent, choices:4 }, rng);
    assert.ok(pent.includes(g.pc)); assert.ok(g.choices.every(pc => pent.includes(pc)));
    const f = T.makeExercise('find', { lo:5, hi:8, pcs:pent }, rng);
    assert.ok(pent.includes(f.pc)); assert.ok(f.targets.every(t => t.f >= 5 && t.f <= 8));
  }
});

test('chord names are parsed from text', () => {
  const P = x => { const r = T.parseChordName(x); return r && NAMES[r.root] + '|' + r.sym; };
  assert.equal(P('C'), 'C|');
  assert.equal(P('Am'), 'A|m');
  assert.equal(P('F#m7'), 'F#|m7');
  assert.equal(P('Bbmaj7'), 'A#|maj7');
  assert.equal(P('Ebm'), 'D#|m');
  assert.equal(P('Csus4'), 'C|sus4');
  assert.equal(P('Gdim'), 'G|dim');
  assert.equal(P('E5'), 'E|5');
  assert.equal(P(' G7 '), 'G|7');
  assert.equal(P('Amin'), 'A|m');
  assert.equal(P('לה m'), 'A|m');
  assert.equal(P('סול7'), 'G|7');
  assert.equal(P('Do'), 'C|');
  assert.equal(P('H7'), null);
  assert.equal(P('C/E'), null);
});

test('triads on three strings: each chord tone once, three inversions up the neck', () => {
  const v = T.triadVoicings(0, [0, 4, 7], [3, 4, 5], 12);          // C major on strings 3-2-1
  assert.ok(v.length >= 3);
  for (const x of v){
    const pcs = [3, 4, 5].map(s => T.pcAt(s, x.frets[s])).sort((a, b) => a - b);
    assert.deepEqual(pcs, [0, 4, 7]);
    assert.ok(x.hi - x.lo <= 3);
  }
  assert.deepEqual(new Set(v.map(x => x.bass)), new Set([0, 4, 7]));  // root position + both inversions
});
