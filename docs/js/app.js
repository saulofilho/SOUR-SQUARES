// SOUR SQUARES page: draws the piece, listens to hands and keys. Rules live in state.js, sound in audio.js.
import { KNOBS, LANES, SCALES, Store, clamp, clear, copyPattern, euclid, firstPiece, kind, mark, noteName, pack, press, readLink, real, setLength, unpack, writeEuclid } from "./state.js";
import { PARTS, squeeze, tell } from "./lemon.js";
import { Clock } from "./clock.js";
import { Pad } from "./pad.js";
import { Sound } from "./audio.js";
import { STARTERS } from "./starters.js";
import { drawLemon, drawWave, smallPattern } from "./pictures.js";
import { wavName } from "./render.js";
const $ = id => document.getElementById(id), all = q => [...document.querySelectorAll(q)];
const SAVED = "sour-squares", KEPT = "sour-squares-protected";
const saved = key => { try { return localStorage.getItem(key); } catch { return null; } };
const put = (key, v) => { try { localStorage.setItem(key, v); } catch { /* private window: play on */ } };
const say = t => { $("say").textContent = t; };

/* ---------- what there is ---------- */
const link = location.hash.length > 1 ? readLink(location.hash) : null, mine = unpack(saved(SAVED) ?? "");
const store = new Store(mine?.piece ?? (link?.piece ? structuredClone(link.piece) : firstPiece()));
const open = l => store.edit("opening the link", p => Object.assign(p, structuredClone(l.piece)));  // an edit like any other: undo brings back what was here
if (link?.piece) open(link);
let visiting = link?.piece ? pack(link.piece, 0) : null;  // a linked piece nobody has changed yet: it must not replace the saved one
let cur = (link?.piece ? link : mine)?.cur ?? 0, copying = null, queued = null, rnd = (Date.now() ^ 0x5bd1e995) >>> 0;
const mute = LANES.map(() => false), sound = new Sound();
const kept = /^[01]{7}$/.test(saved(KEPT)) ? [...saved(KEPT)].map(c => c === "1") : PARTS.map(n => n === "kick");  // safe from the lemon
const now = () => store.piece.pats[cur];
const random = () => (rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0)/4294967296;
let saving;
const saveNow = () => { if (saving){ clearTimeout(saving); saving = null; put(SAVED, pack(store.piece, cur)); } };
function save(){
  if (visiting !== null && pack(store.piece, 0) === visiting) return;
  visiting = null; if (location.hash) history.replaceState(null, "", location.pathname + location.search);  // the address no longer tells the truth
  clearTimeout(saving); saving = setTimeout(saveNow, 300);
}
addEventListener("pagehide", saveNow); document.addEventListener("visibilitychange", () => { if (document.hidden) saveNow(); });  // leaving at once loses nothing
store.onchange = () => { sound.sync(store.piece, queued == null ? [cur] : [cur, queued]); draw(); save(); };
const edit = (label, change, tag) => store.edit(label, change, tag);
const editNow = (label, change, tag) => { const i = cur; return edit(`${label}, pattern ${"ABCD"[i]}`, p => change(p.pats[i]), tag); };

