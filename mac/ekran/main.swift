// Jarvis Ekran: Jarvis'in ekranı görmesi ve ekranın üstüne etiket çizmesi (doğruluk kontrolü).
// - Yalnızca İSTENDİĞİNDE ekran görüntüsü alır (sürekli kayıt yok). Kendi etiket pencerelerini görüntüye katmaz.
// - 127.0.0.1:8799'da küçük bir HTTP sunucusu: yalnızca bu Mac'ten, anahtarla (Application Support/JarvisEkran/anahtar).
//     GET  /durum                     → izin ve ekranlar
//     POST /yakala {ekran:"fare"|"ana"} → { jpeg (base64), ekran: {id, gen, yuk} }
//     POST /etiketler {ekranId, etiketler:[{x,y,w,h (0..1), tur, baslik, alt}], durum?}
//     POST /temizle
// - ⌥⌘J: imlecin olduğu ekranı Jarvis'e doğrulat (Jarvis sunucusuna istek atar).
// - Kaydırınca ya da tıklayınca etiketler solar (gönderiler yer değiştirdiği için).
// Derle: mac/ekran/derle.sh → ~/Applications/Jarvis Ekran.app (ilk açılışta Ekran Kaydı izni ister)
import AppKit
import Carbon
import Network
import ScreenCaptureKit

let destek = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("JarvisEkran")
let PORT: UInt16 = 8799
let ayarlar = UserDefaults.standard

// ---------------------------------------------------------------- Anahtar (sunucu ile bu uygulama arasında)
func anahtar() -> String {
  try? FileManager.default.createDirectory(at: destek, withIntermediateDirectories: true)
  let yol = destek.appendingPathComponent("anahtar")
  if let v = try? String(contentsOf: yol, encoding: .utf8), v.count >= 32 { return v.trimmingCharacters(in: .whitespacesAndNewlines) }
  var bayt = [UInt8](repeating: 0, count: 24)
  _ = SecRandomCopyBytes(kSecRandomDefault, bayt.count, &bayt)
  let v = bayt.map { String(format: "%02x", $0) }.joined()
  try? v.write(to: yol, atomically: true, encoding: .utf8)
  try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: yol.path)
  return v
}
let ANAHTAR = anahtar()

// ---------------------------------------------------------------- Etiket katmanı (ekranın üstünde, tıklamayı engellemez)
struct Etiket { let x, y, w, h: CGFloat; let tur: String; let baslik: String; let alt: String }

final class KatmanGorunumu: NSView {
  var etiketler: [Etiket] = []
  var durum: String? = nil
  override var isFlipped: Bool { true }
  func renk(_ tur: String) -> NSColor {
    switch tur {
    case "dogru": return NSColor(calibratedRed: 0.3, green: 0.9, blue: 0.55, alpha: 1)
    case "yanlis": return NSColor(calibratedRed: 1, green: 0.32, blue: 0.3, alpha: 1)
    case "yaniltici": return NSColor(calibratedRed: 1, green: 0.7, blue: 0.2, alpha: 1)
    case "bekliyor": return NSColor(calibratedRed: 0.37, green: 0.85, blue: 1, alpha: 1)
    default: return NSColor(calibratedWhite: 0.78, alpha: 1)
    }
  }
  override func draw(_ dirty: NSRect) {
    let W = bounds.width, H = bounds.height
    for e in etiketler {
      let r = NSRect(x: e.x * W, y: e.y * H, width: e.w * W, height: e.h * H)
      let c = renk(e.tur)
      // Gönderinin çevresinde ince çerçeve
      let cerceve = NSBezierPath(roundedRect: r.insetBy(dx: -4, dy: -4), xRadius: 10, yRadius: 10)
      cerceve.lineWidth = 2.5
      c.withAlphaComponent(0.85).setStroke(); cerceve.stroke()
      // Rozet: gönderinin sağ üstünde
      let baslik = NSAttributedString(string: e.baslik, attributes: [.font: NSFont.systemFont(ofSize: 15, weight: .heavy), .foregroundColor: NSColor.black])
      let alt = NSAttributedString(string: e.alt, attributes: [.font: NSFont.systemFont(ofSize: 12, weight: .medium), .foregroundColor: NSColor.black.withAlphaComponent(0.8)])
      let gen = min(max(baslik.size().width, alt.size().width) + 24, max(180, r.width * 0.6))
      let yuk: CGFloat = e.alt.isEmpty ? 30 : 48
      var rx = r.maxX - gen + 4, ry = r.minY - yuk * 0.5
      rx = max(6, min(W - gen - 6, rx)); ry = max(6, min(H - yuk - 6, ry))
      let rozet = NSRect(x: rx, y: ry, width: gen, height: yuk)
      let golge = NSShadow(); golge.shadowBlurRadius = 14; golge.shadowColor = c.withAlphaComponent(0.7); golge.set()
      c.setFill(); NSBezierPath(roundedRect: rozet, xRadius: 9, yRadius: 9).fill()
      NSShadow().set()
      baslik.draw(in: NSRect(x: rx + 12, y: ry + 6, width: gen - 18, height: 20))
      if !e.alt.isEmpty { alt.draw(in: NSRect(x: rx + 12, y: ry + 26, width: gen - 18, height: 18)) }
    }
    if let d = durum {
      let s = NSAttributedString(string: d, attributes: [.font: NSFont.systemFont(ofSize: 15, weight: .bold), .foregroundColor: NSColor(calibratedRed: 0.75, green: 0.95, blue: 1, alpha: 1), .kern: 1.2])
      let g = s.size().width + 36
      let r = NSRect(x: (W - g) / 2, y: 18, width: g, height: 36)
      NSColor(calibratedRed: 0.02, green: 0.07, blue: 0.1, alpha: 0.9).setFill()
      let p = NSBezierPath(roundedRect: r, xRadius: 18, yRadius: 18); p.fill()
      NSColor(calibratedRed: 0.37, green: 0.85, blue: 1, alpha: 0.8).setStroke(); p.lineWidth = 1.5; p.stroke()
      s.draw(at: NSPoint(x: r.minX + 18, y: r.minY + 9))
    }
  }
}

