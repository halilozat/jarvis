// Jarvis Arka Plan: bir videoyu Mac'in yan ekranlarında masaüstü arka planı olarak (ikonların ve pencerelerin arkasında,
// sessiz, döngüde) oynatır. Menü çubuğu simgesinden: duraklat/oynat, yalnız yan ekranlar / tüm ekranlar, video seç, çık.
// Derle: mac/arka-plan/derle.sh  →  ~/Applications/Jarvis Arka Plan.app
import AppKit
import AVFoundation

let destekKlasoru = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("JarvisArkaPlan")
let ayarlar = UserDefaults.standard

final class EkranPenceresi: NSWindow {
  let oynatici: AVQueuePlayer
  private let dongu: AVPlayerLooper
  init(ekran: NSScreen, video: URL) {
    let oge = AVPlayerItem(url: video)
    oynatici = AVQueuePlayer()
    oynatici.isMuted = true
    oynatici.preventsDisplaySleepDuringVideoPlayback = false // ekran uykusunu engellemesin (Jarvis Bekleme Modu)
    dongu = AVPlayerLooper(player: oynatici, templateItem: oge)
    super.init(contentRect: ekran.frame, styleMask: .borderless, backing: .buffered, defer: false)
    setFrame(ekran.frame, display: true)
    level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)))
    collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenNone]
    ignoresMouseEvents = true
    isOpaque = true
    backgroundColor = .black
    hasShadow = false
    let gorunum = NSView(frame: NSRect(origin: .zero, size: ekran.frame.size))
    gorunum.wantsLayer = true
    let katman = AVPlayerLayer(player: oynatici)
    katman.videoGravity = .resizeAspectFill
    katman.frame = gorunum.bounds
    katman.autoresizingMask = [.layerWidthSizable, .layerHeightSizable]
    gorunum.layer?.addSublayer(katman)
    contentView = gorunum
    orderFront(nil)
    oynatici.play()
  }
}

final class Uygulama: NSObject, NSApplicationDelegate {
  private var pencereler: [EkranPenceresi] = []
  private var simge: NSStatusItem!
  private var durdu = false
  private var tumEkranlar: Bool { get { ayarlar.bool(forKey: "tumEkranlar") } set { ayarlar.set(newValue, forKey: "tumEkranlar") } }
  private var video: URL? {
    get {
      if let yol = ayarlar.string(forKey: "video"), FileManager.default.fileExists(atPath: yol) { return URL(fileURLWithPath: yol) }
      let varsayilan = destekKlasoru.appendingPathComponent("jarvis-hud-1080.mp4")
      return FileManager.default.fileExists(atPath: varsayilan.path) ? varsayilan : nil
    }
    set { ayarlar.set(newValue?.path, forKey: "video") }
  }

  func applicationDidFinishLaunching(_ n: Notification) {
    simge = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    simge.button?.title = "◉"
    simge.button?.toolTip = "Jarvis Arka Plan"
    menuKur()
    kur()
    NotificationCenter.default.addObserver(self, selector: #selector(kur), name: NSApplication.didChangeScreenParametersNotification, object: nil)
    // Ekran uyuyunca/uyanınca: oynatmayı durdur/sürdür (pil ve GPU)
    let ws = NSWorkspace.shared.notificationCenter
    ws.addObserver(self, selector: #selector(ekranUyudu), name: NSWorkspace.screensDidSleepNotification, object: nil)
    ws.addObserver(self, selector: #selector(ekranUyandi), name: NSWorkspace.screensDidWakeNotification, object: nil)
  }

  @objc func kur() {
    pencereler.forEach { $0.oynatici.pause(); $0.orderOut(nil) }
    pencereler = []
    guard let v = video else { return }
    let ana = NSScreen.screens.first // menü çubuklu ana ekran
    for ekran in NSScreen.screens where tumEkranlar || ekran != ana {
      let p = EkranPenceresi(ekran: ekran, video: v)
      if durdu { p.oynatici.pause() }
      pencereler.append(p)
    }
    menuKur()
  }

  @objc func ekranUyudu() { pencereler.forEach { $0.oynatici.pause() } }
  @objc func ekranUyandi() { if !durdu { pencereler.forEach { $0.oynatici.play() } } }

  private func menuKur() {
    let m = NSMenu()
    m.addItem(withTitle: video == nil ? "Video seçilmedi" : "Video: \(video!.lastPathComponent)", action: nil, keyEquivalent: "").isEnabled = false
    m.addItem(.separator())
    m.addItem(withTitle: durdu ? "Oynat" : "Duraklat", action: #selector(durdurOynat), keyEquivalent: "").target = self
    let tum = m.addItem(withTitle: "Tüm ekranlarda (ana ekran dahil)", action: #selector(tumDegistir), keyEquivalent: "")
    tum.target = self; tum.state = tumEkranlar ? .on : .off
    m.addItem(withTitle: "Video seç…", action: #selector(videoSec), keyEquivalent: "").target = self
    m.addItem(.separator())
    m.addItem(withTitle: "Çık", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    simge.menu = m
  }
  @objc func durdurOynat() { durdu.toggle(); pencereler.forEach { durdu ? $0.oynatici.pause() : $0.oynatici.play() }; menuKur() }
  @objc func tumDegistir() { tumEkranlar.toggle(); kur() }
  @objc func videoSec() {
    let p = NSOpenPanel()
    p.allowedContentTypes = [.movie, .mpeg4Movie, .quickTimeMovie]
    p.allowsMultipleSelection = false
    NSApp.activate(ignoringOtherApps: true)
    if p.runModal() == .OK, let u = p.url { video = u; kur() }
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory) // Dock simgesi yok, yalnız menü çubuğu
let temsilci = Uygulama()
app.delegate = temsilci
app.run()
