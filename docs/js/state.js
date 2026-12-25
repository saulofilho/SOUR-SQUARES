// SOUR SQUARES state: the piece, its history and its text form. No page, no sound: tools/state.mjs tests it alone.
export const LANES = ["kick", "snare", "clap", "hat", "open", "tom"];
export const SCALES = [[0,3,5,7,10,12,15,17], [0,1,3,5,7,8,10,12], [0,1,3,6,7,12,13,18]];
// id, label, parameter of the core (null: ours), min, max, logarithmic, unit. The piece keeps 0..1 for each.
export const KNOBS = [
  ["cut", "Cutoff", "filter.cutoff", 60, 3000, true, "Hz"], ["res", "Reso", "filter.res", 0, 24, false, "dB"],
  ["env", "Envelope", "filter.env", 0, 1], ["dec", "Decay", "filter.decay", .05, 1.2, true, "s"],
  ["acc", "Accent", "amp.accent", 0, 1], ["drv", "Drive", "amp.drive", 0, 1],
  ["echo", "Echo", "send.level", 0, .8], ["pump", "Pump", null, 0, 1]];
export const real = ([, , , lo, hi, log], v) => log ? lo*Math.pow(hi/lo, v) : lo + (hi - lo)*v;
const NOTES = ["A", "A#", "B", "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#"];
export const noteName = (scale, d) => { const n = SCALES[scale][d]; return NOTES[n % 12] + (n < 3 ? 1 : n < 15 ? 2 : 3); };  // 0 is A1
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* A pattern as text. Line: "." rest or 0-7, and its marks "." "a"ccent "s"lide "b"oth. Drums: "." "x" hit "X" accent. */
export const pattern = (notes, marks, rows, len = LANES.map(() => 16)) => ({
  line: [...notes].map((c, i) => ({g: c === "." ? 0 : 1, d: c === "." ? 0 : +c, a: "ab".includes(marks[i]) ? 1 : 0, s: "sb".includes(marks[i]) ? 1 : 0})),
  drums: rows.map(r => [...r].map(c => ".xX".indexOf(c))), len: [...len]});
export const firstPiece = () => ({
  bpm: 134, scale: 0,
  k: {cut:.46, res:.72, env:.6, dec:.5, acc:.8, drv:.35, echo:.22, pump:.45},
  pats: [
    pattern("00503.0720.45.07", "a.s...b...s.a..s", ["X...X...X...X...", "................", "....x.......x..x", "x.xxx.xxx.xxx.xx", "..x...x...x...x.", "......x...x....."]),
    pattern("0.0.7.0.3.0.5.4.", "a...b...a...s.b.", ["X...X...X...X.x.", "....X.......X...", "................", "xxxxxxxxxxxxxxxx", "..x...x...x...x.", "................"]),
    pattern("0000500030007642", "a..sb...a..sb.s.", ["X..x..X...x.X...", "....X..x.x..X...", "................", "x.x.x.x.x.x.x.x.", "..............x.", "...x......x....."]),
    pattern("0.....0...3.....", "s.....a...b.....", ["X.......X.......", "................", "....X.......X...", "..x...x...x...x.", "................", "...x..x..x......"])]});

