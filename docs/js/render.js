// A loop as a WAV file, made by the same audio code that plays live (worklet.js), only faster and without a sound card.
// Runs in a worker (render-worker.js) and in Node (tools/out.mjs).
import { everything } from "./wire.js";
export const RATE = 48000;
const FADE = 240;  // 5 ms
export const loopLength = (bpm, bars, rate = RATE) => Math.round(bars*4*60/bpm*rate);

// The loop is played twice and the second time is kept: it begins with the echo of its own end, as a loop should.
// The last 5 ms fade into what came just before the start, so the seam is silent wherever it falls.
export async function render({piece, id, mute, bars}, {bytes, ids}){
  const g = globalThis, rate = RATE, steps = [];
  g.sampleRate = rate; g.currentTime = 0;
  g.AudioWorkletProcessor ??= class { constructor(){ this.port = {}; } };
  let Proc = g.SourSquares; if (!Proc){ g.registerProcessor = (_, c) => g.SourSquares = c; await import("./worklet.js"); Proc = g.SourSquares; }
  const p = new Proc(), send = data => p.port.onmessage({data});
  p.port.postMessage = m => { if (m.type === "tele") steps.push(...m.steps); };
  await p.port.onmessage({data:{type:"init", bytes}});
  everything(ids, piece, id, mute).forEach(send); send({type:"play"});
  const len = loopLength(piece.bpm, bars), L = new Float32Array(2*len + 8192), R = new Float32Array(L.length), l = new Float32Array(128), r = new Float32Array(128), out = [[l, r]];
  for (let at = 0; at + 128 <= L.length; at += 128){
    g.currentTime = at/rate; p.process([], out); L.set(l, at); R.set(r, at);
    if (p.count === bars*16) p.count = 0;  // the second time starts like the first, also for lanes that do not fit the bar
  }
  const start = Math.round(steps.filter(s => s.n === 0)[1].t*rate);
  return [L, R].map(x => {
    const y = x.slice(start, start + len);
    for (let i = 0; i < FADE; i++){ const w = (i + 1)/FADE; y[len - FADE + i] = y[len - FADE + i]*(1 - w) + x[start - FADE + i]*w; }
    return y;
  });
}

export function wav([L, R], rate = RATE){  // 16 bits, stereo
  const n = L.length, b = new ArrayBuffer(44 + n*4), d = new DataView(b), text = (at, t) => [...t].forEach((c, i) => d.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); d.setUint32(4, 36 + n*4, true); text(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true);
  d.setUint32(24, rate, true); d.setUint32(28, rate*4, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); text(36, "data"); d.setUint32(40, n*4, true);
  for (let i = 0; i < n; i++){ d.setInt16(44 + i*4, Math.round(L[i]*32767), true); d.setInt16(46 + i*4, Math.round(R[i]*32767), true); }
  return b;
}
export const wavName = (piece, id, bars) => `sour-squares-${"ABCD"[id]}-${piece.bpm}bpm-${bars}bar${bars > 1 ? "s" : ""}.wav`;
