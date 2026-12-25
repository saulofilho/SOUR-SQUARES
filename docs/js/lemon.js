// The lemon: about three small changes that keep a pattern musical.
// It tries a move, and keeps it only if the pattern breaks no more rules than before. So a good loop stays good however
// often it is squeezed, and a strange one made by hand is respected, never "repaired" behind the player's back.
import { LANES, SCALES, clear } from "./state.js";
const KICK = 0, SNARE = 1, CLAP = 2, HAT = 3, OPEN = 4, TOM = 5;
export const PARTS = ["line", ...LANES];  // what can be protected, in this order

// Where each drum likes to land: a weight for each place in the beat bar of 16. 0: the lemon never adds one there.
const LIKES = {
  [KICK]:  [9,0,1,1, 9,0,1,1, 9,0,2,1, 9,0,3,1], [SNARE]: [0,1,0,1, 9,0,0,2, 0,2,1,0, 9,0,1,2],
  [CLAP]:  [0,0,0,1, 9,0,0,1, 0,0,1,0, 9,0,0,2], [HAT]:   [3,2,4,2, 3,2,4,2, 3,2,4,2, 3,2,4,2],
  [OPEN]:  [0,0,9,0, 0,0,9,0, 0,0,9,0, 0,0,9,1], [TOM]:   [0,1,1,3, 0,1,3,1, 0,2,2,3, 0,2,3,3]};
const MOST = [6, 4, 3, 16, 4, 5];  // hits in 16 steps; shorter lanes get their share

// How many rules a pattern breaks, and by how much. 0 is a well-behaved loop.
export function broken(p, scale){
  const over = (n, lo, hi) => Math.max(0, lo - n, n - hi), at = i => p.line[(i + 16) % 16], notes = p.line.filter(s => s.g);
  const highest = Math.max(...SCALES[scale]) - 3;
  let bad = over(notes.length, 3, 16) + over(notes.filter(s => s.a).length, 1, 6) + over(notes.filter(s => s.s).length, 0, 6);
  if (!at(0).g) bad++;                                              // the bar has a beginning
  bad += over(notes.filter(s => SCALES[scale][s.d] % 12 === 0).length, Math.ceil(notes.length*.3), 16);  // home is heard
  bad += over(notes.filter(s => SCALES[scale][s.d] >= highest).length, 0, 3);                            // high notes stay special
  let leaps = 0;
  for (let i = 0; i < 16; i++){
    if (at(i).g && at(i+1).g && Math.abs(SCALES[scale][at(i).d] - SCALES[scale][at(i+1).d]) > 12) leaps++;
    if (![0,1,2,3,4,5,6].some(j => at(i+j).g)) bad++;               // no hole of nearly two beats
    if ([0,1,2,3].every(j => at(i+j).g && at(i+j).s)) bad++;        // four slides in a row lose the rhythm
  }
  bad += over(leaps, 0, 3);                                         // leaps over an octave are acid; a bar of them is noise
  LANES.forEach((_, k) => {
    const hits = p.drums[k].slice(0, p.len[k]).filter(Boolean).length;
    bad += over(hits, k === HAT && hits ? Math.ceil(p.len[k]/4) : 0, Math.ceil(MOST[k]*p.len[k]/16));
  });
  return bad;
}

export function squeeze(p, scale, random, kept = PARTS.map(() => false)){
  const pick = list => {  // [thing, weight]
    let r = random()*list.reduce((s, [, w]) => s + w, 0); for (const [t, w] of list) if ((r -= w) < 0) return t; return list.at(-1)?.[0];
  };
  const parts = PARTS.map((name, i) => [name, kept[i] ? 0 : [10, 1, 2, 2, 4, 2, 2][i]]).filter(([, w]) => w);
  const done = [], touched = new Set(), semis = SCALES[scale];
  const pitch = (i, now) => {  // home, octave and fifth first; then what is close to the note before
    const before = p.line[(i + 15) % 16];
    return pick(semis.map((s, d) => [d, d === now ? 0 : (s === 0 ? 5 : s === 12 ? 4 : s === 7 ? 3 : 1.5) + (before.g && Math.abs(before.d - d) <= 2 ? 2 : 0)]));
  };
  const lineMove = i => {
    const s = p.line[i];
    if (!s.g){ Object.assign(s, {g:1, d:pitch(i, -1), a:0, s:0}); return "note"; }
    switch (pick([["pitch", 5], ["accent", 3], ["slide", 3], ["rest", i % 4 ? 2 : .4]])){
      case "pitch": s.d = pitch(i, s.d); return "note";
      case "accent": s.a ^= 1; return s.a ? "accent" : "no accent";
      case "slide": s.s ^= 1; return s.s ? "slide" : "no slide";
      default: clear(s); if (p.line[(i + 15) % 16].s && !touched.has("line" + (i + 15) % 16)) p.line[(i + 15) % 16].s = 0; return "rest";
    }
  };
  const drumMove = (k, x) => {
    const l = p.drums[k], v = l[x], likes = LIKES[k][x];
    if (!v){ if (random()*9 >= likes) return null; l[x] = 1; if (k === OPEN && !kept[1 + HAT] && p.len[HAT] === p.len[OPEN]) p.drums[HAT][x] = 0; return "on"; }
    if (random() < .4){ l[x] = 3 - v; return v === 1 ? "accent" : "softer"; }
    if (random()*9 < likes*.8) return null;  // what sits well is rarely taken away
    l[x] = 0; return "off";
  };
  const before = broken(p, scale); let now = before;
  for (let tries = 0; parts.length && done.length < 3 && tries < 400; tries++){
    const name = pick(parts), k = LANES.indexOf(name), x = Math.floor(random()*(k < 0 ? 16 : p.len[k])), id = name + x;
    if (touched.has(id)) continue;
    const old = JSON.stringify(p), what = k < 0 ? lineMove(x) : drumMove(k, x), after = what === null ? Infinity : broken(p, scale);
    if (after > now || JSON.stringify(p) === old){ Object.assign(p, JSON.parse(old)); continue; }
    now = after; touched.add(id); done.push({part: name, x, what});
  }
  return done;
}
export const tell = done => done.map(c => c.part === "line" ? `${c.what} ${c.x + 1}` : `${c.part} ${c.x + 1} ${c.what}`).join(", ");
