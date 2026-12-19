import SwiftUI
import SwiftData
import Supabase

// The trip helper inside a trip: what Symphony found when it looked (Needs you, dashed ideas in
// each part, full checklists), a bar to correct it in plain words, and what it remembers.
// Dashed = suggested, solid = the person's own. Talk stays on this screen only.

extension Color {
    static let helperInk = Color(hex: 0x1B6A64)
    static let helperFill = Color(hex: 0xEEF6F3)
    static let helperMute = Color(hex: 0x58625F)
    static let helperLine = Color(hex: 0xDDD6CB)
    static let helperCard = Color(hex: 0xFFFDF9)
    static let helperMemory = Color(hex: 0xEEEAE3)
    static let helperOutline = Color(hex: 0x857D72)
    static let helperDone = Color(hex: 0x3B7650)
    static let helperTag = Color(hex: 0xDDECE8)
}

private extension Font {
    static let helper = Font.custom("DMSans-Regular", size: 14)
    static let helperBold = Font.custom("DMSans-SemiBold", size: 14)
    static let helperTiny = Font.custom("DMSans-SemiBold", size: 12)
}

private extension View {
    /// The suggested look: a dashed teal edge on a pale fill. `dashed: false` once it's the person's.
    func suggested(_ radius: CGFloat = 8, fill: Color = .helperFill, dashed: Bool = true) -> some View {
        background(fill, in: RoundedRectangle(cornerRadius: radius))
            .overlay(RoundedRectangle(cornerRadius: radius).strokeBorder(dashed ? Color.helperInk : Color.helperLine,
                                                                       style: StrokeStyle(lineWidth: dashed ? 1.5 : 1, dash: dashed ? [5, 4] : [])))
    }
}


// MARK: Needs you

struct TripNeedsYou: View {
    @Bindable var helper: TripHelper
    let trip: Trip
    let writer: TownWriter
    @State private var hotel = ""

    var body: some View {
        if helper.look != .idle || helper.lookedAt != nil || !helper.all.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                switch helper.look {
                case .looking:
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small).tint(.helperInk)
                        Text("Looking into this trip…").font(.bodyMediumBold).foregroundStyle(Color.helperInk)
                    }
                case .limited(let words): failed("Couldn't look into this yet", words)
                case .failed: failed("Couldn't look into this yet", nil)
                case .stillRunning: failed("Still looking into this trip. Check back in a minute.", nil)
                case .idle:
                    HStack(spacing: 8) {
                        Image(systemName: "sparkles").foregroundStyle(Color.helperInk)
                        Text("Symphony looked into this trip").font(.bodyMediumBold).foregroundStyle(Color.helperInk)
                        Spacer(minLength: 4)
                        if let at = helper.lookedAt { Text(at.formatted(.relative(presentation: .named))).font(.captionText).foregroundStyle(Color.helperMute) }
                    }
                    Text(countLine).font(.helper).foregroundStyle(Color.helperMute)
                    ForEach(helper.needsYou) { s in item(s) }
                }
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .suggested(12, fill: .helperCard)
        }
    }

    private var countLine: String {
        let day = trip.first.formatted(.dateTime.weekday(.wide))
        let n = helper.openNeeds
        return n == 0 ? "Nothing needs you. You're set for \(day)." : "\(n) \(n == 1 ? "thing needs" : "things need") you before \(day)."
    }

    private func failed(_ head: String, _ words: String?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(head).font(.bodyMediumBold).foregroundStyle(Color.textPrimary)
            if let words, words != head { Text(words).font(.helper).foregroundStyle(Color.helperMute) }
            HelperButton(title: "Retry", filled: true, round: true) { helper.retry() }
        }
    }

    @ViewBuilder private func item(_ s: PlanSuggestion) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if let r = helper.receipts[s.id] {
                HStack(spacing: 8) {
                    Image(systemName: "checkmark").font(.system(size: 13, weight: .bold))
                    Text(r.text).font(.helper)
                    Spacer(minLength: 4)
                    if r.undoable { Button("Undo") { Task { await helper.undo(s) } }.font(.helperBold).foregroundStyle(Color.townGreen).buttonStyle(.plain).frame(minHeight: 40) }
                }
                .foregroundStyle(Color.helperDone)
            } else {
                HStack(alignment: .firstTextBaseline) {
                    (Text(s.payload.title).font(.bodyMediumBold) + Text(s.payload.why.map { " \($0)" } ?? "").font(.bodyMedium))
                        .foregroundStyle(Color.textPrimary).fixedSize(horizontal: false, vertical: true)
                    if s.scope == "individual" { Spacer(minLength: 4); JustYouMark() }
                }
                let actions = s.payload.actions ?? []
                if let stay = actions.first(where: { $0.kind == "set_hotel" }) {
                    HStack(spacing: 8) {
                        TextField("Hotel name", text: $hotel).font(.bodyMedium).textFieldStyle(.plain)
                            .padding(.horizontal, 12).frame(minHeight: 40)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 8))
                            .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Color.helperOutline))
                            .onSubmit { Task { await helper.act(stay, on: s, trip: trip, writer: writer, hotel: hotel) } }
                        HelperButton(title: "Add", filled: true, round: true) { Task { await helper.act(stay, on: s, trip: trip, writer: writer, hotel: hotel) } }
                            .disabled(hotel.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || helper.busy.contains(s.id))
                            .opacity(hotel.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0.5 : 1)
                    }
                }
                HStack(spacing: 8) {
                    ForEach(Array(actions.filter { $0.kind != "set_hotel" }.enumerated()), id: \.offset) { i, a in
                        HelperButton(title: a.label, filled: i == 0, round: true) { Task { await helper.act(a, on: s, trip: trip, writer: writer) } }
                    }
                }
                .disabled(helper.busy.contains(s.id))
            }
        }
        .padding(.top, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .top) { Rectangle().fill(Color.helperLine).frame(height: 1) }
    }
}

