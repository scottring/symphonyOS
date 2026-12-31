import SwiftUI
import SwiftData

/// The day: what's on the clock, then what to do. Reads the same day everywhere else in the app does.
struct TownDayPage: View {
    let day: TimelineViewModel
    let date: Date
    let dinner: Dinner?
    let carried: [CarriedRoutines.Carried]
    let tasks: [UUID: SymphonyTask]
    /// The signed-in person's unfinished things from before today.
    let unfinished: [SymphonyTask]
    let writer: TownWriter
    var who: TownWho = .usual
    /// The people chooser sits in the heading where there's no bar over the page (a phone).
    var chooser = false
    var headed = true
    /// Room left for the button that floats over the heading's corner.
    var corner: CGFloat = 0
    let onStep: (Int) -> Void
    let onOpen: (SymphonyTask) -> Void
    let onItem: (TimelineItem) -> Void

    @Environment(\.modelContext) private var context

    private var isToday: Bool { PlanCalendar.calendar.isDateInToday(date) }
    /// Narrowed to one person, their own things on the clock and everybody's events.
    private var clock: [TimelineItem] { who == .usual ? day.schedule : day.schedule.filter { $0.type == .event || isMine($0) } }
    private var carriedHere: [CarriedRoutines.Carried] {
        who == .usual ? carried : carried.filter { who.shows($0.routine.assignedToAll?.isEmpty == false ? $0.routine.assignedToAll! : ($0.routine.assignedTo.map { [$0] } ?? []), me: writer.myself) }
    }
    /// What colours the day sits under the date; only what has an hour is on the clock.
    private var allDay: [TimelineItem] { clock.filter { $0.startTime == nil && $0.type == .event } }
    private var timed: [TimelineItem] { clock.filter { !($0.startTime == nil && $0.type == .event) } }
    private var next: String? { isToday ? timed.first { !$0.completed && !$0.isFree && ($0.startTime ?? .distantPast) > Date() }?.id : nil }
    private var open: [TimelineItem] { day.forToday.filter { !$0.completed && isMine($0) } }
    /// Somebody else is doing these: in sight, but not on your list or in its count.
    private var others: [TimelineItem] { who == .usual ? day.forToday.filter { !$0.completed && !isMine($0) } : [] }
    private var done: Int { (day.schedule.filter { $0.type != .event } + day.forToday).filter { $0.completed && isMine($0) }.count }
    private func isMine(_ item: TimelineItem) -> Bool {
        guard item.type != .event else { return true }
        return who.shows(item.assignedTo, me: writer.myself)
    }
    private func whose(_ item: TimelineItem) -> String? { isMine(item) ? nil : FamilyMember.firstNames(item.assignedTo, in: writer.members) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if headed { heading }
            if !allDay.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(allDay) { item in
                        Button { onItem(item) } label: {
                            Text(item.title).font(.bodyMediumBold).foregroundStyle(item.isFree ? Color.textTertiary : Color.townGreen)
                                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                                .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).accessibilityHint("All day")
                    }
                }
                .padding(.bottom, 12)
            }
            if !timed.isEmpty { TownSheet { ForEach(timed) { item in onClock(item) } } }
            if !carriedHere.isEmpty || !open.isEmpty || !unfinished.isEmpty {
                TownHeading(text: "To do", count: open.count + carriedHere.count + unfinished.count)
                TownSheet {
                    ForEach(carriedHere) { c in
                        HStack(spacing: 4) {
                            TownTick(on: false, label: c.routine.name) { settle(c, "completed") }
                            VStack(alignment: .leading, spacing: 2) {
                                Text(c.routine.name).font(.bodyLarge).foregroundStyle(Color.textPrimary)
                                Text("From \(c.dueOn.formatted(.dateTime.weekday(.wide).month(.abbreviated).day()))").font(.bodySmall).foregroundStyle(Color.amberStrong)
                            }
                            Spacer()
                            Button("Skip") { settle(c, "skipped") }.font(.bodySmallBold).foregroundStyle(Color.textSecondary).buttonStyle(.plain).frame(minWidth: 44, minHeight: 44).padding(.trailing, 8)
                        }
                        .padding(.vertical, 5).sheetRow()
                    }
                    ForEach(TownNotes.byTrip(unfinished) { $0.place }, id: \.id) { t in TownRow(task: t, writer: writer, onOpen: onOpen) }
                    ForEach(TownNotes.byTrip(open) { tasks[$0.entityId]?.place }) { item in todo(item) }
                }
            }
            if clock.isEmpty && open.isEmpty && carriedHere.isEmpty && unfinished.isEmpty {
                Text(isToday ? "Nothing left to do today." : "Nothing planned.").font(.bodyLarge).foregroundStyle(Color.textSecondary).padding(.vertical, 20)
            }
            if !others.isEmpty {
                TownHeading(text: "With other people", count: others.count)
                TownSheet { ForEach(others) { item in todo(item) } }
            }
            if let dinner {
                TownHeading(text: "Dinner")
                DinnerCard(dinner: dinner, instead: TownMap.room("kitchen").map { AnyView(RoomPicture(room: $0, side: 64)) })
            }
            if done > 0 { Text("\(done) done").font(.bodySmall).foregroundStyle(Color.textTertiary).padding(.top, 18) }
        }
    }

    private var heading: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                Text(isToday ? "Today" : date.formatted(.dateTime.weekday(.wide))).font(.displayLarge).foregroundStyle(Color.textPrimary)
                Text(date.formatted(.dateTime.weekday(.wide).month(.wide).day())).font(.bodyMedium).foregroundStyle(Color.textSecondary)
            }
            .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
            Spacer()
            if chooser { TownWhoMenu(people: writer.people).padding(.trailing, 4) }
            StepArrows(name: "day", onStep: onStep)
        }
        .padding(.trailing, corner)
        .padding(.bottom, 12)
    }

    private func onClock(_ item: TimelineItem) -> some View {
        let past = isToday && (item.endTime ?? item.startTime?.addingTimeInterval(3600) ?? .distantFuture) < Date()
        let soon = item.id == next
        return HStack(spacing: 4) {
            Text(item.startTime.map { $0.formatted(date: .omitted, time: .shortened) } ?? "All day")
                .font(.bodySmallBold).foregroundStyle(soon ? Color.townGreen : past ? Color.textTertiary : Color.textSecondary).monospacedDigit()
                .frame(width: 66, alignment: .leading)
            Button { if let t = tasks[item.entityId], item.type == .task { onOpen(t) } else { onItem(item) } } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.title).font(item.type == .event ? .bodyLargeBold : .bodyLarge)
                        .strikethrough(item.completed)
                        .foregroundStyle(item.completed || past || item.isFree ? Color.textTertiary : Color.textPrimary)
                        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    if let who = whose(item) { Text("For \(who)").font(.bodySmall).foregroundStyle(Color.textSecondary) }
                    if let at = item.location, !at.isEmpty { Text(at).font(.bodySmall).foregroundStyle(Color.textSecondary).lineLimit(1) }
                    if soon, let at = item.startTime { Text("Next, \(at.formatted(.relative(presentation: .numeric)))").font(.bodySmall).foregroundStyle(Color.townGreen) }
                }
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if item.type != .event {
                TownTick(on: item.completed, label: item.title) { set(item, !item.completed) }
            }
        }
        .padding(.leading, 14).padding(.vertical, 5).sheetRow(inset: 14)
    }

    @ViewBuilder private func todo(_ item: TimelineItem) -> some View {
        if item.type == .task, let t = tasks[item.entityId] {
            TownRow(task: t, showsDay: false, writer: writer, onOpen: onOpen)
        } else {
            HStack(spacing: 4) {
                TownTick(on: item.completed, label: item.title) { set(item, true) }
                Button { onItem(item) } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.title).font(.bodyLarge).foregroundStyle(Color.textPrimary).multilineTextAlignment(.leading)
                        Text(whose(item).map { "Routine, for \($0)" } ?? "Routine").font(.bodySmall).foregroundStyle(Color.textSecondary)
                    }
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.vertical, 5).sheetRow()
        }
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

