import SwiftUI
import SwiftData

/// What the new screens share: whose they are, what they can change, and the little "Undo" line.
@MainActor @Observable
final class TownDesk {
    var toast: String?
    private var undo: (() -> Void)?
    private var clock: Task<Void, Never>?

    func say(_ words: String, undo: (() -> Void)? = nil) {
        toast = words
        self.undo = undo
        clock?.cancel()
        clock = Task { [weak self] in
            try? await Task.sleep(for: .seconds(10))
            if !Task.isCancelled { self?.toast = nil }
        }
    }
    var canUndo: Bool { undo != nil }
    func takeBack() { undo?(); undo = nil; toast = nil }
}

struct TownToast: View {
    @Environment(TownDesk.self) private var desk
    var body: some View {
        if let words = desk.toast {
            HStack(spacing: 14) {
                Text(words).font(.bodyMedium).lineLimit(2)
                if desk.canUndo {
                    Button("Undo") { desk.takeBack() }.font(.bodyMediumBold).foregroundStyle(Color.townNote)
                }
            }
            .buttonStyle(.plain)
            .foregroundStyle(.white)
            .padding(.horizontal, 16).padding(.vertical, 11)
            .background(Color.townNight, in: RoundedRectangle(cornerRadius: 12))
            .padding(.horizontal, 16)
            .transition(.move(edge: .bottom).combined(with: .opacity))
            .accessibilityAddTraits(.updatesFrequently)
        }
    }
}

/// One thing to do, the same on every page: tick it, read it, open it; press and hold (or
/// right-click) to put it somewhere else.
struct TownRow: View {
    let task: SymphonyTask
    var showsPlace = true
    /// Its room's picture, which is also the way there.
    var pictured = true
    /// The day is already said by the heading above it.
    var showsDay = true
    let writer: TownWriter
    let onOpen: (SymphonyTask) -> Void

    @Environment(TownDesk.self) private var desk
    @Environment(\.goToRoom) private var go
    @Environment(\.onPark) private var onPark
    @State private var ticked = false

