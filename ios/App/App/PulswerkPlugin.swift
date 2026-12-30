import ActivityKit
import BackgroundTasks
import Capacitor
import CoreLocation
import HealthKit
import UIKit
import WebKit

/// Was die Website nicht kann: Live-Aktivität, GPS bei gesperrtem iPhone, Abruf im Hintergrund, Ablaufdatum der Installation.
@objc(PulswerkPlugin)
public class PulswerkPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate, UITabBarDelegate {
    public let identifier = "PulswerkPlugin"
    public let jsName = "Pulswerk"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "gpsStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gpsStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gpsPoints", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setRefresh", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refreshDone", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "bar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "live", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liveEnd", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "awake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pasteFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthOpen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthWrite", returnType: CAPPluginReturnPromise)
    ]

    static let taskId = "de.pulswerk.abruf"
    private static let refreshKey = "pulswerk.abruf"
    private static weak var current: PulswerkPlugin?
    /// Eine geteilte Datei, bis die Oberfläche sie abholt.
    private static var file: Data?

    // Alles Folgende nur auf dem Hauptthread.
    private var manager: CLLocationManager?
    private var points: [CLLocation] = []
    private var startedAt = Date.distantPast
    private var task: BGTask?
    private var tabBar: UITabBar?
    private var round: UIButton?
    private var liveId: String?
    private lazy var health = HKHealthStore()
    private var grace: UIBackgroundTaskIdentifier = .invalid

    override public func load() {
        PulswerkPlugin.current = self
        // Was ein früherer Lauf der App hinterlassen hat, gehört zu keiner laufenden Aufnahme mehr.
        endLive()
        DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = false }
        NotificationCenter.default.addObserver(self, selector: #selector(hidden), name: UIApplication.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(shown), name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    // MARK: GPS

    @objc func gpsStart(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            // Nach einem Neuladen der Oberfläche läuft die Messung einfach weiter.
            if self.manager == nil {
                let m = CLLocationManager()
                m.delegate = self
                m.desiredAccuracy = kCLLocationAccuracyBest
                m.distanceFilter = kCLDistanceFilterNone
                m.activityType = .fitness
                m.pausesLocationUpdatesAutomatically = false
                m.allowsBackgroundLocationUpdates = true
                m.showsBackgroundLocationIndicator = true
                self.points = []
                self.startedAt = Date()
                self.manager = m
                if m.authorizationStatus == .notDetermined { m.requestWhenInUseAuthorization() } else { m.startUpdatingLocation() }
            }
            call.resolve(["state": self.gpsState()])
        }
    }

    @objc func gpsStop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.manager?.stopUpdatingLocation()
            self.manager = nil
            self.points = []
            call.resolve()
        }
    }

    /// Alle Punkte nach `after`, auch die, bei denen die Oberfläche gerade schlief.
    @objc func gpsPoints(_ call: CAPPluginCall) {
        let after = call.getDouble("after") ?? 0
        DispatchQueue.main.async {
            let fresh = self.points.filter { $0.timestamp.timeIntervalSince1970 > after + 0.001 }.map { p -> [String: Any] in
                var out: [String: Any] = ["time": p.timestamp.timeIntervalSince1970, "lat": p.coordinate.latitude, "lon": p.coordinate.longitude, "accuracy": p.horizontalAccuracy]
                if p.verticalAccuracy > 0 { out["alt"] = p.altitude }
                return out
            }
            call.resolve(["running": self.manager != nil, "state": self.gpsState(), "points": fresh])
        }
    }

    private func gpsState() -> String {
        switch manager?.authorizationStatus {
        case .denied, .restricted: return "verboten"
        default: return "sucht"
        }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways { manager.startUpdatingLocation() }
        notifyListeners("gps", data: [:])
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        points += locations.filter { $0.horizontalAccuracy >= 0 && $0.timestamp >= startedAt }
        notifyListeners("gps", data: [:])
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        notifyListeners("gps", data: [:])
    }

    // MARK: Abruf im Hintergrund

    /// Muss vor dem Ende des App-Starts geschehen, sonst lehnt iOS die Aufgabe ab.
    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: taskId, using: .main) { task in
            plan()
            guard let plugin = current else { return task.setTaskCompleted(success: false) }
            plugin.run(task)
        }
    }

    /// iOS entscheidet selbst, wann es so weit ist. Eine Stunde ist der früheste Zeitpunkt.
    private static func plan() {
        guard UserDefaults.standard.object(forKey: refreshKey) as? Bool ?? true else { return }
        let request = BGAppRefreshTaskRequest(identifier: taskId)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 3600)
        try? BGTaskScheduler.shared.submit(request)
    }

    private func run(_ task: BGTask) {
        self.task?.setTaskCompleted(success: false)
        self.task = task
        task.expirationHandler = { [weak self] in
            DispatchQueue.main.async { self?.finish(false) }
        }
        notifyListeners("refresh", data: [:])
    }

    private func finish(_ success: Bool) {
        task?.setTaskCompleted(success: success)
        task = nil
    }

    @objc func setRefresh(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? true
        UserDefaults.standard.set(on, forKey: PulswerkPlugin.refreshKey)
        if !on { BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: PulswerkPlugin.taskId) }
        call.resolve()
    }

    @objc func refreshDone(_ call: CAPPluginCall) {
        let ok = call.getBool("ok") ?? true
        DispatchQueue.main.async {
            self.finish(ok)
            call.resolve()
        }
    }

    @objc private func hidden() {
        PulswerkPlugin.plan()
        // Ein Abruf, der gerade läuft, darf noch fertig werden.
        endGrace()
        grace = UIApplication.shared.beginBackgroundTask { [weak self] in self?.endGrace() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in self?.endGrace() }
    }

    @objc private func shown() { endGrace() }

    private func endGrace() {
        guard grace != .invalid else { return }
        UIApplication.shared.endBackgroundTask(grace)
        grace = .invalid
    }

    // MARK: Leiste unten

    /// Ab iOS 26 zeichnet das System Tableiste und Knopf aus Liquid Glass. Darunter bleibt die Leiste der Webseite.
    @objc func bar(_ call: CAPPluginCall) {
        let items = (call.getArray("items") ?? []).compactMap { $0 as? JSObject }, selected = call.getInt("selected") ?? -1
        let hidden = call.getBool("hidden") ?? false, action = call.getObject("action") ?? [:]
        DispatchQueue.main.async {
            guard #available(iOS 26.0, *), let view = self.bridge?.viewController?.view else { return call.resolve(["glass": false]) }
            if self.tabBar == nil { self.addBar(to: view) }
            guard let tabBar = self.tabBar, let round = self.round else { return call.resolve(["glass": false]) }
            if tabBar.items?.count != items.count {
                tabBar.items = items.enumerated().map { index, item in
                    UITabBarItem(title: item["title"] as? String, image: UIImage(systemName: item["symbol"] as? String ?? ""), tag: index)
                }
            }
            tabBar.selectedItem = tabBar.items?.first { $0.tag == selected }
            round.configuration?.image = UIImage(systemName: action["symbol"] as? String ?? "plus")
            round.accessibilityLabel = action["label"] as? String
            for part in [tabBar, round] as [UIView] where part.isHidden != hidden {
                UIView.transition(with: part, duration: 0.2, options: .transitionCrossDissolve) { part.isHidden = hidden }
            }
            call.resolve(["glass": true])
        }
    }

    @available(iOS 26.0, *)
    private func addBar(to view: UIView) {
        let bar = UITabBar(), button = UIButton(type: .system)
        bar.delegate = self
        bar.tintColor = .white
        var look = UIButton.Configuration.glass()
        look.cornerStyle = .capsule
        look.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 20, weight: .semibold)
        look.baseForegroundColor = .white
        button.configuration = look
        button.addAction(UIAction { [weak self] _ in self?.notifyListeners("bar", data: ["index": -1]) }, for: .touchUpInside)
        for part in [bar, button] as [UIView] {
            part.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(part)
        }
        NSLayoutConstraint.activate([
            bar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bar.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            bar.trailingAnchor.constraint(equalTo: button.leadingAnchor, constant: 12),
            button.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -20),
            button.widthAnchor.constraint(equalToConstant: 60),
            button.heightAnchor.constraint(equalToConstant: 60),
            button.topAnchor.constraint(equalTo: bar.topAnchor)
        ])
        tabBar = bar
        round = button
    }

    public func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        notifyListeners("bar", data: ["index": item.tag])
    }

    // MARK: Bildschirm

    /// Hält den Bildschirm an, solange die App offen ist. Sperren mit der Seitentaste geht trotzdem.
    @objc func awake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }

    // MARK: Live-Aktivität

    /// Zeigt oder erneuert die Aufnahme auf dem Sperrbildschirm und in der Dynamic Island.
    @objc func live(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), ActivityAuthorizationInfo().areActivitiesEnabled, let id = call.getString("id"), let start = call.getDouble("start") else { return call.resolve() }
        let facts = (call.getArray("facts") ?? []).compactMap { $0 as? JSObject }.map {
            LiveAttributes.Fact(label: $0["label"] as? String ?? "", value: $0["value"] as? String ?? "", unit: $0["unit"] as? String ?? "")
        }
        let state = LiveAttributes.ContentState(start: Date(timeIntervalSince1970: start), paused: call.getDouble("paused"), bpm: call.getInt("bpm"), zone: call.getInt("zone") ?? 0, facts: facts)
        // Bleiben Messungen aus, blendet die Anzeige den Puls nach einer halben Minute aus.
        let content = ActivityContent(state: state, staleDate: Date(timeIntervalSinceNow: 30))
        let attributes = LiveAttributes(id: id, name: call.getString("name") ?? "Aktivität", symbol: call.getString("symbol") ?? "figure.run")
        DispatchQueue.main.async {
            if self.liveId == id {
                // Weggewischt heißt weg, sie kommt für diese Aufnahme nicht wieder.
                Task {
                    for activity in Activity<LiveAttributes>.activities where activity.attributes.id == id { await activity.update(content) }
                    call.resolve()
                }
                return
            }
            // Starten erlaubt iOS nur bei geöffneter App. Sonst klappt es beim nächsten Wert.
            if (try? Activity.request(attributes: attributes, content: content)) != nil { self.liveId = id }
            call.resolve()
        }
    }

    @objc func liveEnd(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.liveId = nil
            self.endLive { call.resolve() }
        }
    }

    private func endLive(then done: @escaping () -> Void = {}) {
        guard #available(iOS 16.2, *) else { return done() }
        let old = Activity<LiveAttributes>.activities
        Task {
            for activity in old { await activity.end(nil, dismissalPolicy: .immediate) }
            done()
        }
    }

    // MARK: FIT-Dateien

    /// Eine andere App hat eine Datei mit Pulswerk geteilt. Beim Kaltstart ist die Oberfläche noch nicht da und holt sie später.
    static func receive(_ url: URL) {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        // Was keine lesbare Datei ist, meldet die Oberfläche als falsche Datei.
        let data = (try? Data(contentsOf: url)) ?? Data()
        // iOS legt eine eigene Kopie in den Eingang der App, sie wird nicht mehr gebraucht.
        if url.path.contains("/Documents/Inbox/") { try? FileManager.default.removeItem(at: url) }
        DispatchQueue.main.async {
            file = data
            current?.notifyListeners("file", data: [:])
        }
    }

    @objc func takeFile(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let data = PulswerkPlugin.file
            PulswerkPlugin.file = nil
            call.resolve(data.map { ["data": $0.base64EncodedString()] } ?? [:])
        }
    }

    /// Eine kopierte FIT-Datei oder der Base64-Text, den ein Kurzbefehl kopiert hat.
    @objc func pasteFile(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let board = UIPasteboard.general
            let copies = board.itemProviders.flatMap { item in item.registeredTypeIdentifiers.map { (item, $0) } }
            func next(_ i: Int) {
                guard i < copies.count else { return call.resolve(board.string.map { ["data": $0] } ?? [:]) }
                copies[i].0.loadDataRepresentation(forTypeIdentifier: copies[i].1) { data, _ in
                    DispatchQueue.main.async {
                        // Jede FIT-Datei trägt ab dem neunten Byte ihre Kennung.
                        if let data, data.count > 12, data.dropFirst(8).prefix(4) == Data(".FIT".utf8) { return call.resolve(["data": data.base64EncodedString()]) }
                        next(i + 1)
                    }
                }
            }
            next(0)
        }
    }

    // MARK: Apple Health, nur das Gewicht

    /// `fehlt` heißt: Diese Installation hat das Recht nicht, das hängt an der Signatur.
    @objc func healthOpen(_ call: CAPPluginCall) {
        let mass = HKQuantityType(.bodyMass)
        guard HKHealthStore.isHealthDataAvailable() else { return call.resolve(["state": "fehlt"]) }
        health.requestAuthorization(toShare: [mass], read: [mass]) { ok, error in
            if let error { return call.resolve(["state": error.localizedDescription.contains("entitlement") ? "fehlt" : "fehler", "text": error.localizedDescription]) }
            // Ob gelesen werden darf, verrät das iPhone nicht, nur das Schreiben.
            call.resolve(["state": ok && self.health.authorizationStatus(for: mass) == .sharingAuthorized ? "an" : "verboten"])
        }
    }

    @objc func healthRead(_ call: CAPPluginCall) {
        let own = HKSource.default(), unit = HKUnit.gramUnit(with: .kilo)
        let newest = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
        health.execute(HKSampleQuery(sampleType: HKQuantityType(.bodyMass), predicate: nil, limit: 5000, sortDescriptors: [newest]) { _, found, error in
            if let error { return call.reject(error.localizedDescription) }
            call.resolve(["samples": (found as? [HKQuantitySample] ?? []).map { s -> [String: Any] in
                ["time": s.endDate.timeIntervalSince1970, "kg": s.quantity.doubleValue(for: unit), "own": s.sourceRevision.source == own]
            }])
        })
    }

    /// Ersetzt den eigenen Eintrag eines Tages. Ohne `kg` wird er nur gelöscht. Einträge anderer Apps bleiben immer stehen.
    @objc func healthWrite(_ call: CAPPluginCall) {
        guard let from = call.getDouble("from"), let to = call.getDouble("to") else { return call.reject("Tag fehlt") }
        let mass = HKQuantityType(.bodyMass)
        let day = HKQuery.predicateForSamples(withStart: Date(timeIntervalSince1970: from), end: Date(timeIntervalSince1970: to), options: .strictStartDate)
        let mine = NSCompoundPredicate(andPredicateWithSubpredicates: [day, HKQuery.predicateForObjects(from: HKSource.default())])
        // Gab es keinen eigenen Eintrag, ist das kein Fehler.
        health.deleteObjects(of: mass, predicate: mine) { _, _, _ in
            guard let kg = call.getDouble("kg"), let time = call.getDouble("time") else { return call.resolve() }
            let at = Date(timeIntervalSince1970: time)
            self.health.save(HKQuantitySample(type: mass, quantity: HKQuantity(unit: .gramUnit(with: .kilo), doubleValue: kg), start: at, end: at)) { _, error in
                if let error { call.reject(error.localizedDescription) } else { call.resolve() }
            }
        }
    }

    // MARK: Sonstiges

    @objc func info(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var out: [String: Any] = ["refresh": UIApplication.shared.backgroundRefreshStatus == .available]
            if let end = PulswerkPlugin.expires() { out["expires"] = end.timeIntervalSince1970 }
            call.resolve(out)
        }
    }

    /// Steht im Profil, mit dem Sideloadly oder SideStore die App signiert hat.
    private static func expires() -> Date? {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"), let data = try? Data(contentsOf: url),
              let from = data.range(of: Data("<?xml".utf8)), let to = data.range(of: Data("</plist>".utf8), in: from.lowerBound..<data.endIndex),
              let plist = try? PropertyListSerialization.propertyList(from: data.subdata(in: from.lowerBound..<to.upperBound), format: nil) as? [String: Any]
        else { return nil }
        return plist["ExpirationDate"] as? Date
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }
}

class PulswerkViewController: CAPBridgeViewController {
    /// Schaltet in CSS `-apple-visual-effect` frei, das Glasmaterial für Teile der Webseite. Die Einstellung ist nicht öffentlich.
    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        if configuration.preferences.responds(to: NSSelectorFromString("_setUseSystemAppearance:")) {
            configuration.preferences.setValue(true, forKey: "useSystemAppearance")
        }
        return configuration
    }

    override func capacitorDidLoad() { bridge?.registerPluginInstance(PulswerkPlugin()) }
}
