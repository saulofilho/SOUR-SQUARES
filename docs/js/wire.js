// The piece as messages for the audio code. The live sound (audio.js) and the WAV (render.js) both speak through here,
// so they cannot drift apart.
import { KNOBS, SCALES, real } from "./state.js";
export const FIXED = [["send.type", 1], ["send.a", .4], ["send.b", .45], ["send.tone", .45], ["amp.volume", .8]];  // echo: dotted eighths
export const param = (ids, id, v) => ({type:"param", i:ids.indexOf(id), v});
export const wire = (piece, i) => { const p = piece.pats[i]; return {line: p.line.map(s => ({n: SCALES[piece.scale][s.d], g: s.g, a: s.a, s: s.s})), drums: p.drums, len: p.len}; };
export const knob = (ids, k, u) => { const v = real(k, u); return k[2] ? param(ids, k[2], v) : {type:"pump", v}; };
export const everything = (ids, piece, id, mute) => [...FIXED.map(([n, v]) => param(ids, n, v)), {type:"mute", m:mute}, param(ids, "seq.tempo", piece.bpm),
  ...KNOBS.map(k => knob(ids, k, piece.k[k[0]])), {type:"pattern", p:wire(piece, id), id}];