final class Katman {
  var pencereler: [CGDirectDisplayID: (NSWindow, KatmanGorunumu)] = [:]
  func ekran(_ id: CGDirectDisplayID) -> NSScreen? { NSScreen.screens.first { ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == id } }
  func gorunum(_ id: CGDirectDisplayID) -> KatmanGorunumu? {
    if let v = pencereler[id], v.0.frame == ekran(id)?.frame { return v.1 }
    pencereler[id]?.0.orderOut(nil)
    guard let s = ekran(id) else { return nil }
    let w = NSWindow(contentRect: s.frame, styleMask: .borderless, backing: .buffered, defer: false)
    w.setFrame(s.frame, display: false)
    w.level = .screenSaver
    w.isOpaque = false; w.backgroundColor = .clear; w.hasShadow = false; w.ignoresMouseEvents = true
    w.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]
    let v = KatmanGorunumu(frame: NSRect(origin: .zero, size: s.frame.size))
    w.contentView = v
    w.orderFrontRegardless()
    pencereler[id] = (w, v)
    return v
  }
  func ciz(_ id: CGDirectDisplayID, _ e: [Etiket], durum: String?) {
    guard let v = gorunum(id) else { return }
    v.etiketler = e; v.durum = durum; v.needsDisplay = true
    v.window?.alphaValue = 1
    v.window?.orderFrontRegardless()
  }
  func temizle() {
    for (_, (w, v)) in pencereler {
      NSAnimationContext.runAnimationGroup({ c in c.duration = 0.25; w.animator().alphaValue = 0 }, completionHandler: { v.etiketler = []; v.durum = nil; v.needsDisplay = true })
    }
  }
  var pencereNumaralari: [CGWindowID] { pencereler.values.map { CGWindowID($0.0.windowNumber) } }
}
let katman = Katman()

// ---------------------------------------------------------------- Ekran görüntüsü (ScreenCaptureKit)
func hedefEkran(_ tercih: String) -> CGDirectDisplayID {
  if tercih == "fare" {
    let m = NSEvent.mouseLocation
    if let s = NSScreen.screens.first(where: { NSMouseInRect(m, $0.frame, false) }),
       let n = s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber { return n.uint32Value }
  }
  return CGMainDisplayID()
}

