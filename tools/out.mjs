// node tools/out.mjs [out.wav]: the WAV, the MIDI clock and the game controller, without a browser.
import { readFileSync, writeFileSync } from "node:fs";
import { Clock } from "../docs/js/clock.js"; import { Pad } from "../docs/js/pad.js"; import { RATE, loopLength, render, wav } from "../docs/js/render.js"; import { firstPiece, setLength } from "../docs/js/state.js"; import { everything } from "../docs/js/wire.js";
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };
const dir = new URL("../docs/", import.meta.url), core = {bytes: readFileSync(new URL("wasm/acid-engineer.wasm", dir)), ids: JSON.parse(readFileSync(new URL("js/param-ids.json", dir)))};
const none = [0,0,0,0,0,0].map(() => false), piece = firstPiece(), make = (o = {}) => render({piece, id:0, mute:none, bars:1, ...o}, core);
const t0 = performance.now(), four = await make({bars:4}), took = performance.now() - t0, one = await make();
ok(four[0].length === loopLength(134, 4) && one[0].length === Math.round(4*60/134*RATE), `length is exact: 4 bars at 134 bpm are ${four[0].length} samples (made in ${Math.round(took)} ms)`);
const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); ok(four.every(c => peak(c) > .3 && peak(c) < .9 && c.every(Number.isFinite)), "loud enough, no clipping");
ok((await make()).every((c, i) => c.every((v, j) => v === one[i][j])), "the same piece gives the same file");
// The seam: around the wrap, no step from sample to sample is bigger than the loop makes elsewhere.
let seams = 0, tried = 0; for (const [id, bpm, bars] of [[0,134,1], [0,97,2], [1,60,1], [2,180,2], [3,121,1]]) for (const quiet of [false, true]){
  const p = firstPiece(); p.bpm = bpm; if (id === 2) setLength(p.pats[2], 3, 5); const [x] = await make({piece:p, id, bars, mute: none.map(() => quiet)}), n = x.length, w = Float32Array.from({length:600}, (_, i) => x[(n - 300 + i) % n]);
  const step = a => { let m = 0; for (let i = 1; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - a[i-1])); return m; }; tried++; if (step(w.slice(0, 301)) > step(x)*1.02) seams++; }
ok(!seams, `${tried} loops run from end to start without a click`);
// Against the live code, played in real order: the second time round, before the last 5 ms.
{ const P = globalThis.SourSquares, p = new P(), steps = []; p.port.postMessage = m => m.steps && steps.push(...m.steps); await p.port.onmessage({data:{type:"init", bytes:core.bytes}}); [...everything(core.ids, piece, 0, none), {type:"play"}].forEach(data => p.port.onmessage({data}));
  const L = []; for (let b = 0; b*128 < 2.2*one[0].length; b++){ const l = new Float32Array(128), r = new Float32Array(128); globalThis.currentTime = b*128/RATE; p.process([], [[l, r]]); L.push(...l); }
  const s = Math.round(steps.find(e => e.n === 16).t*RATE); ok(one[0].slice(0, -240).every((v, i) => v === L[s + i]), "sample for sample what the page plays"); }
const file = wav(one), d = new DataView(file); ok(file.byteLength === 44 + one[0].length*4 && d.getUint32(24, true) === 48000 && d.getUint32(40, true) === one[0].length*4 && d.getInt16(44 + 4000, true) === Math.round(one[0][1000]*32767), "a correct 16-bit stereo WAV");
{ const two = new Uint8Array(wav(await make({bars:2}))); let h = 2166136261; for (const b of two) h = Math.imul(h ^ b, 16777619); ok(`${two.length},${h >>> 0}` === "687804,2314827368", "the first piece, two bars, still sounds as it did (a change here is a change of sound; then update webkit.swift too)"); }
if (process.argv[2]) writeFileSync(process.argv[2], Buffer.from(file));

