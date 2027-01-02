import SwiftUI
import SwiftData

/// Which face the app wears.
enum TownFace {
    static let key = "app.face.town"
    /// Everybody starts here (Scott, 2026-12-31: one Today on every screen); somebody who chose the
    /// old screens by hand keeps them.
    static func on(chosen: Bool?, edition: Edition) -> Bool {
        #if DEBUG
        if DemoMode.isOn && !forced { return chosen ?? false }
        #endif
        return forced || (chosen ?? true)
    }
    static var forced: Bool { ProcessInfo.processInfo.arguments.contains("-Town") }
}

enum TownPage: String, CaseIterable, Identifiable {
    case town = "Town", today = "Today", week = "This week", later = "Later", routines = "Routines", lists = "Lists"
    var id: String { rawValue }
    var icon: String {
        switch self {
        case .town: "building.2"; case .today: "sun.max"; case .week: "calendar"; case .later: "tray"
        case .routines: "repeat"; case .lists: "checklist"
        }
    }
    static func all(in edition: Edition) -> [TownPage] {
        allCases.filter { ($0 != .routines || edition.allows(.routines)) && ($0 != .lists || edition.allows(.lists)) }
    }
    /// Debug: `-TownPage week` opens there; `-TownAt home` or `-TownAt kitchen` goes inside.
    static func argument(_ name: String) -> String? {
        let a = ProcessInfo.processInfo.arguments
        return a.firstIndex(of: name).flatMap { $0 + 1 < a.count ? a[$0 + 1] : nil }
    }
}

/// The new Symphony. A narrow window (an iPhone, the Duo folded) is your day, with the rest a tab
/// away. A wide one (the Duo open, the Mac) is the town, with the same pages along the top.
struct TownShell: View {
    @Environment(AppState.self) private var appState
    @Environment(AuthService.self) private var auth
    @Environment(\.modelContext) private var context
    @Query private var tasks: [SymphonyTask]
    @Query private var routines: [Routine]
    @Query private var instances: [ActionableInstance]
    @Query private var eventNotes: [EventNote]
    @Query private var focus: [TaskFocus]
    @Query private var members: [FamilyMember]

    @State private var desk = TownDesk()
    @State private var day = TimelineViewModel()
    @State private var calendar = CalendarFeed.shared
    @State private var dinners = DinnerService.shared
    @State private var page: TownPage = .today
    @State private var picked = false
    @State private var building: String?
    @State private var room: String?
    @State private var week = false
    @State private var weekStart = PlanCalendar.weekStart(Date())
    @State private var opened: SymphonyTask?
    @State private var openedItem: TimelineItem?
    @State private var showMore = false
    @State private var map = TownMapStore.shared
    @State private var welcome = false
    @State private var showMap = false
    @State private var showControl = false
    @State private var talk = LiveDayTalk()
    @State private var talking = false
    @State private var kidDays: [LiveKidDay] = []
    @State private var shelf = DayShelf()
    @AppStorage(TownWho.key) private var whose = ""
    /// The phone's list over the town: just what's lit, or pulled up.
    @State private var sheetUp = false
    @Query private var households: [Household]
    @State private var size: CGSize = .zero
    @State private var pending: Task<Void, Never>?
    @State private var widgetsPending: Task<Void, Never>?
    @Environment(\.scenePhase) private var phase

    /// Debug: `-TownSize 890x626` gives the app a Duo screen's size on any simulator.
    static let pinned: CGSize? = {
        #if DEBUG
        let p = TownPage.argument("-TownSize")?.split(separator: "x").compactMap { Double($0) } ?? []
        return p.count == 2 ? CGSize(width: p[0], height: p[1]) : nil
        #else
        return nil
        #endif
    }()

    private var userId: UUID { auth.currentUser?.id ?? UUID() }
    private var me: UUID? { ScopeRule.memberForAuthUser(in: members, authUserId: auth.currentUser?.id)?.id }
    private var domain: String? { appState.domainFilter.contextValue }
    private var writer: TownWriter { TownWriter(context: context, userId: userId, members: members) }
    private var date: Date { appState.selectedDate }
    private var who: TownWho { TownWho.from(whose, members: members) }
    private var notes: TownNotes { TownNotes(tasks: tasks, me: me, domain: domain, who: who) }
    /// Trips not yet over, among what this person sees.
    private func trips(_ notes: TownNotes) -> [Trip] {
        let ids = Set(notes.notes.map(\.id))
        return Trips.build(tasks).filter { ids.contains($0.id) }
    }
    private var wide: Bool { size.width >= 600 && size.height >= 520 }
    /// Wide and tall enough for the town and your day side by side (the Mac, a big iPad).
    private var roomy: Bool { size.width >= 1080 }

    /// Names changed on the map redraw every page that says them.
    private var named: TownChoices { map.mine.over(map.family) }

