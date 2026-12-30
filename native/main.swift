// Plattenkiste als Mac-App: natives Fenster, eingebauter Server nur auf 127.0.0.1, Zugriff auf Apple Musik.
import AppKit
import AVFoundation
import CryptoKit
import Network
import WebKit
import iTunesLibrary
import NetFS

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
    /// Eigene Musik: nur mit dem Schlüssel dieser Sitzung und nur aus den gewählten Ordnern
    static let key = SymmetricKey(size: .bits256).withUnsafeBytes { $0.map { String(format: "%02x", $0) }.joined() }
    static let sound = ["mp3": "audio/mpeg", "m4a": "audio/mp4", "aac": "audio/aac", "flac": "audio/flac", "wav": "audio/wav", "aif": "audio/aiff", "aiff": "audio/aiff", "alac": "audio/mp4", "ogg": "audio/ogg", "opus": "audio/ogg"]
    private let disk = DispatchQueue(label: "dateien", attributes: .concurrent)
    private func own(_ c: NWConnection, _ req: String, _ what: String, _ path: String) {
        let p = URL(fileURLWithPath: path).standardizedFileURL, u = (Import.moved[p.path] ?? Import.moved[p.path.replacingOccurrences(of: "^/private/", with: "/", options: .regularExpression)]).map { URL(fileURLWithPath: $0) } ?? p // umbenannt, während es läuft
        guard Files.allowed(u) else { return send(c, "404 Not Found", "text/plain", Data()) }
        if what == "bild" { Task.detached { let d = await Files.cover(u); await MainActor.run { d == nil ? self.send(c, "404 Not Found", "text/plain", Data()) : self.send(c, "200 OK", "image/jpeg", d!, cache: true) } }; return }
        let range = req.components(separatedBy: "\r\n").first { $0.lowercased().hasPrefix("range: bytes=") }?.dropFirst(13)
        disk.async {
            guard let t = Server.sound[u.pathExtension.lowercased()], let h = try? FileHandle(forReadingFrom: u), let size = try? h.seekToEnd(), size > 0 else { return self.send(c, "404 Not Found", "text/plain", Data()) }
            var from: UInt64 = 0, to = size - 1
            if let r = range { let p = r.split(separator: "-", omittingEmptySubsequences: false); if p.count == 2 { if let a = UInt64(p[0]) { from = a; if let b = UInt64(p[1]) { to = min(b, size - 1) } } else if let n = UInt64(p[1]) { from = size - min(n, size) } } }
            guard from <= to else { return self.send(c, "416 Range Not Satisfiable", "text/plain", Data()) }
            let head = "HTTP/1.1 \(range == nil ? "200 OK" : "206 Partial Content")\r\nContent-Type: \(t)\r\nAccept-Ranges: bytes\r\nContent-Length: \(to - from + 1)\r\n" + (range == nil ? "" : "Content-Range: bytes \(from)-\(to)/\(size)\r\n") + "Cache-Control: no-store\r\nConnection: close\r\n\r\n"
            try? h.seek(toOffset: from); var left = to - from + 1
            func more(_ lead: Data) {
                let d = left > 0 ? (try? h.read(upToCount: Int(min(left, 262_144)))) ?? Data() : Data(); left -= UInt64(d.count)
                if lead.isEmpty, d.isEmpty { try? h.close(); return c.cancel() }
                c.send(content: lead + d, completion: .contentProcessed { e in if e != nil { try? h.close(); c.cancel() } else { self.disk.async { more(Data()) } } })
            }
            more(Data(head.utf8))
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
        for w in ["ton", "bild"] where u.path == "/e/\(Server.key)/\(w)" { return own(c, req, w, q["p"] ?? "") }
        let rel = u.path == "/" ? "index.html" : String(u.path.dropFirst())
        let f = root.appendingPathComponent(rel).standardizedFileURL
        guard f.path.hasPrefix(root.path + "/"), let t = types[f.pathExtension], let d = try? Data(contentsOf: f) else { return send(c, "404 Not Found", "text/plain", Data()) }
        send(c, "200 OK", t, d)
    }
    private func send(_ c: NWConnection, _ status: String, _ type: String, _ body: Data, cache: Bool = false) {
        let h = "HTTP/1.1 \(status)\r\nContent-Type: \(type); charset=utf-8\r\nContent-Length: \(body.count)\r\nCache-Control: \(cache ? "max-age=86400" : "no-cache")\r\nConnection: close\r\n\r\n"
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

/// Liest die Etiketten (Tags) der Musikdateien, verändert dabei nichts
enum Files {
    static let types: Set<String> = ["mp3", "m4a", "aac", "flac", "wav", "aif", "aiff", "alac", "ogg", "opus"], pics: Set<String> = ["jpg", "jpeg", "png"]
    static var dirs: [String] { get { UserDefaults.standard.stringArray(forKey: "musicDirs") ?? [] } set { UserDefaults.standard.set(newValue, forKey: "musicDirs") } }
    static func allowed(_ u: URL) -> Bool { let p = u.resolvingSymlinksInPath().path; return (dirs + Import.looked).contains { d in let r = URL(fileURLWithPath: d).resolvingSymlinksInPath().path; return p == r || p.hasPrefix(r + "/") } }
    struct Tag: Codable, Sendable {
        var a = "", b = "", al = "", t = "", g = "", ext = "", at = "", wer: [String] = []; var n = 0, d = 0, y = 0, ms = 0; var c = false; var m = 0.0
        func row(_ p: String, _ root: String, _ weg: Bool = false) -> [String: Any] { ["p": p, "root": root, "weg": weg, "a": a, "b": b, "al": al, "t": t, "g": g, "ext": ext, "at": at, "n": n, "d": d, "y": y, "ms": ms, "c": c, "wer": wer] }
    }
    static let iso = ISO8601DateFormatter()
    /// „3/12“, „03“ oder die Zahlen aus iTunes-Dateien
    static func number(_ i: AVMetadataItem) async -> Int {
        if let s = try? await i.load(.stringValue), let n = Int(s.prefix { $0.isNumber }) { return n }
        if let d = try? await i.load(.dataValue), d.count >= 4 { return Int(d[d.startIndex + 2]) << 8 + Int(d[d.startIndex + 3]) }
        return (try? await i.load(.numberValue))?.intValue ?? 0
    }
    static func read(_ u: URL, _ mod: Double, _ pic: Bool? = nil) async -> Tag {
        var t = Tag(); t.ext = u.pathExtension.lowercased(); t.m = mod
        let asset = AVURLAsset(url: u)
        if let d = try? await asset.load(.duration), d.isNumeric { t.ms = Int(d.seconds * 1000) }
        for i in (try? await asset.load(.metadata)) ?? [] {
            let raw = i.identifier?.rawValue ?? "", id = (raw.split(separator: "/").last.map(String.init) ?? "").replacingOccurrences(of: "%A9", with: "©").removingPercentEncoding?.uppercased() ?? "", k = i.commonKey
            func s() async -> String { ((try? await i.load(.stringValue)) ?? "").trimmingCharacters(in: .whitespacesAndNewlines.union(.controlCharacters)) }
            switch id {
            case "TPE2", "AART", "ALBUMARTIST", "ALBUM ARTIST", "TP2": let x = await s(); if !x.isEmpty { t.b = x }
            case "TRCK", "TRKN", "TRACKNUMBER", "TRK": let x = await number(i); if x > 0 { t.n = x }
            case "TPOS", "DISK", "DISCNUMBER", "TPA": let x = await number(i); if x > 0 { t.d = x }
            case "TDRC", "TYER", "©DAY", "DATE", "YEAR", "TYE", "TDRL": if t.y == 0, let r = await s().range(of: #"\b(19|20)\d\d"#, options: .regularExpression) { t.y = Int(await s()[r]) ?? 0 }
            case "TCON", "©GEN", "GENRE", "TCO", "GNRE": let x = await s().replacingOccurrences(of: #"^\(\d+\)(?=.)"#, with: "", options: .regularExpression); if !x.isEmpty, t.g.isEmpty { t.g = x }
            case "APIC", "COVR", "PIC", "METADATA_BLOCK_PICTURE": t.c = true
            case "ARTISTS", "ALBUMARTISTS", "ALBUM_ARTISTS": for x in await s().components(separatedBy: ";").map({ $0.trimmingCharacters(in: .whitespaces) }) where !x.isEmpty && !t.wer.contains(x) { t.wer.append(x) } // „A meets B“ als einzelne Namen
            case "TXXX": if let k = (try? await i.load(.extraAttributes))?[.info] as? String, ["ARTISTS", "ALBUMARTISTS"].contains(k.uppercased()) { for x in await s().components(separatedBy: CharacterSet(charactersIn: ";/\0")).map({ $0.trimmingCharacters(in: .whitespaces) }) where !x.isEmpty && !t.wer.contains(x) { t.wer.append(x) } }
            case "TITLE", "TIT2", "©NAM", "TT2": let x = await s(); if !x.isEmpty { t.t = x }
            case "ARTIST", "TPE1", "©ART", "TP1": let x = await s(); if !x.isEmpty { t.a = x }
            case "ALBUM", "TALB", "©ALB", "TAL": let x = await s(); if !x.isEmpty { t.al = x }
            default:
                if k == .commonKeyArtwork { t.c = true } else if k == .commonKeyTitle, t.t.isEmpty { t.t = await s() } else if k == .commonKeyArtist, t.a.isEmpty { t.a = await s() } else if k == .commonKeyAlbumName, t.al.isEmpty { t.al = await s() }
            }
        }
        if !t.c { t.c = pic ?? (folderPic(u) != nil) }
        let v = try? u.resourceValues(forKeys: [.addedToDirectoryDateKey, .creationDateKey]); if let d = v?.addedToDirectoryDate ?? v?.creationDate { t.at = iso.string(from: d) }
        return t
    }
    static func folderPic(_ u: URL) -> URL? {
        let l = ((try? FileManager.default.contentsOfDirectory(at: u.deletingLastPathComponent(), includingPropertiesForKeys: nil, options: .skipsHiddenFiles)) ?? []); return pick(l)
    }
    static func pick(_ all: [URL]) -> URL? {
        let l = all.filter { pics.contains($0.pathExtension.lowercased()) }
        return l.first { ["cover", "folder", "front", "artwork", "album"].contains($0.deletingPathExtension().lastPathComponent.lowercased()) } ?? (l.count == 1 ? l[0] : nil)
    }
    static func small(_ d: Data) -> Data? {
        guard let s = CGImageSourceCreateWithData(d as CFData, nil), let i = CGImageSourceCreateThumbnailAtIndex(s, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 640] as CFDictionary) else { return nil }
        return NSBitmapImageRep(cgImage: i).representation(using: .jpeg, properties: [.compressionFactor: 0.85])
    }
    static func artwork(_ u: URL) async -> Data? {
        for i in (try? await AVURLAsset(url: u).load(.metadata)) ?? [] where i.commonKey == .commonKeyArtwork || ["APIC", "covr", "METADATA_BLOCK_PICTURE"].contains(where: { i.identifier?.rawValue.hasSuffix($0) == true }) { if let d = try? await i.load(.dataValue), d.count > 100 { return d } }
        return nil
    }
    static func cover(_ u: URL) async -> Data? {
        if pics.contains(u.pathExtension.lowercased()) { return (try? Data(contentsOf: u)).flatMap(small) }
        if Import.managed(u) != nil, let p = folderPic(u), p.lastPathComponent == "cover.jpg", let d = try? Data(contentsOf: p), let s = small(d) { return s } // hier selbst abgelegt, gilt vor dem Bild in der Datei
        if let d = await artwork(u), let s = small(d) { return s }
        return folderPic(u).flatMap { try? Data(contentsOf: $0) }.flatMap(small)
    }
    static func list(_ dir: String, _ also: Set<String> = []) -> [URL] {
        let e = FileManager.default.enumerator(at: URL(fileURLWithPath: dir), includingPropertiesForKeys: [.contentModificationDateKey], options: [.skipsHiddenFiles, .skipsPackageDescendants]); var l: [URL] = []
        while let u = e?.nextObject() as? URL { if u.lastPathComponent == "@eaDir" || u.lastPathComponent == "#recycle" { e?.skipDescendants(); continue }; if types.contains(u.pathExtension.lowercased()) || also.contains(u.pathExtension.lowercased()) { l.append(u) } }
        return l
    }
    /// Netzlaufwerke antworten auf jeden Ordner einzeln und langsam, darum acht zugleich. Liefert auch die Ordner, in denen ein Cover liegt
    static func walk(_ dir: String, _ progress: @escaping @Sendable (Int) -> Void) async -> ([URL], Set<String>) {
        var todo = [URL(fileURLWithPath: dir)], out: [URL] = [], art = Set<String>(), busy = 0
        await withTaskGroup(of: (URL, [URL], [URL]).self) { g in
            func next() { while busy < 8, let d = todo.popLast() { busy += 1; g.addTask {
                let l = (try? FileManager.default.contentsOfDirectory(at: d, includingPropertiesForKeys: [.isDirectoryKey, .contentModificationDateKey], options: .skipsHiddenFiles)) ?? []
                var dirs: [URL] = [], files: [URL] = []
                for u in l { let n = u.lastPathComponent, e = u.pathExtension.lowercased(); if types.contains(e) || pics.contains(e) { files.append(u) } else if n != "@eaDir", n != "#recycle", let v = try? u.resourceValues(forKeys: [.isDirectoryKey, .isPackageKey]), v.isDirectory == true, v.isPackage != true { dirs.append(u) } }
                return (d, dirs, files) } } }
            next()
            for await (d, dirs, files) in g { busy -= 1; todo += dirs; let m = files.filter { types.contains($0.pathExtension.lowercased()) }; out += m; if !m.isEmpty, pick(files) != nil { art.insert(d.path) }; progress(out.count); next() }
        }
        return (out, art)
    }
    static func local(_ p: String) -> Bool { (try? URL(fileURLWithPath: p).resourceValues(forKeys: [.volumeIsLocalKey]))?.volumeIsLocal ?? true }
    static func tags(_ files: [(URL, String)], _ known: [String: Tag] = [:], _ art: Set<String>? = nil, _ progress: @escaping @Sendable (Int, Int) -> Void = { _, _ in }, _ save: (([(String, String, Tag)]) -> Void)? = nil) async -> [(String, String, Tag)] {
        var out: [(String, String, Tag)] = [], done = 0, neu = 0; let total = files.count
        await withTaskGroup(of: (String, String, Tag).self) { g in
            var i = 0
            func next() { guard i < total else { return }; let (u, r) = files[i]; i += 1; g.addTask { let m = ((try? u.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate?.timeIntervalSince1970) ?? 0; let pic = art?.contains(u.deletingLastPathComponent().path); if var k = known[u.path], k.m == m { if !k.c { k.c = pic ?? (folderPic(u) != nil) }; return (u.path, r, k) }; return (u.path, r, await read(u, m, pic)) } }
            for _ in 0..<8 { next() }
            for await t in g { next(); out.append(t); done += 1; if done % 50 == 0 { progress(done, total) }; if known[t.0]?.m != t.2.m { neu += 1; if neu % 200 == 0 { save?(out) } } }
        }
        return out.sorted { $0.0.localizedStandardCompare($1.0) == .orderedAscending }
    }
    static let cache = Update.store.appendingPathComponent("etiketten.json")
    /// Alle gewählten Ordner. Was sich seit dem letzten Mal nicht geändert hat, wird nicht noch einmal gelesen. Ein Ordner, der gerade fehlt (Platte ab), behält seine bekannten Titel
    /// Ordner im Netz werden ohne Auftrag nur einmal am Tag ganz durchgesehen. fresh: diese auf jeden Fall, touched: diese Dateien haben sich gerade geändert, nil: alles
    static func scan(fresh: [String]? = nil, touched: Set<String> = [], _ progress: @escaping @Sendable (Int, Int) -> Void) async -> [[String: Any]] {
        let known = (try? JSONDecoder().decode([String: Tag].self, from: Data(contentsOf: cache))) ?? [:]; var files: [(URL, String)] = [], seen = Set<String>(), gone: [(String, String, Tag)] = [], ruht: [(String, String, Tag)] = [], art = Set<String>()
        var when = UserDefaults.standard.dictionary(forKey: "musicWalk") as? [String: Double] ?? [:]; let now = Date().timeIntervalSince1970
        for d in dirs.sorted(by: { $0.count < $1.count }) {
            if !FileManager.default.fileExists(atPath: d) { gone += known.filter { $0.key.hasPrefix(d + "/") }.map { ($0.key, d, $0.value) }; continue }
            if let fresh, !fresh.contains(where: { $0 == d || d.hasPrefix($0 + "/") }), now - (when[d] ?? 0) < 86400, !local(d) {
                for (p, k) in known where p.hasPrefix(d + "/") && seen.insert(p).inserted { if touched.contains(p) { files.append((URL(fileURLWithPath: p), d)) } else { ruht.append((p, d, k)) } }; continue
            }
            let n = files.count, (l, a) = await walk(d) { progress(n + $0, 0) }; art.formUnion(a); when[d] = now
            for u in l where seen.insert(u.path).inserted { files.append((u, d)) }
        }
        UserDefaults.standard.set(when, forKey: "musicWalk"); try? FileManager.default.createDirectory(at: Update.store, withIntermediateDirectories: true)
        func write(_ d: [String: Tag]) { try? JSONEncoder().encode(d).write(to: cache, options: .atomic) }
        let l = await tags(files, known, art, progress) { write(known.merging($0.map { ($0.0, $0.2) }, uniquingKeysWith: { $1 })) } + ruht + gone // zwischendurch sichern, ein großer Ordner braucht lange
        write(Dictionary(l.map { ($0.0, $0.2) }, uniquingKeysWith: { a, _ in a }))
        let fort = Set(gone.map { $0.0 }); return l.map { $0.2.row($0.0, $0.1, fort.contains($0.0)) }
    }
}

/// Hereingezogene Dateien ordentlich ablegen: Künstler/Album/01 Titel. Die Originale bleiben, wo und wie sie sind
enum Import {
    static var looked: [String] = [] // zuletzt Hereingezogenes, nur daraus darf kopiert werden
    static var temp: URL?
    static var target: URL {
        get { URL(fileURLWithPath: UserDefaults.standard.string(forKey: "musicTarget") ?? FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Music/Plattenkiste").path) }
        set { UserDefaults.standard.set(newValue.path, forKey: "musicTarget"); own = Array(Set(own + [newValue.path])) }
    }
    /// Ordner, in denen die App selbst abgelegt hat. Nur dort benennt und verschiebt sie
    static var own: [String] { get { UserDefaults.standard.stringArray(forKey: "musicTargets") ?? [] } set { UserDefaults.standard.set(newValue, forKey: "musicTargets") } }
    static let home = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Music/Plattenkiste").path
    static func managed(_ u: URL) -> String? { let p = u.standardizedFileURL.path; return ([home, target.path] + own).map { URL(fileURLWithPath: $0).standardizedFileURL.path }.filter { p.hasPrefix($0 + "/") }.max { $0.count < $1.count } }
    static var moved: [String: String] = [:]
    struct Bad: LocalizedError { let errorDescription: String?; init(_ s: String) { errorDescription = s } }
    @discardableResult static func tool(_ path: String, _ args: [String]) -> Bool {
        let p = Process(); p.executableURL = URL(fileURLWithPath: path); p.arguments = args; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
        do { try p.run() } catch { return false }; p.waitUntilExit(); return p.terminationStatus == 0
    }
    static func look(_ l: [URL]) async -> [String: Any] {
        if let t = temp { try? FileManager.default.removeItem(at: t); temp = nil }
        var files: [(URL, String)] = [], pics: [String] = [], bad: [String] = []; looked = []
        func take(_ dir: URL, _ root: String) { for u in Files.list(dir.path, Files.pics) { if Files.pics.contains(u.pathExtension.lowercased()) { pics.append(u.path) } else { files.append((u, root)) } } }
        for u in l {
            let e = u.pathExtension.lowercased()
            if e == "zip" {
                let t = temp ?? FileManager.default.temporaryDirectory.appendingPathComponent("Plattenkiste-\(UUID().uuidString)"); temp = t
                let to = t.appendingPathComponent(u.deletingPathExtension().lastPathComponent)
                try? FileManager.default.createDirectory(at: to, withIntermediateDirectories: true)
                if tool("/usr/bin/ditto", ["-x", "-k", u.path, to.path]) { looked.append(t.path); take(to, t.path) } else { bad.append(u.lastPathComponent) }
            } else if (try? u.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true { looked.append(u.path); take(u, u.deletingLastPathComponent().path) }
            else if Files.types.contains(e) { looked.append(u.path); files.append((u, u.deletingLastPathComponent().path)) }
            else if Files.pics.contains(e) { looked.append(u.path); pics.append(u.path) } else { bad.append(u.lastPathComponent) }
        }
        let rows = await Files.tags(files).map { $0.2.row($0.0, $0.1) }
        return ["rows": rows, "pics": pics, "bad": bad, "ziel": target.path, "zip": temp != nil]
    }
    /// Aus „AC/DC“ wird „AC-DC“, und niemand kommt mit „..“ aus dem Ordner heraus
    static func clean(_ s: String) -> String {
        var x = s.replacingOccurrences(of: #"[/\\:*?"<>|\x00-\x1f]+"#, with: "-", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        while x.hasPrefix(".") { x.removeFirst() }; while x.hasSuffix(".") || x.hasSuffix(" ") { x.removeLast() }
        while x.utf8.count > 120 { x.removeLast() }
        return x.isEmpty ? "Unbekannt" : x
    }
    static func run(_ items: [[String: Any]], _ covers: [[String: String]], _ link: Bool, _ progress: @escaping @Sendable (Int, Int) -> Void) async throws -> Int {
        let fm = FileManager.default
        if link { // am Ort lassen, nur den Ordner merken
            let l = Set(items.compactMap { ($0["p"] as? String).map { URL(fileURLWithPath: $0).deletingLastPathComponent().path } }); guard temp == nil else { throw Bad("Eine ZIP-Datei muss ausgepackt abgelegt werden.") }
            Files.dirs = Array(Set(Files.dirs + looked.map { var d: ObjCBool = false; return fm.fileExists(atPath: $0, isDirectory: &d) && d.boolValue ? $0 : URL(fileURLWithPath: $0).deletingLastPathComponent().path }.filter { r in l.contains { $0 == r || $0.hasPrefix(r + "/") } })).sorted(); return items.count
        }
        await Share.ready(ask: true)
        let root = target; do { try fm.createDirectory(at: root, withIntermediateDirectories: true) } catch { throw Bad("Der Ordner „\(root.lastPathComponent)“ ist nicht erreichbar. Ist die Synology verbunden?") }
        var n = 0
        for (i, x) in items.enumerated() {
            guard let p = x["p"] as? String, let folder = x["to"] as? [String], folder.count == 3 else { continue }
            let from = URL(fileURLWithPath: p).standardizedFileURL; guard Files.allowed(from), fm.fileExists(atPath: from.path) else { continue }
            let dir = root.appendingPathComponent(clean(folder[0])).appendingPathComponent(clean(folder[1])), t = x["tags"] as? [String: Any], e = from.pathExtension.lowercased(), raw = ["wav", "aif", "aiff"].contains(e) && t != nil
            try fm.createDirectory(at: dir, withIntermediateDirectories: true)
            let name = clean(folder[2]), ext = raw ? "flac" : e; var to = dir.appendingPathComponent(name + "." + ext), k = 2
            let size = { (u: URL) in (try? fm.attributesOfItem(atPath: u.path)[.size] as? Int) ?? -1 }
            if from.path == to.standardizedFileURL.path { n += 1; continue }
            // Liegt schon da: gleiche Größe, oder nur um die nachgetragenen Angaben anders
            let da = fm.fileExists(atPath: to.path), diff = abs(size(to) - size(from))
            if da, raw || diff <= (t == nil ? 0 : 200_000) { n += 1; progress(i + 1, items.count); continue }
            while fm.fileExists(atPath: to.path) { to = dir.appendingPathComponent("\(name) \(k).\(ext)"); k += 1 }
            let part = dir.appendingPathComponent(".\(UUID().uuidString).\(ext)"); defer { try? fm.removeItem(at: part) }
            do {
                if raw { guard tool("/usr/bin/afconvert", ["-f", "flac", "-d", "flac", from.path, part.path]) else { throw Bad("„\(from.lastPathComponent)“ lässt sich nicht umwandeln.") } } else { try copy(from, part) }
                if let t { try await Label.write(part, t) }
                try fm.moveItem(at: part, to: to)
            } catch let b as Bad { throw b } catch { throw Bad("„\(from.lastPathComponent)“ ließ sich nicht ablegen: \(error.localizedDescription)") }
            if !fm.fileExists(atPath: dir.appendingPathComponent("cover.jpg").path), Files.folderPic(to) == nil {
                let c = covers.first { $0["dir"] == folder[0] + "/" + folder[1] }; var d: Data?
                if let s = c?["p"], Files.allowed(URL(fileURLWithPath: s)) { d = await Files.cover(URL(fileURLWithPath: s)) } else if let s = c?["url"], let u = URL(string: s), u.scheme == "https" { d = (try? await URLSession.shared.data(from: u))?.0 }
                if d == nil { d = await Files.artwork(from) }
                if let d, let j = Files.small(d) { try? j.write(to: dir.appendingPathComponent("cover.jpg")) }
            }
            n += 1; progress(i + 1, items.count)
        }
        watch(root); if let t = temp { try? fm.removeItem(at: t); temp = nil }; looked = []
        return n
    }
}

extension Import {
    static func watch(_ root: URL) { if !Files.dirs.contains(where: { root.path == $0 || root.path.hasPrefix($0 + "/") }) { Files.dirs = (Files.dirs + [root.path]).sorted() } }
    /// Auf eine andere Platte nur den Inhalt: Rechte und Zusätze vom Mac haben auf der Synology nichts verloren
    static func copy(_ a: URL, _ b: URL) throws {
        let id = { (u: URL) in (try? u.resourceValues(forKeys: [.volumeIdentifierKey]))?.volumeIdentifier as? NSObject }
        if let x = id(a), let y = id(b.deletingLastPathComponent()), x.isEqual(y) { return try FileManager.default.copyItem(at: a, to: b) }
        guard FileManager.default.createFile(atPath: b.path, contents: nil) else { throw Bad("In „\(b.deletingLastPathComponent().lastPathComponent)“ darf ich nicht schreiben.") }
        let r = try FileHandle(forReadingFrom: a), w = try FileHandle(forWritingTo: b); defer { try? r.close(); try? w.close() }
        while let d = try r.read(upToCount: 4 << 20), !d.isEmpty { try w.write(contentsOf: d) }
        try w.synchronize()
    }
    /// part an die Stelle von u. Manche Netzlaufwerke überschreiben beim Umbenennen nicht, dann erst beiseite legen
    static func swapIn(_ part: URL, _ u: URL) -> Bool {
        if rename(part.path, u.path) == 0 { return true }
        let old = u.deletingLastPathComponent().appendingPathComponent(".\(UUID().uuidString).alt"); guard rename(u.path, old.path) == 0 else { return false }
        if rename(part.path, u.path) == 0 { unlink(old.path); return true }
        _ = rename(old.path, u.path); return false
    }
    static func size(_ u: URL) -> Int { (try? FileManager.default.attributesOfItem(atPath: u.path)[.size] as? Int) ?? -1 }
    /// Angaben eines Albums ändern. items: { p, to: [Künstler, Album (Jahr), 01 Titel], tags }. Erst entstehen alle Dateien neu, dann wird getauscht: geht etwas schief, ist nichts verändert
    static func change(_ items: [[String: Any]], _ cover: [String: String]?, _ progress: @escaping @Sendable (Int, Int) -> Void) async throws {
        let fm = FileManager.default; var jobs: [(from: URL, part: URL, dir: URL, name: String, root: String?)] = [], done = false
        defer { if !done { jobs.forEach { try? fm.removeItem(at: $0.part) } } }
        if items.contains(where: { ($0["p"] as? String).map { !fm.fileExists(atPath: $0) } ?? true }) { await Share.ready(ask: true) }
        let l: [(URL, [String], [String: Any])] = try items.map { x in
            guard let p = x["p"] as? String, let to = x["to"] as? [String], to.count == 3, let t = x["tags"] as? [String: Any] else { throw Bad("Da fehlen Angaben.") }
            let u = URL(fileURLWithPath: Share.now(p)).standardizedFileURL; guard Files.allowed(u), fm.fileExists(atPath: u.path) else { throw Bad("„\(u.lastPathComponent)“ ist gerade nicht erreichbar. Ist die Synology oder die Festplatte an?") }
            let e = u.pathExtension.lowercased(), ok = ["mp3", "flac", "m4a", "alac"].contains(e) || managed(u) != nil && ["wav", "aif", "aiff"].contains(e)
            guard ok else { throw Bad("In \(e.uppercased())-Dateien kann ich keine Angaben schreiben.") }
            return (u, to, t)
        }
        for (i, (from, to, t)) in l.enumerated() {
            let root = managed(from), dir = root.map { URL(fileURLWithPath: $0).appendingPathComponent(clean(to[0])).appendingPathComponent(clean(to[1])) } ?? from.deletingLastPathComponent()
            let raw = ["wav", "aif", "aiff"].contains(from.pathExtension.lowercased()), ext = raw ? "flac" : from.pathExtension.lowercased(), part = from.deletingLastPathComponent().appendingPathComponent(".\(UUID().uuidString).\(ext)")
            jobs.append((from, part, dir, root == nil ? from.lastPathComponent : clean(to[2]) + "." + ext, root))
            do { if raw { guard tool("/usr/bin/afconvert", ["-f", "flac", "-d", "flac", from.path, part.path]) else { throw Bad("„\(from.lastPathComponent)“ lässt sich nicht umwandeln.") } } else { try copy(from, part) }; try await Label.write(part, t) } catch let b as Bad { throw b } catch { throw Bad("„\(from.lastPathComponent)“ ließ sich nicht ändern: \(error.localizedDescription)") }
            let n = await Files.read(part, 0), s = { (k: String) in ((t[k] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
            guard n.al == s("al"), n.b == s("b"), n.a == s("a"), n.t == s("t") else { throw Bad("„\(from.lastPathComponent)“ nimmt die neuen Angaben nicht an. Es ist alles, wie es war.") }
            progress(i + 1, l.count)
        }
        done = true; var old = Set<URL>(), new = Set<URL>(), way: [String: String] = [:]
        defer { jobs.forEach { try? fm.removeItem(at: $0.part) } }
        for j in jobs {
            try fm.createDirectory(at: j.dir, withIntermediateDirectories: true); let ext = (j.name as NSString).pathExtension, name = (j.name as NSString).deletingPathExtension
            var to = j.dir.appendingPathComponent(j.name), k = 2; let id = { (u: URL) in (try? u.resourceValues(forKeys: [.fileResourceIdentifierKey]))?.fileResourceIdentifier as? NSObject }, me = id(j.from)
            while fm.fileExists(atPath: to.path), !(me != nil && id(to)?.isEqual(me) == true) { to = j.dir.appendingPathComponent("\(name) \(k).\(ext)"); k += 1 }
            guard swapIn(j.part, j.from) else { throw Bad("„\(j.from.lastPathComponent)“ lässt sich nicht ersetzen.") }
            if to.path != j.from.path { guard rename(j.from.path, to.path) == 0 else { throw Bad("„\(j.from.lastPathComponent)“ lässt sich nicht verschieben.") }; way[j.from.path] = to.path }
            if j.root != nil { new.insert(j.dir); if j.from.deletingLastPathComponent().path != j.dir.path { old.insert(j.from.deletingLastPathComponent()) } }
        }
        // Cover, Booklet und Texte ziehen mit um, leere Ordner verschwinden
        let junk: (String) -> Bool = { $0.hasPrefix("._") || [".DS_Store", "@eaDir", "Thumbs.db"].contains($0) }
        for o in old where !new.contains(where: { $0.path.lowercased() == o.path.lowercased() }) {
            guard Files.list(o.path).isEmpty, let to = jobs.first(where: { $0.from.deletingLastPathComponent() == o })?.dir else { continue }
            for n in (try? fm.contentsOfDirectory(atPath: o.path)) ?? [] where !junk(n) && !fm.fileExists(atPath: to.appendingPathComponent(n).path) { try? fm.moveItem(at: o.appendingPathComponent(n), to: to.appendingPathComponent(n)) }
            for d in [o, o.deletingLastPathComponent()] where managed(d) != nil { if let r = try? fm.contentsOfDirectory(atPath: d.path), r.allSatisfy(junk) { try? fm.removeItem(at: d) } else { break } }
        }
        // „abba“ → „ABBA“ ist für den Mac derselbe Ordner, der Name soll trotzdem stimmen
        for d in new { for u in [d.deletingLastPathComponent(), d] { let up = u.deletingLastPathComponent(), n = u.lastPathComponent; if let is0 = (try? fm.contentsOfDirectory(atPath: up.path))?.first(where: { $0 != n && $0.lowercased() == n.lowercased() }), (try? fm.contentsOfDirectory(atPath: up.path))?.contains(n) == false { _ = rename(up.appendingPathComponent(is0).path, u.path) } } }
        let w = way; await MainActor.run { for (a, b) in moved { if let c = w[b] { moved[a] = c } }; moved.merge(w) { _, x in x }; w.values.forEach { moved[$0] = nil } }
        if let cover { try await picture(new.map { $0 }, cover) }
    }
    /// Cover in Ordner legen, die der App gehören
    static func picture(_ dirs: [URL], _ c: [String: String]) async throws {
        var d: Data?
        if let s = c["p"], Files.allowed(URL(fileURLWithPath: s)) { d = await Files.cover(URL(fileURLWithPath: s)) } else if let s = c["url"], let u = URL(string: s), u.scheme == "https" { d = (try? await URLSession.shared.data(from: u))?.0 }
        guard let d, let j = Files.small(d) else { throw Bad("Dieses Bild lässt sich nicht laden.") }
        for x in dirs where managed(x.appendingPathComponent("x")) != nil && FileManager.default.fileExists(atPath: x.path) { try j.write(to: x.appendingPathComponent("cover.jpg"), options: .atomic) }
    }
    /// Was bisher nur auf dem Mac liegt
    static func rest() -> [(URL, String)] {
        guard target.path != home else { return [] }
        return Files.list(home, Files.pics).map { ($0, String($0.path.dropFirst(home.count + 1))) }.filter { let to = target.appendingPathComponent($0.1); return !FileManager.default.fileExists(atPath: to.path) }
    }
    /// Alles aus dem Ordner auf dem Mac in den neuen Ablageort kopieren. Die Originale bleiben
    static func carry(_ progress: @escaping @Sendable (Int, Int) -> Void) async throws -> Int {
        await Share.ready(ask: true); let fm = FileManager.default, l = rest(), songs = l.filter { Files.types.contains($0.0.pathExtension.lowercased()) }.count; var n = 0
        for (u, rel) in l {
            let to = target.appendingPathComponent(rel), dir = to.deletingLastPathComponent(), part = dir.appendingPathComponent(".\(UUID().uuidString)"); defer { try? fm.removeItem(at: part) }
            do {
                try fm.createDirectory(at: dir, withIntermediateDirectories: true); if fm.fileExists(atPath: to.path) { continue } // anderer Inhalt unter gleichem Namen bleibt unangetastet
                try copy(u, part); guard size(part) == size(u) else { throw Bad("„\(u.lastPathComponent)“ kam nicht vollständig an.") }; try fm.moveItem(at: part, to: to)
            } catch let b as Bad { throw b } catch { throw Bad("„\(u.lastPathComponent)“ ließ sich nicht kopieren: \(error.localizedDescription)") }
            if Files.types.contains(u.pathExtension.lowercased()) { n += 1; progress(n, songs) }
        }
        watch(target); return n
    }
}

/// Der Musikordner der Synology. Passwort und Auswahl fragt macOS selbst ab, die App sieht davon nichts
enum Share {
    static var url: String? { get { UserDefaults.standard.string(forKey: "musicShare") } set { UserDefaults.standard.set(newValue, forKey: "musicShare") } }
    static var swap: [String: String] = [:] // früherer → jetziger Ort, falls macOS den Ordner anders nennt („music-1“)
    static func now(_ p: String) -> String { for (a, b) in swap where p.hasPrefix(a + "/") { return b + p.dropFirst(a.count) }; return p }
    static func mounts() -> [URL] {
        var b: UnsafeMutablePointer<statfs>?; let n = getmntinfo(&b, MNT_NOWAIT); guard let b, n > 0 else { return [] }
        return (0..<Int(n)).compactMap { i in var f = b[i]
            let t = withUnsafeBytes(of: &f.f_fstypename) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }, p = withUnsafeBytes(of: &f.f_mntonname) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
            return t == "smbfs" ? URL(fileURLWithPath: p) : nil }
    }
    static func remote(_ u: URL) -> URL? { NetFSCopyURLForRemountingVolume(u as CFURL)?.takeRetainedValue() as URL? }
    static func backup(_ u: URL) -> Bool { u.path.contains("timemachine") || u.lastPathComponent.range(of: "time ?machine", options: [.regularExpression, .caseInsensitive]) != nil || ((try? FileManager.default.contentsOfDirectory(atPath: u.path)) ?? []).contains { $0.hasSuffix(".sparsebundle") || $0.hasSuffix(".backupbundle") || $0.hasPrefix(".com.apple.timemachine") } }
    static func mount(_ s: String, ask: Bool) async -> (Int32, [URL]) {
        guard let u = URL(string: s) else { return (22, []) }
        return await withCheckedContinuation { c in DispatchQueue.global().async {
            let o = NSMutableDictionary(dictionary: ["UIOption": ask ? "AllowUI" : "NoUI"]); var l: Unmanaged<CFArray>?
            let r = NetFSMountURLSync(u as CFURL, nil, nil, nil, o as CFMutableDictionary, nil, &l); c.resume(returning: (r, ((l?.takeRetainedValue() as? [String]) ?? []).map { URL(fileURLWithPath: $0) }))
        } }
    }
    /// Verbinden und als Ablageort nehmen. nil: abgebrochen
    static func connect(_ host: String) async throws -> URL? {
        let same = { (u: URL) in guard let h = remote(u)?.host else { return false }; return h.lowercased() == host.lowercased() }
        let mus = { (u: URL) in u.lastPathComponent.range(of: "^mus", options: [.regularExpression, .caseInsensitive]) != nil }
        var l = mounts().filter { (same($0) || mus($0)) && !backup($0) } // im Finder schon geöffnet, dort heißt der Rechner oft anders als seine Nummer
        if l.isEmpty {
            guard let h = host.addingPercentEncoding(withAllowedCharacters: .urlHostAllowed) else { throw Import.Bad("Die Adresse verstehe ich nicht.") }
            let (r, got) = await mount("smb://" + h, ask: true); if r == -128 { return nil }
            l = (got.isEmpty ? mounts() : got).filter { !backup($0) }
            if l.isEmpty { throw Import.Bad(got.isEmpty ? (r == -5998 || r == -6003 ? "Dein Benutzer darf auf der Synology keinen Ordner öffnen." : "Die Synology lässt sich nicht als Ordner öffnen. Ist dort unter Systemsteuerung, Dateidienste, SMB eingeschaltet?") : "Das ist der Ordner für Time Machine. Wähle bitte den Musikordner.") }
        }
        let u = l.first(where: mus) ?? l[0]
        try writable(u); url = remote(u)?.absoluteString; if !Import.target.path.hasPrefix(u.path + "/") { Import.target = u }; Import.watch(Import.target); return Import.target
    }
    /// Von Hand gewählter Ordner auf der Synology: Adresse merken, damit er nach einem Neustart wiederkommt
    static func note() { let t = Import.target; if let m = mounts().first(where: { t.path == $0.path || t.path.hasPrefix($0.path + "/") }), let r = remote(m)?.absoluteString { url = r } }
    static func writable(_ u: URL) throws {
        let t = u.appendingPathComponent(".plattenkiste-\(UUID().uuidString)"); guard FileManager.default.createFile(atPath: t.path, contents: Data([1])) else { throw Import.Bad("In „\(u.lastPathComponent)“ darfst du nicht schreiben. Auf der Synology lässt sich das unter Systemsteuerung, Freigegebener Ordner, Bearbeiten, Berechtigungen ändern.") }
        try? FileManager.default.removeItem(at: t)
    }
    /// Nach einem Neustart ist der Ordner nicht mehr verbunden. Mit dem Passwort aus dem Schlüsselbund geht das ohne Nachfrage
    @discardableResult static func ready(ask: Bool) async -> Bool {
        let t = Import.target.path; guard let s = url, t.hasPrefix("/Volumes/"), !FileManager.default.fileExists(atPath: t) else { return false }
        let (_, l) = await mount(s, ask: ask); let root = "/" + t.split(separator: "/").prefix(2).joined(separator: "/"); guard let n = l.first?.path ?? (FileManager.default.fileExists(atPath: t) ? root : nil) else { return false }
        if n != root { swap[root] = n; let f = { (p: String) in p == root || p.hasPrefix(root + "/") ? n + p.dropFirst(root.count) : p }; Import.target = URL(fileURLWithPath: f(t)); Files.dirs = Array(Set(Files.dirs.map(f))).sorted() }
        return true
    }
}

/// Schreibt Etiketten in die KOPIE einer Datei, damit auch die Synology sie richtig einsortiert. t: a, b, al, t, n, d, y, g
enum Label {
    static func write(_ u: URL, _ t: [String: Any]) async throws {
        switch u.pathExtension.lowercased() {
        case "mp3": if let d = try? Data(contentsOf: u), let o = mp3(d, t) { try o.write(to: u) }
        case "flac": if let d = try? Data(contentsOf: u), let o = flac(d, t) { try o.write(to: u) }
        case "m4a", "alac": await m4a(u, t)
        default: break
        }
    }
    static func s(_ t: [String: Any], _ k: String) -> String { (t[k] as? String) ?? (t[k] as? Int).map { $0 > 0 ? String($0) : "" } ?? "" }
    static func be(_ n: Int) -> [UInt8] { [24, 16, 8, 0].map { UInt8((n >> $0) & 255) } }
    static func le(_ n: Int) -> [UInt8] { be(n).reversed() }
    static func safe(_ n: Int) -> [UInt8] { [21, 14, 7, 0].map { UInt8((n >> $0) & 127) } }
    static func mp3(_ d0: Data, _ t: [String: Any]) -> Data? {
        let d = [UInt8](d0); var v: UInt8 = 3, at = 0, keep: [UInt8] = []; let mine = Set(["TIT2", "TPE1", "TPE2", "TALB", "TRCK", "TPOS"] + (t["y"] == nil ? [] : ["TDRC", "TYER"]) + (t["g"] == nil ? [] : ["TCON"])) // was nicht mitkommt, bleibt stehen
        if d.count > 10, d[0] == 0x49, d[1] == 0x44, d[2] == 0x33 {
            let size = d[6...9].reduce(0) { $0 << 7 + Int($1 & 127) }, end = min(d.count, 10 + size); at = min(d.count, end + (d[5] & 0x10 != 0 ? 10 : 0))
            if d[3] == 3 || d[3] == 4, d[5] & 0xC0 == 0 {
                v = d[3]; var i = 10
                while i + 10 <= end, d[i] != 0 {
                    let id = String(decoding: d[i..<i + 4], as: UTF8.self), len = d[i + 4..<i + 8].reduce(0) { v == 4 ? $0 << 7 + Int($1 & 127) : $0 << 8 + Int($1) }
                    guard len >= 0, i + 10 + len <= end else { break }
                    if !mine.contains(id), !(t["wer"] as? Bool == true && (["TSOP", "TSO2"].contains(id) || id == "TXXX" && String(decoding: d[i + 10..<min(i + 90, i + 10 + len)].filter { $0 > 31 }, as: UTF8.self).lowercased().contains("artist"))) { keep += d[i..<i + 10 + len] }; i += 10 + len
                }
            }
        }
        var f: [UInt8] = []
        for (id, x) in [("TIT2", s(t, "t")), ("TPE1", s(t, "a")), ("TPE2", s(t, "b")), ("TALB", s(t, "al")), ("TRCK", s(t, "n")), ("TPOS", s(t, "d")), (v == 4 ? "TDRC" : "TYER", s(t, "y")), ("TCON", s(t, "g"))] where !x.isEmpty {
            var b: [UInt8] = [1, 0xFF, 0xFE]; for w in x.utf16 { b.append(UInt8(w & 255)); b.append(UInt8(w >> 8)) }
            f += Array(id.utf8); f += v == 4 ? safe(b.count) : be(b.count); f += [0, 0]; f += b
        }
        let all = f + keep; guard all.count < 1 << 28 else { return nil }
        return Data([0x49, 0x44, 0x33, v, 0, 0] + safe(all.count) + all) + d0.dropFirst(at)
    }
    static func flac(_ d0: Data, _ t: [String: Any]) -> Data? {
        let d = [UInt8](d0); guard d.count > 42, Array(d[0..<4]) == Array("fLaC".utf8) else { return nil }
        var i = 4, blocks: [(UInt8, [UInt8])] = [], vendor: [UInt8] = Array("Plattenkiste".utf8), notes: [[UInt8]] = [], last = false
        while !last, i + 4 <= d.count { last = d[i] & 128 != 0; let k = d[i] & 127; var len = 0; for q in 1...3 { len = len << 8 | Int(d[i + q]) }; guard i + 4 + len <= d.count else { return nil }; blocks.append((k, Array(d[i + 4..<i + 4 + len]))); i += 4 + len }
        let mine = Set(["TITLE", "ARTIST", "ALBUM", "ALBUMARTIST", "ALBUM ARTIST", "TRACKNUMBER", "DISCNUMBER"] + (t["y"] == nil ? [] : ["DATE", "YEAR"]) + (t["g"] == nil ? [] : ["GENRE"]))
        if let c = blocks.first(where: { $0.0 == 4 })?.1 {
            var p = 0; func num() -> Int? { guard p + 4 <= c.count else { return nil }; var n = 0; for k in 0..<4 { n |= Int(c[p + k]) << (8 * k) }; p += 4; return n }
            func part() -> [UInt8]? { guard let n = num(), p + n <= c.count else { return nil }; defer { p += n }; return Array(c[p..<p + n]) }
            if let x = part() { vendor = x }
            for _ in 0..<(num() ?? 0) { guard let x = part() else { break }; let k = String(decoding: x.prefix { $0 != 61 }, as: UTF8.self).uppercased(); if !mine.contains(k), !(t["wer"] as? Bool == true && k.contains("ARTIST")) { notes.append(x) } } // andere Leute: auch Sortiernamen und Künstlernummern gelten nicht mehr
        }
        for (k, f) in [("TITLE", "t"), ("ARTIST", "a"), ("ALBUMARTIST", "b"), ("ALBUM", "al"), ("TRACKNUMBER", "n"), ("DISCNUMBER", "d"), ("DATE", "y"), ("GENRE", "g")] where !s(t, f).isEmpty { notes.append(Array("\(k)=\(s(t, f))".utf8)) }
        var c: [UInt8] = le(vendor.count); c += vendor; c += le(notes.count); for x in notes { c += le(x.count); c += x }; let rest = blocks.filter { $0.0 != 4 && $0.0 != 1 }; guard let head = rest.first(where: { $0.0 == 0 }) else { return nil }
        let l: [(UInt8, [UInt8])] = [head, (UInt8(4), c)] + rest.filter { $0.0 != 0 }; var out: [UInt8] = Array("fLaC".utf8)
        for (n, (k, b)) in l.enumerated() { guard b.count < 1 << 24 else { return nil }; out.append(k | (n == l.count - 1 ? 128 : 0)); out += be(b.count).dropFirst(); out += b }
        return Data(out) + d0.dropFirst(i)
    }
    static func m4a(_ u: URL, _ t: [String: Any]) async {
        let a = AVURLAsset(url: u); guard let x = AVAssetExportSession(asset: a, presetName: AVAssetExportPresetPassthrough) else { return }
        var l = (try? await a.load(.metadata)) ?? []
        func pair(_ n: Int) -> NSData { Data([0, 0, UInt8(n >> 8 & 255), UInt8(n & 255), 0, 0, 0, 0]) as NSData }
        for (id, v) in [(AVMetadataIdentifier.iTunesMetadataSongName, s(t, "t") as NSString), (.iTunesMetadataArtist, s(t, "a") as NSString), (.iTunesMetadataAlbumArtist, s(t, "b") as NSString), (.iTunesMetadataAlbum, s(t, "al") as NSString), (.iTunesMetadataReleaseDate, s(t, "y") as NSString), (.iTunesMetadataUserGenre, s(t, "g") as NSString)] as [(AVMetadataIdentifier, NSString)] where v.length > 0 {
            l.removeAll { $0.identifier == id }; let m = AVMutableMetadataItem(); m.identifier = id; m.value = v; m.extendedLanguageTag = "und"; l.append(m)
        }
        for (id, n) in [(AVMetadataIdentifier.iTunesMetadataTrackNumber, t["n"] as? Int ?? 0), (.iTunesMetadataDiscNumber, t["d"] as? Int ?? 0)] where n > 0 { l.removeAll { $0.identifier == id }; let m = AVMutableMetadataItem(); m.identifier = id; m.value = pair(n); m.dataType = kCMMetadataBaseDataType_RawData as String; l.append(m) }
        let out = u.deletingLastPathComponent().appendingPathComponent(".\(UUID().uuidString).m4a"); x.outputURL = out; x.outputFileType = .m4a; x.metadata = l
        await x.export(); if x.status == .completed { _ = try? FileManager.default.replaceItemAt(u, withItemAt: out) } else { try? FileManager.default.removeItem(at: out) }
    }
}

/// Fenster, das Dateien aus dem Finder annimmt. Alles andere (Cover auf eine Crate ziehen) macht weiter die Oberfläche
final class Web: WKWebView {
    var onDrop: (([URL]) -> Void)?, onHover: ((Bool) -> Void)?
    private func urls(_ s: NSDraggingInfo) -> [URL] {
        let l = s.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
        return l.contains { $0.hasDirectoryPath || Files.types.contains($0.pathExtension.lowercased()) || $0.pathExtension.lowercased() == "zip" } ? l : []
    }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { if urls(s).isEmpty { return super.draggingEntered(s) }; onHover?(true); return .copy }
    override func draggingUpdated(_ s: NSDraggingInfo) -> NSDragOperation { urls(s).isEmpty ? super.draggingUpdated(s) : .copy }
    override func draggingExited(_ s: NSDraggingInfo?) { onHover?(false); super.draggingExited(s) }
    override func prepareForDragOperation(_ s: NSDraggingInfo) -> Bool { urls(s).isEmpty ? super.prepareForDragOperation(s) : true }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool { let l = urls(s); if l.isEmpty { return super.performDragOperation(s) }; onHover?(false); onDrop?(l); return true }
    override func concludeDragOperation(_ s: NSDraggingInfo?) { if let s, !urls(s).isEmpty { return }; super.concludeDragOperation(s) }
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandlerWithReply {
    var win: NSWindow!, web: Web!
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
        web = Web(frame: .zero, configuration: cfg)
        web.onHover = { on in self.js("document.body.classList.toggle('hierher', \(on))") }
        web.onDrop = { self.dropped($0) }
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
    func applicationDidBecomeActive(_ n: Notification) {
        if web != nil { js("dispatchEvent(new Event('pk:active'))") }
        guard Date().timeIntervalSince(tried) > 600 else { return }; tried = Date()
        Task.detached { Share.note(); if await Share.ready(ask: false) { await MainActor.run { self.js("window.pkOrdner?.()") } } }
    }
    var tried = Date.distantPast
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows v: Bool) -> Bool { show(); return true }

    /// Hereingezogenes lesen und der Oberfläche zeigen. Kopiert wird erst, wenn dort jemand zustimmt
    func dropped(_ l: [URL]) {
        js("window.pkDrop?.(null)")
        Task.detached {
            let r = await Import.look(l); let d = (try? JSONSerialization.data(withJSONObject: r)) ?? Data("{}".utf8)
            await MainActor.run { self.web.callAsyncJavaScript("window.pkDrop?.(JSON.parse(d))", arguments: ["d": String(decoding: d, as: UTF8.self)], in: nil, in: .page) { _ in } }
        }
    }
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
            if !gone.isEmpty, b["still"] as? Bool != true, gone.count == Files.dirs.count || b["pick"] as? Bool != true { return reply(nil, "Nicht erreichbar: \(gone.joined(separator: ", ")). Ist die Festplatte angeschlossen?") }
            let still = b["still"] as? Bool == true
            Task.detached {
                let r = await Files.scan(fresh: still ? [] : nil) { n, t in DispatchQueue.main.async { self.js("window.pkScan?.(\(n),\(t))") } }
                await MainActor.run { reply(["rows": r, "dirs": Files.dirs], nil) }
            }
        case "eigen": reply(["basis": base + "e/\(Server.key)/", "ziel": Import.target.path, "haus": Array(Set([Import.home, Import.target.path] + Import.own)), "kann": 2], nil)
        case "ordner": // Musikordner der Synology als Ablageort
            guard let h = b["host"] as? String, !h.isEmpty else { return reply(nil, "Keine Adresse") }
            Task.detached {
                do {
                    guard let u = try await Share.connect(h) else { return await MainActor.run { reply(false, nil) } }
                    let r = Import.rest(), s = r.filter { Files.types.contains($0.0.pathExtension.lowercased()) }, a = Set(s.map { ($0.1 as NSString).deletingLastPathComponent }).count, mb = r.reduce(0) { $0 + max(0, Import.size($1.0)) } / 1_000_000
                    await MainActor.run { reply(["p": u.path, "n": s.count, "alben": a, "mb": mb], nil) }
                } catch { let m = error.localizedDescription; await MainActor.run { reply(nil, m) } }
            }
        case "mitnehmen", "aendern", "cover":
            let what = b["cmd"] as? String, l = b["items"] as? [[String: Any]] ?? [], c = b["cover"] as? [String: String], ps = b["ps"] as? [String] ?? []
            Task.detached {
                do {
                    let tell: @Sendable (Int, Int) -> Void = { n, t in DispatchQueue.main.async { self.js("window.pkImport?.(\(n),\(t))") } }; var n = l.count
                    if what == "mitnehmen" { n = try await Import.carry(tell) } else if what == "aendern" { try await Import.change(l, c, tell) }
                    else if let c { let d = Set(ps.map { URL(fileURLWithPath: Share.now($0)).deletingLastPathComponent() }.filter { Files.allowed($0) }); n = d.count; try await Import.picture(Array(d), c) }
                    let r = await Files.scan(fresh: Array(Set([Import.target.path] + (l.compactMap { $0["p"] as? String } + ps).compactMap { Import.managed(URL(fileURLWithPath: Share.now($0))) })), touched: Set(l.compactMap { ($0["p"] as? String).map(Share.now) })) { _, _ in }, k = n; await MainActor.run { reply(["n": k, "rows": r, "dirs": Files.dirs], nil) }
                } catch { let m = error.localizedDescription; await MainActor.run { reply(nil, m) } }
            }
        case "bildwahl":
            let p = NSOpenPanel(); p.allowedContentTypes = [.jpeg, .png]; p.prompt = "Nehmen"; p.message = "Bild für das Cover wählen"
            guard p.runModal() == .OK, let u = p.url else { return reply(false, nil) }
            Import.looked.append(u.path); reply(u.path, nil)
        case "waehlen":
            let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = true; p.allowsMultipleSelection = true; p.prompt = "Hinzufügen"; p.message = "Musikdateien, Ordner oder ZIP wählen"
            guard p.runModal() == .OK else { return reply(false, nil) }
            dropped(p.urls); reply(true, nil)
        case "ziel":
            let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true; p.prompt = "Hier ablegen"; p.message = "In welchen Ordner sollen neue Dateien? Zum Beispiel der Musikordner deiner Synology."; p.directoryURL = Import.target
            guard p.runModal() == .OK, let u = p.url else { return reply(false, nil) }
            Import.target = u; Share.note(); reply(u.path, nil)
        case "import":
            guard let l = b["items"] as? [[String: Any]], !l.isEmpty else { return reply(nil, "Nichts ausgewählt") }
            let link = b["link"] as? Bool ?? false, covers = b["covers"] as? [[String: String]] ?? []
            Task.detached {
                do {
                    let n = try await Import.run(l, covers, link) { n, t in DispatchQueue.main.async { self.js("window.pkImport?.(\(n),\(t))") } }
                    let r = await Files.scan(fresh: [Import.target.path]) { _, _ in }
                    await MainActor.run { reply(["n": n, "rows": r, "dirs": Files.dirs], nil) }
                } catch { let m = error.localizedDescription; await MainActor.run { reply(nil, m) } }
            }
        case "unscan": Files.dirs = []; reply(true, nil)
        case "reveal":
            guard let s = b["path"] as? String else { return reply(nil, "Kein Ordner") }
            let u = URL(fileURLWithPath: s).standardizedFileURL
            guard Files.allowed(u), FileManager.default.fileExists(atPath: u.path) else { return reply(nil, "Der Ordner ist gerade nicht erreichbar.") }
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
            guard let s = b["url"] as? String, (s.hasPrefix("https://accounts.spotify.com/") || s.hasPrefix("https://www.dropbox.com/oauth2/authorize?")), let u = URL(string: s) else { return reply(nil, "Nicht erlaubt") }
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
        case "sicher": // Sicherungen der Sammlung (js/sicherung.js): eine lesbare Datei je Tag, außerhalb des Browserspeichers
            let dir = Update.store.appendingPathComponent("Sicherungen"), fm = FileManager.default, ok = { (s: String?) -> URL? in s?.range(of: #"^plattenkiste-\d{4}-\d\d-\d\d\.json$"#, options: .regularExpression) == nil ? nil : dir.appendingPathComponent(s!) }
            do {
                switch b["was"] as? String {
                case "liste": reply(((try? fm.contentsOfDirectory(atPath: dir.path)) ?? []).filter { ok($0) != nil }.sorted(), nil)
                case "lies": guard let u = ok(b["name"] as? String) else { return reply(nil, "Unbekannt") }; reply(try String(contentsOf: u, encoding: .utf8), nil)
                case "schreib":
                    guard let u = ok(b["name"] as? String), let t = b["text"] as? String, t.hasPrefix("{"), t.utf8.count < 80_000_000 else { return reply(nil, "Unbekannt") }
                    try fm.createDirectory(at: dir, withIntermediateDirectories: true); try t.write(to: u, atomically: true, encoding: .utf8)
                    for x in b["weg"] as? [String] ?? [] { if let w = ok(x), w != u { try? fm.removeItem(at: w) } }
                    reply(true, nil)
                case "zeig": try fm.createDirectory(at: dir, withIntermediateDirectories: true); reply(NSWorkspace.shared.open(dir), nil)
                default: reply(nil, "Unbekannt")
                }
            } catch { reply(nil, error.localizedDescription) }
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
        guard let u = URL(string: img), u.scheme == "https" || u.host == "127.0.0.1" || img.contains("/rest/getCoverArt") else { return }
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