/* ---------- playing ---------- */
const clock = new Clock(), wall = t => sound.wall(t);
sound.onstep = (n, t) => clock.step(n, t, store.piece.bpm, wall);
let toggling = false;
async function toggle(){
  if (toggling) return; toggling = true;
  try {
    if (sound.playing){ sound.stop(); clock.stop(); }
    else {
      if (!sound.node) say("Starting the sound.");
      await sound.ready(store.piece, cur, mute);
      sound.mute(mute); sound.sync(store.piece, [cur]); sound.queue(store.piece, cur);  // hands may have moved while it loaded
      const t = await sound.play(clock.out ? .15 : 0); if (sound.playing) clock.start(t, store.piece.bpm, wall); say("Playing."); check();
    }
  } catch (e){ say(`No sound: ${e.message}. Press play to try again.`); }
  toggling = false;
  if (!sound.playing){ if (sound.node) say("Stopped."); light(null); }
  showPlay();
}
function showPlay(){ $("play").textContent = sound.playing ? "Stop" : "Play"; $("play").setAttribute("aria-pressed", sound.playing); stayLit(); }
function silenced(why){ clock.stop(); queued = null; light(null); draw(); showPlay(); say(why); }
sound.onerror = () => { sound.drop(); silenced("The sound broke. Press play to start it again."); };
// Coming back from another app, a call or the lock screen: is the sound really there?
async function check(){ if (!document.hidden && !await sound.wake()) silenced("Your device stopped the sound. Press play."); }
sound.onhalt = check; addEventListener("pageshow", check);
document.addEventListener("visibilitychange", () => { if (!document.hidden){ check(); stayLit(); } });
// On a phone the screen stays on while it plays: a locked iPhone goes quiet.
let lock = null;
async function stayLit(){
  const want = sound.playing && !document.hidden && matchMedia("(pointer:coarse)").matches;
  if (!want){ lock?.release().catch(() => {}); lock = null; return; }
  if (lock && !lock.released) return;
  try { const l = await navigator.wakeLock?.request("screen"); if (sound.playing) lock = l; else l?.release(); } catch { /* low battery: let it sleep */ }
}
sound.onswitch = i => { if (i === cur) return; cur = i; if (queued === i) queued = null; draw(); save(); };  // an echo of what the page did itself must not wipe a letter that waits
const ABCD = "ABCD";
function slot(i){
  if (copying !== null){ copyTo(i); return; }
  if (!sound.playing){ cur = i; queued = null; if (sound.node) sound.queue(store.piece, i); say(`Pattern ${"ABCD"[i]}.`); }
  else if (i === cur){ if (queued == null) return; queued = null; sound.unqueue(); say(`Staying on ${"ABCD"[i]}.`); }
  else { queued = i; sound.queue(store.piece, i); say(`Pattern ${"ABCD"[i]} on the next bar.`); }
  draw(); save();
}
// Copy: press Copy, then the letter that should receive the pattern. What you hear does not change.
function copy(){
  if (copying !== null){ stopCopying(); say("Nothing copied."); return; }
  copying = cur; draw(); say(`Copy ${ABCD[cur]} to which letter?`);
}
function stopCopying(){ copying = null; draw(); }
function copyTo(to, from = copying){
  copying = null;
  if (from === to){ draw(); say("Nothing copied."); return; }
  const done = edit(`copy ${ABCD[from]} to ${ABCD[to]}`, p => copyPattern(p, from, to)); draw();
  say(done ? `${ABCD[from]} copied to ${ABCD[to]}. Undo brings the old ${ABCD[to]} back.` : `${ABCD[to]} is already the same as ${ABCD[from]}.`);
}
const undo = () => { const l = store.undo(); say(l ? `Undone: ${l}.` : "Nothing to undo."); };
const redo = () => { const l = store.redo(); say(l ? `Again: ${l}.` : "Nothing to redo."); };
function squeezeIt(){
  if (kept.every(Boolean)){ wince(420); say("Everything is protected. The lemon can do nothing."); return; }
  let done; editNow("squeeze", p => done = squeeze(p, store.piece.scale, random, kept)); wince(420);
  say(done.length ? `Squeezed: ${tell(done)}.` : "Not a drop. Free another part, or change a square.");
  showNew(done);
}
let newOnes = [], newTimer;
function forgetNew(){ clearTimeout(newTimer); newOnes.forEach(b => b.classList.remove("new")); newOnes = []; }
function showNew(done){  // mark what the lemon touched, for a moment or until anything else changes
  forgetNew();
  newOnes = done.map(c => { const s = now().line[c.x]; return c.part === "line" ? lineBtns[c.x][s.d] : drumBtns[LANES.indexOf(c.part)][c.x]; });
  newOnes.forEach(b => b.classList.add("new")); newTimer = setTimeout(forgetNew, 1400);
}
function tempo(v, tag){ v = clamp(Math.round(v) || store.piece.bpm, 60, 180); edit("tempo", p => p.bpm = v, tag); $("bpm").value = v; say(`${v} bpm.`); }
function toggleMute(k){ mute[k] = !mute[k]; if (sound.node) sound.mute(mute); draw(); say(`${LANES[k]} ${mute[k] ? "muted" : "back"}.`); }