// MARK: Inside a part

struct TripHelperCards: View {
    @Bindable var helper: TripHelper
    let part: Trips.Part
    let trip: Trip
    let writer: TownWriter

    private static let reasons = ["Too pricey", "Not their thing", "Already have plans", "Not on a travel day"]

    var body: some View {
        let rows = helper.shown(in: part)
        if !rows.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                ForEach(rows) { s in card(s) }
            }
            .padding(.vertical, 8)
        }
    }

    @ViewBuilder private func card(_ s: PlanSuggestion) -> some View {
        if s.status == "dropped", let r = helper.receipts[s.id] {
            HStack(spacing: 10) {
                Text(r.text).font(.bodySmall).foregroundStyle(Color.helperMute)
                Spacer(minLength: 4)
                Button("Undo") { Task { await helper.undo(s) } }.font(.bodySmallBold).foregroundStyle(Color.townGreen).buttonStyle(.plain).frame(minHeight: 36)
            }
        } else if s.kind == "checklist" {
            TripChecklist(helper: helper, s: s, trip: trip, writer: writer)
        } else if helper.asking == s.id {
            VStack(alignment: .leading, spacing: 8) {
                (Text("Why not this one? ").font(.helperBold) + Text("One tap, and I'll keep it in mind for this trip.").font(.helper)).foregroundStyle(Color.textPrimary)
                HelperFlow(spacing: 6) {
                    ForEach(Self.reasons, id: \.self) { r in
                        Button(r) { Task { await helper.drop(s, reason: r) } }
                            .font(.bodySmall).foregroundStyle(Color.textPrimary).buttonStyle(.plain).lineLimit(1)
                            .padding(.horizontal, 12).frame(minHeight: 36)
                            .background(Color.white, in: Capsule()).overlay(Capsule().strokeBorder(Color.helperOutline))
                    }
                }
                Button("Back") { helper.asking = nil }.font(.bodySmallBold).foregroundStyle(Color.townGreen).buttonStyle(.plain).frame(minHeight: 32)
            }
            .padding(12).frame(maxWidth: .infinity, alignment: .leading).suggested()
        } else {
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline) {
                    Text(s.payload.title).font(.bodyMediumBold).foregroundStyle(Color.textPrimary)
                    if s.scope == "individual" { Spacer(minLength: 4); JustYouMark() }
                }
                if let why = s.payload.why {
                    (Text("Why you: ").font(.helperBold).foregroundColor(.helperInk) + Text(why).font(.helper).foregroundColor(.textPrimary))
                }
                if let fit = s.payload.fit { Text(fit).font(.bodySmall).foregroundStyle(Color.helperMute) }
                if let link = s.payload.link, let url = URL(string: link), let host = url.host() {
                    Link(host.replacingOccurrences(of: "www.", with: ""), destination: url).font(.bodySmall).foregroundStyle(Color.townGreen)
                }
                HStack(spacing: 8) {
                    if s.kind == "idea" {
                        HelperButton(title: "Keep", filled: true) { Task { await helper.keep(s, part: part, trip: trip, writer: writer) } }
                        HelperButton(title: "Not this", filled: false) { helper.asking = s.id }
                    } else {
                        HelperButton(title: "Got it", filled: false) { Task { await helper.set(s, "done") } }
                    }
                }
                .padding(.top, 4)
                .disabled(helper.busy.contains(s.id))
            }
            .padding(12).frame(maxWidth: .infinity, alignment: .leading).suggested()
        }
    }
}

