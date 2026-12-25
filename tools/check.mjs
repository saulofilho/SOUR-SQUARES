// Runs the real worklet without a browser: node tools/check.mjs [out.wav]
import { readFileSync, writeFileSync } from "node:fs";
const SR = 48000, dir = new URL("../docs/", import.meta.url);
globalThis.sampleRate = SR; globalThis.currentTime = 0;
let Proc; const got = [];
globalThis.AudioWorkletProcessor = class { constructor(){ this.port = { postMessage: m => got.push(m) }; } };
globalThis.registerProcessor = (_, c) => Proc = c;
await import(new URL("js/worklet.js", dir));
const ids = JSON.parse(readFileSync(new URL("js/param-ids.json", dir)));
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };

const p = new Proc(), send = m => p.port.onmessage({ data: m });
const line = n => Array.from({ length: 16 }, (_, i) => ({ n, g: 1, a: i % 4 ? 0 : 1, s: i % 5 === 2 ? 1 : 0 }));
const row = f => Array.from({ length: 16 }, (_, i) => f(i));
const A = { line: line(0), drums: [row(i => i % 4 ? 0 : 2), row(() => 0), row(i => i % 8 === 4 ? 1 : 0), row(() => 1), row(() => 0), row(i => i === 0 ? 1 : 0)], len: [16, 16, 16, 16, 16, 5] };
const B = { ...A, line: line(12), drums: A.drums.map(l => l.map(() => 0)) };
await p.port.onmessage({ data: { type: "init", bytes: readFileSync(new URL("wasm/acid-engineer.wasm", dir)) } });
const par = (id, v) => send({ type: "param", i: ids.indexOf(id), v });
par("seq.tempo", 134); par("amp.drive", .9); par("filter.res", 24); par("amp.volume", .8);
send({ type: "pattern", p: A, id: 0 });

const hits = []; let slice = 0; const hit = p.drums.hit.bind(p.drums);
p.drums.hit = (k, a) => { hits.push({ k, step: p.count, at: slice }); hit(k, a); };
const L = [], R = [];
const run = sec => { for (let b = 0; b < sec*SR/128; b++){ const l = new Float32Array(128), r = new Float32Array(128); slice = L.length*128; p.process([], [[l, r]]); L.push(l); R.push(r); currentTime += 128/SR; } };
send({ type: "play" });
const bar = 60/134*4;
run(bar*2.5); send({ type: "queue", p: B, id: 1 }); run(bar*1.5);

const steps = got.filter(m => m.type === "tele").flatMap(m => m.steps), sps = SR*60/134/4;
const err = Math.max(...steps.map(s => Math.abs((s.t - steps[0].t)*SR - s.n*sps)));
ok(steps.length >= 63, `${steps.length} steps in four bars`);
ok(err <= 16, `steps, and so drums, within ${err.toFixed(1)} samples of the grid (limit 16)`);
const tom = hits.filter(h => h.k === 5).map(h => h.step);
ok(tom.every((s, i) => s === i*5), `a 5-step lane repeats every 5 steps: ${tom.slice(0, 5)}`);
ok(Math.max(...hits.map(h => h.step)) === 47, "the queued pattern starts on the bar (last old hit on step 48)");
ok(got.some(m => m.switched === 1), "the page is told about the switch");
const all = Float32Array.from(L.flatMap(x => [...x])); let peak = 0, sum = 0; for (const v of all){ peak = Math.max(peak, Math.abs(v)); sum += v*v; }
ok(Number.isFinite(sum), "no NaN"); ok(peak < .9, `peak ${peak.toFixed(2)}, under .9`);
console.log(`     rms ${Math.sqrt(sum/all.length).toFixed(3)}`);
const t0 = performance.now(), n0 = L.length; run(10); console.log(`     CPU ${((performance.now() - t0)/((L.length - n0)*128/SR*1000)*100).toFixed(1)} % of one core here`);

// Switching at awkward moments. The line is seen through what the core is given; x.ae_set_step is watched.
const given = []; const raw = p.x; p.x = { ...raw, ae_set_step: (i, n, g, a, s) => { given[i] = n; raw.ae_set_step(i, n, g, a, s); } };
const pat = n => ({ ...A, line: line(n), drums: A.drums.map(l => l.map(() => 0)) });
const until = i => { let g = 0; while (!(p.playing && p.count > 0 && raw.ae_last_step() === i) && g++ < 5000) run(.002); };
const restart = () => { send({ type: "stop" }); send({ type: "unqueue" }); send({ type: "queue", p: pat(0), id: 0 }); send({ type: "play" }); };
restart(); until(7); send({ type: "queue", p: pat(5), id: 1 }); send({ type: "pattern", p: pat(2), id: 0 });
ok(p.next?.id === 1 && given[3] === 2, "editing while a switch waits keeps the switch"); until(0); ok(p.id === 1 && given[3] === 5, "and the switch happens");
restart(); until(15); send({ type: "queue", p: pat(5), id: 1 }); ok(given[3] === 5, "a switch asked for during step 16 still makes this bar"); until(0); ok(p.id === 1, "line and drums change together");
restart(); until(3); send({ type: "queue", p: pat(5), id: 1 }); until(15); send({ type: "unqueue" }); until(0); ok(p.id === 0 && given[3] === 0, "a switch called off during step 16 leaves no trace");
restart(); until(3); send({ type: "queue", p: pat(5), id: 1 }); until(15); send({ type: "pattern", p: pat(2), id: 0 }); ok(given[3] === 5, "a late edit does not leak into the next pattern"); until(0);
send({ type: "pattern", p: pat(9), id: 0 }); ok(given[3] === 5, "an edit for a pattern that has gone is ignored");
if (process.argv[2]){ const d = Buffer.alloc(44 + all.length*2); d.write("RIFF", 0); d.writeUInt32LE(36 + all.length*2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(SR, 24); d.writeUInt32LE(SR*2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(all.length*2, 40); all.forEach((v, i) => d.writeInt16LE(v*32767, 44 + i*2)); writeFileSync(process.argv[2], d); }
process.exit(bad ? 1 : 0);
