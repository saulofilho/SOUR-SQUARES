// node tools/state.mjs: edits, undo, text form
import { broken, squeeze } from "../docs/js/lemon.js";
import { SCALES, Store, clear, euclid, firstPiece, mark, pack, press, setLength, unpack, writeEuclid } from "../docs/js/state.js";
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };
let seed = 7; const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)/4294967296, txt = JSON.stringify;

const s = {g:0, d:0, a:0, s:0}, seen = [];
for (let i = 0; i < 5; i++){ press(s, 3); seen.push(`${s.g}${s.a}${s.s}`); }
ok(seen.join() === "100,110,101,111,000", "press goes note, accent, slide, both, off");
press(s, 2); mark(s, 2, "a"); press(s, 6); ok(s.d === 6 && s.a === 1, "a new place moves the note and keeps its accent");
clear(s); mark(s, 4, "s"); ok(s.g && s.d === 4 && s.s, "slide on a rest makes the note");

let now = 0; const st = new Store(firstPiece(), {limit:50, clock: () => now}), start = txt(st.piece), all = [start];
for (let i = 0; i < 20; i++){ if (st.edit("squeeze", p => squeeze(p.pats[i % 4], 0, rnd))) all.push(txt(st.piece)); }
let good = true; for (let i = all.length - 2; i >= 0; i--){ st.undo(); good &&= txt(st.piece) === all[i]; }
ok(good && st.undo() === null, `${all.length - 1} squeezes undo one by one, back to the start`);
for (let i = 1; i < all.length; i++){ st.redo(); good &&= txt(st.piece) === all[i]; } ok(good && st.redo() === null, "and redo");
const n = st.past.length; for (let i = 0; i < 30; i++){ now += 30; st.edit("cutoff", p => p.k.cut = i/40, "cut"); } ok(st.past.length === n + 1, "a drag is one undo");
now += 2000; st.edit("cutoff", p => p.k.cut = .9, "cut"); ok(st.past.length === n + 2, "a later drag is another");
ok(!st.edit("nothing", p => p.bpm = p.bpm) && st.past.length === n + 2, "an edit that changes nothing leaves no trace");
st.undo(); st.edit("tempo", p => p.bpm = 140); ok(st.future.length === 0, "a new edit drops the redo");
for (let i = 0; i < 80; i++) st.edit("tempo", p => p.bpm = 60 + i); ok(st.past.length === 50, "history stops at its limit");

// The lemon. Rules are not taste, but they catch what is plainly wrong.
const names = "ABCD", none = [0,0,0,0,0,0,0], diff = (a, b) => a.line.filter((s, i) => txt(s) !== txt(b.line[i])).length + a.drums.flat().filter((v, i) => v !== b.drums.flat()[i]).length;
ok(firstPiece().pats.every(p => broken(p, 0) === 0), "the four first patterns break no rule");
let worst = 0, few = 0, big = 0, runs = 0; const ends = new Set();
SCALES.forEach((_, sc) => firstPiece().pats.forEach(p0 => { for (let r = 0; r < 25; r++){ const p = structuredClone(p0), from = broken(p, sc);
  for (let i = 0; i < 20; i++){ const b = structuredClone(p), done = squeeze(p, sc, rnd); if (done.length < 3) few++; const d = diff(b, p); if (!d || d > 6) big++; worst = Math.max(worst, broken(p, sc) - from); }
  runs++; ends.add(txt(p)); } }));
ok(worst === 0, `${runs} runs of 20 squeezes: no rule newly broken`); ok(few === 0 && big === 0, "every squeeze makes three changes, and only small ones"); ok(ends.size === runs, "every run ends somewhere else");
let safe = true; for (let m = 0; m < 128; m++){ const kept = none.map((_, i) => !!(m >> i & 1)), p = firstPiece().pats[m % 4], b = structuredClone(p); for (let i = 0; i < 20; i++) squeeze(p, 0, rnd, kept);
  if (kept[0] && txt(p.line) !== txt(b.line)) safe = false; kept.slice(1).forEach((k, i) => { if (k && txt(p.drums[i]) !== txt(b.drums[i])) safe = false; }); if (txt(p.len) !== txt(b.len)) safe = false; }
ok(safe, "all 128 ways to protect parts hold for 20 squeezes; lengths never change");
const odd = firstPiece().pats[0]; odd.line.forEach(s => Object.assign(s, {g:1, d:7, a:1, s:1})); const was = broken(odd, 0); let up = false, last = was; for (let i = 0; i < 40; i++){ squeeze(odd, 0, rnd); const b = broken(odd, 0); if (b > last) up = true; last = b; } ok(!up && was > 0, "a strange pattern still works, and never gets stranger");
const empty = firstPiece().pats[0]; empty.line.forEach(clear); empty.drums.forEach(l => l.fill(0)); for (let i = 0; i < 20; i++) squeeze(empty, 0, rnd); ok(empty.line.filter(s => s.g).length >= 3, "from nothing it finds a line");
const q = firstPiece().pats[0], lane = txt(q.drums[3]); setLength(q, 3, 5); setLength(q, 3, 99); ok(q.len[3] === 16 && txt(q.drums[3]) === lane, "a lane made short grows back with its hits"); setLength(q, 3, 0); ok(q.len[3] === 2, "and is never under 2 steps");

ok([[3,8,"10010010"], [4,16,"1000100010001000"], [0,5,"00000"], [5,5,"11111"]].every(([k, m, t]) => euclid(k, m, 0).join("") === t), "known Euclid rings");
let even = true; for (let m = 2; m <= 16; m++) for (let k = 1; k <= m; k++) for (let r = 0; r < m; r++){ const e = euclid(k, m, r), at = e.flatMap((v, i) => v ? [i] : []), gap = at.map((v, i) => (at[(i+1) % k] - v + m - 1) % m + 1); even &&= at.length === k && Math.max(...gap) - Math.min(...gap) <= 1; }
ok(even, "every ring has its hits, as even as they can be");
const p = firstPiece(); writeEuclid(p.pats[2], 5, euclid(5, 13, 2)); squeeze(p.pats[0], 0, rnd); p.k.cut = .37;
const back = unpack(pack(p, 2)); ok(back.cur === 2 && pack(back.piece, 2) === pack(p, 2) && back.piece.pats[2].len[5] === 13, "text form goes there and back");
const t = pack(p, 0); let threw = 0, wrong = 0;
for (let i = 0; i < 20000; i++){ const at = Math.floor(rnd()*t.length), c = String.fromCharCode(32 + rnd()*95); const m = rnd() < .5 ? t.slice(0, at) : t.slice(0, at) + c + t.slice(at + 1);
  try { const u = unpack(m); if (u && pack(u.piece, u.cur).length > t.length + 8) wrong++; if (u && !(u.piece.bpm >= 60 && u.piece.bpm <= 180)) wrong++; } catch { threw++; } }
ok(!threw && !wrong, "20,000 damaged texts: refused or valid, never a crash");
process.exit(bad ? 1 : 0);
