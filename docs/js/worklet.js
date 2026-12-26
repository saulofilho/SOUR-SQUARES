// SOUR SQUARES audio: the ACID ENGINEER core (WASM) plus six drum voices on one clock.
// The core only says how many steps have started, so it renders in slices of 16 samples and
// we look after each slice: a drum is never more than 16 samples away from its step.
//
// in : {type:"init", bytes} param{i,v} pattern{p,id} (its new content) queue{p,id} (next bar) unqueue mute{m} pump{v} play stop
// out: {type:"ready"} and {type:"tele", steps:[{i,t}], switched, scope} about 60 times a second
const SLICE = 16, LANES = 6, TELE = 6;
const KICK = 0, SNARE = 1, CLAP = 2, HAT = 3, OPEN = 4, TOM = 5;
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];  // six squares, the usual recipe for a metal hat
const TAU = 2*Math.PI;

// The kit: a driven kick with a click, a bright snare. Chosen by ear from three. Hz, seconds, and plain amounts.
// kick: f end pitch, a and b its two pitch drops [Hz, seconds]   snare: two body tones, one noise band   hat: hp highpass
const KIT = {
  kick:{f:50, a:[75,.032], b:[290,.006], dec:.125, drive:2.6, click:.4, g:.68},
  snare:{f:[196,349], body:.6, bdec:.055, n:2900, q:.9, noise:.8, ndec:.085, g:.89},
  clap:{f:1350, q:.42, dec:.085, g:.81},
  hat:{hp:7400, metal:.5, dec:.024, open:.14, g:3.2},
  tom:{f:112, a:[95,.03], dec:.12, g:.66}};

class Drums {
  constructor(sr){
    this.sr = sr; this.dt = 1/sr;
    this.v = Array.from({length:LANES}, () => ({on:false, t:0, g:0, x:0, ph:0, ph2:0, a:0, b:0, h1:0, i1:0, h2:0, i2:0, last:0, rest:0}));
    this.metal = new Float64Array(6); this.seed = 1; this.fade = Math.exp(-1/(.002*sr));
  }
  cut(v){ v.rest += v.last; v.last = 0; v.on = false; }  // what was sounding fades in 2 ms instead of stopping dead
  hit(k, accent){
    const v = this.v[k]; this.cut(v);
    v.on = true; v.t = 0; v.ph = v.ph2 = 0; v.x = accent ? 1 : 0; v.g = accent ? 1 : .68;  // x: an accent changes the sound too
    if (k === HAT) this.cut(this.v[OPEN]);  // the closed hat chokes the open one
    if (k === OPEN) this.cut(this.v[HAT]);
  }
  noise(){ this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return this.seed/2147483648; }
  tone(v, f){ v.ph += f*this.dt; return Math.sin(TAU*v.ph); }
  band(v, f, q){  // one band of noise: a state-variable filter
    const g = 2*Math.sin(Math.PI*f*this.dt); v.a += g*v.b; v.b += g*(this.noise() - v.a - q*v.b); return v.b;
  }
  high(v, x, c){  // two one-pole highpasses
    v.h1 = c*(v.h1 + x - v.i1); v.i1 = x; v.h2 = c*(v.h2 + v.h1 - v.i2); v.i2 = v.h1; return v.h2;
  }
  voice(k, v, metal){
    const t = v.t, e = Math.exp;
    switch (k){
      case KICK: { const p = KIT.kick;
        const body = Math.tanh((p.drive + .8*v.x)*this.tone(v, p.f + p.a[0]*e(-t/p.a[1]) + p.b[0]*(1 + .4*v.x)*e(-t/p.b[1]))*e(-t/p.dec))/Math.tanh(p.drive + .8*v.x);
        if (t > 9*p.dec) v.on = false;
        return p.g*(body + (t < .02 ? p.click*(1 + .5*v.x)*this.noise()*e(-t/.0018) : 0)); }
      case SNARE: { const p = KIT.snare, drop = 1 + .35*e(-t/.008);
        v.ph2 += p.f[1]*drop*this.dt;
        const body = (this.tone(v, p.f[0]*drop) + .6*Math.sin(TAU*v.ph2))*e(-t/p.bdec), n = this.band(v, p.n, p.q)*e(-t/(p.ndec*(1 + .25*v.x)));
        if (t > 9*Math.max(p.bdec, p.ndec*1.25)) v.on = false;
        return p.g*(.6*p.body*body + p.noise*n); }
      case CLAP: { const p = KIT.clap;  // three quick hands, then the room
        const env = t < .027 ? e(-(t % .009)/.0035) : e(-(t - .027)/p.dec);
        if (t > .03 + 9*p.dec) v.on = false;
        return p.g*this.band(v, p.f, p.q)*env; }
      case TOM: { const p = KIT.tom;
        if (t > 9*p.dec) v.on = false;
        return p.g*this.tone(v, p.f + p.a[0]*(1 + .3*v.x)*e(-t/p.a[1]))*e(-t/p.dec); }
      default: { const p = KIT.hat, dec = (k === HAT ? p.dec : p.open)*(1 + .3*v.x);
        if (t > 9*dec) v.on = false;
        return p.g*this.high(v, p.metal*metal + (1 - p.metal)*this.noise(), e(-TAU*p.hp*this.dt))*e(-t/dec); }
    }
  }
  sample(){
    let out = 0, metal = 0;
    if (this.v[HAT].on || this.v[OPEN].on) for (let i = 0; i < 6; i++){ this.metal[i] = (this.metal[i] + METAL[i]*4.1*this.dt) % 1; metal += this.metal[i] < .5 ? 1/6 : -1/6; }
    for (let k = 0; k < LANES; k++){
      const v = this.v[k];
      if (v.on){ v.last = v.g*Math.min(1, v.t/.0004)*this.voice(k, v, metal); v.t += this.dt; out += v.last; if (!v.on) v.last = 0; }
      if (v.rest){ out += v.rest; v.rest *= this.fade; if (Math.abs(v.rest) < 1e-6) v.rest = 0; }
    }
    return out;
  }
}

