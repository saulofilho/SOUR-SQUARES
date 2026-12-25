// The check in a real browser: node tools/browser.mjs [minutes] [screenshot.png]
// Makes a loop from nothing with the keyboard only, then keeps playing while keys, squeezes, switches and window sizes
// change all the time, and reads Chrome's own dropout counter. Muted.
import { spawn } from "node:child_process"; import { mkdtempSync, rmSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const minutes = +(process.argv[2] ?? 10), port = 9517, web = 9518, dir = mkdtempSync(join(tmpdir(), "sour-")), root = new URL("../docs/", import.meta.url).pathname;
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
  ok(await run(`JSON.stringify(${P0}.line)`) === line0 && await run(piece) !== all0, "P protects the line through 20 squeezes"); ok(await run("document.querySelectorAll('.new').length > 0"), "the page marks what changed");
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

  // Copy between patterns, and links as people meet them.
  const P = i => run(`JSON.stringify(sour.store.piece.pats[${i}])`), said = () => run("document.getElementById('say').textContent"), saved = () => run("localStorage.getItem('sour-squares')");
  const goto = async h => { await cdp("Page.navigate", {url:"about:blank"}); await cdp("Page.navigate", {url:`http://127.0.0.1:${web}/${h}`}); await wait(900); };
  const shift = async n => { for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", {type, key:"!@#$"[n-1], code:"Digit" + n, windowsVirtualKeyCode:48 + n, modifiers:8}); };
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
  if (process.argv[3]) writeFileSync(process.argv[3], Buffer.from((await cdp("Page.captureScreenshot")).result.data, "base64"));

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
} catch (e){ ok(false, String(e.stack)); }
finally { chrome.kill(); server.kill(); await wait(500); rmSync(dir, {recursive:true, force:true}); }
process.exit(bad ? 1 : 0);
