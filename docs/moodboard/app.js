// SOUR SQUARES mood board: page, state, undo and link. Sound lives in worklet.js.
const $ = id => document.getElementById(id);
const LANES = ["kick", "snare", "clap", "hat", "open", "tom"];
const NOTES = ["A", "A#", "B", "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#"];
const SCALES = [[0,3,5,7,10,12,15,17], [0,1,3,5,7,8,10,12], [0,1,3,6,7,12,13,18]];
// id, label, parameter of the core, min, max, log?, unit
const KNOBS = [
  ["cut", "Cutoff", "filter.cutoff", 60, 3000, true, "Hz"], ["res", "Reso", "filter.res", 0, 24, false, "dB"],
  ["env", "Envelope", "filter.env", 0, 1], ["dec", "Decay", "filter.decay", .05, 1.2, true, "s"],
  ["acc", "Accent", "amp.accent", 0, 1], ["drv", "Drive", "amp.drive", 0, 1],
  ["echo", "Echo", "send.level", 0, .8], ["pump", "Pump", null, 0, 1]];

/* ---------- state ---------- */
// Line as text, one character a step: "." rest, 0-7 note; second row "." "a" accent "s" slide "b" both.
const line = (notes, marks) => [...notes].map((c, i) => ({g: c === "." ? 0 : 1, d: c === "." ? 0 : +c, a: "ab".includes(marks[i]) ? 1 : 0, s: "sb".includes(marks[i]) ? 1 : 0}));
const lanes = rows => rows.map(r => [...r].map(c => c === "x" ? 1 : c === "X" ? 2 : 0));
const pat = (n, m, rows) => ({line: line(n, m), drums: lanes(rows), len: [16,16,16,16,16,16]});
const S = {
  bpm: 134, scale: 0, cur: 0, mute: LANES.map(() => false),
  k: {cut:.46, res:.72, env:.6, dec:.5, acc:.8, drv:.35, echo:.22, pump:.45},
  pats: [
    pat("00503.0720.45.07", "a.s...b...s.a..s", ["X...X...X...X...", "................", "....x.......x..x", "x.xxx.xxx.xxx.xx", "..x...x...x...x.", "......x...x....."]),
    pat("0.0.7.0.3.0.5.4.", "a...b...a...s.b.", ["X...X...X...X.x.", "....X.......X...", "................", "xxxxxxxxxxxxxxxx", "..x...x...x...x.", "................"]),
    pat("0000500030007642", "a..sb...a..sb.s.", ["X..x..X...x.X...", "....X..x.x..X...", "................", "x.x.x.x.x.x.x.x.", "..............x.", "...x......x....."]),
    pat("0.....0...3.....", "s.....a...b.....", ["X.......X.......", "................", "....X.......X...", "..x...x...x...x.", "................", "...x..x..x......"])]
};
const P = () => S.pats[S.cur];
let playing = false, queued = null, history = [], rnd = 7;
const random = () => (rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0) / 4294967296;
const pick = a => a[Math.floor(random()*a.length)];

function remember(){ history.push(JSON.stringify([S.cur, P()])); if (history.length > 100) history.shift(); $("undo").disabled = false; }
function undo(){
  const h = history.pop(); if (!h) return;
  const [i, p] = JSON.parse(h); S.pats[i] = p; $("undo").disabled = !history.length;
  if (i === S.cur) sendPattern(); draw(); say("Undone.");
}
function say(t){ $("say").textContent = t; }