function toggleKept(i){ kept[i] = !kept[i]; put(KEPT, kept.map(Number).join("")); draw(); say(`${PARTS[i]} ${kept[i] ? "is safe from the lemon" : "is free for the lemon"}.`); }
function resize(k, n){ editNow(`${LANES[k]} length`, p => setLength(p, k, n), "length " + k); say(`${LANES[k]}: ${now().len[k]} steps.`); }

/* ---------- the squares ---------- */
const lineBtns = Array.from({length:16}, () => []), drumBtns = LANES.map(() => []);
function grid(host, rows, name, make){
  for (let y = 0; y < rows; y++) for (let x = 0; x < 16; x++){
    const b = document.createElement("button"); b.className = x < 8 ? "h0" : "h1"; b.tabIndex = x || y ? -1 : 0;
    Object.assign(b.dataset, {grid: name, x, y}); make(b, x, y); host.append(b);
  }
  host.addEventListener("focusin", e => { host.querySelectorAll('[tabindex="0"]').forEach(b => b.tabIndex = -1); e.target.tabIndex = 0; });
}
const drumStep = (k, x) => {
  if (x >= now().len[k]){ resize(k, x + 1); return; }  // a press outside the lane makes it reach that far
  editNow(LANES[k], p => p.drums[k][x] = (p.drums[k][x] + 1) % 3); sayDrum(k, x);
};
const sayDrum = (k, x) => say(`${LANES[k]} ${x+1}: ${["off", "hit", "accent"][now().drums[k][x]]}.`);
const sayStep = x => { const s = now().line[x]; say(s.g ? `Step ${x+1}: ${noteName(store.piece.scale, s.d)}, ${kind(s)}.` : `Step ${x+1}: off.`); };
grid($("line"), 8, "line", (b, x, y) => { const d = 7 - y; lineBtns[x][d] = b; b.onclick = () => { editNow(`step ${x+1}`, p => press(p.line[x], d)); sayStep(x); }; });
grid($("drums"), LANES.length, "drums", (b, x, y) => { drumBtns[y][x] = b; b.append(document.createElement("b")); if (!x) b.firstChild.textContent = LANES[y]; b.onclick = () => drumStep(y, x); });
const muteBtns = LANES.map((n, k) => { const b = document.createElement("button"); b.textContent = n; b.setAttribute("aria-label", `Mute ${n}`); b.onclick = () => toggleMute(k); $("mutes").append(b); return b; });
const keptBtns = PARTS.map((n, i) => { const b = document.createElement("button"); b.textContent = n; b.setAttribute("aria-label", `Protect ${n} from the lemon`); b.onclick = () => toggleKept(i); $("kept").append(b); return b; });
const lengths = LANES.map((n, k) => {
  const l = document.createElement("label"), s = document.createElement("select"); l.append(n, s); s.id = "len-" + n; s.setAttribute("aria-label", `${n} length in steps`);
  for (let i = 2; i <= 16; i++) s.add(new Option(i, i)); s.onchange = () => resize(k, +s.value); $("lengths").append(l); return s;
});

const half = h => { document.body.dataset.half = h; all("[data-h]").forEach(b => b.setAttribute("aria-pressed", +b.dataset.h === h)); };
function goTo(name, x, y){ half(x < 8 ? 0 : 1); document.querySelector(`[data-grid="${name}"][data-x="${x}"][data-y="${y}"]`).focus({focusVisible:true}); }
const home = {line: () => goTo("line", 0, 7 - (now().line[0].g ? now().line[0].d : 0)), drums: () => goTo("drums", 0, 0)};

