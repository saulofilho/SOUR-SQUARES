// SOUR SQUARES sound, seen from the page: starts the worklet and turns the piece into messages.
import { KNOBS } from "./state.js";
import { everything, knob, param, wire } from "./wire.js";
const here = u => new URL(u, import.meta.url);
const get = async (u, how) => { const r = await fetch(here(u)); if (!r.ok) throw new Error(`${u} ${r.status}`); return r[how](); };
const wait = ms => new Promise(r => setTimeout(r, ms));

export class Sound {
  constructor(){ this.ctx = null; this.node = null; this.playing = false; this.events = []; this.scope = null; this.onswitch = null; this.onerror = null; this.onhalt = null; this.onstep = null; this.waking = false; this.rest = 0; this.starting = null; this.sent = {}; }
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
      this.scope = m.scope; this.events.push(...m.steps); if (this.playing) m.steps.forEach(s => this.onstep?.(s.n, s.t));
      if (this.events.length > 64) this.events.splice(0, this.events.length - 64);  // a hidden tab draws nothing
      if (m.switched != null) this.onswitch?.(m.switched);
    };
    node.onprocessorerror = () => this.onerror?.();
    node.connect(ctx.destination);
    this.#post({type:"init", bytes});
    everything(ids, piece, cur, mute).forEach(m => this.#post(m)); this.sync(piece, [cur]);
  }
  #post(m){ this.node?.port.postMessage(m); }
  // Send what changed: controls, tempo, and the patterns that matter now (sounding and queued).
  sync(piece, ids){
    if (!this.node) return;
    const once = (key, v, send) => { if (this.sent[key] !== v){ this.sent[key] = v; send(); } };
    once("bpm", piece.bpm, () => this.#post(param(this.ids, "seq.tempo", piece.bpm)));
    for (const k of KNOBS){ const u = piece.k[k[0]]; once(k[0], u, () => this.#post(knob(this.ids, k, u))); }
    for (const id of ids){ const p = wire(piece, id); once("p" + id, JSON.stringify(p), () => this.#post({type:"pattern", p, id})); }
  }
  queue(piece, id){ const p = wire(piece, id); this.sent["p" + id] = JSON.stringify(p); this.#post({type:"queue", p, id}); }
  unqueue(){ this.#post({type:"unqueue"}); }
  mute(m){ this.#post({type:"mute", m}); }
  // lead: seconds from now. Gives back when the first step will sound, on the audio clock.
  async play(lead = 0){
    const {ctx} = this; clearTimeout(this.rest); this.playing = true; this.events = [];
    const awake = ctx.resume(); if (!lead){ this.#post({type:"play"}); return 0; }
    await Promise.race([awake.catch(() => {}), wait(500)]);
    // A sound card that just woke reports its delay wrongly at first: wait until three readings agree, at most a second.
    for (let i = 0, same = 0, was = this.wall(0); i < 20 && same < 3; i++){ await wait(50); const is = this.wall(0); same = Math.abs(is - was) < 5 && ctx.currentTime > .1 ? same + 1 : 0; was = is; }
    const block = 128/ctx.sampleRate, at = Math.ceil((ctx.currentTime + lead)/block)*block;
    if (this.playing) this.#post({type:"play", at});
    return at;
  }
  wall(t){  // audio time in seconds, as heard, to performance.now() milliseconds
    const {ctx} = this, plain = performance.now() + (t - ctx.currentTime + (ctx.outputLatency || 0))*1000, s = ctx.getOutputTimestamp?.();
    const fine = s?.contextTime > 0 ? s.performanceTime + (t - s.contextTime)*1000 : NaN;
    return Math.abs(fine - plain) < 100 ? fine : plain;  // the fine reading can be stale after a pause
  }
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
