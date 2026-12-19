import SwiftUI

// MARK: The board in the train shed

/// The station's departure board: one line a journey, each letter a flap that turns until it lands.
/// It turns when you walk in and whenever a journey changes.
struct DepartureBoard: View {
    let rows: [Trips.Row]
    /// Small, painted into the room: two lines, no heading.
    var small = false
    /// The width it has; the flaps are sized to fill it.
    let width: CGFloat

    /// Too small for a line a journey (a phone's whole station): only where the next train goes, and when.
    private var tiny: Bool { small && width < 170 }
    private var lines: [Trips.Row] { Array(rows.prefix(tiny ? 1 : small ? 2 : 6)) }
    /// Wide enough for the number and the status on the line itself, as a real board has them.
    private var full: Bool { !small && width >= 760 }
    /// Letters across a line, and how many of them the place gets.
    private var across: Int {
        if full { return 46 }
        if tiny { return 8 }
        return max(20, min(36, Int((width - 24) / (small ? 12 : 16))))
    }
    private var places: Int { full ? 16 : tiny ? 8 : across - 13 }
    private var flap: CGFloat { max(5, min(24, (width - (small ? 12 : 24)) / CGFloat(across) - 2.5)) }

    var body: some View {
        VStack(alignment: .leading, spacing: small ? 4 : 8) {
            if full {
                HStack(spacing: 0) {
                    head("DAY", 6); head("TIME", 5); head("NO.", 4); head("TO", places)
                    Text("STATUS").frame(maxWidth: .infinity, alignment: .leading)
                }
                .font(.system(size: max(8, flap * 0.5), weight: .semibold, design: .monospaced))
                .foregroundStyle(Color.boardText.opacity(0.55))
            }
            if lines.isEmpty {
                FlapLine(text: pad("NO TRAINS BOOKED", across), flap: flap, color: .boardText.opacity(0.7))
            }
            ForEach(Array(lines.enumerated()), id: \.element.id) { i, r in
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: flap * 0.5) {
                        if !tiny {
                            FlapLine(text: pad(r.day, 6), flap: flap, delay: Double(i) * 0.12)
                            FlapLine(text: pad(r.time, 5), flap: flap, delay: Double(i) * 0.12)
                        }
                        if full { FlapLine(text: pad(r.number, 4), flap: flap, delay: Double(i) * 0.12) }
                        FlapLine(text: pad(fit(r.to, places), places), flap: flap, delay: Double(i) * 0.12)
                        if full {
                            FlapLine(text: pad(r.status, 10), flap: flap, color: r.soon ? .boardSoon : .boardText, delay: Double(i) * 0.12)
                        }
                    }
                    if !full && !small {
                        Text([r.number.isEmpty ? nil : "TRAIN \(r.number)", r.status].compactMap { $0 }.joined(separator: "   "))
                            .font(.system(size: max(9, flap * 0.62), weight: .bold, design: .monospaced))
                            .foregroundStyle(r.soon ? Color.boardSoon : Color.boardText.opacity(0.75))
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(spoken(r))
            }
            if small, let next = lines.first {
                Text(next.status).font(.system(size: max(7, flap * 0.75), weight: .bold, design: .monospaced))
                    .foregroundStyle(next.soon ? Color.boardSoon : Color.boardText)
            }
        }
        .padding(small ? 6 : 12)
        .frame(width: width, alignment: .leading)
        .background(Color.boardBack, in: RoundedRectangle(cornerRadius: small ? 4 : 8))
        .overlay(RoundedRectangle(cornerRadius: small ? 4 : 8).stroke(Color.black.opacity(0.5), lineWidth: small ? 1.5 : 3))
        .shadow(color: .black.opacity(0.3), radius: small ? 2 : 6, y: 2)
    }

    private func head(_ s: String, _ n: Int) -> some View {
        Text(s).frame(width: CGFloat(n) * (flap + 2) + flap * 0.5, alignment: .leading)
    }
    private func pad(_ s: String, _ n: Int) -> String {
        let t = String(s.prefix(n)); return t + String(repeating: " ", count: max(0, n - t.count))
    }
    /// "BOSTON SOUTH STATION" in eight letters is "BOSTON": whole words, never half of one.
    private func fit(_ s: String, _ n: Int) -> String {
        guard s.count > n else { return s }
        var out = ""
        for w in s.split(separator: " ") {
            let next = out.isEmpty ? String(w) : out + " " + w
            if next.count > n { break }
            out = next
        }
        return out.isEmpty ? String(s.prefix(n)) : out
    }
    private func spoken(_ r: Trips.Row) -> String {
        [r.day.capitalized, r.time, r.number.isEmpty ? "" : "train \(r.number)", "to \(r.to.capitalized)", r.status.lowercased()]
            .filter { !$0.isEmpty }.joined(separator: ", ")
    }
}

