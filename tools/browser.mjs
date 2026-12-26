// The check in a real browser: node tools/browser.mjs [minutes]
// Four parts run at the same time, each in its own Chrome: keys (a loop from nothing without a mouse), links (and copying),
// phone (fingers, sound taken away), out (WAV, MIDI clock, controller). Then "long", alone: it plays for some minutes while
// keys, squeezes, switches and window sizes change all the time, and reads Chrome's own dropout counter. Muted.
// One part: node tools/browser.mjs keys. Only the long run: node tools/browser.mjs long 10.
import { render, wav } from "../docs/js/render.js"; import { firstPiece } from "../docs/js/state.js"; import { freePorts } from "./ports.mjs";
import { spawn } from "node:child_process"; import { mkdtempSync, readFileSync, rmSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const PARTS = ["keys", "links", "phone", "out", "long"], part = PARTS.includes(process.argv[2]) ? process.argv[2] : null;
if (!part){
  const go = (...a) => new Promise(r => { let t = ""; const c = spawn(process.execPath, [process.argv[1], ...a]); c.stdout.on("data", d => t += d); c.stderr.on("data", d => t += d); c.on("close", code => { console.log(`${a[0]}\n${t}`); r(code); }); });
  const codes = await Promise.all(PARTS.slice(0, 4).map(n => go(n))); codes.push(await go("long", process.argv[2] ?? "10"));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
const minutes = +(process.argv[3] ?? 10), [port, web] = await freePorts(2), dir = mkdtempSync(join(tmpdir(), "sour-")), root = new URL("../docs/", import.meta.url).pathname;
const wait = ms => new Promise(r => setTimeout(r, ms));
const server = spawn("python3", ["-m", "http.server", String(web), "--bind", "127.0.0.1", "--directory", root], {stdio:"ignore"});
const chrome = spawn(process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--no-first-run", `--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, "about:blank"], {stdio:"ignore"});
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };
try {
  let tab; for (let i = 0; i < 50 && !tab; i++){ await wait(200); tab = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(t => t.type === "page"), () => null); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const open = new Map(), errors = [], hosts = new Set();
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.id){ open.get(m.id)(m); open.delete(m.id); }
    else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description);
    else if (m.method === "Network.requestWillBeSent") hosts.add(new URL(m.params.request.url).host);
    else if (m.method === "Network.responseReceived" && m.params.response.status >= 400) errors.push(m.params.response.url); };
  const cdp = (method, params = {}) => new Promise(r => { open.set(++id, r); ws.send(JSON.stringify({id, method, params})); });
  const run = async x => (await cdp("Runtime.evaluate", {expression:x, awaitPromise:true, returnByValue:true})).result.result?.value;
  const CODE = {" ":"Space", Enter:"Enter"}, VK = {" ":32, Enter:13, Tab:9, Delete:46, ArrowLeft:37, ArrowUp:38, ArrowRight:39, ArrowDown:40};
  const key = async (k, modifiers = 0) => {
    const base = {key:k, code: CODE[k] ?? k, windowsVirtualKeyCode: VK[k] ?? k.toUpperCase().charCodeAt(0), modifiers};
    await cdp("Input.dispatchKeyEvent", {type:"keyDown", ...base, ...(k.length === 1 || k === "Enter" ? {text: k === "Enter" ? "\r" : k} : {})});
    await cdp("Input.dispatchKeyEvent", {type:"keyUp", ...base});
  };
  const keys = async list => { for (const k of list) await key(k); };
  const size = (width, height) => cdp("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor:1, mobile:false});
  await cdp("Runtime.enable"); await cdp("Network.enable"); await cdp("Page.enable"); await size(1280, 800);
  await cdp("Page.navigate", {url:`http://127.0.0.1:${web}/`}); await wait(1500);

  const P = i => run(`JSON.stringify(sour.store.piece.pats[${i}])`), said = () => run("document.getElementById('say').textContent"), saved = () => run("localStorage.getItem('sour-squares')");
  const goto = async h => { await cdp("Page.navigate", {url:"about:blank"}); await cdp("Page.navigate", {url:`http://127.0.0.1:${web}/${h}`}); await wait(900); };
  const shift = async n => { for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", {type, key:"!@#$"[n-1], code:"Digit" + n, windowsVirtualKeyCode:48 + n, modifiers:8}); };

  if (part === "keys"){
  // Empty pattern A, then write a loop: no mouse anywhere.
  await key("l"); for (let x = 0; x < 16; x++) await keys(["Delete", "ArrowRight"]);
  ok(await run("sour.pack().split('_')[5].startsWith('................~')"), "Delete and arrows empty the line");
  await key("d"); for (let y = 0; y < 6; y++){ for (let x = 0; x < 16; x++) await keys(["Delete", "ArrowRight"]); await key("ArrowDown"); }
  ok(await run("sour.store.piece.pats[0].drums.flat().every(v => !v)"), "and the drums");
  await key("l"); await keys(["Enter", "a", "ArrowRight", "ArrowRight", "ArrowUp", "ArrowUp", "s", "ArrowRight", "ArrowRight", "Enter"]);
  await key("d"); for (let i = 0; i < 4; i++) await keys(["a", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight"]);
  await keys(["ArrowDown", "ArrowDown", "ArrowDown", "Enter", "ArrowRight", "ArrowRight", "Enter", "x"]);
  const got = await run("sour.pack().split('_')[5]");
  ok(got === "0.2.2...........~a.s.............~X...X...X...X...g~................g~................g~x.x.............g~................g~................g", "a loop written with keys only: " + got.slice(0, 52));
  ok(await run("document.querySelectorAll('#mutes [aria-pressed=true]').length === 1"), "X mutes the lane under the focus"); await key("x");
  const piece = "JSON.stringify(sour.store.piece)", P0 = "sour.store.piece.pats[0]";
  await key("d"); await keys(["ArrowDown", "ArrowDown", "ArrowDown", ",", ",", ","]); ok(await run(P0 + ".len[3] === 13 && document.getElementById('len-hat').value === '13'"), ", makes the hat 13 steps long");
  await run("document.querySelector('[data-grid=drums][data-x=\"15\"][data-y=\"3\"]').click()"); ok(await run(P0 + ".len[3] === 16"), "pressing outside the lane makes it reach there");
  await key("l"); await key("p"); const line0 = await run(`JSON.stringify(${P0}.line)`), all0 = await run(piece); for (let i = 0; i < 20; i++) await key("m");
  ok(await run(`JSON.stringify(${P0}.line)`) === line0 && await run(piece) !== all0, "P protects the line through 20 squeezes"); ok(await run("document.querySelectorAll('.new').length > 0"), "the page marks what changed"); await key("z"); ok(await run("document.querySelectorAll('.new').length === 0"), "and undo takes the marks away at once"); await key("z", 8);
  for (let i = 0; i < 20; i++) await key("z"); ok(await run(piece) === all0, "Z undoes all 20"); await key("p");
  const ring0 = await run(piece); await run("(() => { const t = document.getElementById('et'); t.value = '0'; t.dispatchEvent(new Event('change')); })()"); ok(await run(piece) === ring0 && await run("document.getElementById('ek').value === '4'"), "choosing a ring target writes nothing and shows its hits");
  await key("k"); const cut = await run("sour.store.piece.k.cut"); await keys(["ArrowUp", "ArrowUp", "ArrowUp"]);
  ok(await run(`Math.abs(sour.store.piece.k.cut - ${cut} - .03) < 1e-9`), "arrows turn a control"); await key("Tab");
  ok(await run("document.activeElement.id === 'k-res'"), "Tab goes to the next control");
  await key("="); ok(await run("sour.store.piece.bpm === 135"), "= makes it faster");
  await key("z"); await key("z"); ok(await run(`sour.store.piece.bpm === 134 && sour.store.piece.k.cut === ${cut}`), "Z undoes the tempo, then the whole turn of the control");
  await key("z", 8); ok(await run(`sour.store.piece.k.cut !== ${cut}`), "Shift Z brings it back");
  await key(" "); await wait(1500); ok(await run("sour.sound.playing && sour.sound.ctx.state === 'running' && document.querySelectorAll('.now').length === 8"), "Space plays, and the page follows");
  await key("2"); await wait(2200); ok(await run("sour.cur === 1"), "2 switches the pattern on the bar"); await key("1"); await wait(2200);
  await key("m"); const before = await run("sour.pack()"); await cdp("Page.reload"); await wait(1500);
  ok(await run("sour.pack()") === before, "a reload right after a change finds the same piece");

  // A slow connection: letters, mutes and squares pressed while the sound loads must be what then plays.
  await run(`(() => { const f = window.fetch; window.fetch = async (...a) => { await new Promise(r => setTimeout(r, 700)); return f(...a); }; window.told = []; const post = MessagePort.prototype.postMessage; MessagePort.prototype.postMessage = function(m, ...o){ told.push(structuredClone({type:m.type, id:m.id, p:m.p, m:m.m})); return post.call(this, m, ...o); }; })()`);
  await key(" "); await wait(100); await key("3"); await key("d"); await key("x"); await key("a"); await wait(1500);
  ok(await run(`(() => { const before = told.slice(0, told.findIndex(t => t.type === "play")), p = before.findLast(t => t.p), m = before.findLast(t => t.type === "mute"); return sour.sound.playing && sour.cur === 2 && p.id === 2 && JSON.stringify(p.p.drums) === JSON.stringify(sour.store.piece.pats[2].drums) && m.m[0] === true; })()`), "what is pressed while the sound loads is what plays"); await key("x");
  // Letters pressed while the sound sleeps, and another right after Play: the page and the sound must agree.
  await run("document.activeElement.blur()"); await key(" "); await key("1"); await wait(4600); await key("2"); await key(" "); await wait(5); await key("3"); await wait(250); const wants = await run("document.querySelectorAll('.queued').length"); await wait(2200);
  ok(wants === 1 && await run("sour.cur") === 2, "a letter pressed right after Play still waits, and comes in on the bar"); await key(" ");
  }

  if (part === "links"){
  // Starters.
  const s1 = await run("sour.pack()"); await run("document.querySelectorAll('#starters button')[10].click()"); ok(await run("sour.store.piece.pats[0].len[3] === 7 && document.querySelectorAll('#starters [aria-pressed=true]').length === 1") && (await said()).startsWith("Vinegar, on pattern A"), "a starter fills the pattern you are on"); await key("z"); ok(await run("sour.pack()") === s1, "and undo brings the old one back");
  // Copy between patterns, and links as people meet them.
  const here = await run("sour.cur"), oldC = await P(2); await shift(3); ok(await P(2) === await P(here) && await P(2) !== oldC && await run("sour.cur") === here, "Shift 3 copies to C and stays: " + await said());
  await key("z"); ok(await P(2) === oldC, "Z brings the old C back");
  await run("document.getElementById('copy').click()"); const targets = await run("document.querySelectorAll('.target').length"); await run("document.querySelectorAll('.slot')[3].click()");
  ok(targets === 3 && await P(3) === await P(here) && await run("sour.cur") === here && await run("document.querySelectorAll('.target').length === 0"), "Copy, then D, copies to D"); await key("c"); await key("Escape"); ok(await said() === "Nothing copied.", "Esc stops a copy");
  await key(" "); await wait(900); await key("2"); await shift(2); ok(await P(1) === await P(here), "copying to the pattern that waits for the bar"); await wait(2200); ok(await run("sour.cur") === 1, "and it still comes in"); await key(" ");
  await wait(400); const own = await saved(), other = await run("import('./js/state.js').then(m => { const p = m.firstPiece(); p.bpm = 97; p.pats[0].len[3] = 5; return m.pack(p, 3); })");
  await goto("#" + other); ok(await run("sour.pack()") === other && (await said()).startsWith("Opened from a link"), "a link opens its piece"); await key("1"); await wait(400);
  ok(await saved() === own, "only looking at it does not replace the saved piece"); await key("z"); ok(await run("sour.pack().slice(0,-2)").then(t => t.split("_").slice(4).join() ) === own.slice(0,-2).split("_").slice(4).join(), "undo brings back your own piece");
  await goto("#" + other); await key("="); const edited = await run("sour.pack()"); await cdp("Page.reload"); await wait(900); ok(await run("sour.pack()") === edited && await run("location.hash === ''"), "a change to a linked piece survives a reload");
  await run(`location.hash = "${other}"`); await wait(200); ok(await run("sour.pack()") === other, "a link pasted over the open page opens"); await key("z"); ok(await run("sour.store.piece.bpm") === 98, "and can be undone");
  const safe = await saved(); let whole = true; for (const h of ["#%", "#%E0%A4%A", "#" + other.slice(0, 300), "#hello"]){ await goto(h); whole &&= await run("sour.pack()") === safe && (await said()).includes("damaged"); } ok(whole, "damaged links are refused and the saved piece opens");
  await goto("#2" + other.slice(1)); ok((await said()).includes("newer"), "a link from a newer version says so"); await goto("");
  const undone = await run("(() => { const s = document.styleSheets[0]; return document.fonts.check('20px Tiny5') && document.fonts.check('500 16px \"DM Mono\"'); })()");
  ok(undone && [...hosts].join() === `127.0.0.1:${web}`, "fonts are ours; nothing is fetched from elsewhere");
  }

  if (part === "phone"){
  // A phone: 390 px, touch. Then the ways a phone takes the sound away.
  await cdp("Emulation.setTouchEmulationEnabled", {enabled:true, maxTouchPoints:5}); await cdp("Emulation.setDeviceMetricsOverride", {width:390, height:800, deviceScaleFactor:2, mobile:true}); await goto("?phone");
  const small = "[...document.querySelectorAll('button,input,select')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.width < 44 || r.height < 44); }).map(e => (e.id || e.className || e.textContent) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height)).slice(0, 4).join()";
  for (const [w, h] of [[360, 740], [390, 800], [844, 390], [820, 1180]]){ await cdp("Emulation.setDeviceMetricsOverride", {width:w, height:h, deviceScaleFactor:2, mobile:true}); await wait(150); const s = await run(small), wide = await run("document.documentElement.scrollWidth - innerWidth"); ok(s === "" && wide <= 0, `${w} x ${h}: nothing under 44 px, nothing wider than the screen${s && ": " + s}`); }
  await cdp("Emulation.setDeviceMetricsOverride", {width:390, height:800, deviceScaleFactor:2, mobile:true}); await wait(150);
  const top = () => run("document.getElementById('drums').offsetTop"); let moved = 0; for (const w of [360, 390, 800, 1024, 1280]){ await cdp("Emulation.setDeviceMetricsOverride", {width:w, height:800, deviceScaleFactor:1, mobile:true}); await wait(80); const h = await (await run("document.getElementById('say').textContent = 'Stopped.'"), top()); await run("document.getElementById('say').textContent = 'Squeezed: snare 13 softer, open 11 accent, hat 16 off.'"); if (await top() !== h) moved++; } ok(!moved, "a long message does not move the drums"); await cdp("Emulation.setDeviceMetricsOverride", {width:390, height:800, deviceScaleFactor:2, mobile:true}); await wait(150);
  const at = async (sel, dx = 0, dy = 0) => { const [x, y] = await run(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({block:"center"}); const r = e.getBoundingClientRect(); return [r.x + r.width/2, r.y + r.height/2]; })()`); await cdp("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[{x, y}]}); if (dx || dy) for (let i = 1; i <= 8; i++) await cdp("Input.dispatchTouchEvent", {type:"touchMove", touchPoints:[{x: x + dx*i/8, y: y + dy*i/8}]}); await cdp("Input.dispatchTouchEvent", {type:"touchEnd", touchPoints:[]}); await wait(400); };
  const was = await run("sour.pack()"); await at('[data-grid=line][data-x="1"][data-y="3"]'); ok(await run("sour.store.past.at(-1).label").then(l => l.startsWith("step 2")), "a tap on a square changes it"); await run("document.getElementById('undo').click()"); ok(await run("sour.pack()") === was, "and undo works");
  const k0 = await run("sour.store.piece.k.res"); await at("#k-res", -80); ok(await run("sour.store.piece.k.res") < k0 - .2, "a finger sideways turns a control"); const k1 = await run("sour.store.piece.k.res"), y1 = await run("scrollY"); await at("#k-res", 0, -150); ok(await run("sour.store.piece.k.res") === k1 && await run("scrollY") !== y1, "a finger upwards scrolls and leaves it alone");
  await at("#play"); await wait(1200); ok(await run("sour.sound.playing && sour.sound.ctx.state === 'running'"), "a tap on Play plays");
  await run("sour.sound.ctx.suspend()"); await wait(1500); ok(await run("sour.sound.playing && sour.sound.ctx.state === 'running'"), "sound taken away for a moment comes back by itself");
  await run("(() => { const c = sour.sound.ctx; c.resume = () => new Promise(() => {}); c.suspend(); })()"); await wait(2400); ok(await run("!sour.sound.playing && document.getElementById('play').textContent === 'Play' && document.getElementById('say').textContent.includes('Press play')"), "taken away for good, the page says so");
  await at("#play"); await wait(1200); ok(await run("sour.sound.playing && sour.sound.ctx.state === 'running' && document.querySelectorAll('.now').length === 8"), "and Play starts a new one");
  await at("#play"); await wait(4600); ok(await run("sour.sound.ctx.state === 'suspended'"), "stopped, the audio thread sleeps"); await at("#play"); await wait(800); ok(await run("sour.sound.playing && sour.sound.ctx.state === 'running'"), "and wakes on Play");
  }

  if (part === "out"){
  // WAV: the file the page saves, against the one Node makes.
  await run("localStorage.clear()"); await cdp("Page.navigate", {url:"about:blank"}); await cdp("Page.addScriptToEvaluateOnNewDocument", {source:`
    const url = URL.createObjectURL; URL.createObjectURL = b => { window.blob = b; return url.call(URL, b); };
    window.midiSent = []; const out = {id:"x", name:"Test box", state:"connected", send:(b, at) => midiSent.push([b[0], at ?? performance.now()])}; window.midi = {outputs:new Map([["x", out]])}; navigator.requestMIDIAccess = async () => midi;
    window.pads = []; navigator.getGamepads = () => pads;`});
  await cdp("Page.setDownloadBehavior", {behavior:"allow", downloadPath:dir}); await goto("?out"); await run("document.getElementById('bars').value = '2'"); await key("w");
  let file; for (let i = 0; i < 40 && !file; i++){ await wait(150); file = await run(`(async () => { if (!window.blob) return ""; const f = new Uint8Array(await blob.arrayBuffer()); let h = 2166136261; for (const b of f) h = Math.imul(h ^ b, 16777619); return [f.length, h >>> 0].join(); })()`); }
  const mine = new Uint8Array(wav(await render({piece:firstPiece(), id:0, mute:Array(6).fill(false), bars:2}, {bytes:readFileSync(root + "wasm/acid-engineer.wasm"), ids:JSON.parse(readFileSync(root + "js/param-ids.json"))}))); let h = 2166136261; for (const b of mine) h = Math.imul(h ^ b, 16777619);
  ok(file === [mine.length, h >>> 0].join(), `the page's WAV is byte for byte the one made in Node (${mine.length} bytes)`); ok((await said()).startsWith("Saved sour-squares-A-134bpm-2bars.wav"), "and it says so");
  // MIDI clock, with a pretend machine on the other end.
  await run("document.getElementById('midion').click()"); await wait(200); await run("(() => { const m = document.getElementById('midi'); m.value = 'x'; m.dispatchEvent(new Event('change')); })()"); await run("document.activeElement.blur()");
  await run("(() => { const s = sour.sound, was = s.onstep; window.stepAt = []; s.onstep = (n, t) => { stepAt[n] = s.wall(t); was(n, t); }; })()");
  await key(" "); await wait(4000); await key(" "); await wait(100);
  const m = await run("({sent: midiSent, steps: stepAt})"), ticks = m.sent.filter(s => s[0] === 0xF8).map(s => s[1]), gap = 60000/134/24, off = m.steps.slice(4).map((t, i) => Math.abs(ticks[(i + 4)*6] - t)), begin = Math.abs(ticks[0] - m.steps[0]), uneven = Math.max(...ticks.slice(25).map((t, i) => Math.abs(t - ticks[i + 24] - gap)));
  ok(m.sent[0][0] === 0xFA && m.sent.at(-1)[0] === 0xFC && m.steps.length > 25, `Start, ${ticks.length} ticks, Stop`); ok(begin < 12 && Math.max(...off) < 8 && uneven < 3, `the first tick is ${begin.toFixed(1)} ms from the first step, later ones within ${Math.max(...off).toFixed(1)} ms, gaps within ${uneven.toFixed(1)} ms`);
  // A game controller, pretended too.
  const hold = async (i, axes = [0,0,0,0], ms = 60) => { await run(`pads = [{index:0, connected:true, axes:${JSON.stringify(axes)}, buttons:Array.from({length:17}, (_, n) => ({pressed:n === ${i}, value:n === ${i} ? 1 : 0}))}]`); await wait(ms); await run("pads = [{...pads[0], axes:[0,0,0,0], buttons:pads[0].buttons.map(() => ({pressed:false, value:0}))}]"); await wait(60); };
  await hold(-1); await hold(15); ok(await run("document.activeElement.dataset.grid === 'line' && document.body.classList.contains('pad')"), "an arrow on the controller goes to the line"); await hold(15); const x = await run("document.activeElement.dataset.x"); const s0 = await run("sour.pack()"); await hold(0);
  ok(x === "1" && await run("sour.pack()") !== s0, "arrow moves, A changes the square"); await hold(8); ok(await run("sour.pack()") === s0, "Back undoes it"); await hold(5); ok(await run("sour.cur") === 1, "RB goes to the next pattern"); await hold(4);
  const c0 = await run("sour.store.piece.k.cut"); await hold(-1, [1,0,0,0], 500); ok(await run("sour.store.piece.k.cut") > c0 + .15, "the left stick opens the cutoff"); await hold(9); await wait(900); ok(await run("sour.sound.playing"), "Start plays"); await hold(9); ok(await run("!sour.sound.playing"), "and stops"); await run("pads = []");
  }

  if (part === "long"){
  // The long run.
  await run("document.activeElement.blur()"); await key(" "); await wait(1500); await run("sour.sound.ctx.playbackStats?.resetLatency?.()");
  const count = () => run("sour.sound.ctx.playbackStats?.underrunEvents ?? -1"), first = await count(), t0 = Date.now(), when = [];
  const end = t0 + minutes*60000; let n = 0, seen = first;
  while (Date.now() < end){
    await size(1000 + (n*137) % 900, 640 + (n*91) % 500);
    if (n % 7 === 3) await key("m"); if (n % 11 === 5) await key("z"); if (n % 40 === 20) await key(String(1 + (n/20) % 4 | 0)); if (n % 5 === 0) await keys(["k", n % 2 ? "ArrowUp" : "ArrowDown"]);
    n++; await wait(250); const c = await count(); if (c !== seen){ when.push(`${c - seen} at ${Math.round((Date.now() - t0)/1000)} s`); seen = c; }
  }
  const s = await run("({...(sour.sound.ctx.playbackStats?.toJSON() ?? {}), playing: sour.sound.playing, state: sour.sound.ctx.state, waiting: sour.sound.events.length})");
  ok(s.playing && s.state === "running", `still playing after ${minutes} min and ${n} disturbances`);
  ok(s.underrunEvents === 0, `dropouts: ${s.underrunEvents} in ${Math.round(s.totalDuration)} s of sound${first > 0 ? `; ${first} while starting` : ""}${when.length ? "; " + when.join(", ") : ""}`); ok(!errors.length, "no errors" + (errors.length ? ": " + errors.join(" | ") : ""));
  }
} catch (e){ ok(false, String(e.stack)); }
finally { chrome.kill(); server.kill(); await wait(500); rmSync(dir, {recursive:true, force:true}); }
process.exit(bad ? 1 : 0);
