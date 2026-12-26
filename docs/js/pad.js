// Game controller: what was pressed since the last look. The page decides what it means. Standard layout, Xbox names.
export const BUTTONS = {0:"press", 1:"empty", 2:"accent", 3:"slide", 4:"before", 5:"after", 7:"squeeze", 8:"undo", 9:"play", 12:"arrowup", 13:"arrowdown", 14:"arrowleft", 15:"arrowright"};
const DEAD = .2, HOLD = 350, AGAIN = 90;  // stick rest, then arrows repeat, in ms
const past = v => Math.abs(v) < DEAD ? 0 : (v - Math.sign(v)*DEAD)/(1 - DEAD);
export class Pad {
  constructor(){ this.down = {}; this.at = 0; this.id = null; }
  // {did: ["press", ...], turn: [x, y, x2, y2]}: turn is how far each stick axis moved a control, up and right being more.
  read(pad, now){
    if (!pad){ this.down = {}; this.id = null; return null; }
    const fresh = this.id !== pad.index, dt = fresh ? 0 : Math.min(.1, (now - this.at)/1000), did = []; this.id = pad.index; this.at = now;
    for (const [i, name] of Object.entries(BUTTONS)){
      const b = pad.buttons[i], on = !!b && (b.pressed || b.value > .5);
      if (!on){ delete this.down[i]; continue; }
      if (!(i in this.down)){ this.down[i] = now + HOLD; if (!fresh) did.push(name); }  // held while plugged in: not a press
      else if (name.startsWith("arrow") && now >= this.down[i]){ this.down[i] = now + AGAIN; did.push(name); }
    }
    const [x = 0, y = 0, x2 = 0, y2 = 0] = pad.axes;
    return {did, turn: [past(x), -past(y), past(x2), -past(y2)].map(v => v*Math.abs(v)*dt*.7)};
  }
}
