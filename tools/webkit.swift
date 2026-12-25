// The same links in WebKit, the engine of Safari: swift tools/webkit.swift (macOS). Silent: it never presses play.
import AppKit
import WebKit
let port = 9519, root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("docs").path
let server = Process(); server.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
server.arguments = ["-m", "http.server", "\(port)", "--bind", "127.0.0.1", "--directory", root]; server.standardError = FileHandle.nullDevice; server.standardOutput = FileHandle.nullDevice
try! server.run()
let conf = WKWebViewConfiguration(); conf.websiteDataStore = .nonPersistent()
let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 800), configuration: conf)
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
  server.terminate(); exit(bad == 0 ? 0 : 1)
}
DispatchQueue.main.asyncAfter(deadline: .now() + 40) { print("FAIL took too long"); server.terminate(); exit(1) }
let app = NSApplication.shared; app.setActivationPolicy(.prohibited); app.run()
