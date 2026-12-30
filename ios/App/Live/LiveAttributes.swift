import ActivityKit
import Foundation

/// Gehört zur App und zur Erweiterung. Die App füllt die Werte, die Erweiterung zeichnet sie.
@available(iOS 16.1, *)
struct LiveAttributes: ActivityAttributes {
    struct Fact: Codable, Hashable {
        var label: String
        var value: String
        var unit: String
    }

    struct ContentState: Codable, Hashable {
        /// Beginn ohne die Pausen, damit die Uhr von selbst richtig weiterläuft.
        var start: Date
        /// Gelaufene Sekunden, nur in einer Pause.
        var paused: Double?
        var bpm: Int?
        var zone: Int
        var facts: [Fact]
    }

    var id: String
    var name: String
    var symbol: String
}
