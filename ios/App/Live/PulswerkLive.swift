import ActivityKit
import SwiftUI
import WidgetKit

@main
struct PulswerkLive: WidgetBundle {
    var body: some Widget { LiveWidget() }
}

/// Dieselben Farben wie in `src/index.css`.
private extension Color {
    init(hex: UInt32) {
        self.init(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255)
    }
    static let ground = Color(hex: 0x101518)
    static let soft = Color(hex: 0xb5bfc4)
    static let strain = Color(hex: 0x1a9bf0)
    static func zone(_ z: Int) -> Color {
        let all: [UInt32] = [0xb5bfc4, 0xa9c7dc, 0x1a9bf0, 0x1fe08f, 0xffab3d, 0xff4d5e]
        return Color(hex: all[min(max(z, 0), 5)])
    }
}

struct LiveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LiveAttributes.self) { context in
            LockScreen(context: context)
                .activityBackgroundTint(.ground)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Title(context: context).padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Pulse(context: context, size: 28).padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(alignment: .lastTextBaseline) {
                        Clock(state: context.state).font(.system(size: 38, weight: .bold))
                        Spacer(minLength: 12)
                        Facts(facts: context.state.facts)
                    }
                    .padding(.horizontal, 4)
                }
            } compactLeading: {
                if let bpm = context.pulse {
                    HStack(spacing: 3) {
                        Image(systemName: "heart.fill").font(.caption2)
                        Text("\(bpm)").fontWeight(.semibold).monospacedDigit()
                    }
                    .foregroundStyle(Color.zone(context.state.zone))
                    .accessibilityLabel("Puls \(bpm)")
                } else {
                    Image(systemName: context.attributes.symbol).foregroundStyle(Color.strain).accessibilityLabel(context.attributes.name)
                }
            } compactTrailing: {
                Clock(state: context.state)
                    .fontWeight(.semibold)
                    .minimumScaleFactor(0.7)
                    .frame(width: 54)
            } minimal: {
                if let bpm = context.pulse {
                    Text("\(bpm)").font(.caption).fontWeight(.semibold).monospacedDigit().minimumScaleFactor(0.7).foregroundStyle(Color.zone(context.state.zone))
                } else {
                    Image(systemName: context.attributes.symbol).foregroundStyle(Color.strain)
                }
            }
            .keylineTint(.strain)
        }
    }
}

private extension ActivityViewContext where Attributes == LiveAttributes {
    /// Ein alter Puls wäre falsch, die Uhr läuft dagegen auch ohne die App richtig.
    var pulse: Int? { isStale ? nil : state.bpm }
}

private struct LockScreen: View {
    let context: ActivityViewContext<LiveAttributes>

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Title(context: context)
                Spacer()
                Pulse(context: context, size: 28)
            }
            HStack(alignment: .lastTextBaseline) {
                Clock(state: context.state).font(.system(size: 44, weight: .bold))
                Spacer(minLength: 12)
                Facts(facts: context.state.facts)
            }
        }
        .foregroundStyle(.white)
        .padding(16)
    }
}

private struct Title: View {
    let context: ActivityViewContext<LiveAttributes>

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: context.attributes.symbol).foregroundStyle(Color.strain)
            Text(context.state.paused == nil ? context.attributes.name : "Pause").fontWeight(.semibold).lineLimit(1).minimumScaleFactor(0.8)
        }
        .font(.headline)
    }
}

private struct Pulse: View {
    let context: ActivityViewContext<LiveAttributes>
    let size: CGFloat

    var body: some View {
        if let bpm = context.pulse {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Image(systemName: "heart.fill").font(.system(size: size * 0.55)).foregroundStyle(Color.zone(context.state.zone))
                Text("\(bpm)").font(.system(size: size, weight: .bold)).monospacedDigit()
                if context.state.zone > 0 { Text("Zone \(context.state.zone)").font(.subheadline).foregroundStyle(Color.zone(context.state.zone)) }
            }
            .lineLimit(1)
            .fixedSize()
            .accessibilityElement(children: .combine)
        }
    }
}

/// Zählt ohne die App weiter. In einer Pause steht sie still.
private struct Clock: View {
    let state: LiveAttributes.ContentState

    var body: some View {
        Group {
            if let paused = state.paused {
                Text(Self.text(paused)).foregroundStyle(Color.soft)
            } else {
                Text(timerInterval: state.start...state.start.addingTimeInterval(86_400), countsDown: false)
            }
        }
        .monospacedDigit()
        .lineLimit(1)
    }

    static func text(_ seconds: Double) -> String {
        let t = max(0, Int(seconds)), h = t / 3600, m = t / 60 % 60, s = t % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
    }
}

private struct Facts: View {
    let facts: [LiveAttributes.Fact]

    var body: some View {
        HStack(alignment: .lastTextBaseline, spacing: 16) {
            ForEach(facts, id: \.label) { fact in
                VStack(alignment: .trailing, spacing: 1) {
                    Text(fact.label).font(.caption).foregroundStyle(Color.soft)
                    HStack(alignment: .firstTextBaseline, spacing: 2) {
                        Text(fact.value).font(.system(size: 20, weight: .semibold)).monospacedDigit()
                        Text(fact.unit).font(.caption2).foregroundStyle(Color.soft)
                    }
                }
                .accessibilityElement(children: .combine)
            }
        }
        .lineLimit(1)
        .fixedSize()
    }
}