struct TripChecklist: View {
    @Bindable var helper: TripHelper
    let s: PlanSuggestion
    let trip: Trip
    let writer: TownWriter
    @State private var showList = false

    var body: some View {
        let kept = s.status == "kept"
        let groups = helper.groups(s)
        let count = groups.reduce(0) { $0 + $1.items.count }
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text(kept ? "\(s.payload.title) – \(trip.task.title)" : (s.payload.why ?? s.payload.title))
                    .font(.bodySmallBold).foregroundStyle(Color.helperInk)
                if s.scope == "individual" { Spacer(minLength: 4); JustYouMark() }
            }
            ForEach(Array(groups.enumerated()), id: \.offset) { _, g in
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(g.name).font(.helperTiny).foregroundStyle(Color.helperMute)
                        if g.isPrivate == true, !g.name.lowercased().contains("just you"), !g.name.lowercased().contains("only you") { JustYouMark() }
                    }
                    ForEach(Array(g.items.enumerated()), id: \.offset) { _, item in row(item, kept: kept) }
                }
            }
            if kept {
                Text("On the trip now. Tick them off in Lists.").font(.bodySmallBold).foregroundStyle(Color.helperDone)
                HelperButton(title: "Open the list", filled: false) { showList = true }
            } else {
                HelperButton(title: count == 1 ? "Add it to the trip" : "Add all \(count) to the trip", filled: true, wide: true) { Task { await helper.keepChecklist(s, trip: trip, writer: writer) } }
                    .disabled(helper.busy.contains(s.id) || count == 0)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .suggested(8, fill: kept ? .helperCard : .helperFill, dashed: !kept)
        .sheet(isPresented: $showList) { TripListSheet(id: s.keptRef) }
    }

    private func row(_ item: PlanSuggestion.Item, kept: Bool) -> some View {
        HStack(spacing: 10) {
            RoundedRectangle(cornerRadius: 4).fill(Color.white)
                .overlay(RoundedRectangle(cornerRadius: 4).strokeBorder(Color.helperOutline, lineWidth: 1.5)).frame(width: 15, height: 15)
            let text = Text(item.text).font(.helper).foregroundStyle(Color.textPrimary)
            if let tag = item.tag, !tag.isEmpty {
                let pill = Text(tag).font(.captionBold).foregroundStyle(Color.helperInk).lineLimit(1)
                    .padding(.horizontal, 8).padding(.vertical, 2).background(Color.helperTag, in: Capsule()).fixedSize()
                // The tag beside the item when both fit on a line, under it on a narrow screen.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 6) { text.lineLimit(1); Spacer(minLength: 0); pill }
                    VStack(alignment: .leading, spacing: 4) { text; pill }.frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                text.frame(maxWidth: .infinity, alignment: .leading)
            }
            if !kept {
                Button { Task { await helper.leaveOff(item.text, from: s, trip: trip) } } label: {
                    Image(systemName: "xmark").font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.textTertiary).frame(width: 36, height: 36).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel("Leave off \(item.text)")
                .disabled(helper.busy.contains(s.id))
            }
        }
        .frame(minHeight: 36)
    }
}