/* ---------- sound ---------- */
let ctx, node, ids, starting;
const post = m => node?.port.postMessage(m);
const wire = p => ({line: p.line.map(s => ({n: SCALES[S.scale][s.d], g: s.g, a: s.a, s: s.s})), drums: p.drums, len: p.len});
const sendPattern = () => post({type:"pattern", p: wire(P()), id: S.cur});
const param = (id, v) => post({type:"param", i: ids.indexOf(id), v});
const real = ([, , , lo, hi, log], v) => log ? lo*Math.pow(hi/lo, v) : lo + (hi - lo)*v;
function sendKnob(k){ if (!node) return; const v = real(k, S.k[k[0]]); k[2] ? param(k[2], v) : post({type:"pump", v}); }
async function start(){
  ctx = new (window.AudioContext || window.webkitAudioContext)({latencyHint:"interactive"});
  ctx.resume();  // inside the click, before any await, or Safari refuses
  const get = async (u, how) => { const r = await fetch(u); if (!r.ok) throw new Error(u + " " + r.status); return r[how](); };
  const [bytes, list] = await Promise.all([get("../wasm/acid-engineer.wasm", "arrayBuffer"), get("../js/param-ids.json", "json"), ctx.audioWorklet.addModule("../js/worklet.js")]);
  ids = list;
  node = new AudioWorkletNode(ctx, "sour-squares", {numberOfInputs:0, outputChannelCount:[2]});
  node.port.onmessage = e => e.data.type === "tele" && tele(e.data);
  node.connect(ctx.destination);
  post({type:"init", bytes});
  param("send.type", 1); param("send.a", .4); param("send.b", .45); param("send.tone", .45); param("filter.model", 0); param("amp.volume", .8);
  param("seq.tempo", S.bpm); KNOBS.forEach(sendKnob); post({type:"mute", m:S.mute}); sendPattern();
}
async function toggle(){
  try { await (starting ||= start()); } catch (e){ starting = null; say("No sound: " + e.message); return; }
  playing = !playing; if (playing) await ctx.resume();
  post({type: playing ? "play" : "stop"});
  $("play").textContent = playing ? "Stop" : "Play"; $("play").setAttribute("aria-pressed", playing);
  if (!playing){ events = []; now(-1, 0); }
}
function slot(i){
  if (i === S.cur && queued == null) return;
  if (playing){ queued = i === S.cur ? null : i; queued == null ? post({type:"unqueue"}) : post({type:"queue", p:wire(S.pats[i]), id:i}); }
  else { S.cur = i; post({type:"queue", p:wire(P()), id:i}); }
  draw();
}

/* ---------- what sounds now ---------- */
let events = [], scope = null, col = -1, blinkUntil = 0;
function tele(m){
  events.push(...m.steps); scope = m.scope;
  if (m.switched != null){ S.cur = m.switched; queued = null; draw(); }
}
function now(i, n){
  if (col >= 0) for (const b of lineBtns[col]) b.classList.remove("now");
  drumBtns.flat().forEach(b => b.classList.remove("hit"));
  col = i;
  if (i < 0){ $("wave").hidden = true; return; }
  for (const b of lineBtns[i]) b.classList.add("now");
  const p = P(), s = p.line[i];
  LANES.forEach((_, k) => { const at = n % p.len[k]; if (p.drums[k][at] && !S.mute[k]) drumBtns[k][at].classList.add("hit"); });
  if (s.g && s.a) wince(170);
  const w = $("wave"); w.hidden = !s.g;
  if (s.g){ const b = lineBtns[i][s.d]; w.style.left = b.offsetLeft + "px"; w.style.top = b.offsetTop + "px"; if (!b.offsetWidth) w.hidden = true; }
}
const wctx = $("wave").getContext("2d");
function wave(){  // the real waveform, ten fat pixels wide
  const s = P().line[col]; if (!s?.g || !scope) return;
  wctx.clearRect(0, 0, 10, 10);
  wctx.fillStyle = s.a && !s.s ? "#000" : s.s && !s.a ? "#E6FF2A" : "#fff"; if (s.a && s.s) wctx.fillStyle = "#E8321E";
  let z = 0; for (let i = 1; i < 512; i++) if (scope[i-1] < 0 && scope[i] >= 0){ z = i; break; }  // hold it still
  const span = Math.round(ctx.sampleRate/(55*Math.pow(2, SCALES[S.scale][s.d]/12)));
  let last = null;
  for (let x = 0; x < 8; x++){
    const v = scope[Math.min(1023, z + Math.floor(x/8*Math.min(span, 1000 - z)))], y = Math.max(1, Math.min(8, Math.round(4.5 - v*14)));
    const a = last == null ? y : Math.min(y, last), b = last == null ? y : Math.max(y, last);
    wctx.fillRect(x + 1, a, 1, b - a + 1); last = y;
  }
}
function frame(){
  if (playing){ while (events.length && events[0].t + (ctx.outputLatency || 0) <= ctx.currentTime){ const e = events.shift(); now(e.i, e.n); } if (col >= 0) wave(); }
  if (blinkUntil && performance.now() > blinkUntil){ blinkUntil = 0; lemon(false); }
  requestAnimationFrame(frame);
}