struct StepArrows: View {
    let name: String
    let onStep: (Int) -> Void
    @Environment(\.onPark) private var onPark
    var body: some View {
        HStack(spacing: 0) {
            arrow("chevron.left", "Previous \(name)", -1)
            arrow("chevron.right", "Next \(name)", 1)
        }
    }
    private func arrow(_ icon: String, _ label: String, _ n: Int) -> some View {
        Button { onStep(n) } label: {
            Image(systemName: icon).font(.system(size: 16, weight: .semibold)).foregroundStyle(onPark ? .white : Color.textSecondary)
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(label)
    }
}

/// The week: what's for any day, then each day with what's on the clock. Drag a thing onto a day.
struct TownWeekPage: View {
    let start: Date
    let tasks: [SymphonyTask]
    let me: UUID?
    let domain: String?
    var who: TownWho = .usual
    var chooser = false
    let events: (Date) -> [TimelineItem]
    let wide: Bool
    let writer: TownWriter
    let onStep: (Int) -> Void
    let onDay: (Date) -> Void
    let onOpen: (SymphonyTask) -> Void

    @State private var over: Date?

    private var now: Date { PlanCalendar.day(Date()) }
    private var isThisWeek: Bool { PlanCalendar.weekStart(now) == start }
    private var mine: [SymphonyTask] { tasks.filter { TownNotes.isOpen($0) && who.shows(TownNotes.doers($0), me: me) && (domain == nil || $0.context == domain) } }
    private var anyDay: [SymphonyTask] {
        mine.filter { $0.scheduledFor == nil && $0.bucket == "week" && TownNotes.isOnWeek($0, start, current: isThisWeek) }
            .sorted { PlanSnapshot.inManualOrder($0, $1) }
    }
    /// Days already gone this week aren't for planning.
    private var days: [Date] { PlanCalendar.weekDays(start).filter { !isThisWeek || $0 >= now } }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(isThisWeek ? "This week" : start > now ? "Coming week" : "Past week").font(.displayLarge).foregroundStyle(Color.textPrimary)
                    Text("\(start.formatted(.dateTime.month(.abbreviated).day())) to \(PlanCalendar.addDays(start, 6).formatted(.dateTime.month(.abbreviated).day()))")
                        .font(.bodyMedium).foregroundStyle(Color.textSecondary)
                }
                .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
                Spacer()
                if chooser { TownWhoMenu(people: writer.people).padding(.trailing, 4) }
                StepArrows(name: "week", onStep: onStep)
            }
            if wide {
                HStack(alignment: .top, spacing: 32) {
                    VStack(alignment: .leading, spacing: 0) { any }.frame(maxWidth: 360, alignment: .leading)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 250), spacing: 28, alignment: .top)], alignment: .leading, spacing: 8) {
                        ForEach(days, id: \.self) { day($0) }
                    }
                }
            } else {
                any
                ForEach(days, id: \.self) { day($0) }
            }
        }
    }

    @ViewBuilder private var any: some View {
        TownHeading(text: "Any day", count: anyDay.count)
        if anyDay.isEmpty { Text("Nothing waiting for a day.").font(.bodyMedium).foregroundStyle(Color.textTertiary).padding(.vertical, 8) }
        else { TownSheet { ForEach(anyDay, id: \.id) { TownRow(task: $0, writer: writer, onOpen: onOpen) } } }
    }

    private func day(_ d: Date) -> some View {
        let on = mine.filter { $0.covers(d) }.sorted { ($0.isAllDay ? 1 : 0, $0.scheduledFor!) < ($1.isAllDay ? 1 : 0, $1.scheduledFor!) }
        let clock = events(d)
        return VStack(alignment: .leading, spacing: 0) {
            Button { onDay(d) } label: {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(d == now ? "Today" : d.formatted(.dateTime.weekday(.wide))).font(.displaySmall).foregroundStyle(Color.textPrimary)
                    Text(d.formatted(.dateTime.month(.abbreviated).day())).font(.bodySmall).foregroundStyle(Color.textTertiary)
                    Spacer(minLength: 0)
                }
                .frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityHint("Opens the day")
            ForEach(clock) { e in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(e.startTime.map { $0.formatted(date: .omitted, time: .shortened) } ?? "All day").font(.bodySmall).monospacedDigit().foregroundStyle(Color.textTertiary).frame(width: 62, alignment: .leading)
                    Text(e.title).font(.bodyMedium).foregroundStyle(Color.textSecondary).lineLimit(2)
                }
                .padding(.vertical, 3)
            }
            ForEach(on, id: \.id) { TownRow(task: $0, pictured: !wide, showsDay: false, writer: writer, onOpen: onOpen) }
            if on.isEmpty && clock.isEmpty { Text("Free").font(.bodySmall).foregroundStyle(Color.textTertiary) }
        }
        .padding(.bottom, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(over == d ? Color.townNote.opacity(0.35) : .clear, in: RoundedRectangle(cornerRadius: 10))
        .overlay(alignment: .top) { Rectangle().fill(Color.cardBorder).frame(height: 1) }
        .dropDestination(for: String.self) { ids, _ in
            guard let id = ids.first.flatMap(UUID.init(uuidString:)), let t = tasks.first(where: { $0.id == id }) else { return false }
            withAnimation { writer.put(t, on: d) }
            return true
        } isTargeted: { over = $0 ? d : (over == d ? nil : over) }
    }
}