/* ---------- controls ---------- */
const turnKnob = {};  // by id: set 0..1
const knobs = KNOBS.map(k => {
  const [id, label, , , , , unit] = k, el = document.createElement("label"), inp = document.createElement("input");
  el.innerHTML = '<span class="fill"></span><span class="tag"></span><span class="val px"></span>';
  el.querySelector(".tag").textContent = label;
  Object.assign(inp, {type:"range", min:0, max:100, step:1, id:"k-" + id}); inp.setAttribute("aria-label", label); el.append(inp); $("knobs").append(el);
  const text = () => { const u = store.piece.k[id], v = real(k, u); return unit === "s" ? v.toFixed(2) + " s" : unit ? Math.round(v) + " " + unit : String(Math.round(u*100)); };
  const set = (v, tag = id) => { v = Math.round(clamp(v, 0, 1)*100)/100; edit(label.toLowerCase(), p => p.k[id] = v, tag); say(`${label}: ${text()}.`); };
  inp.oninput = () => set(inp.value/100); turnKnob[id] = set;
  // Mouse: drag up or right. Touch: drag sideways, because up and down must still scroll the page.
  let from = null, drag = 0;
  inp.addEventListener("pointerdown", e => { if (e.button) return; e.preventDefault(); inp.focus({focusVisible:false}); from = [e.clientX - e.clientY, store.piece.k[id]]; drag++; inp.setPointerCapture(e.pointerId); });
  inp.addEventListener("pointermove", e => { if (from) set(from[1] + (e.clientX - e.clientY - from[0])/200, `${id} drag ${drag}`); });
  inp.addEventListener("pointerup", () => from = null);
  inp.addEventListener("pointercancel", () => { if (from) set(from[1], `${id} drag ${drag}`); from = null; });  // it was a scroll
  return () => {
    const u = store.piece.k[id], t = text();
    el.querySelector(".fill").style.height = Math.round(u*16)/16*100 + "%";  // moves in sixteenths, like everything here
    el.querySelector(".val").textContent = t; inp.value = Math.round(u*100); inp.setAttribute("aria-valuetext", t);
  };
});

/* ---------- the starters ---------- */
const starterText = STARTERS.map(([, p]) => JSON.stringify(p));
const starterBtns = STARTERS.map(([name, p], i) => {
  const b = document.createElement("button"); b.innerHTML = `${smallPattern(p)}<span>${name}</span>`;
  b.onclick = () => { const done = editNow(`start from ${name}`, q => Object.assign(q, JSON.parse(starterText[i]))); say(done ? `${name}, on pattern ${ABCD[cur]}. Undo brings the old one back.` : `This is ${name}.`); };
  $("starters").append(b); return b;
});

/* ---------- the ring ---------- */
function ring(){
  const n = +$("en").value; $("ek").max = n; $("er").max = n - 1;
  const k = +$("ek").value, e = euclid(k, n, +$("er").value), size = Math.min(54, 790/n);
  $("eko").textContent = k; $("eno").textContent = n; $("ero").textContent = $("er").value;
  $("ring").innerHTML = e.map((h, i) => {
    const a = i/n*2*Math.PI - Math.PI/2, x = 240 + 175*Math.cos(a) - size/2, y = 240 + 175*Math.sin(a) - size/2;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size}" height="${size}" fill="${h ? (i ? "#E8321E" : "#E6FF2A") : "none"}" stroke="${h ? "none" : "#fff"}" stroke-width="3"/>`;
  }).join("") + `<text x="240" y="262" text-anchor="middle" fill="#fff" font-family="Tiny5,monospace" font-size="72">${k} in ${n}</text>`;
  $("ring").setAttribute("aria-label", `${k} hits in ${n} steps`);
  return e;
}
function writeRing(){
  const e = ring(), t = $("et").value, name = t === "line" ? "line" : LANES[t];
  editNow(`ring on the ${name}`, p => writeEuclid(p, t === "line" ? t : +t, e), "ring " + t);
  say(`${$("ek").value} hits in ${e.length} steps, on the ${name}.`);
}
for (const i of ["ek", "en", "er"]) $(i).oninput = writeRing;
$("et").onchange = () => {  // a new target starts from what it has now; nothing is written until something is turned
  const t = $("et").value, p = now(), n = t === "line" ? 16 : p.len[t], had = t === "line" ? p.line.filter(s => s.g).length : p.drums[t].slice(0, n).filter(Boolean).length;
  $("en").value = n; $("ek").max = n; $("ek").value = had; $("er").value = 0; ring(); say(`Turn something to write to the ${t === "line" ? "line" : LANES[t]}.`);
};