/* ---------- the lemon: 16 x 13 pixels ---------- */
const BODY = ["......yyyy......","....yyyyyyyy....","...yyyyyyyyyy...","..yyyyyyyyyyyy..",".yyyyyyyyyyyyyy.","yyyyyyyyyyyyyyyy","yyyyyyyyyyyyyyyy","yyyyyyyyyyyyyyyy",".yyyyyyyyyyyyyy.","..yyyyyyyyyyyy..","...yyyyyyyyyy...","....yyyyyyyy....","......yyyy......"];
const CALM = [[5,4],[5,5],[10,4],[10,5],[5,8],[6,8],[7,8],[8,8],[9,8],[10,8]];
const SOUR = [[4,3],[5,4],[4,5],[11,3],[10,4],[11,5],[5,9],[6,8],[7,9],[8,8],[9,9],[10,8]];
function lemon(sour){
  let r = ""; BODY.forEach((l, y) => { const a = l.indexOf("y"); r += `<rect x="${a}" y="${y}" width="${16 - 2*a}" height="1" fill="#E6FF2A"/>`; });
  (sour ? SOUR : CALM).forEach(([x, y]) => r += `<rect x="${x}" y="${y}" width="1" height="1"/>`);
  $("lemon").innerHTML = `<svg viewBox="0 0 16 13" aria-hidden="true">${r}</svg>`;
}
function wince(ms){ if (!blinkUntil) lemon(true); blinkUntil = performance.now() + ms; }

function squeeze(){
  remember(); const p = P(), done = [];
  for (let n = 0; n < 3; n++){
    const i = Math.floor(random()*16), s = p.line[i];
    switch (pick(["note", "note", "accent", "slide", "rest", "drum"])){
      case "note": s.g = 1; s.d = pick([0,0,0,1,2,3,4,5,5,6,7]); done.push("note " + (i+1)); break;
      case "accent": s.g = 1; s.a ^= 1; done.push("accent " + (i+1)); break;
      case "slide": s.g = 1; s.s ^= 1; done.push("slide " + (i+1)); break;
      case "rest": if (i % 4){ s.g ^= 1; done.push((s.g ? "note " : "rest ") + (i+1)); } break;
      default: { const k = 1 + Math.floor(random()*5), at = i % p.len[k]; p.drums[k][at] = p.drums[k][at] ? 0 : 1; done.push(LANES[k] + " " + (at+1)); }  // never the kick
    }
  }
  sendPattern(); draw(); wince(420); say("Squeezed: " + (done.join(", ") || "nothing, this time") + ".");
}

/* ---------- squares ---------- */
const lineBtns = Array.from({length:16}, () => []), drumBtns = LANES.map(() => []);
function grid(host, rows, make){
  for (let y = 0; y < rows; y++) for (let x = 0; x < 16; x++){
    const b = document.createElement("button"); b.className = x < 8 ? "h0" : "h1"; b.tabIndex = x || y ? -1 : 0; b.dataset.x = x; b.dataset.y = y; make(b, x, y); host.append(b);
  }
  host.addEventListener("focusin", e => { host.querySelectorAll('[tabindex="0"]').forEach(b => b.tabIndex = -1); e.target.tabIndex = 0; });
  host.addEventListener("keydown", e => {
    const d = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[e.key]; if (!d) return;
    e.preventDefault(); const x = (+e.target.dataset.x + d[0] + 16) % 16, y = Math.max(0, Math.min(rows - 1, +e.target.dataset.y + d[1]));
    half(x < 8 ? 0 : 1); host.querySelector(`[data-x="${x}"][data-y="${y}"]`).focus();
  });
}
grid($("line"), 8, (b, x, y) => { const d = 7 - y; lineBtns[x][d] = b; b.onclick = () => press(x, d); });
grid($("drums"), 6, (b, x, y) => {
  drumBtns[y][x] = b; b.innerHTML = "<b></b>"; if (!x) b.firstChild.textContent = LANES[y];
  b.onclick = () => { if (x >= P().len[y]) { say(`This ${LANES[y]} lane is ${P().len[y]} steps long.`); return; } remember(); const l = P().drums[y]; l[x] = (l[x] + 1) % 3; sendPattern(); draw(); say(`${LANES[y]} ${x+1}: ${["off", "hit", "accent"][l[x]]}`); };
});
const kind = s => !s.g ? "off" : s.a && s.s ? "accent and slide" : s.a ? "accent" : s.s ? "slide" : "note";
function press(x, d){  // a new place moves the note; the same place goes note, accent, slide, both, off
  remember(); const s = P().line[x];
  if (!s.g){ s.g = 1; s.d = d; s.a = s.s = 0; }
  else if (s.d !== d) s.d = d;
  else if (!s.a && !s.s) s.a = 1;
  else if (s.a && !s.s){ s.a = 0; s.s = 1; }
  else if (!s.a) s.a = 1;
  else s.g = s.a = s.s = 0;
  sendPattern(); draw(); say(`Step ${x+1}: ${name(d)}, ${kind(s)}`);
}
const name = d => { const n = SCALES[S.scale][d]; return NOTES[n % 12] + (n < 3 ? 1 : n < 15 ? 2 : 3); };
function draw(){
  const p = P();
  lineBtns.forEach((c, x) => c.forEach((b, d) => {
    const s = p.line[x], on = !!s.g && s.d === d;
    b.classList.toggle("on", on); b.classList.toggle("acc", on && !!s.a); b.classList.toggle("sl", on && !!s.s);
    b.setAttribute("aria-label", `Step ${x+1}, ${name(d)}${on ? ", " + kind(s) : ""}`);
  }));
  drumBtns.forEach((l, k) => l.forEach((b, x) => {
    const v = p.drums[k][x], inside = x < p.len[k];
    b.classList.toggle("on", inside && v > 0); b.classList.toggle("acc", inside && v === 2 && !S.mute[k]); b.classList.toggle("out", !inside);
    b.classList.toggle("muted", S.mute[k]); b.classList.toggle("q", x % 4 !== 0);
    b.setAttribute("aria-label", `${LANES[k]}, step ${x+1}${inside ? ["", ", hit", ", accent"][v] : ", outside the lane"}`);
  }));
  document.querySelectorAll(".slot").forEach((b, i) => { b.setAttribute("aria-pressed", i === S.cur); b.classList.toggle("queued", i === queued); });
}
function half(h){ document.body.dataset.half = h; document.querySelectorAll("[data-h]").forEach(b => b.setAttribute("aria-pressed", +b.dataset.h === h)); }