/// Everything else, in one list.
struct TownLaterPage: View {
    let tasks: [SymphonyTask]
    let me: UUID?
    let domain: String?
    var who: TownWho = .usual
    let writer: TownWriter
    let onOpen: (SymphonyTask) -> Void
    @State private var search = ""
    @State private var whole = false
    @State private var open: Set<String> = []
    @State private var over: String?
    @AppStorage("town.later.byPlace") private var byPlace = true
    @Environment(TownDesk.self) private var desk
    private let few = 8

    var body: some View {
        let list = TownLater.build(tasks, me: me, domain: domain, who: who, search: search)
        LazyVStack(alignment: .leading, spacing: 0) {
            Text("Later").font(.displayLarge).foregroundStyle(Color.textPrimary).accessibilityAddTraits(.isHeader)
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(Color.textTertiary)
                TextField("Find something", text: $search).textFieldStyle(.plain).font(.bodyLarge)
                if !search.isEmpty {
                    Button { search = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.textTertiary) }.buttonStyle(.plain).accessibilityLabel("Clear")
                }
            }
            .padding(.horizontal, 12).frame(minHeight: 44).background(Color.bgSurface, in: RoundedRectangle(cornerRadius: 10)).padding(.top, 10)
            if list.count > 0 {
                Picker("Arrange", selection: $byPlace) { Text("By place").tag(true); Text("By when").tag(false) }
                    .pickerStyle(.segmented).labelsHidden().frame(maxWidth: 320, alignment: .leading).padding(.top, 14)
            }
            if byPlace { places(list) } else { whens(list) }
            others
            if list.count == 0 { Text(search.isEmpty ? "Nothing waiting." : "Nothing by that name.").font(.bodyLarge).foregroundStyle(Color.textSecondary).padding(.vertical, 24) }
        }
    }

    /// What other people are doing, dated or not, so nothing you hand over drops out of sight.
    @ViewBuilder private var others: some View {
        let needle = search.trimmingCharacters(in: .whitespaces)
        let all = TownNotes.withOthers(tasks, me: me, domain: domain, who: who, people: writer.people)
            .map { ($0.person, needle.isEmpty ? $0.rows : $0.rows.filter { $0.title.localizedCaseInsensitiveContains(needle) }) }.filter { !$0.1.isEmpty }
        if !all.isEmpty {
            TownHeading(text: "With other people", count: Set(all.flatMap { $0.1.map(\.id) }).count)
            TownSheet {
                ForEach(all, id: \.0.id) { p, rows in
                    let key = p.id.uuidString, shown = open.contains(key) || !needle.isEmpty
                    Button { withAnimation(.easeInOut(duration: 0.2)) { if shown { open.remove(key) } else { open.insert(key) } } } label: {
                        HStack(spacing: 12) {
                            Text(p.initials).font(.bodyMediumBold).foregroundStyle(.white).frame(width: 46, height: 46).background(Color.memberColor(p.color), in: Circle()).accessibilityHidden(true)
                            Text(p.name).font(.bodyLargeBold).foregroundStyle(Color.textPrimary)
                            Spacer(minLength: 8)
                            Text("\(rows.count)").font(.bodyMedium).foregroundStyle(Color.textSecondary).monospacedDigit()
                            Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.textTertiary).rotationEffect(.degrees(shown ? 90 : 0))
                        }
                        .padding(.horizontal, 12).padding(.vertical, 6).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).sheetRow(inset: 12)
                    .accessibilityLabel("\(p.name), \(rows.count)").accessibilityHint(shown ? "Closes it" : "Shows what they’re doing")
                    if shown { ForEach(rows, id: \.id) { TownRow(task: $0, writer: writer, onOpen: onOpen) } }
                }
            }
        }
    }

    @ViewBuilder private func places(_ list: TownLater.Sections) -> some View {
        let sorted = TownLater.byPlace(list)
        ForEach(sorted.places) { p in
            TownHeading(text: p.building.name, count: p.count)
            TownSheet {
                ForEach(p.rooms, id: \.room.id) { r in
                    let shown = open.contains(r.room.id) || !search.isEmpty
                    Button { withAnimation(.easeInOut(duration: 0.2)) { if shown { open.remove(r.room.id) } else { open.insert(r.room.id) } } } label: {
                        HStack(spacing: 12) {
                            RoomPicture(room: r.room)
                            Text(r.room.name).font(.bodyLargeBold).foregroundStyle(Color.textPrimary)
                            Spacer(minLength: 8)
                            Text("\(r.rows.count)").font(.bodyMedium).foregroundStyle(Color.textSecondary).monospacedDigit()
                            Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.textTertiary).rotationEffect(.degrees(shown ? 90 : 0))
                        }
                        .padding(.horizontal, 12).padding(.vertical, 6).contentShape(Rectangle())
                        .background(over == r.room.id ? Color.townNote.opacity(0.35) : .clear)
                    }
                    .buttonStyle(.plain).sheetRow(inset: 12)
                    .accessibilityLabel("\(r.room.name), \(r.rows.count)").accessibilityHint(shown ? "Closes it" : "Shows what's there")
                    .dropDestination(for: String.self) { ids, _ in hang(ids, in: r.room) } isTargeted: { over = $0 ? r.room.id : (over == r.room.id ? nil : over) }
                    if shown { ForEach(r.rows, id: \.id) { TownRow(task: $0, showsPlace: false, writer: writer, onOpen: onOpen) } }
                }
            }
        }
        section("No place yet", sorted.nowhere)
    }

    private func hang(_ ids: [String], in room: TownMap.Room) -> Bool {
        guard let id = ids.first.flatMap(UUID.init(uuidString:)), let t = tasks.first(where: { $0.id == id }) else { return false }
        let was = t.place, writer = writer
        withAnimation { writer.hang(t, in: room.id) }
        desk.say("Now in \(TownMap.label(room.id) ?? room.name)") { writer.hang(t, in: was) }
        return true
    }

    @ViewBuilder private func whens(_ list: TownLater.Sections) -> some View {
            // A long pile of undecided things shows its newest few, so Later itself stays in sight.
            let some = whole || !search.isEmpty || list.undecided.count <= few + 2
            section(TownLater.undecidedName, some ? list.undecided : Array(list.undecided.prefix(few)), of: list.undecided.count)
            if !some {
                Button { withAnimation { whole = true } } label: {
                    Text("Show all \(list.undecided.count)").font(.bodyMediumBold).foregroundStyle(Color.townGreen).padding(.leading, 48).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            section("On a date", list.dated); section("Later, no date", list.rest)
    }

    @ViewBuilder private func section(_ name: String, _ rows: [SymphonyTask], of count: Int? = nil) -> some View {
        if !rows.isEmpty {
            TownHeading(text: name, count: count ?? rows.count)
            TownSheet { ForEach(rows, id: \.id) { TownRow(task: $0, writer: writer, onOpen: onOpen) } }
        }
    }
}