class SourSquares extends AudioWorkletProcessor {
  constructor(){
    super();
    this.x = null; this.wait = []; this.pat = null; this.id = null; this.next = null; this.mute = new Array(LANES).fill(false);
    this.pump = .4; this.duck = 0; this.push = 0; this.count = 0; this.seen = 0; this.playing = false; this.startAt = null;
    this.steps = []; this.switched = null; this.blocks = 0;
    this.scope = new Float32Array(1024); this.sp = 0;
    this.drums = new Drums(sampleRate);
    this.port.onmessage = e => this.x ? this.handle(e.data) : this.boot(e.data);
  }
  async boot(m){
    if (m.type !== "init"){ this.wait.push(m); return; }
    const mod = await WebAssembly.compile(m.bytes), imp = {};
    for (const i of WebAssembly.Module.imports(mod)) (imp[i.module] ||= {})[i.name] = () => 0;
    const x = (await WebAssembly.instantiate(mod, imp)).exports;
    x._initialize?.(); x.ae_init(sampleRate); this.seen = x.ae_step_count(); this.x = x;
    this.wait.forEach(w => this.handle(w)); this.wait = [];
    this.port.postMessage({type:"ready"});
  }
  // Give the core the line it will read next. Once step 16 has started, that is the queued pattern's.
  arm(){
    const last = this.playing && this.count > 0 && this.x.ae_last_step() === 15;
    (last && this.next ? this.next.p : this.pat).line.forEach((s, i) => this.x.ae_set_step(i, s.n, s.g, s.a, s.s));
  }
  become(m){ this.pat = m.p; this.id = this.switched = m.id; this.next = null; }
  handle(m){
    switch (m.type){
      case "param": this.x.ae_set_param(m.i, m.v); break;
      case "pattern":  // by id: an edit that crosses a switch on its way must not land on the wrong pattern
        if (this.id === null || m.id === this.id){ this.pat = m.p; this.id = m.id; }
        else if (this.next?.id === m.id) this.next = m;
        else break;
        this.arm(); break;
      case "queue": if (this.playing) this.next = m; else this.become(m); this.arm(); break;
      case "unqueue": this.next = null; this.arm(); break;
      case "mute": this.mute = m.m; break;
      case "pump": this.pump = m.v; break;
      case "play": this.count = 0; this.startAt = m.at ?? 0; break;  // at: on this second of the audio clock, so MIDI gear can start with us
      case "stop": this.playing = false; this.startAt = null; this.x.ae_stop(); if (this.next){ this.become(this.next); this.arm(); } break;
    }
  }
  step(at){
    const i = this.x.ae_last_step();
    if (i === 0 && this.next) this.become(this.next);
    for (let k = 0; k < LANES && this.pat; k++){
      const hit = this.pat.drums[k][this.count % this.pat.len[k]];
      if (hit && !this.mute[k]){ this.drums.hit(k, hit === 2); if (k === KICK) this.push = 1; }
    }
    this.count++;
    this.steps.push({i, n:this.count - 1, t: currentTime + at/sampleRate});
    if (i === 15 && this.next) this.arm();
  }
  process(_in, outs){
    const out = outs[0], x = this.x;
    if (!x || !out.length) return true;
    if (this.startAt !== null && currentTime >= this.startAt - 1e-6){ this.startAt = null; this.playing = true; x.ae_play(); }
    const N = out[0].length, L = out[0], R = out[1] || out[0], rel = Math.exp(-1/(.12*sampleRate)), att = 1 - Math.exp(-1/(.002*sampleRate));
    for (let at = 0; at < N; at += SLICE){
      const n = Math.min(SLICE, N - at);
      x.ae_process(n);
      const c = x.ae_step_count();
      if (c !== this.seen){ this.seen = c; if (this.playing) this.step(at); }
      if (this.l?.buffer !== x.memory.buffer){ this.l = new Float32Array(x.memory.buffer, x.ae_buffer(), SLICE); this.r = new Float32Array(x.memory.buffer, x.ae_buffer_r(), SLICE); }
      const l = this.l, r = this.r;  // kept: a new view per slice is garbage, and collecting it can cost a dropout
      for (let i = 0; i < n; i++){
        this.push *= rel; this.duck += (this.push - this.duck)*att;  // the line steps aside in 2 ms, without a click
        const g = 1.25*(1 - this.pump*this.duck), d = this.drums.sample();
        this.scope[this.sp] = l[i]; this.sp = (this.sp + 1) & 1023;
        L[at+i] = Math.tanh(l[i]*g + d)*.9; R[at+i] = Math.tanh(r[i]*g + d)*.9;
      }
    }
    if (++this.blocks >= TELE){
      this.blocks = 0;
      const s = new Float32Array(1024);
      s.set(this.scope.subarray(this.sp)); s.set(this.scope.subarray(0, this.sp), 1024 - this.sp);
      this.port.postMessage({type:"tele", steps:this.steps, switched:this.switched, scope:s}, [s.buffer]);
      this.steps = []; this.switched = null;
    }
    return true;
  }
}
registerProcessor("sour-squares", SourSquares);