/* ---------- edits ---------- */
export const kind = s => !s.g ? "off" : s.a && s.s ? "accent and slide" : s.a ? "accent" : s.s ? "slide" : "note";
// A new place moves the note; the same place goes note, accent, slide, both, off.
export function press(s, d){
  if (!s.g) Object.assign(s, {g:1, d, a:0, s:0});
  else if (s.d !== d) s.d = d;
  else if (!s.a && !s.s) s.a = 1;
  else if (s.a && !s.s) Object.assign(s, {a:0, s:1});
  else if (!s.a) s.a = 1;
  else clear(s);
}
export const clear = s => Object.assign(s, {g:0, a:0, s:0});
export function mark(s, d, which){ if (s.g) s[which] ^= 1; else Object.assign(s, {g:1, d, a:0, s:0, [which]:1}); }  // on a rest it also makes the note
export const euclid = (k, n, turn) => Array.from({length:n}, (_, i) => ((i + n - turn % n) % n * k) % n < k ? 1 : 0);
export function writeEuclid(p, target, hits){
  if (target === "line") p.line.forEach((s, i) => { hits[i % hits.length] ? s.g = 1 : clear(s); });
  else { p.len[target] = hits.length; p.drums[target] = Array.from({length:16}, (_, i) => hits[i] ? (i ? 1 : 2) : 0); }
}
export function squeeze(p, random){  // about three small changes, never the kick; says what it did
  const pick = a => a[Math.floor(random()*a.length)], done = [];
  for (let n = 0; n < 3; n++){
    const i = Math.floor(random()*16), s = p.line[i];
    switch (pick(["note", "note", "accent", "slide", "rest", "drum"])){
      case "note": s.g = 1; s.d = pick([0,0,0,1,2,3,4,5,5,6,7]); done.push("note " + (i+1)); break;
      case "accent": s.g = 1; s.a ^= 1; done.push("accent " + (i+1)); break;
      case "slide": s.g = 1; s.s ^= 1; done.push("slide " + (i+1)); break;
      case "rest": if (i % 4){ s.g ? clear(s) : s.g = 1; done.push((s.g ? "note " : "rest ") + (i+1)); } break;
      default: { const k = 1 + Math.floor(random()*5), at = i % p.len[k]; p.drums[k][at] = p.drums[k][at] ? 0 : 1; done.push(LANES[k] + " " + (at+1)); }
    }
  }
  return done;
}

/* ---------- history ---------- */
// The piece is about 5 KB, so a step back is simply the whole piece from before.
export class Store {
  constructor(piece, {limit = 200, clock = () => Date.now()} = {}){ this.piece = piece; this.past = []; this.future = []; this.limit = limit; this.clock = clock; this.onchange = null; }
  // tag: edits with the same tag less than a second apart are one step (a drag, a held arrow key).
  edit(label, change, tag = null){
    const before = JSON.stringify(this.piece); change(this.piece);
    if (JSON.stringify(this.piece) === before) return false;
    const top = this.past.at(-1), at = this.clock();
    if (tag && top?.tag === tag && at - top.at < 1000) top.at = at;
    else { this.past.push({label, tag, at, before}); if (this.past.length > this.limit) this.past.shift(); }
    this.future = []; this.onchange?.(); return true;
  }
  #move(from, to){
    const h = from.pop(); if (!h) return null;
    to.push({label: h.label, tag: null, at: 0, before: JSON.stringify(this.piece)});
    this.piece = JSON.parse(h.before); this.onchange?.(); return h.label;
  }
  undo(){ return this.#move(this.past, this.future); }
  redo(){ return this.#move(this.future, this.past); }
}

/* ---------- the piece as text: links and the saved session ---------- */
export function pack(piece, cur){
  const pats = piece.pats.map(p => [p.line.map(s => s.g ? s.d : ".").join(""), p.line.map(s => s.g ? ".asb"[s.a + 2*s.s] : ".").join(""),
    ...p.drums.map((l, k) => l.map(v => ".xX"[v]).join("") + p.len[k].toString(17))].join("~"));
  return ["1", piece.bpm, piece.scale, cur, KNOBS.map(k => Math.round(piece.k[k[0]]*100)).join("-"), ...pats].join("_");
}
export function unpack(text){  // {piece, cur}, or null if anything at all is odd
  const [v, bpm, scale, cur, k, ...ps] = String(text).split("_"), int = (t, lo, hi) => /^\d{1,3}$/.test(t ?? "") && +t >= lo && +t <= hi;
  const ks = (k ?? "").split("-");
  if (v !== "1" || !int(bpm, 60, 180) || !int(scale, 0, SCALES.length - 1) || !int(cur, 0, 3) || ks.length !== KNOBS.length || !ks.every(x => int(x, 0, 100)) || ps.length !== 4) return null;
  const pats = [];
  for (const t of ps){
    const [n, m, ...d] = t.split("~");
    if (!/^[.0-7]{16}$/.test(n) || !/^[.asb]{16}$/.test(m ?? "") || d.length !== LANES.length || !d.every(l => /^[.xX]{16}[2-9a-g]$/.test(l))) return null;
    pats.push(pattern(n, m, d.map(l => l.slice(0, 16)), d.map(l => parseInt(l[16], 17))));
  }
  return {piece: {bpm:+bpm, scale:+scale, k: Object.fromEntries(KNOBS.map((q, i) => [q[0], ks[i]/100])), pats}, cur:+cur};
}
