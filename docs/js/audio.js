// SOUR SQUARES sound, seen from the page: starts the worklet and turns the piece into messages.
import { KNOBS, SCALES, real } from "./state.js";
const here = u => new URL(u, import.meta.url);
const get = async (u, how) => { const r = await fetch(here(u)); if (!r.ok) throw new Error(`${u} ${r.status}`); return r[how](); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const wire = (piece, i) => { const p = piece.pats[i]; return {line: p.line.map(s => ({n: SCALES[piece.scale][s.d], g: s.g, a: s.a, s: s.s})), drums: p.drums, len: p.len}; };

export class Sound {
  constructor(){ this.ctx = null; this.node = null; this.playing = false; this.events = []; this.scope = null; this.onswitch = null; this.onerror = null; this.onhalt = null; this.waking = false; this.rest = 0; this.starting = null; this.sent = {}; }
  // Call inside a click or key press: Safari only opens sound there.
  ready(piece, cur, mute){
    return this.starting ||= this.#start(piece, cur, mute).catch(e => { this.starting = null; this.node = null; this.ctx?.close(); throw e; });
  }
  async #start(piece, cur, mute){
    // iPhone: count as a music player, so the silent switch does not mute us. Only Safari has this.
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch { /* older: the switch mutes */ }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)({latencyHint:"interactive"});
    ctx.resume(); ctx.onstatechange = () => { if (ctx === this.ctx && ctx.state !== "running") this.onhalt?.(); };
    const [bytes, ids] = await Promise.all([get("../wasm/acid-engineer.wasm", "arrayBuffer"), get("param-ids.json", "json"), ctx.audioWorklet.addModule(here("worklet.js"))]);
    this.ids = ids; this.sent = {};
    const node = this.node = new AudioWorkletNode(ctx, "sour-squares", {numberOfInputs:0, outputChannelCount:[2]});
    node.port.onmessage = ({data: m}) => {
      if (m.type !== "tele") return;
      this.scope = m.scope; this.events.push(...m.steps);
      if (this.events.length > 64) this.events.splice(0, this.events.length - 64);  // a hidden tab draws nothing
      if (m.switched != null) this.onswitch?.(m.switched);
    };
    node.onprocessorerror = () => this.onerror?.();
    node.connect(ctx.destination);
    this.#post({type:"init", bytes});
    for (const [id, v] of [["send.type", 1], ["send.a", .4], ["send.b", .45], ["send.tone", .45], ["amp.volume", .8]]) this.#param(id, v);  // echo: dotted eighths
    this.mute(mute); this.sync(piece, [cur]);
  }
  #post(m){ this.node?.port.postMessage(m); }
  #param(id, v){ this.#post({type:"param", i:this.ids.indexOf(id), v}); }
  // Send what changed: controls, tempo, and the patterns that matter now (sounding and queued).
  sync(piece, ids){
    if (!this.node) return;
    const once = (key, v, send) => { if (this.sent[key] !== v){ this.sent[key] = v; send(); } };
    once("bpm", piece.bpm, () => this.#param("seq.tempo", piece.bpm));
    for (const k of KNOBS){ const v = real(k, piece.k[k[0]]); once(k[0], v, () => k[2] ? this.#param(k[2], v) : this.#post({type:"pump", v})); }
    for (const id of ids){ const p = wire(piece, id); once("p" + id, JSON.stringify(p), () => this.#post({type:"pattern", p, id})); }
  }
  queue(piece, id){ const p = wire(piece, id); this.sent["p" + id] = JSON.stringify(p); this.#post({type:"queue", p, id}); }
  unqueue(){ this.#post({type:"unqueue"}); }
  mute(m){ this.#post({type:"mute", m}); }
  play(){ clearTimeout(this.rest); this.playing = true; this.events = []; this.ctx.resume(); this.#post({type:"play"}); }
  stop(){  // the echo rings out, then the audio thread sleeps: a silent page should not drain a phone
    this.playing = false; this.events = []; this.#post({type:"stop"});
    clearTimeout(this.rest); this.rest = setTimeout(() => { if (!this.playing) this.ctx?.suspend(); }, 4000);
  }
  // A call, a lock screen or another app can take the sound away. What the context says about it cannot be trusted on
  // iPhones (it may say "running" with its clock standing still, or never answer resume), so watch the clock itself.
  // False: it could not be brought back and was thrown away; the next press of play builds a new one.
  async wake(){
    if (this.waking || !this.playing) return true;
    this.waking = true; const ctx = this.ctx, gone = () => !this.playing || ctx !== this.ctx || document.hidden;
    const moves = async ms => { const t = ctx.currentTime; await wait(ms); return ctx.state === "running" && ctx.currentTime > t; };
    const quiet = p => p.catch(() => {});
    try {
      for (const push of [() => {}, () => quiet(ctx.resume()), () => quiet(ctx.suspend().then(() => ctx.resume()))]){
        push(); if (await moves(500) || gone()) return true;
      }
      this.drop(); return false;
    } finally { this.waking = false; }
  }
  drop(){
    const {ctx, node} = this; clearTimeout(this.rest);
    this.playing = false; this.starting = this.ctx = this.node = null; this.events = [];
    if (node){ node.port.onmessage = null; node.disconnect(); } ctx?.close().catch(() => {});
  }
  due(){  // the latest step that can be heard by now, or null
    const t = this.ctx.currentTime - (this.ctx.outputLatency || 0); let e = null;
    while (this.events.length && this.events[0].t <= t) e = this.events.shift();
    return e;
  }
}