/* ---------- controls ---------- */
KNOBS.forEach(k => {
  const [id, label, , , , , unit] = k, el = document.createElement("label");
  el.innerHTML = `<span class="fill"></span><span class="tag">${label}</span><span class="val px"></span><input type="range" min="0" max="100" step="1" id="k-${id}" aria-label="${label}">`;
  $("knobs").append(el);
  const inp = el.querySelector("input"), show = () => {
    const v = real(k, S.k[id]);
    el.querySelector(".fill").style.height = Math.round(S.k[id]*16)/16*100 + "%";  // moves in sixteenths, like everything here
    const t = unit === "Hz" ? Math.round(v) + " Hz" : unit === "s" ? v.toFixed(2) + " s" : unit === "dB" ? Math.round(v) + " dB" : String(Math.round(S.k[id]*100));
    el.querySelector(".val").textContent = t; inp.value = S.k[id]*100; inp.setAttribute("aria-valuetext", t);
  };
  const set = v => { S.k[id] = Math.max(0, Math.min(1, v)); show(); sendKnob(k); };
  inp.oninput = () => set(inp.value/100);
  // Mouse: drag up or right. Touch: drag sideways, because up and down must still scroll the page.
  let from = null;
  inp.addEventListener("pointerdown", e => { e.preventDefault(); inp.focus({focusVisible:false}); from = [e.clientX - e.clientY, S.k[id]]; inp.setPointerCapture(e.pointerId); });
  inp.addEventListener("pointermove", e => { if (from) set(from[1] + (e.clientX - e.clientY - from[0])/200); });
  inp.addEventListener("pointerup", () => from = null); inp.addEventListener("pointercancel", () => { if (from) set(from[1]); from = null; });  // it was a scroll
  k.show = show; show();
});
LANES.forEach((n, k) => {
  const b = document.createElement("button"); b.textContent = n; b.setAttribute("aria-pressed", S.mute[k]);
  b.onclick = () => { S.mute[k] = !S.mute[k]; b.setAttribute("aria-pressed", S.mute[k]); post({type:"mute", m:S.mute}); draw(); };
  $("mutes").append(b);
});