    var body: some View {
        HStack(alignment: .center, spacing: 4) {
            TownTick(on: task.completed || ticked, label: task.title) { tick() }
            Button { onOpen(task) } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text(task.title)
                        .font(onPark ? .parkRow : .bodyLarge)
                        .strikethrough(task.completed || ticked)
                        .foregroundStyle(onPark ? Color.white.opacity(task.completed || ticked ? 0.6 : 1) : task.completed || ticked ? Color.textTertiary : Color.textPrimary)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if !small.isEmpty { Text(small).font(.bodySmall).foregroundStyle(onPark ? (late ? Color.parkGold : .white.opacity(0.8)) : late ? Color.amberStrong : Color.textSecondary) }
                }
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if pictured && showsPlace, let r = TownMap.room(task.place) {
                Button { go?(r.id) } label: { RoomPicture(room: r).opacity(task.completed || ticked ? 0.4 : 1).contentShape(Rectangle()) }
                    .buttonStyle(.plain).padding(.leading, 6).accessibilityLabel("Go to \(r.name)")
            }
            Menu { choices } label: {
                Image(systemName: "ellipsis").font(.system(size: onPark ? 17 : 15)).foregroundStyle(onPark ? .white.opacity(0.85) : Color.textTertiary)
                    .frame(width: onPark ? 44 : 36, height: 44).contentShape(Rectangle())
            }
            .menuStyle(.borderlessButton)
            .menuIndicator(.hidden)
            .fixedSize()
            .frame(width: onPark ? 44 : 36, height: 44)     // the Mac sizes a menu by its icon alone
            .accessibilityLabel("Move \(task.title)")
        }
        .padding(.vertical, 5)
        .overlay(alignment: .top) { Rectangle().fill(onPark ? .white.opacity(0.3) : Color.cardBorder).frame(height: 1).padding(.leading, onPark ? 0 : 48) }
        .contextMenu { choices }
        .draggable(task.id.uuidString)
    }

    private var late: Bool { task.lastDay.map { $0 < PlanCalendar.day(Date()) } ?? false }

    private var small: String {
        var bits: [String] = []
        if let at = task.scheduledFor {
            if late { bits.append("From \(at.formatted(.dateTime.weekday(.wide).month(.abbreviated).day()))") }
            else if let span = task.rangeLabel { bits.append(span) }
            else {
                if showsDay { bits.append(at.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day())) }
                if !task.isAllDay { bits.append(at.formatted(date: .omitted, time: .shortened)) }
            }
        }
        if showsPlace, let p = TownMap.label(task.place) { bits.append(p) }
        if let who = FamilyMember.firstNames(TownNotes.doers(task).filter { $0 != writer.myself }, in: writer.members) { bits.append("For \(who)") }
        if task.isWaiting { bits.append(task.waitingFor.map { "Waiting on \($0)" } ?? "Waiting") }
        return bits.joined(separator: ", ")
    }

    @ViewBuilder private var choices: some View {
        let at = TownWhen.of(task)
        ForEach(TownWhen.allCases) { w in
            Button { move(w) } label: { Label(w.rawValue, systemImage: at == w ? "checkmark" : w.icon) }
        }
        Divider()
        Menu {
            PlaceMenu(current: task.place) { hang($0) }
        } label: { Label(TownMap.room(task.place) == nil ? "Give it a place" : "Change its place", systemImage: "mappin.and.ellipse") }
        if writer.together {
            Menu { DoerMenu(people: writer.people, chosen: TownNotes.doers(task)) { give($0) } } label: { Label("Who does it", systemImage: "person.crop.circle") }
            Menu {
                ForEach(["family", "personal", "work"], id: \.self) { who in
                    Button { writer.share(task, who) } label: {
                        Label(TownSharing.name(who), systemImage: (task.context ?? "personal") == who ? "checkmark" : TownSharing.icon(who))
                    }
                }
            } label: { Label("Who sees it", systemImage: "person.2") }
        }
        Divider()
        Button(role: .destructive) {
            let was = writer.letGo(task)
            desk.say("Let go: \(task.title)") { writer.undo(was) }
        } label: { Label("Let it go", systemImage: "archivebox") }
    }

    private func tick() {
        guard !ticked else { return }
        withAnimation(.spring(response: 0.3, dampingFraction: 0.7)) { ticked = true }
        let task = task, writer = writer, desk = desk
        Task {
            try? await Task.sleep(for: .milliseconds(450))     // the tick is seen before the row goes
            withAnimation(.easeInOut(duration: 0.25)) { writer.tick(task) }
            ticked = false
            if task.completed { desk.say("Done: \(task.title)") { writer.tick(task) } }
        }
    }

    private func move(_ w: TownWhen) {
        guard TownWhen.of(task) != w else { return desk.say(w.already(task.title)) }
        withAnimation(.easeInOut(duration: 0.25)) {
            guard let was = writer.put(task, w) else { return }
            desk.say("\(w.rawValue): \(task.title)") { writer.undo(was) }
        }
    }

    private func give(_ who: FamilyMember?) {
        let was = TownNotes.doers(task), writer = writer, task = task
        withAnimation { writer.give(task, to: who.map { [$0.id] } ?? []) }
        let name = who.flatMap { FamilyMember.firstNames([$0.id], in: writer.members) }
        desk.say(who == nil ? "Nobody in particular: \(task.title)" : who?.id == writer.myself ? "Yours: \(task.title)" : "\(name ?? "They") will do it: \(task.title)") { writer.give(task, to: was) }
    }

    private func hang(_ place: String?) {
        let was = task.place
        withAnimation { writer.hang(task, in: place) }
        desk.say(TownMap.label(place).map { "Now in \($0)" } ?? "Taken off the town") { writer.hang(task, in: was) }
    }
}

