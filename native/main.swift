// Plattenkiste als Mac-App: natives Fenster, eingebauter Server nur auf 127.0.0.1, Zugriff auf Apple Musik.
import AppKit
import AVFoundation
import CryptoKit
import Network
import WebKit
import iTunesLibrary

let port = UInt16(ProcessInfo.processInfo.environment["PK_PORT"] ?? "") ?? 5173 // 5173 steht im Spotify Dashboard
let base = "http://127.0.0.1:\(port)/"

final class Server {
    var root = Update.newest()
    var listener: NWListener?
    var onLogin: ((String) -> Void)?
    let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "json": "application/json", "png": "image/png", "webmanifest": "application/manifest+json", "gz": "application/gzip"]

    func start(_ done: @escaping (Bool) -> Void) {
        let p = NWParameters.tcp
        p.allowLocalEndpointReuse = true // sonst scheitert ein schneller Neustart
        p.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!)
        guard let l = try? NWListener(using: p) else { return done(false) }
        var told = false
        l.stateUpdateHandler = { s in
            if told { return }
            switch s {
            case .ready: told = true; done(true)
            case .failed, .waiting: told = true; l.cancel(); done(false)
            default: break
            }
        }
        l.newConnectionHandler = { c in c.start(queue: .main); self.read(c, Data()) }
        l.start(queue: .main)
        listener = l
    }
    private func read(_ c: NWConnection, _ had: Data) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 65536) { d, _, end, err in
            var buf = had; if let d { buf.append(d) }
            if buf.range(of: Data("\r\n\r\n".utf8)) != nil { self.answer(c, String(decoding: buf, as: UTF8.self)) }
            else if end || err != nil || buf.count > 65536 { c.cancel() }
            else { self.read(c, buf) }
        }
    }
    private func answer(_ c: NWConnection, _ req: String) {
        let parts = req.prefix(while: { $0 != "\r\n" }).split(separator: " ")
        guard parts.count >= 2, parts[0] == "GET", let u = URLComponents(string: String(parts[1])) else { return send(c, "405 Method Not Allowed", "text/plain", Data()) }
        let q = Dictionary((u.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a })
        // Rückkehr vom Login im Browser: an das App-Fenster weiterreichen
        if u.path == "/", q["app"] == nil, q["state"]?.hasPrefix("app.") == true {
            let page = "<!DOCTYPE html><html lang=de><meta charset=utf-8><title>Plattenkiste</title><style>:root{color-scheme:light dark}body{font:17px -apple-system;display:grid;place-content:center;height:90vh;text-align:center}</style><h1>Fertig</h1><p>Du kannst diesen Tab schließen und zu Plattenkiste zurückkehren.</p>"
            send(c, "200 OK", "text/html", Data(page.utf8))
            onLogin?(u.percentEncodedQuery ?? "")
            return
        }
        let rel = u.path == "/" ? "index.html" : String(u.path.dropFirst())
        let f = root.appendingPathComponent(rel).standardizedFileURL
        guard f.path.hasPrefix(root.path + "/"), let t = types[f.pathExtension], let d = try? Data(contentsOf: f) else { return send(c, "404 Not Found", "text/plain", Data()) }
        send(c, "200 OK", t, d)
    }
    private func send(_ c: NWConnection, _ status: String, _ type: String, _ body: Data) {
        let h = "HTTP/1.1 \(status)\r\nContent-Type: \(type); charset=utf-8\r\nContent-Length: \(body.count)\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n"
        c.send(content: Data(h.utf8) + body, completion: .contentProcessed { _ in c.cancel() })
    }
}