/* ---------- Euclid ---------- */
const euclid = (k, n, r) => Array.from({length:n}, (_, i) => ((i + n - r % n) % n * k) % n < k ? 1 : 0);
function ring(){
  const n = +$("en").value; $("ek").max = n; $("er").max = n - 1;
  const k = +$("ek").value, r = +$("er").value, e = euclid(k, n, r), size = Math.min(54, 790/n);
  $("eko").textContent = k; $("eno").textContent = n; $("ero").textContent = r;
  $("ring").innerHTML = e.map((h, i) => { const a = i/n*2*Math.PI - Math.PI/2, x = 240 + 175*Math.cos(a) - size/2, y = 240 + 175*Math.sin(a) - size/2;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size}" height="${size}" fill="${h ? (i ? "#E8321E" : "#E6FF2A") : "none"}" stroke="${h ? "none" : "#fff"}" stroke-width="3"/>`; }).join("")
    + `<text x="240" y="262" text-anchor="middle" fill="#fff" font-family="Tiny5,monospace" font-size="72">${k} in ${n}</text>`;
  return e;
}
let euTouched = false;
function euWrite(){
  const e = ring(), t = $("et").value, p = P();
  if (!euTouched){ remember(); euTouched = true; }  // one drag, one undo
  if (t === "line") p.line.forEach((s, i) => { s.g = e[i % e.length]; });
  else { p.len[t] = e.length; p.drums[t] = Array.from({length:16}, (_, i) => e[i] ? (i ? 1 : 2) : 0); }
  sendPattern(); draw(); say(`${$("ek").value} hits in ${e.length} steps, on the ${t === "line" ? "line" : LANES[t]}.`);
}
["ek", "en", "er"].forEach(i => { $(i).oninput = euWrite; $(i).onchange = () => euTouched = false; });
$("et").onchange = () => { euWrite(); euTouched = false; };

/* ---------- link: the whole piece in the address ---------- */
function pack(){
  const p = S.pats.map(p => [p.line.map(s => s.g ? s.d : ".").join(""), p.line.map(s => ".asb"[s.a + 2*s.s]).join(""), ...p.drums.map((l, k) => l.map(v => ".xX"[v]).join("") + p.len[k].toString(17))].join("~"));
  return ["1", S.bpm, S.scale, S.cur, KNOBS.map(k => Math.round(S.k[k[0]]*100)).join("-"), ...p].join("_");
}
function unpack(t){  // anything odd: ignore the whole link
  const [v, bpm, scale, cur, k, ...ps] = t.split("_"), ks = (k || "").split("-").map(Number);
  if (v !== "1" || !(bpm >= 60 && bpm <= 180) || !SCALES[scale] || !["0","1","2","3"].includes(cur) || ks.length !== KNOBS.length || !ks.every(x => x >= 0 && x <= 100) || ps.length !== 4) return false;
  const pats = [];
  for (const q of ps){
    const [n, m, ...d] = q.split("~");
    if (!/^[.0-7]{16}$/.test(n) || !/^[.asb]{16}$/.test(m) || d.length !== 6 || !d.every(l => /^[.xX]{16}[2-9a-g]$/.test(l))) return false;
    const p = pat(n, m, d.map(l => l.slice(0, 16))); p.len = d.map(l => parseInt(l[16], 17)); pats.push(p);
  }
  Object.assign(S, {bpm:+bpm, scale:+scale, cur:+cur, pats}); KNOBS.forEach((q, i) => S.k[q[0]] = ks[i]/100); return true;
}
$("link").onclick = async () => {
  window.history.replaceState(null, "", "#" + pack());
  try { await navigator.clipboard.writeText(location.href); say("Link copied. The whole piece is in it."); } catch { say("The link is in the address bar. Copy it from there."); }
};

/* ---------- wiring ---------- */
$("play").onclick = toggle; $("undo").onclick = undo; $("lemon").onclick = squeeze;
$("bpm").onchange = () => { S.bpm = Math.max(60, Math.min(180, Math.round(+$("bpm").value) || 134)); $("bpm").value = S.bpm; if (node) param("seq.tempo", S.bpm); };
$("scale").onchange = () => { S.scale = +$("scale").value; sendPattern(); draw(); };
document.querySelectorAll(".slot").forEach(b => b.onclick = () => slot(+b.dataset.s));
document.querySelectorAll("[data-h]").forEach(b => b.onclick = () => half(+b.dataset.h));
document.addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("select,input[type=number]")) return;
  const k = e.key.toLowerCase();
  if (k === " "){ e.preventDefault(); if (!e.repeat) toggle(); }
  else if (k === "m") squeeze(); else if (k === "z") undo(); else if ("1234".includes(k)) slot(+k - 1);
});
document.addEventListener("keyup", e => { if (e.key === " " && e.target.matches("button")) e.preventDefault(); });  // Space plays, Enter presses
if (location.hash.length > 1 && !unpack(decodeURIComponent(location.hash.slice(1)))) say("That link is damaged. Here is the first pattern instead.");
$("bpm").value = S.bpm; $("scale").value = S.scale; KNOBS.forEach(k => k.show());
lemon(false); ring(); draw(); requestAnimationFrame(frame);