/// The list a kept checklist became, once it has synced down; Lists until then.
struct TripListSheet: View {
    @Query private var lists: [SymphonyList]
    init(id: UUID?) {
        let target = id ?? UUID()
        _lists = Query(filter: #Predicate<SymphonyList> { $0.id == target })
    }
    var body: some View {
        NavigationStack { if let list = lists.first { ListDetailView(list: list) } else { ListsView() } }
        #if os(macOS)
            .frame(minWidth: 420, minHeight: 520)
        #endif
    }
}

/// Chips left to right, onto the next line when the row is full.
struct HelperFlow: Layout {
    var spacing: CGFloat = 6
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(subviews, width: proposal.width ?? .infinity)
        return CGSize(width: rows.map(\.width).max() ?? 0, height: rows.last.map { $0.y + $0.height } ?? 0)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for row in arrange(subviews, width: bounds.width) {
            for (i, x) in zip(row.items, row.xs) { subviews[i].place(at: CGPoint(x: bounds.minX + x, y: bounds.minY + row.y), proposal: .unspecified) }
        }
    }
    private struct Row { var items: [Int] = []; var xs: [CGFloat] = []; var width: CGFloat = 0; var height: CGFloat = 0; var y: CGFloat = 0 }
    private func arrange(_ subviews: Subviews, width: CGFloat) -> [Row] {
        var rows = [Row()]
        for (i, v) in subviews.enumerated() {
            let size = v.sizeThatFits(.unspecified)
            if !rows[rows.count - 1].items.isEmpty, rows[rows.count - 1].width + spacing + size.width > width {
                let last = rows[rows.count - 1]
                rows.append(Row(y: last.y + last.height + spacing))
            }
            var r = rows[rows.count - 1]
            let x = r.items.isEmpty ? 0 : r.width + spacing
            r.items.append(i); r.xs.append(x); r.width = x + size.width; r.height = max(r.height, size.height)
            rows[rows.count - 1] = r
        }
        return rows
    }
}

struct JustYouMark: View {
    var body: some View {
        Label("Just you", systemImage: "lock.fill").font(.captionBold).foregroundStyle(Color.helperMute).labelStyle(.titleAndIcon).fixedSize()
            .accessibilityLabel("Only you see this")
    }
}

struct HelperButton: View {
    let title: String
    var filled: Bool
    var round = false
    var wide = false
    let action: () -> Void
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: round ? 20 : 8)
        Button(action: action) {
            Text(title).font(.helperBold).lineLimit(1)
                .padding(.horizontal, 16).frame(maxWidth: wide ? .infinity : nil, minHeight: wide ? 44 : 40)
                .foregroundStyle(filled ? Color.white : Color.textPrimary)
                .background(filled ? (round ? Color.townGreen : Color.helperInk) : Color.white, in: shape)
                .overlay(shape.strokeBorder(filled ? Color.clear : Color.helperOutline))
                .contentShape(shape)
        }
        .buttonStyle(.plain)
    }
}

// MARK: Memory and talk

struct TripMemory: View {
    let lines: [String]
    var body: some View {
        if !lines.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text("What Symphony remembers").font(.bodyMediumBold).foregroundStyle(Color.textPrimary)
                ForEach(Array(lines.prefix(8).enumerated()), id: \.offset) { _, line in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text("•").foregroundStyle(Color.helperInk).accessibilityHidden(true)
                        Text(line).font(.helper).foregroundStyle(Color.textPrimary)
                    }
                }
                if lines.count > 8 { Text("And \(lines.count - 8) more.").font(.helper).foregroundStyle(Color.helperMute) }
                Text("Change or delete any of these in Notes.").font(.captionText).foregroundStyle(Color.helperMute)
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.helperMemory, in: RoundedRectangle(cornerRadius: 12))
        }
    }
}

