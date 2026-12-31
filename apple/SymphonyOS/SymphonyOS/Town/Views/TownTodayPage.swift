import SwiftUI
import SwiftData

extension Color {
    static let parkNavy = Color(hex: 0x06202F)
    static let parkGold = Color(hex: 0xFFDA91)
    static let parkPaper = Color(hex: 0xFFF9EF)
    static let parkTeal = Color(hex: 0x006E68)
    static let parkInk = Color(hex: 0x091526)
}

private struct OnParkKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    /// Rows drawn on the park's photo: white, not ink.
    var onPark: Bool { get { self[OnParkKey.self] } set { self[OnParkKey.self] = newValue } }
}

/// Today, laid out like the kitchen wall and the web's Today (Scott, 2026-12-31): the park with
/// what's next and the to-dos on it, and a paper page with the calendar and dinner. Side by side
/// where there's width (the Duo open), one under the other on a phone or the Duo folded.
struct TownTodayPage<Foot: View>: View {
    let day: TimelineViewModel
    let date: Date
    let dinner: Dinner?
    let carried: [CarriedRoutines.Carried]
    let tasks: [UUID: SymphonyTask]
    /// The signed-in person's unfinished things from before today.
    let unfinished: [SymphonyTask]
    let writer: TownWriter
    var who: TownWho = .usual
    var calendar: TodayWords.Calendar = .ready
    /// Side by side, under the bar of pages.
    var split = false
    /// Opens the day as pictures, to talk through; nil where Symphony's agent isn't offered.
    var onTalk: (() -> Void)?
    let onStep: (Int) -> Void
    let onToday: () -> Void
    let onOpen: (SymphonyTask) -> Void
    let onItem: (TimelineItem) -> Void
    @ViewBuilder let foot: Foot

    @Environment(\.modelContext) private var context
    @Environment(TownDesk.self) private var desk
    @State private var showDone = false

