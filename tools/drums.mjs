// node tools/drums.mjs: every drum alone, in numbers. Ears decide; this catches what is plainly wrong.
globalThis.sampleRate = 48000; globalThis.currentTime = 0; let P;
globalThis.AudioWorkletProcessor = class { constructor(){ this.port = {}; } }; globalThis.registerProcessor = (_, c) => P = c;
await import(new URL("../docs/js/worklet.js", import.meta.url));
const SR = 48000, NAMES = ["kick", "snare", "clap", "hat", "open", "tom"];
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };
const make = () => new P().drums;
const play = (d, sec) => Float64Array.from({length: sec*SR | 0}, () => d.sample());
const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), rms = x => Math.sqrt(x.reduce((s, v) => s + v*v, 0)/x.length);
const jump = x => { let m = 0; for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i-1])); return m; };
const length = x => { const p = peak(x)*.0316; let l = 0; x.forEach((v, i) => { if (Math.abs(v) > p) l = i; }); return l/SR*1000; };
// Loudness as the ear weighs it (roughly A-weighting), over the first 100 ms: comparing a kick with a hat needs it.
const heard = x => { const n = 4096; let s = 0; for (let b = 2; b < n/2; b += b < 100 ? 1 : 5){ let re = 0, im = 0; for (let i = 0; i < n; i++){ re += x[i]*Math.cos(TAU*b*i/n); im += x[i]*Math.sin(TAU*b*i/n); }
  const f = b*SR/n, f2 = f*f, A = 1.2589*12194**2*f2*f2/((f2 + 20.6**2)*Math.sqrt((f2 + 107.7**2)*(f2 + 737.9**2))*(f2 + 12194**2)); s += (re*re + im*im)*A*A*(b < 100 ? 1 : 5); } return 10*Math.log10(2*s/n/n); };
const TAU = 2*Math.PI;
// The order we want in the mix: snare and clap lead, open hat and tom under them, closed hat behind.
// The kick reads low because the ear hears little down there; its weight is checked by its peak.
const RANGE = {kick:[-31,-21], snare:[-23,-18], clap:[-23,-18], hat:[-34,-28], open:[-27,-21], tom:[-29,-24]};
const row = NAMES.map((n, k) => { const d = make(); d.hit(k, false); const x = play(d, 2.2), e = make(); e.hit(k, true); const y = play(e, 2.2); return {n, peak:peak(x), len:length(x), db:heard(x), acc:heard(y) - heard(x), dc:Math.abs(x.reduce((a, b) => a + b, 0))/SR, end:Math.abs(x.at(-1)), acP:peak(y)}; });
row.forEach(r => console.log(`     ${r.n.padEnd(6)} peak ${r.peak.toFixed(2)}  heard ${r.db.toFixed(1).padStart(5)} dB  accent +${r.acc.toFixed(1)} dB  length ${Math.round(r.len)} ms`));
ok(row.every(r => r.db >= RANGE[r.n][0] && r.db <= RANGE[r.n][1]) && row[0].peak > .45, "levels sit in their range"); ok(row.every(r => r.acc > 2 && r.acc < 7), "accents are clear, not a jump");
ok(row.every(r => r.acP < 1 && r.end === 0 && r.dc < .003), "no voice over full scale, all end, no offset");
// Hit again in the middle of the sound: no bigger step than a fresh hit makes (or the kick's own steepest slope).
const clean = [0, 5].every(k => { const d = make(); d.hit(k, true); const fresh = jump(play(d, .3)); let worst = 0; for (let at = .02; at < .12; at += .0031){ const e = make(); e.hit(k, true); play(e, at); const l = e.v[k].last; e.hit(k, true); const x = play(e, .01); worst = Math.max(worst, Math.abs(x[0] - l), jump(x)); } return worst < fresh*1.6; });
ok(clean, "hitting again in mid-sound does not click");
const d = make(); d.hit(4, true); const open = play(d, .03), before = rms(open.slice(-480)); d.hit(3, false); play(d, .15); const after = rms(play(d, .02)); ok(after < before*.02, "the closed hat silences the open one");
process.exit(bad ? 1 : 0);