/// A run of flaps.
private struct FlapLine: View {
    let text: String
    let flap: CGFloat
    var color: Color = .boardText
    var delay: Double = 0

    var body: some View {
        HStack(spacing: 2) {
            ForEach(Array(text.enumerated()), id: \.offset) { i, c in
                Flap(target: c, size: flap, color: color, delay: delay + Double(i) * 0.025)
            }
        }
    }
}

/// One flap: it turns through the letters in order until it shows its own, the way a real board does.
private struct Flap: View {
    let target: Character
    let size: CGFloat
    let color: Color
    let delay: Double

    @State private var shown: Character = " "
    @State private var turning: Task<Void, Never>?
    @Environment(\.accessibilityReduceMotion) private var still

    private static let order = Array(" ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:.-'")

    var body: some View {
        Text(String(shown))
            .font(.system(size: size * 0.95, weight: .bold, design: .monospaced))
            .foregroundStyle(color)
            .frame(width: size, height: size * 1.35)
            .background(Color.boardFlap, in: RoundedRectangle(cornerRadius: max(1, size * 0.12)))
            .overlay { Rectangle().fill(Color.black.opacity(0.55)).frame(height: max(0.5, size * 0.05)) }
            .onAppear { turn() }
            .onChange(of: target) { turn() }
            .onDisappear { turning?.cancel() }
    }

    private func turn() {
        turning?.cancel()
        guard !still, target != shown else { shown = target; return }
        let all = Self.order
        let from = all.firstIndex(of: shown) ?? 0, to = all.firstIndex(of: Character(target.uppercased())) ?? 0
        // Never more than about ten turns: past that it jumps nearer first.
        var steps = (to - from + all.count) % all.count
        var at = from
        if steps > 10 { at = (to - 10 + all.count) % all.count; steps = 10 }
        turning = Task { @MainActor in
            try? await Task.sleep(for: .seconds(delay))
            for _ in 0..<steps {
                if Task.isCancelled { return }
                at = (at + 1) % all.count
                shown = all[at]
                try? await Task.sleep(for: .milliseconds(55))
            }
            shown = target
        }
    }
}

// MARK: The screens in the hangar

/// Departures as an airport shows them: white on blue, a line a flight.
struct FlightScreen: View {
    let rows: [Trips.Row]
    var small = false
    let width: CGFloat

    var body: some View {
        let size: CGFloat = small ? max(7, min(11, width / 16)) : 14
        VStack(alignment: .leading, spacing: small ? 3 : 8) {
            HStack {
                Image(systemName: "airplane.departure")
                if width >= 130 { Text("Departures").lineLimit(1) }
            }
            .font(.system(size: size * 1.05, weight: .bold)).foregroundStyle(Color.screenGold)
            if rows.isEmpty {
                Text(width >= 130 ? "No flights booked" : "None booked").lineLimit(1).font(.system(size: size, weight: .medium)).foregroundStyle(.white.opacity(0.75))
            }
            ForEach(rows.prefix(small ? 2 : 6)) { r in
                HStack(spacing: size * 0.8) {
                    Text(r.time.isEmpty ? r.day : "\(r.day) \(r.time)").frame(minWidth: size * 5, alignment: .leading)
                    if !small, !r.number.isEmpty { Text(r.number).frame(minWidth: size * 4, alignment: .leading) }
                    Text(r.to.capitalized).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
                    if !small { Text(r.status.capitalized).foregroundStyle(r.soon ? Color.screenGold : .white.opacity(0.8)) }
                }
                .font(.system(size: size, weight: .medium, design: .rounded)).foregroundStyle(.white).monospacedDigit()
                .padding(.vertical, small ? 1 : 4)
                .overlay(alignment: .bottom) { if !small { Rectangle().fill(.white.opacity(0.12)).frame(height: 1) } }
            }
        }
        .padding(small ? 6 : 14)
        .frame(width: width, alignment: .leading)
        .background(LinearGradient(colors: [Color.screenBlue, Color.screenBlue.opacity(0.85)], startPoint: .top, endPoint: .bottom),
                    in: RoundedRectangle(cornerRadius: small ? 4 : 10))
        .shadow(color: .black.opacity(0.3), radius: small ? 2 : 6, y: 2)
        .accessibilityElement(children: .combine)
    }
}

