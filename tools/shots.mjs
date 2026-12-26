// node tools/shots.mjs: the pictures of the README and the share image, taken from the page itself. Needs Chrome and ffmpeg.
import { execFileSync, spawn } from "node:child_process"; import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { freePorts } from "./ports.mjs";
const [port, web] = await freePorts(2), dir = mkdtempSync(join(tmpdir(), "sour-")), root = new URL("../docs/", import.meta.url).pathname, img = root + "img/"; mkdirSync(img, {recursive:true});
const wait = ms => new Promise(r => setTimeout(r, ms));
const server = spawn("python3", ["-m", "http.server", String(web), "--bind", "127.0.0.1", "--directory", root], {stdio:"ignore"});
const chrome = spawn(process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--no-first-run", "--hide-scrollbars", `--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, "about:blank"], {stdio:"ignore"});
try {
  let tab; for (let i = 0; i < 50 && !tab; i++){ await wait(200); tab = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(t => t.type === "page"), () => null); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0, cast = null; const open = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id){ open.get(m.id)(m); open.delete(m.id); }
    else if (m.method === "Page.screencastFrame"){ cast?.push([m.params.metadata.timestamp*1000, Buffer.from(m.params.data, "base64")]); cdp("Page.screencastFrameAck", {sessionId:m.params.sessionId}); } };
  const cdp = (method, params = {}) => new Promise(r => { open.set(++id, r); ws.send(JSON.stringify({id, method, params})); });
  const run = async x => (await cdp("Runtime.evaluate", {expression:x, awaitPromise:true, returnByValue:true, userGesture:true})).result.result?.value;
  const size = (width, height) => cdp("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor:1, mobile:false});
  const shot = async () => Buffer.from((await cdp("Page.captureScreenshot")).result.data, "base64");
  const fresh = async () => { await cdp("Page.navigate", {url:`http://127.0.0.1:${web}/`}); await wait(900); await run("localStorage.clear()"); await cdp("Page.navigate", {url:"about:blank"}); await cdp("Page.navigate", {url:`http://127.0.0.1:${web}/`}); await wait(900); await run("document.fonts.ready.then(() => 1)"); };
  let made = 0; const gif = (name, frames, cs) => {  // frames: PNGs, cs: hundredths of a second each
    const f = join(dir, `gif${made++}`); mkdirSync(f); frames.forEach((b, i) => writeFileSync(join(f, String(i).padStart(3, "0") + ".png"), b));
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-framerate", `100/${cs}`, "-i", join(f, "%03d.png"), "-filter_complex", "split[a][b];[a]palettegen=max_colors=32:reserve_transparent=0[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", img + name]);
    console.log(name, frames.length, "frames", Math.round(statSync(img + name).size/1024) + " KB"); };
  await cdp("Page.enable"); await size(800, 800); await fresh();
  const tall = await run("Math.ceil(document.getElementById('drums').getBoundingClientRect().bottom)"); await size(800, tall);

  // One bar, playing: 32 frames, two a step.
  await run("document.getElementById('play').click()"); await wait(1500); cast = []; await run("window.zero = []; (() => { let was = -1; const look = () => { const n = document.querySelector('.now'), x = n ? +n.dataset.x : -1; if (x === 0 && was !== 0) zero.push(performance.timeOrigin + performance.now()); was = x; requestAnimationFrame(look); }; look(); })()");
  await cdp("Page.startScreencast", {format:"png"}); await wait(4600); await cdp("Page.stopScreencast"); const [from] = await run("zero"), bar = 60000/134*4, took = cast; cast = null; await run("document.getElementById('play').click()");
  gif("play.gif", Array.from({length:32}, (_, i) => took.filter(([t]) => t <= from + (i + .6)*bar/32).at(-1)[1]), 6);

  // The lemon: six squeezes, then all of them undone.
  await fresh(); let frames = [await shot()]; frames.push(frames[0]);
  for (let i = 0; i < 6; i++){ await run("document.getElementById('lemon').click()"); await wait(60); frames.push(await shot()); await wait(1500); frames.push(await shot()); }
  for (let i = 0; i < 5; i++){ await run("document.getElementById('undo').click()"); await wait(60); frames.push(await shot()); } gif("squeeze.gif", frames, 40);

  // The twelve starters.
  await fresh(); frames = []; for (let i = 0; i < 12; i++){ await run(`document.querySelectorAll('#starters button')[${i}].click(); document.activeElement.blur()`); await wait(60); frames.push(await shot()); } gif("starters.gif", frames, 70);

  // The share image, 1200 x 630, on the page's own grid.
  await fresh(); await size(1200, 630);
  await run(`(async () => { const { drawLemon } = await import("/js/pictures.js"), q = 75, R = "var(--red)", Y = "var(--sour)", K = "var(--ink)", B = "linear-gradient(135deg,var(--sour) 50%,var(--ink) 50%)";
    const sq = [[0,7,Y],[1,7,R],[3,7,R],[4,6,Y],[5,7,R],[6,7,B],[7,5,R],[8,4,Y],[9,5,K],[10,7,R],[11,6,R],[12,4,B],[13,5,R],[14,7,Y],[15,7,K]];
    document.body.innerHTML = '<div id="s" style="position:fixed;inset:0;background:var(--bg);overflow:hidden">' + sq.map(([x, y, c]) => '<i style="position:absolute;left:' + x*q + 'px;top:' + y*q + 'px;width:75px;height:75px;background:' + c + '"></i>').join("") +
      '<b id="l" style="position:absolute;right:0;top:0;width:225px;height:225px;background:var(--ink);display:grid;place-items:center"></b><b class="px" style="position:absolute;left:34px;top:34px;font-size:160px;line-height:.82;font-weight:400">Sour<br>Squares</b>' +
      '<b style="position:absolute;left:0;right:0;bottom:0;height:30px;background:var(--ink)"></b></div>';
    drawLemon(document.getElementById("l"), true); Object.assign(document.querySelector("#l svg").style, {width:"176px", shapeRendering:"crispEdges"}); })()`); await wait(200);
  writeFileSync(img + "share.png", await shot()); console.log("share.png", Math.round(statSync(img + "share.png").size/1024) + " KB");
} finally { chrome.kill(); server.kill(); await wait(500); rmSync(dir, {recursive:true, force:true}); }