struct TownTick: View {
    let on: Bool
    let label: String
    let action: () -> Void
    @Environment(\.onPark) private var onPark
    var body: some View {
        Button(action: action) {
            ZStack {
                Circle().strokeBorder(on ? Color.townGreen : onPark ? .white : Color.textTertiary, lineWidth: onPark ? 2 : 1.7)
                if on { Circle().fill(Color.townGreen); Image(systemName: "checkmark").font(.system(size: 12, weight: .bold)).foregroundStyle(.white) }
            }
            .frame(width: onPark ? 28 : 25, height: onPark ? 28 : 25)
            .frame(width: 44, height: 44)
            .contentShape(Rectangle())
            .padding(.leading, onPark ? -8 : 0)     // the circle lines up with the words above it
        }
        .buttonStyle(.plain)
        .sensoryFeedback(.success, trigger: on) { _, now in now }
        .accessibilityLabel(on ? "Done: \(label)" : "Mark done: \(label)")
    }
}

/// Everyone a thing can be given to.
struct DoerMenu: View {
    let people: [FamilyMember]
    let chosen: [UUID]
    let choose: (FamilyMember?) -> Void
    var body: some View {
        ForEach(people) { p in
            Button { choose(p) } label: { if chosen.contains(p.id) { Label(p.name, systemImage: "checkmark") } else { Text(p.name) } }
        }
        Divider()
        Button { choose(nil) } label: { if chosen.isEmpty { Label("Nobody in particular", systemImage: "checkmark") } else { Text("Nobody in particular") } }
    }
}

/// Every room, building by building.
struct PlaceMenu: View {
    let current: String?
    let choose: (String?) -> Void
    var body: some View {
        ForEach(TownMap.buildings) { b in
            Menu(b.name) {
                ForEach(b.rooms) { r in
                    Button { choose(r.id) } label: {
                        if current == r.id { Label(r.name, systemImage: "checkmark") } else { Text(r.name) }
                    }
                }
            }
        }
        if current != nil { Divider(); Button("No place") { choose(nil) } }
    }
}

extension View {
    /// A row on a `TownSheet`: a hairline parts it from the one above.
    func sheetRow(inset: CGFloat = 48) -> some View {
        overlay(alignment: .top) { Rectangle().fill(Color.cardBorder).frame(height: 1).padding(.leading, inset) }
    }
}

/// Rows that belong together, on one sheet with a hairline between them.
struct TownSheet<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        LazyVStack(spacing: 0) { content }
            .padding(.top, -1)     // the first row's line is tucked under the edge
            .clipped()
        .background(Color.bgElevated, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.cardBorder, lineWidth: 1))
    }
}

struct TownHeading: View {
    let text: String
    var count: Int?
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(text).font(.displayMedium).foregroundStyle(Color.textPrimary)
            if let count, count > 0 { Text("\(count)").font(.bodyMedium).foregroundStyle(Color.textTertiary) }
            Spacer(minLength: 0)
        }
        .padding(.top, 24).padding(.bottom, 8)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// Write something down from any page. It goes where you are (the page's own time, the room you're
/// in) unless the words name a day, and says who will see it before it's saved.
struct TownAddBar: View {
    var when: TownWhen
    var place: String?
    let writer: TownWriter
    /// Symphony can be talked to here, not only written to.
    var talks = true
    /// Speak or photograph it instead (iPhone).
    var onSpeak: (() -> Void)?
    /// Open things and routines by name: what words like "move the dentist" could be about.
    var known: () -> [String] = { [] }
    /// Hand the words to Symphony's agent.
    let onAsk: (String) -> Void
    let onPicture: (Data, String) -> Void

    @Environment(TownDesk.self) private var desk
    @State private var words = ""
    @State private var sharing: String?
    /// Who it's for, when that was picked.
    @State private var doer: FamilyMember?
    /// Picked by hand: ask Symphony, or just write it down. Nil follows the words.
    @State private var asked: Bool?
    @State private var job: TownAsk.Job?
    @FocusState private var typing: Bool