struct TripTalkBar: View {
    @Bindable var helper: TripHelper
    let trip: Trip
    let userId: UUID
    @State private var draft = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            let recent = Array(helper.turns.suffix(4))
            if !recent.isEmpty {
                VStack(spacing: 8) {
                    ForEach(recent) { t in
                        let mine = t.role == "user"
                        HStack {
                            if mine { Spacer(minLength: 40) }
                            Text(t.text).font(.helper).foregroundStyle(mine ? Color.white : Color.textPrimary)
                                .padding(.horizontal, 12).padding(.vertical, 8)
                                .background(mine ? Color.helperInk : Color.helperFill, in: RoundedRectangle(cornerRadius: 14))
                            if !mine { Spacer(minLength: 40) }
                        }
                    }
                    if helper.asksScope {
                        HStack(spacing: 8) {
                            HelperButton(title: "Just this trip", filled: false, round: true) { say("Just this trip") }
                            HelperButton(title: "Always", filled: true, round: true) { say("Always") }
                            Spacer(minLength: 0)
                        }
                    }
                }
                .padding(12)
                .background(Color.helperCard, in: RoundedRectangle(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.helperLine))
                .shadow(color: Color.textPrimary.opacity(0.12), radius: 12, y: 6)
            }
            if let note = helper.replyNote {
                Label(note, systemImage: "exclamationmark.circle").font(.bodySmall).foregroundStyle(Color.amberStrong)
            }
            HStack(spacing: 8) {
                TextField("Talk about this trip", text: $draft).font(.bodyMedium).textFieldStyle(.plain)
                    .submitLabel(.send).onSubmit { say(nil) }
                Button { say(nil) } label: {
                    Group {
                        if helper.sending { ProgressView().controlSize(.small).tint(.white) } else { Image(systemName: "arrow.right").font(.system(size: 15, weight: .bold)) }
                    }
                    .foregroundStyle(.white).frame(width: 40, height: 40).background(Color.helperInk, in: Circle())
                }
                .buttonStyle(.plain).accessibilityLabel("Send").disabled(helper.sending)
            }
            .padding(.leading, 16).padding(.trailing, 4).padding(.vertical, 4)
            .background(Color.white, in: Capsule())
            .overlay(Capsule().strokeBorder(Color.helperLine))
            .shadow(color: Color.textPrimary.opacity(0.1), radius: 8, y: 4)
        }
    }

    private func say(_ words: String?) {
        let text = words ?? draft
        guard !text.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        if words == nil { draft = "" }
        Task { if !(await helper.send(text, trip: trip, userId: userId)), words == nil { draft = text } }
    }
}

// MARK: Demo and preview

