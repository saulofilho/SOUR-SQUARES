// SOUR SQUARES audio: the ACID ENGINEER core (WASM) plus six drum voices on one clock.
// The core only says how many steps have started, so it renders in slices of 16 samples and
// we look after each slice: a drum is never more than 16 samples away from its step.
//
// in : {type:"init", bytes} param{i,v} pattern{p,id} (its new content) queue{p,id} (next bar) unqueue mute{m} pump{v} play stop
// out: {type:"ready"} and {type:"tele", steps:[{i,t}], switched, scope} about 60 times a second
const SLICE = 16, LANES = 6, TELE = 6;
const KICK = 0, SNARE = 1, CLAP = 2, HAT = 3, OPEN = 4, TOM = 5;
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];  // six squares, the usual recipe for a metal hat

class Drums {
  constructor(sr){
    this.sr = sr;
    this.v = Array.from({length:LANES}, () => ({on:false, t:0, g:0, ph:0, a:0, b:0}));
    this.metal = new Float64Array(6); this.seed = 1; this.hp = 0; this.hpIn = 0;
  }
  hit(k, accent){
    const v = this.v[k];
    v.on = true; v.t = 0; v.ph = 0; v.a = v.b = 0; v.g = accent ? 1 : .68;
    if (k === HAT) this.v[OPEN].on = false;  // the closed hat chokes the open one
  }
  noise(){ this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return this.seed / 2147483648; }
  sample(){
    const v = this.v, dt = 1/this.sr, TAU = 2*Math.PI;
    let out = 0;
    const sweep = (d, f) => { d.ph += f*dt; return Math.sin(TAU*d.ph); };
    // One band of noise (state-variable filter), for snare and clap.
    const band = (d, f, q) => {
      const g = 2*Math.sin(Math.PI*f*dt); d.a += g*d.b;
      const h = this.noise() - d.a - q*d.b; d.b += g*h; return d.b;
    };
    let d = v[KICK];
    if (d.on){
      const body = sweep(d, 47 + 60*Math.exp(-d.t/.035) + 220*Math.exp(-d.t/.007));
      out += .95*d.g*Math.tanh(1.9*body*Math.exp(-d.t/.17)); if (d.t > 1.1) d.on = false; d.t += dt;
    }
    d = v[SNARE];
    if (d.on){
      out += d.g*(.42*sweep(d, 178 + 90*Math.exp(-d.t/.012))*Math.exp(-d.t/.07) + .55*band(d, 3100, .9)*Math.exp(-d.t/.085));
      if (d.t > .7) d.on = false; d.t += dt;
    }
    d = v[CLAP];
    if (d.on){
      const burst = d.t < .03 ? Math.exp(-(d.t % .01)/.004) : Math.exp(-(d.t - .03)/.09);
      out += .8*d.g*band(d, 1250, .55)*burst; if (d.t > .8) d.on = false; d.t += dt;
    }
    d = v[TOM];
    if (d.on){ out += .6*d.g*sweep(d, 98 + 75*Math.exp(-d.t/.04))*Math.exp(-d.t/.16); if (d.t > 1) d.on = false; d.t += dt; }
    const h = v[HAT], o = v[OPEN];
    if (h.on || o.on){
      let m = 0;
      for (let i = 0; i < 6; i++){ this.metal[i] = (this.metal[i] + METAL[i]*4.1*dt) % 1; m += this.metal[i] < .5 ? 1 : -1; }
      const x = m/6 + .5*this.noise();
      this.hp = .55*(this.hp + x - this.hpIn); this.hpIn = x;
      if (h.on){ out += .34*h.g*this.hp*Math.exp(-h.t/.022); if (h.t > .2) h.on = false; h.t += dt; }
      if (o.on){ out += .28*o.g*this.hp*Math.exp(-o.t/.13); if (o.t > .9) o.on = false; o.t += dt; }
    }
    return out;
  }
}

class SourSquares extends AudioWorkletProcessor {
  constructor(){
    super();
    this.x = null; this.wait = []; this.pat = null; this.id = null; this.next = null; this.mute = new Array(LANES).fill(false);
    this.pump = .4; this.duck = 0; this.count = 0; this.seen = 0; this.playing = false;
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
      case "play": this.count = 0; this.playing = true; this.x.ae_play(); break;
      case "stop": this.playing = false; this.x.ae_stop(); if (this.next){ this.become(this.next); this.arm(); } break;
    }
  }
  step(at){
    const i = this.x.ae_last_step();
    if (i === 0 && this.next) this.become(this.next);
    for (let k = 0; k < LANES && this.pat; k++){
      const hit = this.pat.drums[k][this.count % this.pat.len[k]];
      if (hit && !this.mute[k]){ this.drums.hit(k, hit === 2); if (k === KICK) this.duck = 1; }
    }
    this.count++;
    this.steps.push({i, n:this.count - 1, t: currentTime + at/sampleRate});
    if (i === 15 && this.next) this.arm();
  }
  process(_in, outs){
    const out = outs[0], x = this.x;
    if (!x || !out.length) return true;
    const N = out[0].length, L = out[0], R = out[1] || out[0], rel = Math.exp(-1/(.11*sampleRate));
    for (let at = 0; at < N; at += SLICE){
      const n = Math.min(SLICE, N - at);
      x.ae_process(n);
      const c = x.ae_step_count();
      if (c !== this.seen){ this.seen = c; if (this.playing) this.step(at); }
      const l = new Float32Array(x.memory.buffer, x.ae_buffer(), n), r = new Float32Array(x.memory.buffer, x.ae_buffer_r(), n);
      for (let i = 0; i < n; i++){
        this.duck *= rel;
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