    private var asking: Bool { talks && (asked ?? (job != nil)) }
    private var who: String { sharing ?? (writer.together ? TownSharing.suggested(for: place) : "personal") }

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 8) {
                TextField(prompt, text: $words, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(.bodyLarge)
                    .foregroundStyle(Color.textPrimary)
                    .lineLimit(1...4)
                    .focused($typing)
                    .submitLabel(.done)
                    .onSubmit(save)
                    .onChange(of: words) { was, now in
                        // A field that can grow takes Return as a new line; here Return saves. Pasted lines only wait.
                        if now.contains("\n"), now.count == was.count + 1, !was.contains("\n") { words = now.replacingOccurrences(of: "\n", with: ""); sort(); save(); return }
                        sort()
                    }
                if talks { AskPictureButton { onPicture($0, words); words = "" } label: {
                    Image(systemName: "photo").font(.system(size: 17)).foregroundStyle(Color.townGreen).frame(width: 40, height: 44).contentShape(Rectangle())
                }
                #if os(macOS)
                .menuStyle(.button).fixedSize()
                #endif
                }
                if words.isEmpty, let onSpeak {
                    Button(action: onSpeak) {
                        Image(systemName: "mic.fill").font(.system(size: 17)).foregroundStyle(Color.townGreen)
                            .frame(width: 44, height: 44).contentShape(Rectangle())
                    }
                    .accessibilityLabel("Say it instead")
                } else {
                    Button(action: save) {
                        Image(systemName: "arrow.up").font(.system(size: 17, weight: .semibold)).foregroundStyle(.white)
                            .frame(width: 38, height: 38).background(Color.townGreen.opacity(words.isEmpty ? 0.35 : 1), in: Circle())
                            .frame(width: 44, height: 44)
                    }
                    .disabled(words.trimmingCharacters(in: .whitespaces).isEmpty)
                    .accessibilityLabel(asking ? "Ask Symphony" : "Add")
                }
            }
            if typing || !words.isEmpty {
                // The day is never cut short for the button's longer name.
                ViewThatFits(in: .horizontal) { under("Ask Symphony"); under("Ask") }
                .padding(.bottom, 8)
            }
        }
        .buttonStyle(.plain)
        .padding(.leading, 18).padding(.trailing, 4).padding(.vertical, 2)
        .background(Color.bgElevated, in: RoundedRectangle(cornerRadius: 25))
        .overlay(RoundedRectangle(cornerRadius: 25).strokeBorder(Color.cardBorder, lineWidth: 1))
        .shadow(color: .black.opacity(0.12), radius: 8, y: 2)
        .takesPictures { if talks { onPicture($0, words); words = "" } }
        .onChange(of: place) { _, _ in sharing = nil; doer = nil }
        #if DEBUG
        .onAppear { if let w = TownPage.argument("-TownWords") { words = w } }
        #endif
        .animation(.easeInOut(duration: 0.18), value: typing)
    }

    private func under(_ ask: String) -> some View {
        HStack(spacing: 8) {
            Text(asking ? (job ?? .question).says : where_).font(.bodySmall).foregroundStyle(Color.textSecondary).lineLimit(1)
            Spacer(minLength: 4)
            if !words.isEmpty && talks {
                Button { asked = !asking } label: {
                    Label(asking ? "Just add it" : ask, systemImage: asking ? "plus" : "bubble.left").font(.bodySmallBold).foregroundStyle(Color.townNight)
                        .padding(.horizontal, 10).frame(minHeight: 30).background(Color.bgSurface, in: Capsule())
                }
                .fixedSize()
            }
            if !asking && writer.together { Menu {
                Section("Who sees it") {
                    ForEach(["family", "personal", "work"], id: \.self) { c in
                        Button { sharing = c } label: { Label(TownSharing.name(c), systemImage: who == c ? "checkmark" : TownSharing.icon(c)) }
                    }
                }
                Menu("Who does it") { DoerMenu(people: writer.people, chosen: doer.map { [$0.id] } ?? []) { doer = $0 } }
            } label: {
                Label(doerName.map { "For \($0)" } ?? TownSharing.name(who), systemImage: doer == nil ? TownSharing.icon(who) : "person.crop.circle").font(.bodySmallBold).foregroundStyle(Color.townNight)
                    .padding(.horizontal, 10).frame(minHeight: 30).background(Color.bgSurface, in: Capsule())
            }
            .menuStyle(.borderlessButton).fixedSize()
            .accessibilityLabel("Who sees it: \(TownSharing.name(who))\(doerName.map { ". Who does it: \($0)" } ?? "")") }
        }
    }

    private var doerName: String? { doer.flatMap { FamilyMember.firstNames([$0.id], in: writer.members) } }
    /// The box takes a thing to do, a question or a change: one name for all three. Under the words
    /// it says which it heard, and where a new thing will go.
    private var prompt: String {
        if talks { return "Talk to Symphony" }
        if let r = TownMap.room(place) { return "Add to \(r.name)" }
        switch when { case .today: return "Add to today"; case .tomorrow: return "Add to tomorrow"; case .week: return "Add to this week"; case .later: return "Add for later" }
    }
    private var where_: String {
        let said = CaptureParser.parse(words)
        let day = said.date.map { TownWhen.said($0, hasTime: said.hasTime, until: said.endDate) } ?? when.rawValue
        guard let room = TownMap.label(place) else { return day }
        return said.date == nil && when == .later ? room : "\(day), \(room)"
    }

    private func sort() {
        if words.isEmpty { asked = nil }
        job = TownAsk.job(words, known: known)
    }

    private func save() {
        if asking {
            let said = words.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !said.isEmpty else { return }
            words = ""; asked = nil; typing = false
            onAsk(said)
            return
        }
        let line = where_
        guard let t = writer.add(words, when: when, place: place, sharing: who, doer: doer?.id) else { return }
        let whose = doerName.map { ", for \($0)" } ?? ""
        words = ""; doer = nil
        let writer = writer
        desk.say("Added “\(t.title)”: \(line)\(whose)") { TaskViewModel(modelContext: writer.context).deleteTask(t) }
        // Nobody chose a room: the assistant picks one, as it does for Siri, and who sees it unless
        // that was chosen too. Nothing changes if it can't, or if it was changed meanwhile.
        if place == nil {
            let title = t.title
            let was = t.context, chose = sharing != nil || !writer.together
            Task {
                guard let g = await RoomGuess.guess(title), !t.isDeleted else { return }
                if let room = g.id, t.place == nil { writer.hang(t, in: room) }
                if let s = RoomGuess.sharing(g, chose: chose, was: was, now: t.context) { writer.share(t, s) }
            }
        }
    }
}