    var body: some View {
        let _ = named
        Group {
            if size == .zero { Color.bgBase }
            else if wide { wideFrame } else { narrowFrame }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.bgBase.ignoresSafeArea())
        #if DEBUG
        .frame(width: Self.pinned?.width, height: Self.pinned?.height)
        // `-SymphonyDemo -TripHelperDemo …`: a trip unfolded over the town, at `-TownSize` when given.
        .overlay {
            if DemoMode.isOn, TownPage.argument("-TripHelperDemo") != nil, let trip = Trips.build(tasks).first {
                TripHelperDemo(trip: trip, all: tasks, writer: writer)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        #endif
        .onGeometryChange(for: CGSize.self) { Self.pinned ?? $0.size } action: { now in
            let was = wide
            size = now
            // Folded is your day, unfolded is the town, until a page has been picked by hand.
            if !picked || was != wide { page = wide ? .town : .today; picked = false }
        }
        .environment(desk)
        .environment(\.goToRoom) { id in
            withAnimation { building = TownMap.building(of: id)?.id; room = id; page = .town; picked = true }
        }
        #if os(macOS)
        .toolbarBackground(.hidden, for: .windowToolbar)
        #endif
        .sheet(item: $opened) { t in
            NavigationStack {
                TaskDetailView(task: t).toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { opened = nil } } }
            }
            .environment(desk)
            #if os(macOS)
            .frame(minWidth: 460, minHeight: 560)
            #endif
        }
        .sheet(isPresented: $showMap) {
            NavigationStack { TownMapEditor().toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { showMap = false } } } }
            #if os(macOS)
            .frame(minWidth: 480, minHeight: 620)
            #endif
        }
        .sheet(isPresented: $showControl) {
            if let url = map.mine.controlRoomURL { ControlRoom(url: url) { showControl = false } }
        }
        .sheet(item: $openedItem) { OpenedItemSheet(item: $0, date: date, userId: userId) }
        .sheet(isPresented: $showMore) {
            NavigationStack { more.toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { showMore = false } } } }
            #if os(macOS)
            .frame(minWidth: 480, minHeight: 560)
            #endif
        }
        #if os(macOS)
        .sheet(item: Binding(get: { appState.askStart }, set: { appState.askStart = $0 })) { how in
            AskSheet(userId: userId, start: how) {}.frame(width: 480, height: 420)
        }
        #endif
        #if os(iOS)
        .fullScreenCover(isPresented: $welcome) { welcoming }
        #else
        .sheet(isPresented: $welcome) { welcoming.frame(width: 640, height: 680) }
        #endif
        #if os(iOS)
        .fullScreenCover(isPresented: $talking) { liveDay }
        #endif
        .onAppear(perform: start)
        .onChange(of: auth.currentUser?.id, initial: true) { _, id in if let id { map.open(for: id, household: ownHousehold) } }
        .onChange(of: ownHousehold) { _, h in if let id = auth.currentUser?.id { map.open(for: id, household: h); Task { await map.refresh() } } }
        .task(id: auth.currentUser?.id) { await map.refresh() }
        .onChange(of: appState.initialSyncFinished, initial: true) { _, done in if done { greet() } }
        .onChange(of: named) { _, _ in
            // A building or room that was just turned off isn't somewhere to be.
            if let b = building, TownMap.byId[b] == nil { building = nil; room = nil }
            if let r = room, TownMap.room(r) == nil { room = nil }
            rebuild()
        }
        .task(id: calendar.readKey(for: date)) { await calendar.refresh(date, maxAge: 60) }
        .task(id: "\(calendar.refreshKey)\(weekStart)") { await calendar.refreshWeek(weekStart) }
        .task(id: date) { await dinners.refresh(date) }
        .onChange(of: revision) { was, now in
            // Turning to another day is answered at once; a sync's stream of changes is gathered up.
            if was.suffix(2) != now.suffix(2) { rebuild() } else { rebuildSoon() }
        }
        .onChange(of: phase) { _, now in
            if now == .active { Task { await map.refresh() } }
            if now != .active, let waiting = widgetsPending { waiting.cancel(); widgetsPending = nil; publish() }
        }
        .onChange(of: appState.agentWrites) { _, _ in Task { await calendar.refresh(date, maxAge: 0); await dinners.refresh(date, maxAge: 0) } }
        #if os(iOS)
        .onChange(of: appState.tellRequested, initial: true) { _, asked in
            if asked { appState.tellRequested = false; if appState.edition == .full { appState.askStart = .listening } }
        }
        #endif
    }

    /// Debug: `-TownMap map` opens the map's page, `-TownMap school` that building's.
    @ViewBuilder private var more: some View {
        #if DEBUG
        if let at = TownPage.argument("-TownMap") {
            if let b = TownMap.painted.first(where: { $0.id == at }) { TownBuildingEditor(building: b, family: TownPage.argument("-TownFamily") != nil) } else if at == "share" { TownShare() } else { TownMapEditor() }
        } else { TownMore() }
        #else
        TownMore()
        #endif
    }

    private var ownHousehold: UUID? { households.min { $0.createdAt < $1.createdAt }?.id }

    /// The first time the town opens for this person: what it is, and a chance to make it theirs.
    private func greet() {
        #if DEBUG
        if DemoMode.isOn { return }
        #endif
        if TownWelcomed.due(auth.currentUser?.id) { welcome = true }
    }
    private var welcoming: some View {
        TownWelcome(writer: writer, fresh: !tasks.contains(where: TownNotes.isOpen), step: TownPage.argument("-TownWelcome").flatMap(Int.init).flatMap(TownWelcome.Step.init) ?? .what) {
            if let id = auth.currentUser?.id { TownWelcomed.seen(id) }
            welcome = false
            if wide { page = .town }
        }
        .interactiveDismissDisabled()
    }

    private func start() {
        appState.dailyHidesDock = false
        if let id = auth.currentUser?.id { map.open(for: id, household: ownHousehold) }     // its own names from the first frame
        if let p = TownPage.argument("-TownPage").flatMap({ n in TownPage.allCases.first { "\($0)" == n } }) { page = p; picked = true }
        if let at = TownPage.argument("-TownAt") {
            if TownMap.byId[at] != nil { building = at } else { building = TownMap.building(of: at)?.id; room = TownMap.room(at)?.id }
        }
        rebuild()
        #if DEBUG
        if TownPage.argument("-TownWelcome") != nil { welcome = true }
        if TownPage.argument("-TownMore") != nil || TownPage.argument("-TownMap") != nil { showMore = true }
        // Debug: `-TownChoices '{"buildings":{"school":{"name":"Studio"}}}'` is a map somebody changed.
        if let c = TownPage.argument("-TownChoices").flatMap({ try? JSONDecoder().decode(TownChoices.self, from: Data($0.utf8)) }) { map.save(c, family: false) }
        if TownPage.argument("-TownControl") != nil { showControl = true }
        // Debug: `-TownLive 0` opens the day to talk through; 1, 2 or 3 with that many things already said.
        if let n = TownPage.argument("-TownLive").flatMap(Int.init) {
            talking = true
            Task { for words in DemoMode.liveWords.prefix(n) { _ = await talk.say(words, about: date, with: liveServices); try? await Task.sleep(for: .seconds(2)) } }
        }
        // Debug: `-TownItem routine` (or task, event) opens the first one on today's list.
        if let kind = TownPage.argument("-TownItem") {
            Task { try? await Task.sleep(for: .seconds(1)); openedItem = day.timelineItems.first { "\($0.type)" == kind } }
        }
        if let w = TownPage.argument("-TownSaid") { appState.askStart = .said(w) }
        if let f = TownPage.argument("-TownPicture"), let d = (try? Data(contentsOf: URL(fileURLWithPath: f))).flatMap({ AskPicture.prepared($0) }) { appState.askStart = .picture(d, "") }
        #endif
        #if DEBUG && os(macOS)
        TownShot.ifAsked()
        #endif
    }

    private var revision: [Int] {
        [TimelineRevision.tasks(tasks), TimelineRevision.instances(instances), TimelineRevision.events(calendar.items(for: date)),
         TimelineRevision.eventNotes(eventNotes), focus.count, routines.count, Int(date.timeIntervalSince1970), appState.domainFilter.hashValue]
    }

    private func rebuild() {
        day.buildTimeline(tasks: tasks, routines: routines, instances: instances, date: date, domainFilter: appState.domainFilter,
                          eventItems: calendar.items(for: date) ?? [], eventNotes: eventNotes, focus: focus, userId: auth.currentUser?.id)
        widgetsPending?.cancel()
        widgetsPending = Task {
            try? await Task.sleep(for: .seconds(2))
            guard !Task.isCancelled else { return }
            widgetsPending = nil
            publish()
        }
    }

    private func rebuildSoon() {
        pending?.cancel()
        pending = Task {
            try? await Task.sleep(for: .milliseconds(150))
            if !Task.isCancelled { rebuild() }
        }
    }

    /// Reminders, the Lock Screen and the widgets: told once things have settled.
    private func publish() {
        NotificationManager.reconcile(tasks)
        #if os(iOS)
        NextUpActivity.sync(items: day.schedule, isToday: appState.isToday)
        DayFeed.publish(tasks: tasks, routines: routines, instances: instances, eventNotes: eventNotes, focus: focus,
                        userId: auth.currentUser?.id, date: date, isToday: appState.isToday)
        #endif
    }

    // MARK: Narrow: your day

    private var narrowFrame: some View {
        TabView(selection: Binding(get: { page }, set: { page = $0; picked = true })) {
            ForEach([TownPage.today, .week, .later, .town]) { p in
                narrow(p).tabItem { Label(p == .week ? "Week" : p.rawValue, systemImage: p.icon) }.tag(p)
            }
        }
        .tint(page == .today && Self.parkToday ? Color.white : Color.townGreen)
    }

    @ViewBuilder private func narrow(_ p: TownPage) -> some View {
        if p == .town {
            townPane.background(Color.bgBase.ignoresSafeArea())
        } else if p == .today && Self.parkToday {
            today(split: false).darkTabs()
        } else {
            ScrollView { pageBody(p, wide: false).padding(.horizontal, 18).padding(.top, 8).padding(.bottom, 20) }
                .scrollDismissesKeyboard(.interactively)
                .safeAreaInset(edge: .bottom, spacing: 0) { foot.padding(.horizontal, 12).padding(.vertical, 8).footGround(.bgBase) }
                .overlay(alignment: .topTrailing) {
                    if p != .today && p != .week { HStack(spacing: 6) { TownWhoMenu(people: writer.people); moreButton }.padding(.trailing, 10).padding(.top, 4) }
                }
                .background(Color.bgBase.ignoresSafeArea())
        }
    }

    // MARK: Wide: the town

    private var wideFrame: some View {
        ZStack(alignment: .top) {
            switch page {
            case .town: townPane
            case .routines: NavigationStack { RoutineListView() }.padding(.top, 62)
            case .lists: NavigationStack { ListsView() }.padding(.top, 62)
            case .today where Self.parkToday: today(split: size.width > size.height)
            default:
                ScrollView {
                    pageBody(page, wide: true)
                        .frame(maxWidth: page == .week ? 1180 : 720, alignment: .leading)
                        .padding(.horizontal, 28).padding(.top, 78).padding(.bottom, 24)
                        .frame(maxWidth: .infinity)
                }
                .safeAreaInset(edge: .bottom, spacing: 0) { foot.frame(maxWidth: 620).padding(12).frame(maxWidth: .infinity).footGround(.bgBase) }
            }
            topBar
        }
    }

    private var topBar: some View {
        HStack(spacing: 10) {
            ScrollView(.horizontal) {
                HStack(spacing: 2) {
                    ForEach(TownPage.all(in: appState.edition)) { p in
                        Button { page = p; picked = true; building = nil; room = nil } label: {
                            Text(p.rawValue).font(.bodyMediumBold)
                                .foregroundStyle(page == p ? Color.townNight : .white)
                                .padding(.horizontal, 13).frame(height: 36)
                                .background(page == p ? Color.white : .clear, in: Capsule())
                                .contentShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(page == p ? .isSelected : [])
                    }
                }
                .padding(4)
            }
            .scrollIndicators(.hidden).scrollBounceBehavior(.basedOnSize, axes: .horizontal)
            .background(Color.townNight, in: Capsule())
            .fixedSize(horizontal: size.width > 700, vertical: true)
            Spacer(minLength: 0)
            TownWhoMenu(people: writer.people)
            moreButton
        }
        .padding(.horizontal, 16).padding(.top, 10)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    }

    private var moreButton: some View {
        Button { showMore = true } label: {
            Image(systemName: "ellipsis").font(.system(size: 17, weight: .semibold)).foregroundStyle(Color.townNight)
                .frame(width: 44, height: 44).background(Color.bgElevated, in: Circle())
                .overlay(Circle().strokeBorder(Color.cardBorder, lineWidth: 1))
        }
        .buttonStyle(.plain).accessibilityLabel("More")
    }

    /// The picture and what it's about: side by side in a roomy window, one under the other in an
    /// upright one, and over its foot in a short, wide one (the Duo open on its side).
    @ViewBuilder private var townPane: some View {
        let notes = notes
        if !wide && building == nil {
            phoneTown(notes)
        } else if roomy {
            HStack(spacing: 0) {
                picture(notes, bottom: 78).overlay(alignment: .bottom) { foot.frame(maxWidth: 620).padding(12) }
                Rectangle().fill(Color.cardBorder).frame(width: 1).ignoresSafeArea()
                ScrollView { side(notes).padding(.horizontal, 18).padding(.top, 12).padding(.bottom, 24) }
                    .frame(width: 400).background(Color.bgBase.ignoresSafeArea())
            }
        } else if size.height > size.width {
            VStack(spacing: 0) {
                picture(notes, bottom: 0)
                    .frame(height: building == nil ? size.width * 0.41 + top + 14 : min(size.height * 0.5, size.width * 0.56 + inTop))
                ScrollView { side(notes).padding(.horizontal, 18).padding(.top, 14).padding(.bottom, 20) }
                    .scrollDismissesKeyboard(.interactively)
                    .background(Color.bgBase)
                    .safeAreaInset(edge: .bottom, spacing: 0) { foot.frame(maxWidth: 620).padding(.horizontal, 12).padding(.vertical, 8) }
            }
        } else {
            // Inside a building its name card sits over the foot: the rooms stay clear of it.
            picture(notes, bottom: building != nil && room == nil ? 138 : 78).overlay(alignment: .bottom) {
                VStack(spacing: 8) {
                    if let building { drawer(notes, building) }
                    foot.frame(maxWidth: 620)
                }
                .padding(12)
            }
        }
    }

    /// Kept clear at the top of the picture: the headline over the town, the way back inside.
    private var top: CGFloat { wide ? (size.height > size.width ? 140 : 112) : 104 }
    private var inTop: CGFloat { wide ? 62 : 52 }

    private func picture(_ notes: TownNotes, bottom: CGFloat, fill: Bool = false) -> some View {
        TownView(notes: notes, week: week, building: $building, room: $room, clear: (building == nil ? top : inTop, bottom),
                 onOpen: { opened = $0 }, onDrop: drop, onControl: map.mine.controlRoomURL == nil ? nil : { showControl = true }, fill: fill,
                 trips: building == "station" ? trips(notes) : [])
            .overlay(alignment: .topLeading) {
                Group { if building == nil { headline(notes) } else { wayBack } }
                    .padding(.horizontal, 18).padding(.top, wide ? 62 : 8)
            }
    }

    private func headline(_ notes: TownNotes) -> some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 1) {
                Text(notes.headline(week: week)).font(.custom("CrimsonPro-SemiBold", size: wide ? 28 : 23)).foregroundStyle(.white)
                Text(Date().formatted(.dateTime.weekday(.wide).month(.wide).day())).font(.bodyMedium).foregroundStyle(.white)
            }
            .shadow(color: Color.townNight.opacity(0.75), radius: 5)
            .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            Button { withAnimation { week.toggle() } } label: {
                Text(week ? "Next 7 days" : "Today").font(.bodySmallBold).foregroundStyle(Color.townNight)
                    .padding(.horizontal, 12).frame(minHeight: 34).background(.white.opacity(0.92), in: Capsule()).frame(minHeight: 44)
            }
            .buttonStyle(.plain).accessibilityHint("Lights for today, or for the next 7 days")
            if !wide { TownWhoMenu(people: writer.people, onPicture: true) }
            Button { showMap = true } label: {
                Image(systemName: "pencil").font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.townNight)
                    .frame(width: 34, height: 34).background(.white.opacity(0.92), in: Circle()).frame(width: 40, height: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel("Change your map")
        }
    }

    private var wayBack: some View {
        HStack(spacing: 8) {
            back("Town") { room = nil; building = nil }
            if room != nil, let b = building.flatMap({ TownMap.byId[$0] }) { back(b.name) { room = nil } }
        }
    }
    private func back(_ name: String, _ go: @escaping () -> Void) -> some View {
        Button(action: go) {
            Label(name, systemImage: "chevron.left").font(.bodyMediumBold).foregroundStyle(Color.townNight)
                .padding(.horizontal, 14).frame(height: 40).background(.white.opacity(0.95), in: Capsule()).frame(minHeight: 44)
        }
        .buttonStyle(.plain).keyboardShortcut(room == nil ? .cancelAction : nil)
    }

    /// What hangs in the building or room you're in, over the foot of the picture.
    private func drawer(_ notes: TownNotes, _ building: String) -> some View {
        let here = room.map(notes.inside(room:)) ?? notes.inside(building)
        return VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(TownMap.room(room)?.name ?? TownMap.byId[building]?.name ?? "").font(.displayMedium).foregroundStyle(Color.textPrimary)
                Spacer()
                Text(here.isEmpty ? "Nothing here" : "\(here.count)").font(.bodyMedium).foregroundStyle(Color.textSecondary)
            }
            .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 4)
            if room != nil && !here.isEmpty {
                ScrollView { VStack(spacing: 0) { ForEach(here) { TownRow(task: $0.task, showsPlace: room == nil, writer: writer, onOpen: { opened = $0 }) } }.padding(.horizontal, 8).padding(.bottom, 10) }
                    .frame(maxHeight: min(size.height * 0.4, CGFloat(here.count) * 62 + 16))
            } else { Color.clear.frame(height: 8) }
        }
        .frame(maxWidth: 620)
        .background(Color.bgElevated, in: RoundedRectangle(cornerRadius: 18))
        .shadow(color: .black.opacity(0.16), radius: 10, y: 3)
        .frame(maxWidth: .infinity)
    }

    /// Beside the town on a big window: your day, or the place you've walked into.
    @ViewBuilder private func side(_ notes: TownNotes) -> some View {
        if let building {
            let station = building == "station" && (room == nil || Trips.rooms.contains(room ?? ""))
            let going = station ? trips(notes).filter { room == nil || $0.task.place == room } : []
            // A trip unfolds above; it isn't listed again below.
            let here = (room.map(notes.inside(room:)) ?? notes.inside(building)).filter { n in !going.contains { $0.id == n.id } }
            VStack(alignment: .leading, spacing: 0) {
                Text(TownMap.room(room)?.name ?? TownMap.byId[building]?.name ?? "").font(.displayLarge).foregroundStyle(Color.textPrimary).padding(.trailing, writer.people.count > 1 ? 100 : 50)
                if station { stationRoom(notes, going) }
                ForEach(TownNotes.grouped(here), id: \.name) { name, rows in
                    if !rows.isEmpty {
                        TownHeading(text: name, count: rows.count)
                        TownSheet { ForEach(rows) { TownRow(task: $0.task, showsPlace: room == nil, pictured: false, writer: writer, onOpen: { opened = $0 }) } }
                    }
                }
                if here.isEmpty && going.isEmpty { Text("Nothing here. Add something below and it will hang here.").font(.bodyMedium).foregroundStyle(Color.textSecondary).padding(.top, 10) }
            }
        } else if wide { pageBody(.today, wide: false) } else {
            // The phone has Today on its own tab: here, only what's keeping the lights on.
            let hot = notes.hot(week: week)
            VStack(alignment: .leading, spacing: 0) {
                if !hot.isEmpty { TownSheet { ForEach(hot) { TownRow(task: $0.task, showsDay: week, writer: writer, onOpen: { opened = $0 }) } } }
                if hot.isEmpty { Text("All the lights are off.").font(.bodyLarge).foregroundStyle(Color.textSecondary) }
            }
        }
    }

    /// The station working: its board and screens, then each trip and everything it brings with it.
    @ViewBuilder private func stationRoom(_ notes: TownNotes, _ going: [Trip]) -> some View {
        let all = trips(notes)
        let width = min(roomy ? 364 : size.width - 36, 560)
        VStack(alignment: .leading, spacing: 12) {
            if room != "fly" { DepartureBoard(rows: Trips.board(all.filter { !$0.flies }), width: width) }
            if room == "fly" || (room == nil && all.contains(where: \.flies)) { FlightScreen(rows: Trips.board(all.filter(\.flies)), width: width) }
            ForEach(going) { trip in
                // The whole family is away, so everyone's things on those days count, not only yours.
                TripUnfold(trip: trip, all: tasks.filter { domain == nil || $0.context == domain }, writer: writer, onOpen: { opened = $0 }).padding(.top, 12)
            }
        }
        .padding(.top, 10)
    }

    /// A phone: the town fills the screen and swipes sideways; what's lit sits in a sheet over the grass,
    /// pulled up for more (the way Maps does it).
    private func phoneTown(_ notes: TownNotes) -> some View {
        let lit = notes.hot(week: week).count
        let peek: CGFloat = lit == 0 ? 56 : CGFloat(min(3, lit)) * 64 + 22
        let open = sheetUp ? max(peek, size.height * 0.5) : peek
        return ZStack(alignment: .bottom) {
            picture(notes, bottom: peek + 84, fill: true)
            VStack(spacing: 0) {
                Button { withAnimation(.smooth(duration: 0.3)) { sheetUp.toggle() } } label: {
                    Capsule().fill(Color.textTertiary.opacity(0.5)).frame(width: 38, height: 5).frame(maxWidth: .infinity, minHeight: 22).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(sheetUp ? "Show less" : "Show more")
                ScrollView { side(notes).padding(.horizontal, 14).padding(.bottom, 8) }
                    .scrollDisabled(!sheetUp)
                    .scrollDismissesKeyboard(.interactively)
                    .frame(height: open)
                foot.frame(maxWidth: 620).padding(.horizontal, 12).padding(.bottom, 8)
            }
            .background { UnevenRoundedRectangle(topLeadingRadius: 22, topTrailingRadius: 22).fill(Color.bgBase).ignoresSafeArea(edges: .bottom) }
            .shadow(color: .black.opacity(0.16), radius: 10, y: -3)
            .simultaneousGesture(DragGesture(minimumDistance: 16).onEnded { g in
                let dy = g.translation.height
                if abs(dy) > 30 { withAnimation(.smooth(duration: 0.3)) { sheetUp = dy < 0 } }
            })
        }
    }

    // MARK: Pages

    private var foot: some View {
        VStack(spacing: 8) {
            TownToast()
            TownAddBar(when: page == .today ? (appState.isToday ? .today : .later) : page == .week ? .week : page == .town && building == nil ? .today : .later,
                       place: page == .town ? room : nil, writer: writer, talks: appState.edition == .full, onSpeak: appState.edition == .full ? speak : nil,
                       known: { tasks.filter(TownNotes.isOpen).map(\.title) + routines.map(\.name) }, onAsk: { appState.askStart = .said($0) }, onPicture: { appState.askStart = .picture($0, $1) })
        }
        .animation(.easeInOut(duration: 0.2), value: desk.toast)
    }

    private var speak: (() -> Void)? {
        #if os(iOS)
        return { appState.askStart = .listening }
        #else
        return nil
        #endif
    }

    @ViewBuilder private func pageBody(_ p: TownPage, wide: Bool) -> some View {
        switch p {
        case .week:
            TownWeekPage(start: weekStart, tasks: tasks, me: me, domain: domain, who: who, chooser: !self.wide, events: { (calendar.items(for: $0) ?? []).filter { !$0.isFree } }, wide: wide && size.width > 860,
                         writer: writer, onStep: { weekStart = PlanCalendar.addDays(weekStart, 7 * $0) },
                         onDay: { appState.selectedDate = $0; page = .today; picked = true }, onOpen: { opened = $0 })
        case .later:
            TownLaterPage(tasks: tasks, me: me, domain: domain, who: who, writer: writer, onOpen: { opened = $0 })
        default:
            TownDayPage(day: day, date: date, dinner: domain == nil || domain == "family" ? dinners.dinner(on: date) : nil,
                        carried: appState.isToday ? CarriedRoutines.select(routines: routines, instances: instances, today: .now, domain: domain) : [],
                        tasks: Dictionary(uniqueKeysWithValues: tasks.map { ($0.id, $0) }),
                        unfinished: appState.isToday ? late(notes) : [], writer: writer, who: who, chooser: !self.wide, corner: page == .town && roomy ? (writer.people.count > 1 ? 100 : 50) : 0, onStep: { step($0) },
                        onOpen: { opened = $0 }, onItem: { openedItem = $0 })
        }
    }

    #if os(iOS)
    static let parkToday = true
    #else
    static let parkToday = false
    #endif

    /// The day like the kitchen wall: the park with what's next and what to do, the calendar on paper.
    private func today(split: Bool) -> some View {
        TownTodayPage(day: day, date: date, dinner: domain == nil || domain == "family" ? dinners.dinner(on: date) : nil,
                      carried: appState.isToday ? CarriedRoutines.select(routines: routines, instances: instances, today: .now, domain: domain) : [],
                      tasks: Dictionary(uniqueKeysWithValues: tasks.map { ($0.id, $0) }),
                      unfinished: appState.isToday ? late(notes) : [], writer: writer, who: who,
                      calendar: calendar.items(for: date) == nil ? .loading : .ready, split: split,
                      onTalk: talkOpener, onStep: { step($0) }, onToday: { withAnimation { appState.goToToday() } },
                      onOpen: { opened = $0 }, onItem: { openedItem = $0 }) { foot }
            .padding(.top, wide && !split ? 58 : 0)
            .background { if wide && !split { Color.parkNavy.ignoresSafeArea() } }
    }

    private var talkOpener: (() -> Void)? {
        guard appState.edition == .full else { return nil }
        return { openLiveDay() }
    }

    /// A draft left unsaved is still there, on the day it's about.
    private func openLiveDay() {
        if talk.draft != nil, let on = talk.day { appState.selectedDate = on }
        talking = true
    }

    private var liveDay: some View {
        LiveDayPage(talk: talk, services: liveServices, date: date, items: day.timelineItems,
                    places: Dictionary(uniqueKeysWithValues: tasks.compactMap { t in t.place.map { (t.id, $0) } }),
                    dinner: domain == nil || domain == "family" ? dinners.dinner(on: date)?.title : nil,
                    kids: kidDays, onMark: { await markKid($0, $1, $2) },
                    people: DayPerson.of(members, kids: kidDays, me: me?.uuidString.lowercased()), me: me?.uuidString.lowercased(), shelf: shelf,
                    created: Dictionary(routines.map { ($0.id, $0.createdAt) }, uniquingKeysWith: { a, _ in a }), onPlan: { await savePlan($0) },
                    calendar: calendar.items(for: date) == nil ? .loading : .ready, userId: userId,
                    onStep: { step($0) }, onClose: { talking = false })
            .environment(desk)
            .task(id: date) { kidDays = []; await readKids() }
            .task(id: date) {
                #if DEBUG
                if DemoMode.isOn { shelf.demo(away: DemoMode.keptRoutines(routines)); return }
                #endif
                await shelf.load(LiveDaySave(wire: LiveDayServer(), userId: userId), on: PlanCalendar.ymd(date))
            }
    }

    private func savePlan(_ d: KidPlanDraft) async -> LiveDaySave.PlanSave {
        #if DEBUG
        if DemoMode.isOn { for i in kidDays.indices where kidDays[i].id == d.kid.id { kidDays[i].plan = d.tidy }; return .saved }
        #endif
        let went = await LiveDaySave(wire: LiveDayServer(), userId: userId).savePlan(d.kid, d.day, d.tidy, was: d.was)
        if went == .saved { await readKids() }
        return went
    }

    /// The kids' days as saved, for the day being talked through. Unread, they are simply not shown.
    private func readKids() async {
        #if DEBUG
        if DemoMode.isOn { kidDays = DemoMode.liveKids; return }
        #endif
        let on = PlanCalendar.ymd(date)
        let saver = LiveDaySave(wire: LiveDayServer(), userId: userId)
        var kids = LiveKidDay.of(members, home: TownMap.byId["home"]?.rooms ?? [])
        // One that can't be read keeps what was on screen.
        for i in kids.indices { kids[i] = (try? await saver.read(kids[i], on)) ?? kidDays.first { $0.id == kids[i].id } ?? kids[i] }
        guard on == PlanCalendar.ymd(date) else { return }
        kidDays = kids
    }

    private func markKid(_ id: String, _ block: String, _ minutes: Int?) async -> Bool {
        #if DEBUG
        if DemoMode.isOn { for i in kidDays.indices where kidDays[i].id == id { kidDays[i].plan?.marks[block] = minutes }; return true }
        #endif
        guard let kid = kidDays.first(where: { $0.id == id }) else { return false }
        let ok = await LiveDaySave(wire: LiveDayServer(), userId: userId).markHour(kid, PlanCalendar.ymd(date), block, minutes)
        if ok { await readKids() }
        return ok
    }

    private var liveServices: LiveDayTalk.Services {
        #if DEBUG
        if DemoMode.isOn { return DemoMode.liveDay(tasks) }
        #endif
        let member = FamilyMember.current(in: members, authUserId: auth.currentUser?.id)?.id
        let on = date, calendar = calendar, appState = appState
        let saver = LiveDaySave(wire: LiveDayServer(), userId: userId, members: members,
                                startOf: { key in calendar.items(for: on)?.first { $0.eventKey == key }?.startTime })
        return LiveDayTalk.Services(
            talk: { await SymphonyAgent.talk($0, memberId: member, date: $2, note: $1, onDraft: $3) },
            save: { draft in
                // The calendar as it is now, so an appointment somebody has moved isn't moved again.
                if draft.ready.contains(where: { $0.op == "event_move" }) { await calendar.refresh(on, maxAge: 0) }
                return await saver.save(draft)
            },
            undo: { await saver.undo($0) },
            push: { await appState.pushNow?() },
            reload: {
                await appState.resyncNow?()
                await calendar.refresh(on, maxAge: 0)
                await readKids()
                appState.agentWrites += 1
                try? await Task.sleep(for: .milliseconds(300))      // the page gathers up a sync's changes
            })
    }

    /// Dated in the last week and still open: on the list, saying which day it's from.
    private func late(_ notes: TownNotes) -> [SymphonyTask] { notes.notes.filter { $0.late && $0.when == .today }.map(\.task) }

    private func step(_ n: Int) { withAnimation(.easeInOut(duration: 0.2)) { n < 0 ? appState.goToPreviousDay() : appState.goToNextDay() } }

    private func drop(_ id: UUID, _ place: String) {
        guard let t = tasks.first(where: { $0.id == id }) else { return }
        let was = t.place, writer = writer
        withAnimation { writer.hang(t, in: place) }
        desk.say("Now in \(TownMap.label(place) ?? "the town")") { writer.hang(t, in: was) }
    }
}

