// MIDI clock: 24 ticks a beat, 6 a step, so drum machines and synths follow. No page and no sound here.
// The audio code says when each step sounds; ticks go out up to two steps ahead, each with its own time stamp, so a busy
// page cannot make them late.
const TICK = 0xF8, START = 0xFA, STOP = 0xFC;
export class Clock {
  constructor(){ this.out = null; this.next = 0; this.last = 0; this.running = false; this.shift = null; }
  // toWall(t): audio time in seconds to the milliseconds of performance.now().
  start(t, bpm, toWall){ if (!this.out) return; this.running = true; this.next = 0; this.last = 0; this.shift = null; this.fill(0, t, bpm, toWall, true); }
  step(n, t, bpm, toWall){
    if (!this.out) return;
    if (!this.running){  // the cable came while playing: join on the next bar
      if (n % 16 !== 15) return;
      this.running = true; this.next = (n + 1)*6; this.last = 0; this.shift = null; this.fill(n, t, bpm, toWall, true); return;
    }
    this.fill(n, t, bpm, toWall, false);
  }
  fill(n, t, bpm, toWall, first){
    const len = 60000/bpm/24, raw = toWall(t) - t*1000;
    // The two clocks are read a little unevenly: follow slowly, unless the sound really jumped.
    this.shift = this.shift === null || Math.abs(raw - this.shift) > 30 ? raw : this.shift + (raw - this.shift)*.1;
    const at0 = t*1000 + this.shift;
    if (this.next < n*6) this.next = n*6;
    for (; this.next < (n + 2)*6; this.next++){
      const at = Math.max(this.last, at0 + (this.next - n*6)*len);
      if (first){ this.send([START], Math.max(0, at - 1)); first = false; }
      this.send([TICK], at); this.last = at;
    }
  }
  stop(){ if (this.running){ this.out?.clear?.(); this.send([STOP]); } this.running = false; }
  use(out){ this.stop(); this.out = out; }
  send(bytes, at){ try { this.out?.send(bytes, at); } catch { this.out = null; this.running = false; } }  // pulled out
}