#if DEBUG
extension TripHelper {
    /// What a look at a family city trip might hold, for the demo (`-SymphonyDemo`) and previews.
    /// `-TripHelperDemo talk` also fills the talk bar with a correction waiting on "Just this trip, or always?".
    func useFixtures(trip: Trip, all tasks: [SymphonyTask]) {
        fixture = true
        lookedAt = Date().addingTimeInterval(-3 * 3600)
        let away = Trips.whileAway(trip, among: tasks).first
        let day = PlanCalendar.ymd(Trips.dayBefore(trip))
        let dayName = Trips.dayBefore(trip).formatted(.dateTime.weekday(.abbreviated).month(.defaultDigits).day())
        func row(_ part: String, _ kind: String, _ key: String, scope: String = "compound", _ payload: String) -> String {
            #"{"id":"\#(UUID())","task_id":"\#(trip.id)","part":"\#(part)","kind":"\#(kind)","key":"\#(key)","scope":"\#(scope)","status":"open","payload":\#(payload)}"#
        }
        let moveTask = away.map { #"{"kind":"move_task","taskId":"\#($0.id)","to":"\#(day)","label":"Move to \#(dayName)"}"# } ?? #"{"kind":"ack","label":"Got it"}"#
        let rows = [
            row("away", "needs_you", "away:clash", #"{"title":"\#(away?.title ?? "Something at home") is on a day you're away.","why":"Nobody's home that day.","actions":[\#(moveTask),{"kind":"ack","label":"Leave it"}]}"#),
            row("stay", "needs_you", "stay:hotel", #"{"title":"No hotel yet.","why":"Tell me where you're staying and I'll route you from the station and check the checkout time.","actions":[{"kind":"set_hotel","label":"Add"}]}"#),
            row("todo", "idea", "todo:skating", #"{"title":"Skating on the Common · Sat 9 AM","why":"It falls between Liam and Mia's skating lessons.","fit":"15 minutes' walk from the hotel. Rentals about $12.","link":"https://www.example.org/skating"}"#),
            row("todo", "idea", "todo:science", #"{"title":"Museum of Science · Sun 10:30","why":"Their volcano project is due after break, and the teacher suggested working on it.","fit":"10-minute cab; out by 12:30 for the train."}"#),
            row("packing", "checklist", "pack", #"{"title":"Packing","why":"From your last trip's list, changed for 4 cold days by train.","groups":[{"name":"Clothes, each of you","items":[{"text":"4 days of underwear and socks"},{"text":"Pajamas"},{"text":"Warm coats, hats and gloves","tag":"new for winter"}]},{"name":"For Liam and Mia","items":[{"text":"Their tablets, chargers and headphones"},{"text":"Books for the train","tag":"added"}]}]}"#),
            // The server gives a checklist's private groups a row of their own, private to the person.
            row("packing", "checklist", "pack:private", scope: "individual", #"{"title":"Packing","why":"From your last trip's list, changed for 4 cold days by train.","groups":[{"name":"Just you","private":true,"items":[{"text":"Your medications"}]}]}"#),
            row("before", "checklist", "leave", scope: "individual", #"{"title":"Before you go","why":"From your leaving-the-house list, changed for a train trip.","groups":[{"name":"The house","items":[{"text":"Water the plants","tag":"as usual"},{"text":"Thermostat to Vacation"},{"text":"Lock the doors and windows"}]}]}"#),
        ]
        all = (try? JSONDecoder().decode([PlanSuggestion].self, from: Data("[\(rows.joined(separator: ","))]".utf8))) ?? []
        memory = ["The neighbours water the plants when you travel.", "Liam and Mia are 8; bedtime is 7:30.", "Not the aquarium: too pricey."]
        if TownPage.argument("-TripHelperDemo")?.hasPrefix("states") == true, all.count == 7 {
            // After a few taps: the clash moved, one idea asking why, one dropped, packing kept.
            all[0].status = "done"; receipts[all[0].id] = Receipt(text: "\(away?.title ?? "It") moved to \(dayName).", undoable: false)
            asking = all[2].id
            all[3].status = "dropped"; receipts[all[3].id] = Receipt(text: "Dropped \(all[3].payload.title): “Too pricey”. I won't suggest it again for this trip.", undoable: true)
            // Kept after the trip has opened its parts, so Packing is open to show it solid.
            Task { try? await Task.sleep(for: .milliseconds(300)); all[4].status = "kept" }
        }
        if TownPage.argument("-TripHelperDemo") == "talk" {
            turns = [Turn(role: "user", text: "We're driving, not the train"),
                     Turn(role: "assistant", text: "Got it, you're driving. I swapped the trains for the car and changed the packing list. Just this trip, or do you usually drive?")]
        }
    }
}

/// `-SymphonyDemo -TripHelperDemo [top|packing|states|memory|talk]`: the first demo trip, unfolded full screen, for screenshots.
struct TripHelperDemo: View {
    let trip: Trip
    let all: [SymphonyTask]
    let writer: TownWriter
    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                TripUnfold(trip: trip, all: all, writer: writer, onOpen: { _ in }).padding(16).padding(.top, 40)
            }
            .background(Color.bgBase.ignoresSafeArea())
            .task {
                try? await Task.sleep(for: .milliseconds(600))
                switch TownPage.argument("-TripHelperDemo") {
                case "packing": proxy.scrollTo("helper-memory", anchor: .bottom)
                case "states": proxy.scrollTo("helper-memory", anchor: .top)
                case "memory": proxy.scrollTo("helper-memory", anchor: .bottom)
                case "talk": proxy.scrollTo("helper-talk", anchor: .center)
                default: break
                }
            }
        }
    }
}
#endif