func yakala(_ tercih: String) async throws -> [String: Any] {
  let id = hedefEkran(tercih)
  let icerik = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
  guard let ekran = icerik.displays.first(where: { $0.displayID == id }) else { throw NSError(domain: "ekran", code: 1, userInfo: [NSLocalizedDescriptionKey: "ekran bulunamadı"]) }
  // Kendi etiket pencerelerimiz görüntüye girmesin
  let kendi = icerik.windows.filter { $0.owningApplication?.processID == ProcessInfo.processInfo.processIdentifier }
  let filtre = SCContentFilter(display: ekran, excludingWindows: kendi)
  let ayar = SCStreamConfiguration()
  // Ekranın gerçek piksel boyutu (Retina 2×, harici 1×); büyütme yok (büyütürse görüntü köşeye sıkışır), en uzun kenar ≤ 2400
  let geriOlcek = katman.ekran(id)?.backingScaleFactor ?? 1
  let olcek = min(Double(geriOlcek), 2400.0 / Double(max(ekran.width, ekran.height)))
  ayar.width = Int((Double(ekran.width) * olcek).rounded()); ayar.height = Int((Double(ekran.height) * olcek).rounded())
  ayar.scalesToFit = true
  ayar.showsCursor = false
  let goruntu = try await SCScreenshotManager.captureImage(contentFilter: filtre, configuration: ayar)
  let rep = NSBitmapImageRep(cgImage: goruntu)
  guard let jpeg = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.82]) else { throw NSError(domain: "ekran", code: 2, userInfo: [NSLocalizedDescriptionKey: "kodlanamadı"]) }
  return ["jpeg": jpeg.base64EncodedString(), "ekran": ["id": Int(id), "gen": ekran.width, "yuk": ekran.height, "pikselGen": goruntu.width, "pikselYuk": goruntu.height]]
}

// ---------------------------------------------------------------- Küçük HTTP sunucusu (yalnız 127.0.0.1)
final class Sunucu {
  let dinleyici: NWListener
  init() throws {
    let p = NWParameters.tcp
    p.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: PORT)!)
    dinleyici = try NWListener(using: p)
    dinleyici.newConnectionHandler = { [weak self] b in self?.kabul(b) }
    dinleyici.start(queue: .main)
  }
  func kabul(_ b: NWConnection) {
    b.start(queue: .main)
    var veri = Data()
    func oku() {
      b.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { parca, _, bitti, hata in
        if let p = parca { veri.append(p) }
        if let s = veri.range(of: Data("\r\n\r\n".utf8)) {
          let bas = String(decoding: veri[..<s.lowerBound], as: UTF8.self)
          let uzunluk = bas.split(separator: "\r\n").first { $0.lowercased().hasPrefix("content-length:") }.flatMap { Int($0.split(separator: ":")[1].trimmingCharacters(in: .whitespaces)) } ?? 0
          if veri.count - s.upperBound >= uzunluk { self.isle(b, bas, Data(veri[s.upperBound..<(s.upperBound + uzunluk)])); return }
        }
        if bitti || hata != nil { b.cancel(); return }
        oku()
      }
    }
    oku()
  }
  func yanit(_ b: NWConnection, _ kod: Int, _ govde: Any) {
    let v = (try? JSONSerialization.data(withJSONObject: govde)) ?? Data("{}".utf8)
    let bas = "HTTP/1.1 \(kod) OK\r\nContent-Type: application/json\r\nContent-Length: \(v.count)\r\nConnection: close\r\n\r\n"
    b.send(content: Data(bas.utf8) + v, completion: .contentProcessed { _ in b.cancel() })
  }
  func isle(_ b: NWConnection, _ bas: String, _ govde: Data) {
    let satirlar = bas.split(separator: "\r\n")
    let ilk = satirlar.first?.split(separator: " ") ?? []
    let yontem = ilk.count > 0 ? String(ilk[0]) : "", yol = ilk.count > 1 ? String(ilk[1]) : ""
    let anahtarVar = satirlar.contains { $0.lowercased().hasPrefix("x-jarvis-ekran:") && $0.split(separator: ":", maxSplits: 1)[1].trimmingCharacters(in: .whitespaces) == ANAHTAR }
    guard anahtarVar else { return yanit(b, 401, ["hata": "anahtar"]) }
    let j = (try? JSONSerialization.jsonObject(with: govde)) as? [String: Any] ?? [:]
    switch (yontem, yol) {
    case ("GET", "/durum"):
      yanit(b, 200, ["izin": CGPreflightScreenCaptureAccess(), "ekranSayisi": NSScreen.screens.count])
    case ("POST", "/yakala"):
      Task { @MainActor in
        do { self.yanit(b, 200, try await yakala(j["ekran"] as? String ?? "ana")) }
        catch { self.yanit(b, 500, ["hata": CGPreflightScreenCaptureAccess() ? error.localizedDescription : "Ekran Kaydı izni yok: Sistem Ayarları → Gizlilik ve Güvenlik → Ekran ve Sistem Ses Kaydı → Jarvis Ekran"]) }
      }
    case ("POST", "/etiketler"):
      let id = CGDirectDisplayID((j["ekranId"] as? NSNumber)?.uint32Value ?? CGMainDisplayID())
      let e = (j["etiketler"] as? [[String: Any]] ?? []).map { d in
        Etiket(x: CGFloat((d["x"] as? NSNumber)?.doubleValue ?? 0), y: CGFloat((d["y"] as? NSNumber)?.doubleValue ?? 0),
               w: CGFloat((d["w"] as? NSNumber)?.doubleValue ?? 0), h: CGFloat((d["h"] as? NSNumber)?.doubleValue ?? 0),
               tur: d["tur"] as? String ?? "", baslik: d["baslik"] as? String ?? "", alt: d["alt"] as? String ?? "")
      }
      katman.ciz(id, e, durum: j["durum"] as? String)
      yanit(b, 200, ["ok": true])
    case ("POST", "/temizle"):
      katman.temizle(); yanit(b, 200, ["ok": true])
    default:
      yanit(b, 404, ["hata": "yok"])
    }
  }
}