/// Whose things to show, the people filter of the old screens: everyone, one person, or things
/// nobody has. While it's narrowed it says whose, so one person's list never passes for the family's.
struct TownWhoMenu: View {
    let people: [FamilyMember]
    /// Over the town picture, where it needs its own white ground.
    var onPicture = false
    @AppStorage(TownWho.key) private var whose = ""

    private var chosen: String? {
        if whose.isEmpty { return nil }
        if whose == TownWho.nobodyKey { return "Nobody yet" }
        return people.first { TownWho.norm($0.name) == whose }?.name
    }

    var body: some View {
        if people.count > 1 {
            Menu {
                Picker("Show whose things", selection: $whose) {
                    Text("Everyone").tag("")
                    ForEach(people) { Text($0.name).tag(TownWho.norm($0.name)) }
                    Text("Nobody yet").tag(TownWho.nobodyKey)
                }
                .pickerStyle(.inline)
            } label: { label }
            .menuStyle(.borderlessButton)
            .menuIndicator(.hidden)
            .fixedSize()
            .accessibilityLabel(chosen.map { "Showing \($0)'s things" } ?? "Show whose things")
            .accessibilityHint("Everyone, one person, or things nobody has")
        }
    }

    @ViewBuilder private var label: some View {
        if let chosen {
            HStack(spacing: 5) {
                Image(systemName: "person.fill").font(.system(size: 12, weight: .semibold))
                Text(chosen).font(.bodySmallBold).lineLimit(1)
            }
            .foregroundStyle(.white)
            .padding(.horizontal, 12).frame(height: 34)
            .background(Color.townGreen, in: Capsule())
            .frame(minHeight: 44).contentShape(Rectangle())
        } else {
            Image(systemName: "person.2").font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.townNight)
                .frame(width: 34, height: 34)
                .background(onPicture ? Color.white.opacity(0.92) : Color.bgElevated, in: Circle())
                .overlay { if !onPicture { Circle().strokeBorder(Color.cardBorder, lineWidth: 1) } }
                .frame(width: 40, height: 44).contentShape(Rectangle())
        }
    }
}
