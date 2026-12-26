// The same links in WebKit, the engine of Safari: swift tools/webkit.swift (macOS). Silent: what it plays goes through a gain of 0.
import AppKit
import WebKit
let port = Int.random(in: 20000...45000), root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("docs").path
let server = Process(); server.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
server.arguments = ["-m", "http.server", "\(port)", "--bind", "127.0.0.1", "--directory", root]; server.standardError = FileHandle.nullDevice; server.standardOutput = FileHandle.nullDevice
try! server.run()
let conf = WKWebViewConfiguration(); conf.websiteDataStore = .nonPersistent(); conf.mediaTypesRequiringUserActionForPlayback = []
conf.userContentController.addUserScript(WKUserScript(source: """
  const join = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function(to, ...more){ if (to !== this.context.destination) return join.call(this, to, ...more); const g = this.context.createGain(); g.gain.value = 0; join.call(this, g); return join.call(g, to); };
  """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 800), configuration: conf)
// A page without a window counts as hidden, and WebKit gives those no sound. This one is see-through and takes no clicks.
let win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 800), styleMask: .borderless, backing: .buffered, defer: false)
win.contentView = web; win.alphaValue = 0.01; win.ignoresMouseEvents = true
var bad = 0
func ok(_ c: Bool, _ t: String) { print((c ? "ok   " : "FAIL ") + t); if !c { bad += 1 } }
@MainActor func js(_ s: String) async -> String { do { return "\(try await web.callAsyncJavaScript(s, contentWorld: .page) ?? "nil")" } catch { return "error: \(error)" } }
@MainActor func go(_ hash: String) async {
  web.load(URLRequest(url: URL(string: "about:blank")!)); try? await Task.sleep(nanoseconds: 200_000_000)
  web.load(URLRequest(url: URL(string: "http://127.0.0.1:\(port)/" + hash)!)); try? await Task.sleep(nanoseconds: 1_200_000_000)
}
Task { @MainActor in
  try? await Task.sleep(nanoseconds: 700_000_000)
  await go(""); let link = await js("const m = await import('/js/state.js'); const p = m.firstPiece(); p.bpm = 97; p.pats[0].len[3] = 5; return m.pack(p, 3)")
  let seen = "const on = q => [...document.querySelectorAll(q)].map(b => b.dataset.x + b.dataset.y + b.className.replace(/ ?(now|hit)/g, '')).join(); return sour.pack() + ' ' + on('.line .on') + ' ' + on('.drums .on,.drums .out')"
  ok(link.hasPrefix("1_97_0_3_"), "the page runs"); await go("#" + link)
  ok(await js("return sour.pack()") == link, "a link opens its piece"); ok(await js("return document.getElementById('bpm').value + document.querySelector('.slot[aria-pressed=true]').textContent") == "97D", "tempo and pattern are on the page")
  let a = await js(seen); await go("#" + link.replacingOccurrences(of: "~", with: "%7E") + "."); ok(await js(seen) == a, "escaped, with a full stop behind, it draws the same squares")
  await go("#" + String(link.prefix(300))); ok(await js("return document.getElementById('say').textContent").contains("damaged"), "cut short, it is refused")
  await go("#%25E0%25"); ok(await js("return typeof sour").contains("object"), "nonsense does not stop the page")
  ok(await js("return String(document.documentElement.scrollWidth <= innerWidth && document.fonts.check('20px Tiny5'))") == "true", "layout fits, fonts load")
  await go(""); _ = try? await web.evaluateJavaScript("document.getElementById('play').click(); 1"); try? await Task.sleep(nanoseconds: 2_500_000_000)
  let heard = await js("const s = sour.sound, t = s.ctx?.currentTime; await new Promise(r => setTimeout(r, 300)); return [s.playing, s.ctx?.state, s.ctx?.currentTime > t, !!s.scope && s.scope.some(v => Math.abs(v) > .01), navigator.audioSession?.type, document.hidden ? 'hidden' : 'visible', document.getElementById('say').textContent].join(' ')")
  ok(heard.hasPrefix("true running true true playback"), "the acid core plays: " + heard)
  _ = await js("sour.sound.ctx.suspend()"); try? await Task.sleep(nanoseconds: 1_800_000_000); ok(await js("return sour.sound.playing + sour.sound.ctx.state") == "truerunning", "taken away, the sound comes back")
  let file = await js("const u = URL.createObjectURL; let blob; URL.createObjectURL = b => { blob = b; return 'data:,'; }; HTMLAnchorElement.prototype.click = () => {}; localStorage.clear(); sour.sound.stop(); const m = await import('/js/state.js'); const p = sour.store.piece; Object.assign(p, m.firstPiece()); document.getElementById('bars').value = '2'; document.getElementById('wav').click(); for (let i = 0; i < 60 && !blob; i++) await new Promise(r => setTimeout(r, 100)); if (!blob) return document.getElementById('say').textContent; const f = new Uint8Array(await blob.arrayBuffer()); let h = 2166136261; for (const b of f) h = Math.imul(h ^ b, 16777619); return [f.length, h >>> 0].join();")
  ok(file == "687804,2314827368", "the WAV is byte for byte the one Chrome and Node make: " + file)  // tools/out.mjs keeps the same number
  server.terminate(); exit(bad == 0 ? 0 : 1)
}
DispatchQueue.main.asyncAfter(deadline: .now() + 40) { print("FAIL took too long"); server.terminate(); exit(1) }
let app = NSApplication.shared; app.setActivationPolicy(.accessory); win.orderFrontRegardless(); app.run()