private extension View {
    /// Light icons over the park's dark foot.
    @ViewBuilder func darkTabs() -> some View {
        #if os(iOS)
        toolbarColorScheme(.dark, for: .tabBar)
        #else
        self
        #endif
    }
}

/// Everything that isn't a page: routines and lists on a phone, whose things to show, settings.
struct TownMore: View {
    @Environment(AppState.self) private var appState
    @Environment(AuthService.self) private var auth
    @AppStorage(TownFace.key) private var town = false
    private var full: Bool { appState.edition == .full }

    var body: some View {
        @Bindable var state = appState
        List {
            #if os(iOS)
            if full { Section { NavigationLink { KidsDayView() } label: { Label("Kids’ day", systemImage: "sun.max") } } }
            #endif
            Section {
                NavigationLink { TownMapEditor() } label: { Label("Your map", systemImage: "map") }
                NavigationLink { TownShare() } label: { Label("Share your map", systemImage: "person.2.badge.plus") }
            } footer: { Text("Choose and name your buildings, and the family you share a map with.") }
            if full { Section {
                NavigationLink { RoutineListView() } label: { Label("Routines", systemImage: "repeat") }
                NavigationLink { ListsView() } label: { Label("Lists", systemImage: "checklist") }
                NavigationLink { ContactListView() } label: { Label("Contacts", systemImage: "person.2") }
            } }
            if full { Section {
                Picker("Show", selection: $state.domainFilter) { ForEach(DomainFilter.allCases) { Text($0 == .all ? "Everything" : $0.rawValue).tag($0) } }
            } }
            Section {
                if full { NavigationLink { CalendarSettingsView() } label: { Label("Calendar", systemImage: "calendar") } }
                NavigationLink { SettingsView() } label: { Label("Settings", systemImage: "gear") }
                if full { Button { town = false } label: { Label("Go back to the old screens", systemImage: "arrow.uturn.backward") } }
            }
            Section { Button("Sign out", role: .destructive) { Task { await auth.signOut() } } }
        }
        .navigationTitle("More")
    }
}

#if DEBUG && os(macOS)
import AppKit

/// Debug: `-TownShot /path.png` photographs the window's own drawing and quits, so the Mac app can
/// be looked at without recording anyone's screen.
enum TownShot {
    @MainActor static func ifAsked() {
        guard let path = TownPage.argument("-TownShot") else { return }
        Task {
            if let w = NSApp.windows.first(where: \.isVisible), let size = TownPage.argument("-WindowSize")?.split(separator: "x").compactMap({ Double($0) }), size.count == 2 {
                w.setContentSize(NSSize(width: size[0], height: size[1]))
            }
            try? await Task.sleep(for: .seconds(4))
            if let w = NSApp.windows.first(where: \.isVisible), let v = (w.attachedSheet ?? w).contentView, let rep = v.bitmapImageRepForCachingDisplay(in: v.bounds) {
                v.cacheDisplay(in: v.bounds, to: rep)
                try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: path))
            }
            exit(0)
        }
    }
}
#endif