extension Color {
    static let boardBack = Color(hex: 0x14201F)
    static let boardFlap = Color(hex: 0x22302F)
    static let boardText = Color(hex: 0xF3E6C4)
    static let boardSoon = Color(hex: 0xF5B83D)
    static let screenBlue = Color(hex: 0x123E7A)
    static let screenGold = Color(hex: 0xF7C948)
}

// MARK: A trip, unfolded

/// Everything going away brings with it, part by part: how you get there, where you stay, eat and go,
/// who you see, what has to happen first, what's on at home while you're gone, and what to pack.
struct TripUnfold: View {
    let trip: Trip
    /// Everything open, to find what else falls on the days away.
    let all: [SymphonyTask]
    let writer: TownWriter
    let onOpen: (SymphonyTask) -> Void

    @State private var open: Set<Trips.Part> = []
    @State private var typed: [Trips.Part: String] = [:]
    @State private var moved: Set<UUID> = []
    /// What Symphony found when it looked into this trip, and the talk about it.
    @State private var helper = TripHelper()

    private var away: [SymphonyTask] { Trips.whileAway(trip, among: all).filter { !moved.contains($0.id) } }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { onOpen(trip.task) } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text(trip.task.title).font(.displayMedium).foregroundStyle(Color.textPrimary).multilineTextAlignment(.leading)
                    Text(when).font(.bodyMedium).foregroundStyle(Color.textSecondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(.bottom, 10)
            TripNeedsYou(helper: helper, trip: trip, writer: writer).padding(.bottom, 12)
            // Right under what needs you, so it's there without scrolling past every part.
            TripTalkBar(helper: helper, trip: trip, userId: writer.userId).padding(.bottom, 12).id("helper-talk")
            TownSheet {
                ForEach(Trips.Part.allCases) { part in partRow(part) }
            }
            TripMemory(lines: helper.memory).padding(.top, 12).id("helper-memory")
        }
        .onAppear { if !away.isEmpty { open.insert(.away) } }
        // Keyed on Retry too: a retried look belongs to this view and ends with it.
        .task(id: [trip.id.uuidString, String(helper.attempt)]) {
            #if DEBUG
            if DemoMode.isOn { helper.useFixtures(trip: trip, all: all) }
            #endif
            await helper.start(trip: trip, userId: writer.userId)
            // Open the parts Symphony filled in, where the person has nothing yet.
            for part in [Trips.Part.todo, .packing] where helper.openCount(part) > 0 { open.insert(part) }
        }
    }

    private var when: String {
        let f = trip.first.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day())
        let days = PlanCalendar.calendar.dateComponents([.day], from: PlanCalendar.day(Date()), to: trip.first).day ?? 0
        let span = trip.last > trip.first ? "\(f) to \(trip.last.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day()))" : f
        let left = days > 1 ? "in \(days) days" : days == 1 ? "tomorrow" : days == 0 ? "today" : "away now"
        return "\(span), \(left)"
    }

    @ViewBuilder private func partRow(_ part: Trips.Part) -> some View {
        let steps = Trips.steps(part, trip)
        let state = Trips.state(part, trip, steps: steps, away: away)
        let isOpen = open.contains(part)
        let helped = state == .empty && (helper.openCount(part) > 0 || helper.keptList(part))
        VStack(alignment: .leading, spacing: 0) {
            Button { withAnimation(.easeInOut(duration: 0.2)) { if isOpen { open.remove(part) } else { open.insert(part) } } } label: {
                HStack(spacing: 12) {
                    Image(systemName: part.icon).font(.system(size: 15, weight: .medium))
                        .foregroundStyle(state == .needsYou ? Color.amberStrong : state == .empty && !helped ? Color.textTertiary : Color.townGreen)
                        .frame(width: 24)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(part.title).font(.bodyLargeBold).foregroundStyle(Color.textPrimary)
                        Text(summary(part, steps, state)).font(.bodySmall)
                            .foregroundStyle(state == .needsYou ? Color.amberStrong : Color.textSecondary).lineLimit(2)
                    }
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.down").font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.textTertiary)
                        .rotationEffect(.degrees(isOpen ? 0 : -90))
                }
                .padding(.horizontal, 14).frame(minHeight: 56).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityValue(summary(part, steps, state))
            .accessibilityHint(isOpen ? "Folds it away" : "Opens it")
            if isOpen {
                VStack(alignment: .leading, spacing: 0) {
                    if part == .away { awayRows; TripHelperCards(helper: helper, part: part, trip: trip, writer: writer) } else {
                        if part == .stay, let at = trip.task.location, !at.isEmpty {
                            Label(at, systemImage: "mappin.and.ellipse").font(.bodyMedium).foregroundStyle(Color.textPrimary).padding(.vertical, 8)
                        }
                        ForEach(steps) { s in TownRow(task: s, showsPlace: false, pictured: false, writer: writer, onOpen: onOpen) }
                        TripHelperCards(helper: helper, part: part, trip: trip, writer: writer)
                        addLine(part)
                    }
                }
                .padding(.leading, 36).padding(.trailing, 8).padding(.bottom, 8)
                .transition(.opacity)
            }
        }
        .sheetRow()
    }

    private func summary(_ part: Trips.Part, _ steps: [SymphonyTask], _ state: Trips.State) -> String {
        switch part {
        case .there where !trip.legs.isEmpty:
            return trip.legs.map { leg in
                let n = Trips.number(in: leg.title).map { "\($0) " } ?? ""
                return "\(n)\(leg.scheduledFor!.formatted(.dateTime.weekday(.abbreviated).hour().minute()))"
            }.joined(separator: ", ")
        case .stay:
            if let at = trip.task.location, !at.isEmpty { return at }
            return steps.first?.title ?? "Not yet: where are you staying?"
        case .away:
            if away.isEmpty { return "Nothing else on those days" }
            return away.count == 1 ? "\(away[0].title) is on a day you're away" : "\(away.count) things are on days you're away"
        default:
            let left = steps.filter { !$0.completed }
            if steps.isEmpty {
                // Nothing of theirs here yet: say what Symphony has ready.
                let suggested = helper.shown(in: part).filter { $0.status == "open" }
                if !suggested.isEmpty {
                    return suggested.allSatisfy { $0.kind == "checklist" } ? "A list from Symphony, ready to add" : "\(suggested.count) from Symphony"
                }
                if helper.keptList(part) { return "A list from Symphony, on the trip" }
                return "Nothing yet"
            }
            if left.isEmpty { return steps.count == 1 ? "Done: \(steps[0].title)" : "All \(steps.count) done" }
            return left.prefix(2).map(\.title).joined(separator: ", ") + (left.count > 2 ? ", and \(left.count - 2) more" : "")
        }
    }

    private var awayRows: some View {
        let before = Trips.dayBefore(trip)
        let day = before.formatted(.dateTime.weekday(.abbreviated).day())
        return ForEach(away) { t in
            HStack(spacing: 8) {
                Button { onOpen(t) } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(t.title).font(.bodyLarge).foregroundStyle(Color.textPrimary).multilineTextAlignment(.leading)
                        Text([t.scheduledFor!.formatted(.dateTime.weekday(.wide).month(.abbreviated).day()), TownMap.label(t.place)]
                            .compactMap { $0 }.joined(separator: ", "))
                            .font(.bodySmall).foregroundStyle(Color.textSecondary)
                    }
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                Button("Move to \(day)") {
                    writer.put(t, on: before)
                    withAnimation { _ = moved.insert(t.id) }
                }
                .font(.bodySmallBold).foregroundStyle(.white)
                .padding(.horizontal, 12).frame(minHeight: 34)
                .background(Color.townGreen, in: Capsule())
                .buttonStyle(.plain).frame(minHeight: 44)
            }
        }
    }

    private func addLine(_ part: Trips.Part) -> some View {
        HStack(spacing: 8) {
            Image(systemName: "plus").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.textTertiary)
            TextField(part.prompt, text: Binding(get: { typed[part] ?? "" }, set: { typed[part] = $0 }))
                .font(.bodyMedium).textFieldStyle(.plain)
                .onSubmit { add(part) }
                .submitLabel(.done)
        }
        .frame(minHeight: 44)
    }

    private func add(_ part: Trips.Part) {
        let text = (typed[part] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        typed[part] = ""
        if part == .stay, trip.task.location?.isEmpty ?? true {
            // Where you're staying is the trip's own address.
            trip.task.location = text
            trip.task.updatedAt = Date()
            trip.task.syncStatus = .pending
            writer.context.queueSync(table: "tasks", recordId: trip.task.id, type: "update")
            try? writer.context.save()
            return
        }
        guard let t = writer.add(text, when: .later, place: part.room ?? trip.task.place, sharing: trip.task.context ?? "family") else { return }
        t.parentTaskId = trip.task.id
        try? writer.context.save()
    }
}