    private var isToday: Bool { PlanCalendar.calendar.isDateInToday(date) }
    private var dayName: String { isToday ? "Today" : date.formatted(.dateTime.weekday(.wide)) }
    private var events: [TimelineItem] { day.schedule.filter { $0.type == .event } }
    private var allDay: [TimelineItem] { events.filter { $0.isAllDay || $0.startTime == nil } }
    private var timed: [TimelineItem] { events.filter { !$0.isAllDay && $0.startTime != nil }.sorted { $0.startTime! < $1.startTime! } }
    private var work: [TimelineItem] { TodayWords.inOrder(day.timelineItems.filter { $0.type != .event }) }
    private var open: [TimelineItem] { work.filter { !$0.completed && isMine($0) } }
    private var others: [TimelineItem] { who == .usual ? work.filter { !$0.completed && !isMine($0) } : [] }
    private var done: [TimelineItem] { work.filter { $0.completed && isMine($0) } }
    private var kept: [CarriedRoutines.Carried] {
        who == .usual ? carried : carried.filter { who.shows($0.routine.assignedToAll?.isEmpty == false ? $0.routine.assignedToAll! : ($0.routine.assignedTo.map { [$0] } ?? []), me: writer.myself) }
    }
    private func isMine(_ item: TimelineItem) -> Bool { who.shows(item.assignedTo, me: writer.myself) }
    private func whose(_ item: TimelineItem) -> String? { isMine(item) ? nil : FamilyMember.firstNames(item.assignedTo, in: writer.members) }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 60)) { clock in
            if split { beside(clock.date) } else { stacked(clock.date) }
        }
    }

    // MARK: Shapes

    private func beside(_ now: Date) -> some View {
        GeometryReader { room in
            HStack(spacing: 0) {
                VStack(spacing: 0) {
                    ScrollView { park(now).padding(.horizontal, 28).padding(.top, 72).padding(.bottom, 16) }
                        .scrollBounceBehavior(.basedOnSize)
                        .scrollDismissesKeyboard(.interactively)
                    // Under the list, never over it.
                    foot.padding(.horizontal, 22).padding(.top, 6).padding(.bottom, 10)
                }
                .frame(width: (room.size.width * 0.62).rounded())
                .background { photo.ignoresSafeArea(edges: [.top, .bottom, .leading]) }
                ScrollView { paper(now).padding(.horizontal, 24).padding(.top, 72).padding(.bottom, 24) }
                    .scrollBounceBehavior(.basedOnSize)
                    .frame(maxWidth: .infinity)
            }
        }
        .background(Color.parkPaper.ignoresSafeArea())
    }

    private func stacked(_ now: Date) -> some View {
        ScrollView {
            VStack(spacing: 0) {
                park(now).padding(.horizontal, 20).padding(.top, 6).padding(.bottom, 26)
                paper(now).padding(.horizontal, 22).padding(.top, 22).padding(.bottom, 28)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background {
                        // Paper all the way down, however far the page is pulled.
                        UnevenRoundedRectangle(topLeadingRadius: 24, topTrailingRadius: 24).fill(Color.parkPaper).padding(.bottom, -900)
                    }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaInset(edge: .bottom, spacing: 0) { foot.padding(.horizontal, 12).padding(.vertical, 8).footGround(.parkNavy, fades: false) }
        .background { photo.ignoresSafeArea() }
    }

    private var photo: some View {
        Color.parkNavy
            .overlay { Image("KitchenPark").resizable().scaledToFill() }
            .overlay {
                LinearGradient(stops: [.init(color: Color(hex: 0x031223).opacity(0.66), location: 0), .init(color: Color(hex: 0x021723).opacity(0.5), location: 0.24),
                                       .init(color: Color(hex: 0x011A2C).opacity(0.86), location: 0.5), .init(color: Color(hex: 0x011A2C).opacity(0.95), location: 1)],
                               startPoint: .top, endPoint: .bottom)
            }
            .clipped()
            .accessibilityHidden(true)
    }

    // MARK: On the park

    @ViewBuilder private func park(_ now: Date) -> some View {
        let words = TodayWords.make(events: events, isToday: isToday, dayName: dayName, now: now, calendar: calendar)
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 2) {
                Text(date.formatted(.dateTime.weekday(.wide).month(.wide).day())).font(.custom("DMSans-SemiBold", size: 17))
                    .lineLimit(1).minimumScaleFactor(0.8).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 6)
                if !isToday {
                    Button(action: onToday) {
                        Text("Today").font(.bodySmallBold).foregroundStyle(Color.parkInk).padding(.horizontal, 12).frame(height: 34)
                            .background(.white.opacity(0.92), in: Capsule()).frame(minHeight: 44)
                    }
                    .buttonStyle(.plain).accessibilityLabel("Back to today")
                }
                if !split { TownWhoMenu(people: writer.people, onPicture: true) }
                StepArrows(name: "day", onStep: onStep)
            }
            Text(words.label).font(.custom("DMSans-SemiBold", size: 14)).textCase(.uppercase).tracking(1.8).foregroundStyle(Color.parkGold)
                .padding(.top, split ? 18 : 12)
            headline(words)
            if let onTalk {
                Button(action: onTalk) {
                    Label("Talk through the day", systemImage: "bubble.left").font(.custom("DMSans-SemiBold", size: 17)).foregroundStyle(Color(hex: 0x06403C))
                        .padding(.horizontal, 18).frame(minHeight: 48).background(.white, in: Capsule())
                }
                .buttonStyle(.plain).padding(.top, 14)
            }
            todo
        }
        .foregroundStyle(.white)
        .environment(\.onPark, true)
    }

    @ViewBuilder private func headline(_ words: TodayWords) -> some View {
        let text = Text(words.headline).font(.custom("CrimsonPro-SemiBold", size: split ? 44 : 36)).tracking(-0.8)
            .multilineTextAlignment(.leading).lineLimit(3).minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            .shadow(color: .black.opacity(0.5), radius: 5, y: 2)
        if let item = events.first(where: { $0.id == words.item }) {
            Button { onItem(item) } label: { text }.buttonStyle(.plain).accessibilityHint("Opens it")
            if let at = item.location, !at.isEmpty { Text(at).font(.custom("DMSans-SemiBold", size: 16)).lineLimit(2) }
        } else { text }
    }

    @ViewBuilder private var todo: some View {
        let count = open.count + kept.count + unfinished.count
        heading("To do", count)
        ForEach(TownNotes.byTrip(unfinished) { $0.place }, id: \.id) { row($0) }
        ForEach(kept) { c in
            HStack(spacing: 4) {
                TownTick(on: false, label: c.routine.name) { settle(c, "completed") }
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.routine.name).font(.parkRow)
                    Text("From \(c.dueOn.formatted(.dateTime.weekday(.wide).month(.abbreviated).day()))").font(.bodySmall).foregroundStyle(Color.parkGold)
                }
                Spacer(minLength: 0)
                Button("Skip") { settle(c, "skipped") }.font(.bodySmallBold).buttonStyle(.plain).frame(minWidth: 48, minHeight: 44)
                    .accessibilityLabel("Skip \(c.routine.name) this time")
            }
            .padding(.vertical, 5).parkLine()
        }
        ForEach(open) { item in line(item) }
        if count == 0 {
            Text(!done.isEmpty ? "Everything is done." : isToday ? "Nothing to do today." : "Nothing to do yet.").font(.parkRow).padding(.vertical, 14)
        }
        if !done.isEmpty {
            // Opens to what was ticked today, so a slip of the finger can be taken back at any time.
            Button { withAnimation(.easeInOut(duration: 0.2)) { showDone.toggle() } } label: {
                HStack(spacing: 6) {
                    Text("\(done.count) done")
                    Image(systemName: "chevron.down").font(.system(size: 11, weight: .bold)).rotationEffect(.degrees(showDone ? 180 : 0))
                }
                .font(.custom("DMSans-SemiBold", size: 15)).foregroundStyle(.white.opacity(0.85))
                .frame(minWidth: 88, minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain).padding(.top, 4)
            .accessibilityHint(showDone ? "Hides them" : "Shows them, to undo one")
            if showDone { ForEach(done) { item in line(item) } }
        }
        if !others.isEmpty {
            heading("With other people", others.count)
            ForEach(others) { item in line(item) }
        }
    }

    private func heading(_ text: String, _ count: Int) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 9) {
            Text(text).font(.custom("CrimsonPro-SemiBold", size: 25))
            if count > 0 { Text("\(count)").font(.custom("DMSans-SemiBold", size: 16)).foregroundStyle(.white.opacity(0.8)) }
            Spacer(minLength: 0)
        }
        .padding(.top, 20).padding(.bottom, 6)
        .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
    }

    private func row(_ t: SymphonyTask) -> some View { TownRow(task: t, showsPlace: false, pictured: false, showsDay: false, writer: writer, onOpen: onOpen) }

    @ViewBuilder private func line(_ item: TimelineItem) -> some View {
        if item.type == .task, let t = tasks[item.entityId] { row(t) } else {
            HStack(spacing: 4) {
                TownTick(on: item.completed, label: item.title) { finish(item) }
                Button { onItem(item) } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.title).font(.parkRow).strikethrough(item.completed).opacity(item.completed ? 0.6 : 1).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                        let small = [item.startTime.map(TodayWords.clock), whose(item).map { "For \($0)" }].compactMap { $0 }.joined(separator: ", ")
                        if !small.isEmpty { Text(small).font(.bodySmall).foregroundStyle(.white.opacity(0.8)) }
                    }
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.vertical, 5).parkLine()
        }
    }

    // MARK: On the paper

    private func paper(_ now: Date) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(split ? dayName : "Calendar").font(.custom("CrimsonPro-SemiBold", size: split ? 40 : 30)).tracking(-0.8).accessibilityAddTraits(.isHeader)
            ForEach(allDay) { item in
                Button { onItem(item) } label: {
                    Text(item.title).font(.custom("DMSans-SemiBold", size: 17)).multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, minHeight: 36, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityHint("All day")
            }
            if timed.isEmpty {
                Text(calendar == .loading ? "Reading your calendar…" : "No timed appointments").font(.bodyLarge).foregroundStyle(Color.parkInk.opacity(0.7)).padding(.vertical, 10)
            }
            ForEach(timed) { item in event(item, now) }
            if let dinner {
                HStack(spacing: 9) {
                    Image(systemName: "fork.knife").font(.system(size: 19)).foregroundStyle(Color.parkTeal)
                    Text(isToday ? "Tonight" : "Dinner").font(.custom("CrimsonPro-SemiBold", size: 28)).tracking(-0.5)
                }
                .padding(.top, 26).padding(.bottom, 8)
                .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
                DinnerCard(dinner: dinner)
            }
        }
        .foregroundStyle(Color.parkInk)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func event(_ item: TimelineItem, _ now: Date) -> some View {
        let past = isToday && TodayWords.end(item) < now
        return Button { onItem(item) } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text([item.startTime, item.endTime].compactMap { $0.map(TodayWords.clock) }.joined(separator: " – "))
                    .font(.custom("DMSans-SemiBold", size: 15)).monospacedDigit().foregroundStyle(past ? Color.parkInk.opacity(0.6) : Color.parkTeal)
                Text(item.title).font(.custom("DMSans-SemiBold", size: 18)).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    .foregroundStyle(Color.parkInk.opacity(past ? 0.6 : 1))
                if let at = item.location, !at.isEmpty { Text(at).font(.bodySmall).foregroundStyle(Color.parkInk.opacity(0.7)).lineLimit(2) }
                if !past, let clash = PictureOverlap.of(item, in: timed) { Text(clash).font(.bodySmallBold).foregroundStyle(Color.amberStrong) }
            }
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
            .overlay(alignment: .bottom) { Rectangle().fill(Color(hex: 0xB9B2A4)).frame(height: 1) }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // MARK: Doing

    private func finish(_ item: TimelineItem) {
        if item.completed { return set(item, false) }
        set(item, true)
        desk.say("Done: \(item.title)") { set(item, false) }
    }
    private func set(_ item: TimelineItem, _ done: Bool) {
        withAnimation(.easeInOut(duration: 0.25)) {
            ItemCompletion.set(item, completed: done, modelContext: context, userId: writer.userId, date: date)
        }
    }
    private func settle(_ c: CarriedRoutines.Carried, _ status: String) {
        withAnimation(.easeInOut(duration: 0.25)) {
            PlanWriter(context: context, userId: writer.userId)
                .setOccurrence(entityType: "routine", entityId: c.routine.id.uuidString.lowercased(), on: c.date, status: status)
        }
    }
}

extension Font { static let parkRow = Font.custom("DMSans-SemiBold", size: 18) }

extension View {
    /// Solid under the Talk bar and the tabs, so a page scrolling behind them never tangles with them.
    func footGround(_ color: Color, fades: Bool = true) -> some View {
        background {
            VStack(spacing: 0) {
                if fades { LinearGradient(colors: [color.opacity(0), color], startPoint: .top, endPoint: .bottom).frame(height: 26) }
                color
            }
            .padding(.top, fades ? -18 : 0).ignoresSafeArea(edges: [.bottom, .horizontal]).allowsHitTesting(false)
        }
    }
    func parkLine() -> some View { overlay(alignment: .top) { Rectangle().fill(.white.opacity(0.3)).frame(height: 1) } }
}