/* ---------- drawing ---------- */
function draw(){
  forgetNew();
  const {piece} = store, p = now();
  lineBtns.forEach((c, x) => c.forEach((b, d) => {
    const s = p.line[x], on = !!s.g && s.d === d;
    b.classList.toggle("on", on); b.classList.toggle("acc", on && !!s.a); b.classList.toggle("sl", on && !!s.s);
    b.setAttribute("aria-label", `Step ${x+1}, ${noteName(piece.scale, d)}${on ? ", " + kind(s) : ""}`);
  }));
  drumBtns.forEach((l, k) => l.forEach((b, x) => {
    const v = p.drums[k][x], inside = x < p.len[k];
    b.classList.toggle("on", inside && v > 0); b.classList.toggle("acc", inside && v === 2 && !mute[k]); b.classList.toggle("out", !inside);
    b.classList.toggle("muted", mute[k]); b.classList.toggle("q", x % 4 !== 0);
    b.setAttribute("aria-label", `${LANES[k]}, step ${x+1}${inside ? ["", ", hit", ", accent"][v] : ", outside the lane, press to reach here"}`);
  }));
  muteBtns.forEach((b, k) => b.setAttribute("aria-pressed", mute[k])); keptBtns.forEach((b, i) => b.setAttribute("aria-pressed", kept[i])); lengths.forEach((s, k) => s.value = p.len[k]);
  all(".slot").forEach((b, i) => { b.setAttribute("aria-pressed", i === cur); b.classList.toggle("queued", i === queued); b.classList.toggle("target", copying !== null && i !== copying);
    b.setAttribute("aria-label", copying !== null && i !== copying ? `Copy ${ABCD[copying]} to ${ABCD[i]}` : `Pattern ${ABCD[i]}${i === queued ? ", next" : ""}`); });
  $("copy").setAttribute("aria-pressed", copying !== null);
  const text = JSON.stringify(p); starterBtns.forEach((b, i) => b.setAttribute("aria-pressed", text === starterText[i]));
  knobs.forEach(show => show());
  $("undo").disabled = !store.past.length; $("scale").value = piece.scale;
  if (document.activeElement !== $("bpm")) $("bpm").value = piece.bpm;
}
let col = -1, lit = [], winceEnd = 0, sour = false;
function wince(ms){ winceEnd = performance.now() + ms; }
function light(e){
  if (col >= 0) lineBtns[col].forEach(b => b.classList.remove("now"));
  lit.forEach(b => b.classList.remove("hit")); lit = []; col = e ? e.i : -1;
  if (!e) return;
  lineBtns[col].forEach(b => b.classList.add("now"));
  const p = now(), s = p.line[col];
  LANES.forEach((_, k) => { const at = e.n % p.len[k]; if (p.drums[k][at] && !mute[k]){ lit.push(drumBtns[k][at]); drumBtns[k][at].classList.add("hit"); } });
  if (s.g && s.a) wince(170);
}
function frame(){
  usePad(performance.now());
  if (sound.playing){ const e = sound.due(); if (e) light(e); }
  const s = col >= 0 ? now().line[col] : null, b = s?.g ? lineBtns[col][s.d] : null;
  drawWave($("wave"), b, s, sound.scope, sound.ctx?.sampleRate, s && SCALES[store.piece.scale][s.d]);
  const want = performance.now() < winceEnd; if (want !== sour) drawLemon($("lemon"), sour = want);
  requestAnimationFrame(frame);
}