// The clock, against an audio clock that is read unevenly and a page that is late.
const play = (bpms, {late = 0, from = 0} = {}) => { const sent = [], c = new Clock(), out = {send: (b, at) => sent.push([b[0], at])}; let t = 5, seed = 1; const truth = [], wall = x => 1000 + x*1000 + ((seed = seed*16807 % 2147483647)/2147483647 - .5)*6;
  if (!from){ c.use(out); c.start(t, bpms[0], wall); }
  bpms.forEach((b, n) => { truth.push(1000 + t*1000); if (n === from && from) c.use(out); c.step(n, t + 0, b, wall); t += 15/b; }); return {sent, truth, c}; };
{ const {sent, truth, c} = play(Array(400).fill(134)), ticks = sent.filter(s => s[0] === 0xF8).map(s => s[1]);
  ok(sent[0][0] === 0xFA && sent[1][0] === 0xF8 && sent.filter(s => s[0] === 0xFA).length === 1, "one Start, right before the first tick"); ok(ticks.length === 401*6, `24 ticks a beat: ${ticks.length} for 400 steps and one ahead`);
  const off = truth.map((t, n) => Math.abs(ticks[n*6] - t)), worst = Math.max(...off), gaps = ticks.slice(1).map((t, i) => t - ticks[i]), want = 60000/134/24; ok(worst < 4 && Math.max(...gaps.map(g => Math.abs(g - want))) < 2, `never ${worst.toFixed(1)} ms from the step, with 3 ms of noise in the reading; gaps within ${Math.max(...gaps.map(g => Math.abs(g - want))).toFixed(1)} ms`);
  c.stop(); ok(sent.at(-1)[0] === 0xFC, "Stop at the end"); c.stop(); ok(sent.filter(s => s[0] === 0xFC).length === 1, "and only one"); }
{ const {sent, truth} = play([...Array(40).fill(100), ...Array(60).fill(160)]), ticks = sent.filter(s => s[0] === 0xF8).map(s => s[1]); ok(ticks.every((t, i) => !i || t >= ticks[i-1]) && Math.abs(ticks[80*6] - truth[80]) < 5 && ticks.length === 101*6, "a new tempo: no tick lost, none out of order, back in time"); }
{ const {sent, truth} = play(Array(64).fill(120), {from:20}); ok(sent[0][0] === 0xFA && Math.abs(sent[1][1] - truth[32]) < 5, "plugged in while playing, it starts on the next bar"); }
{ const c = new Clock(); c.use({send(){ throw new Error("gone"); }}); c.start(1, 120, t => t*1000); ok(c.out === null, "a cable pulled out stops nothing else"); }

// The controller.
const pad = (on = [], axes = [0,0,0,0], index = 0) => ({index, axes, buttons: Array.from({length:17}, (_, i) => ({pressed:on.includes(i), value:on.includes(i) ? 1 : 0}))}), p = new Pad();
ok(!p.read(null, 0) && p.read(pad([9]), 0).did.length === 0 && p.read(pad([9]), 16).did.length === 0, "a button held while plugging in is not a press"); p.read(pad(), 32);
ok(p.read(pad([0]), 48).did.join() === "press" && !p.read(pad([0]), 64).did.length && !p.read(pad([0]), 2000).did.length, "a button counts once"); p.read(pad(), 2016);
let n = 0; for (let t = 3000; t <= 4000; t += 10) n += p.read(pad([15]), t).did.length; ok(n === 9, `an arrow held for a second moves ${n} times`);
p.read(pad(), 5000); ok(p.read(pad([], [.15, -.1, .19, 0]), 5016).turn.every(v => v === 0), "a stick at rest turns nothing"); let sum = 0; for (let t = 5032; t < 6032; t += 16) sum += p.read(pad([], [0, -1, 0, 0]), t).turn[1]; ok(sum > .6 && sum < .8, `a stick pushed up turns a control by ${sum.toFixed(2)} in a second`);
ok(p.read({index:0, axes:[], buttons:[]}, 7000).did.length === 0, "an odd controller does no harm");
process.exit(bad ? 1 : 0);