// ---------------------------------------------------------------- ⌥⌘J: imlecin olduğu ekranı doğrulat
func jarvisDogrulat() {
  let adres = ayarlar.string(forKey: "jarvisAdres") ?? "http://localhost:8787"
  guard let url = URL(string: adres + "/api/ekran/dogrula") else { return }
  var r = URLRequest(url: url); r.httpMethod = "POST"; r.timeoutInterval = 120
  r.setValue("application/json", forHTTPHeaderField: "Content-Type")
  r.setValue(ANAHTAR, forHTTPHeaderField: "x-jarvis-ekran")
  r.httpBody = try? JSONSerialization.data(withJSONObject: ["ekran": "fare", "via": "kısayol"])
  URLSession.shared.dataTask(with: r).resume()
}
var kisayolRef: EventHotKeyRef?
func kisayolKur() {
  var tur = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
  InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in DispatchQueue.main.async { jarvisDogrulat() }; return noErr }, 1, &tur, nil, nil)
  let kimlik = EventHotKeyID(signature: OSType(0x4A525653), id: 1) // 'JRVS'
  RegisterEventHotKey(UInt32(kVK_ANSI_J), UInt32(cmdKey | optionKey), kimlik, GetApplicationEventTarget(), 0, &kisayolRef)
}

// ---------------------------------------------------------------- Uygulama
final class Uygulama: NSObject, NSApplicationDelegate {
  var simge: NSStatusItem!
  var sunucu: Sunucu?
  func applicationDidFinishLaunching(_ n: Notification) {
    simge = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    simge.button?.title = "◎"
    simge.button?.toolTip = "Jarvis Ekran"
    do { sunucu = try Sunucu() } catch { NSLog("JarvisEkran: sunucu açılamadı \(error)") }
    kisayolKur()
    // Kaydırma ya da tıklama: etiketler artık yanlış yerde, solsun
    NSEvent.addGlobalMonitorForEvents(matching: [.scrollWheel, .leftMouseDown]) { _ in katman.temizle() }
    if !CGPreflightScreenCaptureAccess() { CGRequestScreenCaptureAccess() }
    menuKur()
  }
  func menuKur() {
    let m = NSMenu()
    m.addItem(withTitle: CGPreflightScreenCaptureAccess() ? "Ekran izni: var" : "Ekran izni: YOK (Sistem Ayarları)", action: nil, keyEquivalent: "").isEnabled = false
    m.addItem(withTitle: "Bu ekranı doğrulat (⌥⌘J)", action: #selector(dogrulat), keyEquivalent: "").target = self
    m.addItem(withTitle: "Etiketleri temizle", action: #selector(temizle), keyEquivalent: "").target = self
    m.addItem(.separator())
    m.addItem(withTitle: "Çık", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    simge.menu = m
  }
  @objc func dogrulat() { jarvisDogrulat() }
  @objc func temizle() { katman.temizle() }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let temsilci = Uygulama()
app.delegate = temsilci
app.run()