/* ---------- buttons and keys ---------- */
$("play").onclick = toggle; $("undo").onclick = undo; $("copy").onclick = copy; $("lemon").onclick = squeezeIt;
$("bpm").onchange = () => tempo(+$("bpm").value);
$("scale").onchange = () => { edit("scale", p => p.scale = +$("scale").value); say(`Scale: ${$("scale").selectedOptions[0].text}.`); };
all(".slot").forEach((b, i) => b.onclick = () => slot(i));
all("[data-h]").forEach(b => b.onclick = () => half(+b.dataset.h));
$("link").onclick = async () => {
  history.replaceState(null, "", "#" + pack(store.piece, cur));
  if (visiting === null) saveNow();
  try { await navigator.clipboard.writeText(location.href); say("Link copied. The whole piece is in it."); } catch { say("The link is in the address bar. Copy it from there."); }
};
/* ---------- take it along: WAV, MIDI clock ---------- */
let making = false;
function saveWav(){
  if (making) return; making = true; $("wav").disabled = true;
  const bars = +$("bars").value, job = {piece: structuredClone(store.piece), id: cur, mute: [...mute], bars};
  say(`Making ${bars} bar${bars > 1 ? "s" : ""} of ${ABCD[cur]}.`);
  const w = new Worker(new URL("render-worker.js", import.meta.url), {type:"module"});
  const done = text => { w.terminate(); making = false; $("wav").disabled = false; say(text); };
  w.onerror = e => done(`No file: ${e.message || "this browser cannot make it"}.`);
  w.onmessage = ({data}) => {
    if (data.error){ done(`No file: ${data.error}.`); return; }
    const a = document.createElement("a"), url = URL.createObjectURL(new Blob([data.file], {type:"audio/wav"}));
    a.href = url; a.download = wavName(job.piece, job.id, bars); a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    done(`Saved ${a.download}. It loops without a seam.`);
  };
  w.postMessage(job);
}
$("wav").onclick = saveWav;
let midi = null;
function listMidi(){
  const outs = [...midi.outputs.values()].filter(o => o.state !== "disconnected"), had = clock.out?.id, sel = $("midi");
  sel.replaceChildren(new Option(outs.length ? "off" : "nothing plugged in", ""), ...outs.map(o => new Option(o.name, o.id)));
  if (outs.some(o => o.id === had)) sel.value = had; else if (had){ clock.use(null); say("MIDI unplugged."); }
}
$("midion").onclick = async () => {
  try { midi = await navigator.requestMIDIAccess(); } catch { say("No MIDI: the browser said no."); return; }
  $("midion").hidden = true; $("midibox").hidden = false; midi.onstatechange = listMidi; listMidi(); say("Choose where the clock goes.");
};
$("midi").onchange = () => { const o = midi.outputs.get($("midi").value) ?? null; clock.use(o); say(o ? `Clock to ${o.name}${sound.playing ? ", from the next bar" : ""}.` : "MIDI clock off."); };
if (!navigator.requestMIDIAccess){ $("midion").disabled = true; $("midion").textContent = "Not in this browser"; }

/* ---------- game controller ---------- */
const pad = new Pad(), owed = [0, 0, 0, 0], STICKS = ["cut", "res", "env", "dec"];
addEventListener("gamepadconnected", () => say("Controller found. Start plays, the arrows move."));
addEventListener("pointerdown", () => document.body.classList.remove("pad"), true);
function usePad(t){
  const got = pad.read([...(navigator.getGamepads?.() ?? [])].find(p => p?.connected), t); if (!got) return;
  if (got.did.length) document.body.classList.add("pad");
  got.did.forEach(padDo);
  got.turn.forEach((v, i) => {  // controls move in hundredths; keep what is left over
    owed[i] = v ? owed[i] + v : 0; const whole = Math.trunc(owed[i]*100)/100;
    if (whole){ owed[i] -= whole; turnKnob[STICKS[i]](store.piece.k[STICKS[i]] + whole, "stick " + STICKS[i]); }
  });
}
function padDo(did){
  if (did === "play"){
    if (!sound.node && navigator.userActivation && !navigator.userActivation.hasBeenActive) say("Browsers want one click or key first. Click the page, then Start.");
    else toggle();
    return;
  }
  if (did === "undo"){ undo(); return; }
  if (did === "squeeze"){ squeezeIt(); return; }
  if (did === "before" || did === "after"){ slot(((queued ?? cur) + (did === "after" ? 1 : 3)) % 4); return; }
  const t = document.activeElement, on = t?.dataset?.grid; if (!on){ home.line(); return; }
  if (did === "press") t.click();
  else squareKey({empty:"delete", accent:"a", slide: on === "drums" ? "x" : "s"}[did] ?? did, t);
}