/// Erneuert die Oberfläche von selbst: lädt geänderte Dateien einer neuen Fassung von GitHub, prüft jede gegen ihre Prüfsumme
/// (dateien.json, gebaut mit tools/build-dateien.mjs) und legt sie neben die App. Die App selbst bleibt unverändert, darum fragt macOS nicht nach.
enum Update {
    static let env = ProcessInfo.processInfo.environment
    static let test = env["PK_UPDATE"].flatMap { $0.hasPrefix("http://127.0.0.1:") ? $0 : nil } // nur zum Prüfen auf diesem Mac
    static let pages = test ?? "https://ayoshakorter-sys.github.io/plattenkiste/"
    static let tags = test ?? "https://raw.githubusercontent.com/ayoshakorter-sys/plattenkiste/"
    static let shipped = Bundle.main.resourceURL!.appendingPathComponent("web").standardizedFileURL
    static let native = Int(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") ?? 0
    static let store = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent(port == 5173 ? "Plattenkiste" : "Plattenkiste-\(port)").standardizedFileURL
    static var busy = false

    struct Info: Decodable { let version: String, build: Int, native: Int? }
    struct List: Decodable { let build: Int, files: [String: String] }
    struct Bad: Error {}

    static func info(_ dir: URL) -> Info? { (try? Data(contentsOf: dir.appendingPathComponent("version.json"))).flatMap { try? JSONDecoder().decode(Info.self, from: $0) } }
    static func fails(_ b: Int) -> Int { UserDefaults.standard.integer(forKey: "webFails\(b)") }
    static func setFails(_ b: Int, _ n: Int) { UserDefaults.standard.set(n, forKey: "webFails\(b)") }
    /// Neueste Fassung auf diesem Mac. Startet eine geladene mehrmals nicht, gilt wieder die mitgelieferte.
    static func newest() -> URL {
        var best = shipped, build = max(info(shipped)?.build ?? 0, native)
        for d in (try? FileManager.default.contentsOfDirectory(at: store, includingPropertiesForKeys: nil)) ?? [] where d.lastPathComponent.hasPrefix("web-") {
            if let i = info(d), "web-\(i.build)" == d.lastPathComponent, i.build > build, i.native ?? 0 <= native, fails(i.build) < 3 { best = d.standardizedFileURL; build = i.build }
        }
        return best
    }
    static func tidy(keep: URL) {
        for d in (try? FileManager.default.contentsOfDirectory(at: store, includingPropertiesForKeys: nil)) ?? [] where d.lastPathComponent.range(of: #"^(web-\d+|neu-[0-9A-F-]+)$"#, options: .regularExpression) != nil && d.standardizedFileURL.path != keep.path { try? FileManager.default.removeItem(at: d) }
    }
    static func get(_ s: String) async throws -> Data {
        guard let u = URL(string: s) else { throw Bad() }
        let (d, r) = try await URLSession.shared.data(for: URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30))
        guard (r as? HTTPURLResponse)?.statusCode == 200 else { throw Bad() }
        return d
    }
    static func sum(_ d: Data) -> String { SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() }

    /// s: "aktuell", "bereit" (liegt da, gilt ab dem nächsten Start) oder "dmg" (braucht eine neue App)
    static func check(from root: URL) async throws -> [String: Any] {
        let i = try JSONDecoder().decode(Info.self, from: await get(pages + "version.json"))
        guard i.version.range(of: #"^\d+(\.\d+){1,2}$"#, options: .regularExpression) != nil, i.build > max(info(root)?.build ?? 0, info(shipped)?.build ?? 0) else { return ["s": "aktuell"] }
        if i.native ?? 0 > native || fails(i.build) >= 3 { return ["s": "dmg", "version": i.version] }
        let ready: [String: Any] = ["s": "bereit", "version": i.version], dir = store.appendingPathComponent("web-\(i.build)")
        if info(dir)?.build == i.build { return ready }
        let l = try JSONDecoder().decode(List.self, from: await get(tags + "v\(i.version)/dateien.json"))
        guard l.build == i.build, l.files["index.html"] != nil, l.files.keys.allSatisfy({ $0.range(of: #"^[A-Za-z0-9_-][A-Za-z0-9._-]*(/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$"#, options: .regularExpression) != nil }) else { throw Bad() }
        let fm = FileManager.default, tmp = store.appendingPathComponent("neu-\(UUID().uuidString)")
        try fm.createDirectory(at: store, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: tmp) }
        try fm.copyItem(at: root, to: tmp) // kostet auf dem Mac kaum Platz, Gleiches wird geteilt
        let todo = l.files.filter { f, h in (try? Data(contentsOf: tmp.appendingPathComponent(f))).map(sum) != h }
        try await withThrowingTaskGroup(of: Void.self) { g in
            var it = todo.makeIterator()
            func next() { if let (f, h) = it.next() { g.addTask {
                let d = try await get(tags + "v\(i.version)/" + f), to = tmp.appendingPathComponent(f)
                guard sum(d) == h else { throw Bad() }
                try FileManager.default.createDirectory(at: to.deletingLastPathComponent(), withIntermediateDirectories: true); try d.write(to: to)
            } } }
            for _ in 0..<6 { next() }
            while try await g.next() != nil { next() }
        }
        guard info(tmp)?.build == i.build else { throw Bad() }
        try? fm.removeItem(at: dir); try fm.moveItem(at: tmp, to: dir)
        return ready
    }
}

func readMusicLibrary() throws -> [[String: Any]] {
    struct Key: Hashable { let album: String, artist: String }
    var m: [Key: (n: Int, genre: String)] = [:]
    for i in try ITLibrary(apiVersion: "1.1").allMediaItems where i.mediaKind == .kindSong {
        guard let album = i.album.title, !album.isEmpty else { continue }
        let artist = i.album.isCompilation ? "Various Artists" : (i.album.albumArtist ?? i.artist?.name ?? "")
        let k = Key(album: album, artist: artist), o = m[k]
        m[k] = ((o?.n ?? 0) + 1, (o?.genre).flatMap { $0.isEmpty ? nil : $0 } ?? i.genre)
    }
    return m.map { ["album": $0.key.album, "artist": $0.key.artist, "genre": $0.value.genre, "n": $0.value.n] }
}

/// Liest nur die Etiketten (Tags) der Musikdateien, verändert nichts
enum Files {
    static let types: Set<String> = ["mp3", "m4a", "aac", "flac", "wav", "aif", "aiff", "alac", "ogg", "opus"]
    static let rank = ["flac": 5, "alac": 5, "wav": 4, "aif": 4, "aiff": 4, "m4a": 3, "aac": 2, "opus": 2, "ogg": 2, "mp3": 1]
    static var dirs: [String] { get { UserDefaults.standard.stringArray(forKey: "musicDirs") ?? [] } set { UserDefaults.standard.set(newValue, forKey: "musicDirs") } }
    struct Tag: Sendable { let artist, album, ext, dir: String }

    static func read(_ u: URL) async -> Tag {
        var artist = "", album = "", band = ""
        let asset = AVURLAsset(url: u)
        if let all = try? await asset.load(.metadata) {
            for i in all {
                let key = (i.key as? String) ?? "", id = i.identifier?.rawValue ?? ""
                let isAlbum = i.commonKey == .commonKeyAlbumName, isArtist = i.commonKey == .commonKeyArtist
                let isBand = id == AVMetadataIdentifier.id3MetadataBand.rawValue || id == AVMetadataIdentifier.iTunesMetadataAlbumArtist.rawValue || key.uppercased() == "ALBUMARTIST"
                guard isAlbum || isArtist || isBand || ["ALBUM", "ARTIST"].contains(key.uppercased()), let s = try? await i.load(.stringValue), !s.isEmpty else { continue }
                if isBand { band = s } else if isAlbum || key.uppercased() == "ALBUM" { album = s } else { artist = s }
            }
        }
        let dir = u.deletingLastPathComponent()
        // Ohne Etiketten hilft die übliche Ordnung „Künstler/Album“ oder „Künstler - Album“
        if album.isEmpty {
            var base = dir
            if base.lastPathComponent.range(of: #"^(cd|disc|disk) ?\d+$"#, options: [.regularExpression, .caseInsensitive]) != nil { base.deleteLastPathComponent() }
            let name = base.lastPathComponent
            let p = name.components(separatedBy: " - ")
            if p.count >= 2 { if artist.isEmpty { artist = p[0] }; album = p[1...].joined(separator: " - ") } else { album = name; if artist.isEmpty { artist = base.deletingLastPathComponent().lastPathComponent } }
        }
        return Tag(artist: band.isEmpty ? artist : band, album: album, ext: u.pathExtension.lowercased(), dir: dir.path)
    }
    static func scan(_ progress: @escaping @Sendable (Int, Int) -> Void) async -> [[String: Any]] {
        var files: [URL] = []
        for d in dirs {
            let e = FileManager.default.enumerator(at: URL(fileURLWithPath: d), includingPropertiesForKeys: nil, options: [.skipsHiddenFiles, .skipsPackageDescendants])
            while let u = e?.nextObject() as? URL { if types.contains(u.pathExtension.lowercased()) { files.append(u) } }
        }
        var m: [String: (artist: String, album: String, ext: String, path: String, n: Int)] = [:], done = 0
        let list = files, total = files.count
        await withTaskGroup(of: Tag.self) { g in
            var i = 0
            while i < min(8, total) { let u = list[i]; g.addTask { await read(u) }; i += 1 }
            for await t in g {
                if i < total { let u = list[i]; g.addTask { await read(u) }; i += 1 }
                done += 1; if done % 100 == 0 { progress(done, total) }
                let k = t.artist.lowercased() + "|" + t.album.lowercased()
                if var o = m[k] { o.n += 1; if rank[t.ext, default: 0] > rank[o.ext, default: 0] { o.ext = t.ext }; m[k] = o } else { m[k] = (t.artist, t.album, t.ext, t.dir, 1) }
            }
        }
        return m.values.sorted { ($0.artist.lowercased(), $0.album.lowercased()) < ($1.artist.lowercased(), $1.album.lowercased()) }.map { ["artist": $0.artist, "album": $0.album, "ext": $0.ext, "path": $0.path, "n": $0.n] }
    }
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandlerWithReply {
    var win: NSWindow!, web: WKWebView!
    let server = Server()
    let mini = MiniPlayer()
    var ticker: Timer?, awake: NSObjectProtocol?

    func applicationDidFinishLaunching(_ n: Notification) {
        menus()
        let cfg = WKWebViewConfiguration()
        // Der Spotify-Webplayer spielt direkt in der App, auch bei geschlossenem Fenster
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.preferences.inactiveSchedulingPolicy = .none
        cfg.applicationNameForUserAgent = "Version/18.0 Safari/605.1.15"
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "pk")
        // Leere Flächen oben verschieben das Fenster
        cfg.userContentController.addUserScript(WKUserScript(source: """
        addEventListener('mousedown', e => { if (e.button === 0 && (e.target.closest('.player') || e.clientY < 40) && !e.target.closest('button,a,input,select,label,.lcd,dialog,#menu')) webkit.messageHandlers.pk.postMessage({ cmd: e.detail === 2 ? 'zoom' : 'drag' }); });
        """, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: cfg)
        web.allowsBackForwardNavigationGestures = true // Zwei-Finger-Wischen auf dem Trackpad geht zurück
        web.navigationDelegate = self; web.uiDelegate = self
        web.underPageBackgroundColor = .windowBackgroundColor
        win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 800), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        win.title = "Plattenkiste"; win.titleVisibility = .hidden; win.titlebarAppearsTransparent = true
        win.minSize = NSSize(width: 860, height: 520); win.isReleasedWhenClosed = false
        win.contentView = web; win.center(); win.setFrameAutosaveName("main")
        mini.onAction = { a in self.js("document.querySelector('#bar [data-act=\(a)]')?.click()") }
        mini.onOpen = { self.show() }
        // Warteschlange läuft auch bei geschlossenem Fenster weiter
        ticker = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { _ in self.js("window.pkTick?.()") }
        server.onLogin = { q in
            self.web.load(URLRequest(url: URL(string: base + "?app=1&" + q)!))
            self.show()
        }
        server.start { ok in
            if ok { Update.tidy(keep: self.server.root); self.probe(); self.web.load(URLRequest(url: URL(string: base)!)); self.show(); return }
            let a = NSAlert(); a.messageText = "Plattenkiste kann nicht starten"
            a.informativeText = "Port \(port) ist belegt. Wahrscheinlich läuft noch die Browser-Version. Schließ ihr Terminalfenster und öffne die App erneut."
            a.runModal(); NSApp.terminate(nil)
        }
    }
    func show() { win.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) }
    /// Eine geladene Fassung muss sich melden (cmd "ready"). Bleibt sie stumm, kommt die mitgelieferte zurück.
    var waiting = 0
    func probe() {
        guard server.root != Update.shipped, let b = Update.info(server.root)?.build else { waiting = 0; return }
        waiting = b; Update.setFails(b, Update.fails(b) + 1)
        DispatchQueue.main.asyncAfter(deadline: .now() + (Update.test == nil ? 45 : 4)) {
            guard self.waiting == b else { return }
            self.waiting = 0; self.server.root = Update.shipped; self.web.load(URLRequest(url: URL(string: base)!))
        }
    }
    /// Zurück in der App: nachsehen, ob auf dem iPhone etwas dazukam
    func applicationDidBecomeActive(_ n: Notification) { if web != nil { js("dispatchEvent(new Event('pk:active'))") } }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows v: Bool) -> Bool { show(); return true }

    // Nachrichten aus der Oberfläche
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.host == "127.0.0.1", let b = m.body as? [String: Any] else { return reply(nil, "Nicht erlaubt") }
        switch b["cmd"] as? String {
        case "drag": if let e = NSApp.currentEvent { win.performDrag(with: e) }; reply(true, nil)
        case "now":
            let playing = b["playing"] as? Bool ?? false
            mini.update(title: b["title"] as? String ?? "", artist: b["artist"] as? String ?? "", img: b["img"] as? String ?? "", playing: playing)
            if playing, awake == nil { awake = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "Warteschlange") }
            if !playing, let a = awake { ProcessInfo.processInfo.endActivity(a); awake = nil }
            reply(true, nil)
        case "scan":
            if b["pick"] as? Bool == true {
                let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.allowsMultipleSelection = true; p.prompt = "Auswählen"; p.message = "Ordner mit deiner Musik wählen"
                guard p.runModal() == .OK else { return reply(false, nil) }
                Files.dirs = Array(Set(Files.dirs + p.urls.map(\.path))).sorted()
            }
            let gone = Files.dirs.filter { !FileManager.default.fileExists(atPath: $0) }
            if !gone.isEmpty { return reply(nil, "Nicht erreichbar: \(gone.joined(separator: ", ")). Ist die Festplatte angeschlossen?") }
            Task.detached {
                let r = await Files.scan { n, t in DispatchQueue.main.async { self.js("window.pkScan?.(\(n),\(t))") } }
                await MainActor.run { reply(["albums": r, "dirs": Files.dirs], nil) }
            }
        case "unscan": Files.dirs = []; reply(true, nil)
        case "reveal":
            guard let s = b["path"] as? String else { return reply(nil, "Kein Ordner") }
            let u = URL(fileURLWithPath: s).standardizedFileURL
            guard Files.dirs.contains(where: { u.path == $0 || u.path.hasPrefix($0 + "/") }), FileManager.default.fileExists(atPath: u.path) else { return reply(nil, "Der Ordner ist gerade nicht erreichbar.") }
            NSWorkspace.shared.activateFileViewerSelecting([u]); reply(true, nil)
        case "share":
            guard let t = b["text"] as? String, t.count < 200_000 else { return reply(nil, "Nichts zu teilen") }
            let item: Any = t.hasPrefix("https://open.spotify.com/") && !t.contains("\n") ? (URL(string: t) as Any? ?? t) : t
            let p = web.convert(win.mouseLocationOutsideOfEventStream, from: nil)
            NSSharingServicePicker(items: [item]).show(relativeTo: NSRect(x: p.x, y: p.y, width: 1, height: 1), of: web, preferredEdge: .minY)
            reply(true, nil)
        case "zoom": win.performZoom(nil); reply(true, nil)
        case "ics": // Termin in den Kalender: die App legt ihn als Datei ab, Kalender fragt selbst noch einmal nach
            guard let t = b["text"] as? String, t.hasPrefix("BEGIN:VCALENDAR"), t.utf8.count < 100_000 else { return reply(nil, "Kein Termin") }
            let f = FileManager.default.temporaryDirectory.appendingPathComponent("Termin.ics")
            do { try t.write(to: f, atomically: true, encoding: .utf8) } catch { return reply(nil, error.localizedDescription) }
            reply(NSWorkspace.shared.open(f), nil)
        case "open":
            guard let s = b["url"] as? String, s.hasPrefix("https://accounts.spotify.com/"), let u = URL(string: s) else { return reply(nil, "Nicht erlaubt") }
            reply(NSWorkspace.shared.open(u), nil)
        case "spotify":
            guard let u = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.spotify.client") else { return reply(false, nil) }
            let o = NSWorkspace.OpenConfiguration(); o.activates = false; o.hides = true; o.addsToRecentItems = false
            NSWorkspace.shared.openApplication(at: u, configuration: o) { app, _ in DispatchQueue.main.async { reply(app != nil, nil) } }
        case "frames": reply(true, nil) // SoundCloud-Player für das Archiv (js/funk.js) ist erlaubt
        case "ready": if waiting > 0 { Update.setFails(waiting, 0); waiting = 0 }; reply(true, nil)
        case "update":
            guard !Update.busy else { return reply(["s": "aktuell"], nil) }
            Update.busy = true; let root = server.root
            Task.detached(priority: .utility) {
                let r = try? await Update.check(from: root)
                await MainActor.run { Update.busy = false; reply(r, r == nil ? "Keine neue Fassung geladen" : nil) }
            }
        case "restart": // neue Fassung sofort zeigen
            let n = Update.newest(); reply(n != server.root, nil)
            if n != server.root { server.root = n; probe(); web.reload() }
        case "tv":
            // Künstlerliste für WatchLog auf dem Fernseher (js/tv.js)
            guard let l = b["artists"] as? [[String: Any]], l.count < 20_000, let d = try? JSONSerialization.data(withJSONObject: ["artists": l]) else { return reply(nil, "Keine Künstler") }
            let dir = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/WatchLog")
            guard FileManager.default.fileExists(atPath: dir.path) else { return reply(true, nil) } // ohne WatchLog nichts anlegen
            do {
                try d.write(to: dir.appendingPathComponent("artists.json"), options: .atomic)
                reply(true, nil)
            } catch { reply(nil, "Künstlerliste nicht gespeichert: \(error.localizedDescription)") }
        case "library":
            DispatchQueue.global(qos: .userInitiated).async {
                let r = Result { try readMusicLibrary() }
                DispatchQueue.main.async {
                    switch r {
                    case .success(let l): reply(l, nil)
                    case .failure: reply(nil, "Kein Zugriff auf Apple Musik. Erlaube ihn in den Systemeinstellungen unter Datenschutz & Sicherheit › Medien & Apple Music.")
                    }
                }
            }
        default: reply(nil, "Unbekannt")
        }
    }

    // Im Fenster bleibt nur die eigene Oberfläche, alles andere geht nach draußen
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url else { return d(.cancel) }
        if a.shouldPerformDownload { return d(.download) }
        if u.absoluteString.hasPrefix(base) || u.scheme == "blob" || u.scheme == "about" { return d(.allow) }
        if u.scheme == "https", ["sdk.scdn.co", "w.soundcloud.com"].contains(u.host), a.targetFrame?.isMainFrame == false { return d(.allow) }
        if ["spotify", "https", "mailto", "tel"].contains(u.scheme), a.targetFrame?.isMainFrame != false { NSWorkspace.shared.open(u) }
        d(.cancel)
    }
    func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename n: String, completionHandler done: @escaping (URL?) -> Void) {
        let p = NSSavePanel(); p.nameFieldStringValue = n
        guard p.runModal() == .OK, let u = p.url else { return done(nil) }
        try? FileManager.default.removeItem(at: u) // Ersetzen hat der Dialog schon bestätigt
        done(u)
    }
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping ([URL]?) -> Void) {
        let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection
        done(o.runModal() == .OK ? o.urls : nil)
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }

    // Menüleiste
    func js(_ s: String) { web.evaluateJavaScript(s) }
    @objc func act(_ i: NSMenuItem) { js("document.querySelector('#bar [data-act=\(i.representedObject as! String)]')?.click()") }
    @objc func go(_ i: NSMenuItem) { js("location.hash='#/\(i.representedObject as! String)'") }
    @objc func find() { js("document.querySelector('#q-side')?.focus()") }
    @objc func reload() { web.reload() }
    @objc func openWindow() { show() }
    func menus() {
        let main = NSMenu()
        func menu(_ t: String, _ items: [NSMenuItem]) { let m = NSMenu(title: t); items.forEach(m.addItem); let i = NSMenuItem(); i.submenu = m; main.addItem(i) }
        func it(_ t: String, _ s: Selector?, _ k: String = "", _ mods: NSEvent.ModifierFlags = .command, _ o: String? = nil, mine: Bool = false) -> NSMenuItem {
            let i = NSMenuItem(title: t, action: s, keyEquivalent: k); i.keyEquivalentModifierMask = mods; i.representedObject = o; if mine { i.target = self }; return i
        }
        let right = String(UnicodeScalar(NSRightArrowFunctionKey)!), left = String(UnicodeScalar(NSLeftArrowFunctionKey)!)
        menu("Plattenkiste", [it("Über Plattenkiste", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(), it("Plattenkiste ausblenden", #selector(NSApplication.hide(_:)), "h"), it("Andere ausblenden", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), .separator(), it("Plattenkiste beenden", #selector(NSApplication.terminate(_:)), "q")])
        menu("Bearbeiten", [it("Widerrufen", Selector(("undo:")), "z"), .separator(), it("Ausschneiden", #selector(NSText.cut(_:)), "x"), it("Kopieren", #selector(NSText.copy(_:)), "c"), it("Einsetzen", #selector(NSText.paste(_:)), "v"), it("Alles auswählen", #selector(NSText.selectAll(_:)), "a"), .separator(), it("Suchen", #selector(find), "f", mine: true)])
        menu("Darstellung", [("Zuletzt hinzugefügt", "recent"), ("Favoriten", "favorites"), ("Künstler", "artists"), ("Alben", "albums"), ("Genres", "genres"), ("Jahre", "years"), ("Labels", "labels"), ("Neuerscheinungen", "releases"), ("Warteschlange", "queue")].enumerated().map { it($1.0, #selector(go), $0 < 9 ? "\($0 + 1)" : "", .command, $1.1, mine: true) } + [.separator(), it("Neu laden", #selector(reload), "r", mine: true)])
        menu("Steuerung", [it("Wiedergabe / Pause", #selector(act), "p", .command, "toggle", mine: true), it("Nächster Titel", #selector(act), right, .command, "next", mine: true), it("Vorheriger Titel", #selector(act), left, .command, "prev", mine: true)])
        menu("Fenster", [it("Im Dock ablegen", #selector(NSWindow.performMiniaturize(_:)), "m"), it("Schließen", #selector(NSWindow.performClose(_:)), "w"), it("Plattenkiste", #selector(openWindow), "0", mine: true)])
        NSApp.mainMenu = main
    }
}

/// Mini-Player in der Menüleiste
final class MiniPlayer: NSObject {
    var onAction: ((String) -> Void)?, onOpen: (() -> Void)?
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength), pop = NSPopover()
    private let cover = NSImageView(), title = NSTextField(labelWithString: "Nichts läuft"), artist = NSTextField(labelWithString: "Starte ein Album in Plattenkiste")
    private var pp: NSButton!, loaded = ""

    override init() {
        super.init()
        item.button?.image = NSImage(systemSymbolName: "square.stack.fill", accessibilityDescription: "Plattenkiste")
        item.button?.target = self; item.button?.action = #selector(toggle)
        title.font = .systemFont(ofSize: 13, weight: .semibold); artist.font = .systemFont(ofSize: 12); artist.textColor = .secondaryLabelColor
        for l in [title, artist] { l.lineBreakMode = .byTruncatingTail; l.setContentCompressionResistancePriority(.defaultLow, for: .horizontal) }
        cover.wantsLayer = true; cover.layer?.cornerRadius = 8; cover.layer?.masksToBounds = true; cover.layer?.backgroundColor = NSColor.quaternaryLabelColor.cgColor; cover.imageScaling = .scaleProportionallyUpOrDown
        pp = button("play.fill", "Wiedergabe oder Pause", 22, #selector(play))
        let open = button("macwindow", "Plattenkiste öffnen", 14, #selector(openApp))
        let ctl = NSStackView(views: [button("backward.fill", "Zurück", 16, #selector(prev)), pp, button("forward.fill", "Weiter", 16, #selector(next)), open])
        ctl.spacing = 16; ctl.setCustomSpacing(34, after: ctl.views[2])
        let text = NSStackView(views: [title, artist, ctl]); text.orientation = .vertical; text.alignment = .leading; text.spacing = 3; text.setCustomSpacing(10, after: artist)
        let all = NSStackView(views: [cover, text]); all.spacing = 14; all.edgeInsets = NSEdgeInsets(top: 14, left: 14, bottom: 14, right: 14)
        NSLayoutConstraint.activate([cover.widthAnchor.constraint(equalToConstant: 84), cover.heightAnchor.constraint(equalToConstant: 84), all.widthAnchor.constraint(equalToConstant: 330), all.heightAnchor.constraint(equalToConstant: 112)])
        let vc = NSViewController(); vc.view = all; pop.contentViewController = vc; pop.behavior = .transient
    }
    var view: NSView { pop.contentViewController!.view }
    private func button(_ s: String, _ l: String, _ size: CGFloat, _ a: Selector) -> NSButton {
        let b = NSButton(image: symbol(s, l, size), target: self, action: a); b.isBordered = false; b.toolTip = l; return b
    }
    private func symbol(_ s: String, _ l: String, _ size: CGFloat) -> NSImage { NSImage(systemSymbolName: s, accessibilityDescription: l)!.withSymbolConfiguration(.init(pointSize: size, weight: .medium))! }
    func update(title t: String, artist a: String, img: String, playing: Bool) {
        title.stringValue = t.isEmpty ? "Nichts läuft" : t; artist.stringValue = t.isEmpty ? "Starte ein Album in Plattenkiste" : a
        title.toolTip = t; pp.image = symbol(playing ? "pause.fill" : "play.fill", "Wiedergabe oder Pause", 22)
        guard img != loaded else { return }
        loaded = img; cover.image = nil
        guard let u = URL(string: img), u.scheme == "https" else { return }
        URLSession.shared.dataTask(with: u) { d, _, _ in DispatchQueue.main.async { if self.loaded == img, let d { self.cover.image = NSImage(data: d) } } }.resume()
    }
    @objc func toggle() { if pop.isShown { pop.close() } else if let b = item.button { pop.show(relativeTo: b.bounds, of: b, preferredEdge: .minY); pop.contentViewController?.view.window?.makeKey() } }
    @objc func play() { onAction?("toggle") }
    @objc func prev() { onAction?("prev") }
    @objc func next() { onAction?("next") }
    @objc func openApp() { pop.close(); onOpen?() }
}

let app = NSApplication.shared, delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