// Keys that belong to the square under the focus.
function squareKey(key, t){
  const g = t.dataset.grid, x = +t.dataset.x, y = +t.dataset.y, rows = g === "line" ? 8 : LANES.length;
  switch (key){
    case "arrowleft": goTo(g, (x + 15) % 16, y); return true;
    case "arrowright": goTo(g, (x + 1) % 16, y); return true;
    case "arrowup": if (y) goTo(g, x, y - 1); else if (g === "drums") goTo("line", x, 7); return true;
    case "arrowdown": if (y < rows - 1) goTo(g, x, y + 1); else if (g === "line") goTo("drums", x, 0); return true;
    case "home": goTo(g, 0, y); return true;
    case "end": goTo(g, 15, y); return true;
    case "delete": case "backspace":
      if (g === "line"){ editNow(`step ${x+1}`, p => { if (p.line[x].g) clear(p.line[x]); }); sayStep(x); }
      else { editNow(LANES[y], p => p.drums[y][x] = 0); sayDrum(y, x); }
      return true;
    case "a": case "s":
      if (g === "line"){ editNow(`step ${x+1}`, p => mark(p.line[x], 7 - y, key)); sayStep(x); }
      else if (key === "a" && x < now().len[y]){ editNow(LANES[y], p => p.drums[y][x] = p.drums[y][x] === 2 ? 1 : 2); sayDrum(y, x); }
      return true;
    case "x": if (g === "drums") toggleMute(y); return true;
    case "p": toggleKept(g === "line" ? 0 : y + 1); return true;
    case ",": case ".": if (g === "drums") resize(y, now().len[y] + (key === "." ? 1 : -1)); return true;
  }
  return false;
}
const ANYWHERE = {
  " ": toggle, m: squeezeIt, z: undo, Z: redo, "1": () => slot(0), "2": () => slot(1), "3": () => slot(2), "4": () => slot(3),
  t: () => starterBtns[0].focus(), w: saveWav, c: copy, escape: () => { if (copying !== null) copy(); }, l: home.line, d: home.drums, k: () => $("k-cut").focus(), e: () => $("ek").focus(),
  "-": () => tempo(store.piece.bpm - 1, "tempo key"), "=": () => tempo(store.piece.bpm + 1, "tempo key"), "+": () => tempo(store.piece.bpm + 1, "tempo key")};
const REPEATS = new Set(["-", "=", "+"]);
document.addEventListener("keydown", e => {
  const t = e.target, low = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && !e.altKey && low === "z" && !t.matches("input[type=number]")){ e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || t.matches("select")) return;
  if (t.matches("input[type=number]")){ if (e.key === "Enter" || e.key === "Escape") t.blur(); return; }
  if (e.key === "Enter" && e.repeat){ e.preventDefault(); return; }
  if (t.dataset?.grid && (low.startsWith("arrow") || !e.repeat) && squareKey(low, t)){ e.preventDefault(); return; }
  if (low.startsWith("arrow") && t === document.body && !e.repeat){ e.preventDefault(); home.line(); return; }
  const digit = /^Digit([1-4])$/.exec(e.code);
  if (digit && e.shiftKey){ e.preventDefault(); if (!e.repeat) copyTo(digit[1] - 1, cur); return; }  // by place: Shift 1 is not "!" everywhere
  const act = ANYWHERE[e.shiftKey && low === "z" ? "Z" : low];
  if (act){ e.preventDefault(); if (!e.repeat || REPEATS.has(low)) act(); }
});
document.addEventListener("keyup", e => { if (e.key === " " && e.target.matches("button")) e.preventDefault(); });  // Space plays, Enter presses

const REFUSED = {damaged: "That link is damaged, maybe cut short. Nothing was changed.", newer: "That link needs a newer Sour Squares. Reload the page and try again."};
if (link) say(link.error ? REFUSED[link.error] : store.past.length ? "Opened from a link. Undo brings your own piece back." : "Opened from a link. Press play.");
addEventListener("hashchange", () => {  // a link pasted over this page
  if (location.hash.length < 2) return;
  const l = readLink(location.hash); if (l.error){ say(REFUSED[l.error]); return; }
  saveNow(); visiting = pack(l.piece, 0); copying = null;
  const changed = open(l); slot(l.cur); draw(); say(changed ? "Opened the link. Undo brings the last piece back." : "That is the piece already here.");
});
drawLemon($("lemon"), false); ring(); draw(); requestAnimationFrame(frame);
window.sour = {store, sound, get cur(){ return cur; }, pack: () => pack(store.piece, cur)};  // for the tests
