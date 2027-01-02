import SwiftUI

/// Talking through a day (Scott, 2026-12-31; the web's `LiveDay.tsx`): the day as one
/// timeline for everyone, the
/// conversation beside it on the open Duo and under it on a phone, and the timeline moves as the draft
/// changes. Nothing is saved until Save.
struct LiveDayPage: View {
    let talk: LiveDayTalk
    let services: LiveDayTalk.Services
    let date: Date
    let items: [TimelineItem]
    let places: [UUID: String]
    let dinner: String?
    var kids: [LiveKidDay] = []
    /// How one hour of a kid's went, saved at once: kid, part, minutes.
    var onMark: ((String, String, Int?) async -> Bool)?
    /// Whose lines can be picked, and which of them is the person holding the phone.
    var people: [DayPerson] = []
    var me: String?
    var shelf = DayShelf()
    /// When each routine was made: a new one gets time to prove itself.
    var created: [UUID: Date] = [:]
    /// Keeps a kid's plan changed by hand.
    var onPlan: ((KidPlanDraft) async -> LiveDaySave.PlanSave)?
    let calendar: TodayWords.Calendar
    let userId: UUID
    let onStep: (Int) -> Void
    let onClose: () -> Void

    @Environment(\.accessibilityReduceMotion) private var calm
    @State private var words = ""
    @State private var opened: TimelineItem?
    @State private var planning: Planning?
    @State private var shelfOpen = false
    /// The card whose goals and choices are open.
    @State private var shown: Shown?
    private struct Shown: Identifiable { let id: String }
    /// The light they chose, for the day they chose it: "2027-01-02 Dawn".
    @AppStorage("lake.sky") private var skyPick = ""
    private struct Planning: Identifiable { let draft: KidPlanDraft; let drafting: Bool; var id: String { draft.kid.id + draft.day } }
    @State private var saidHeight: CGFloat = 0
    @FocusState private var typing: Bool
    #if os(iOS)
    @State private var ear = LiveEar()
    /// Said while Symphony was thinking or saving: it goes next.
    @State private var waiting = ""
    #endif
    /// The words for a hard minute that were put away, or were already there when the page opened.
    @State private var putAway: Int?

    private static let starters = ["What does the day look like?", "Help me fit something in", "What can wait?"]
    private var isToday: Bool { PlanCalendar.calendar.isDateInToday(date) }
    /// The light outside, unless they chose one today.
    private var sky: LakeDay.Sky {
        let p = skyPick.split(separator: " ")
        return p.count == 2 && p[0] == PlanCalendar.ymd(Date()) ? LakeDay.Sky(rawValue: String(p[1])) ?? .at(Date()) : .at(Date())
    }
    private var ink: LakeInk { LakeInk(lit: sky == .daylight) }
    /// Whose lines are drawn: the family, or just you.
    private var folks: [DayPerson] { people.isEmpty ? [DayPerson(id: me ?? "me", name: "You", kid: false, ink: 0x0A7669)] : people }

    var body: some View {
        let day = talk.held ?? LiveDay.make(day: date, items: sorted.items, draft: talk.draft, places: places, before: talk.before, kids: kids, said: said)
        let whole = MagicDay.make(day, kids: kids, draft: talk.draft, on: ymd)
        let magic = whole.only(Set(shelf.picked), people, me: me)
        GeometryReader { room in
            let beside = room.size.width >= 600 && room.size.width > room.size.height
            if beside {
                HStack(spacing: 0) {
                    picture(day, whole, magic, wide: true, top: room.safeAreaInsets.top)
                    Rectangle().fill(Color.liveRule).frame(width: 1).ignoresSafeArea()
                    conversation(day, room: room.size.height, docked: false)
                        .frame(width: min(390, room.size.width * 0.42))
                        .background(Color.white.ignoresSafeArea())
                }
            } else {
                VStack(spacing: 0) {
                    picture(day, whole, magic, wide: false, top: room.safeAreaInsets.top)
                    conversation(day, room: room.size.height, docked: true)
                        .background {
                            UnevenRoundedRectangle(topLeadingRadius: 22, topTrailingRadius: 22).fill(.white)
                                .shadow(color: .black.opacity(0.14), radius: 12, y: -3).ignoresSafeArea(edges: [.bottom, .horizontal])
                        }
                }
            }
        }
        .background(ink.paper.ignoresSafeArea())
        .foregroundStyle(Color.liveInk)
        // The page keeps its own colours; only the clock and battery above it follow the sky.
        .environment(\.colorScheme, .light)
        .preferredColorScheme(ink.lit ? .light : .dark)
        .sheet(item: $shown) { momentSheet($0.id).environment(\.colorScheme, .light) }
        .sheet(item: $opened) { item in
            OpenedItemSheet(item: item, date: date, userId: userId).safeAreaInset(edge: .bottom) {
                Button { opened = nil; shelf.hide(item, on: ymd) } label: {
                    Label("Hide from timeline", systemImage: "eye.slash").font(.dm(16)).foregroundStyle(Color.liveJade).padding(.horizontal, 18).frame(minHeight: 48)
                        .background(.white, in: Capsule()).overlay { Capsule().strokeBorder(Color(hex: 0xB9C5C0)) }.shadow(color: .black.opacity(0.12), radius: 6, y: 2)
                }
                .buttonStyle(.plain).padding(.bottom, 8).accessibilityHint(item.type == .routine ? "Every time, only for you" : "For this day, only for you")
            }
        }
        .sheet(item: $planning) { p in
            KidPlanSheet(draft: p.draft, isToday: isToday, drafting: p.drafting) { d in
                let went = await onPlan?(d) ?? .failed
                if went == .saved { shelf.say("\(d.kid.name)’s plan is saved."); buzz() }
                return went
            }
        }
        .sheet(isPresented: $shelfOpen) { DayShelfSheet(away: sorted.away) { bringBack($0) } }
        #if os(iOS)
        .onAppear { ear.onSay = { heard($0) } }
        .onDisappear { ear.stop(sending: false) }
        .onChange(of: talk.canTalk) { _, free in
            guard free, !waiting.isEmpty else { return }
            let next = waiting; waiting = ""; heard(next)
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification)) { _ in ear.stop() }
        #endif
        .onAppear { if putAway == nil { putAway = talk.messages.count } }
        .onChange(of: talk.state) { _, now in AccessibilityNotification.Announcement(now).post() }
    }

    private var ymd: String { PlanCalendar.ymd(date) }
    private var sorted: DaySort.Sorted {
        DaySort.sort(items, on: ymd, hidden: shelf.hidden, use: shelf.use, kept: shelf.kept, created: created, touched: { LiveDay.touches($0, talk.draft, on: ymd) })
    }
    private func said(_ routine: UUID, _ title: String) -> SameThing.Said? { SameThing.said(shelf.hidden, routine, title) }
    private func bringBack(_ a: DaySort.Away) {
        let item = items.first { $0.id == a.id }
        shelf.bringBack(a, item, on: ymd, created: item.flatMap { created[$0.entityId] })
    }
    /// Nil on a day that is over, where a plan is history.
    private func plan(_ kid: LiveKidDay) -> (() -> Void)? {
        guard onPlan != nil, ymd >= PlanCalendar.ymd(Date()), talk.saving == .none else { return nil }
        return { planning = Planning(draft: KidPlanDraft(kid, day: ymd), drafting: talk.draft?.ready.contains { $0.kid?.kind == "day" && $0.kid?.kidId == kid.id && $0.kid?.day == ymd } == true) }
    }
    /// The to-dos without a time, for the people picked.
    private func loose(_ day: LiveDay) -> [LiveDay.Loose] {
        guard !shelf.picked.isEmpty else { return day.loose }
        let picked = Set(shelf.picked), by = Dictionary(items.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        return day.loose.filter { l in
            l.tag != nil || !DaySort.about(l.title, named: l.itemId.flatMap { by[$0]?.assignedTo.map { $0.uuidString.lowercased() } } ?? [], people, me: me).isDisjoint(with: picked)
        }
    }

    // MARK: The day

    private func picture(_ day: LiveDay, _ whole: MagicDay, _ magic: MagicDay, wide: Bool, top: CGFloat) -> some View {
        let say = sayTo, untimed = loose(day), hung = Array((untimed.filter { $0.tag != nil } + untimed.filter { $0.tag == nil }).prefix(3))
        return VStack(spacing: 0) {
            if let say { hardMinute(say) }
            GeometryReader { g in
                ScrollViewReader { scroll in
                    ScrollView {
                        VStack(spacing: 0) {
                            LakeDayView(date: date, isToday: isToday, moments: LakeDay.moments(whole, people: folks, me: me), lanes: whole.lanes, people: folks, me: me,
                                        picked: Binding(get: { shelf.picked }, set: { shelf.picked = $0 }), lanterns: hung, sky: sky,
                                        top: say == nil ? top : 0, width: g.size.width,
                                        onSky: { skyPick = "\(PlanCalendar.ymd(Date())) \($0.rawValue)" }, onTap: tap,
                                        onLantern: { l in l.itemId.flatMap { id in items.first { $0.id == id } }.map { item in { if talk.saving != .saving { opened = item } } } })
                            below(day, rest: untimed.filter { l in !hung.contains { $0.id == l.id } })
                        }
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .onChange(of: magic) { was, now in
                        guard talk.draft != nil, let id = now.changed(since: was) else { return }
                        // Once the keyboard is away and the cards are where they are going.
                        Task {
                            try? await Task.sleep(for: .milliseconds(450))
                            if calm { scroll.scrollTo(id, anchor: .center) } else { withAnimation(.easeInOut(duration: 0.7)) { scroll.scrollTo(id, anchor: .center) } }
                        }
                    }
                    // Again once the kids' days are in: what is happening now may be theirs.
                    .task(id: "\(PlanCalendar.ymd(date)) \(magic.lanes.count) \(calendar == .loading)") { await showNow(scroll) }
                }
            }
            .ignoresSafeArea(edges: say == nil ? .top : [])
            .overlay(alignment: .top) { bar }
            if let s = shelf.said { told(s) }
            noPlan(magic.lanes)
            minutesBar(magic.lanes)
        }
        .animation(calm ? nil : .easeInOut(duration: 0.25), value: shelf.said?.words)
        .accessibilityElement(children: .contain).accessibilityLabel("The day")
    }

    /// The way back, whether it is saved, and the days either side: over the sky, always in reach.
    private var bar: some View {
        HStack(spacing: 8) {
            back(short: true)
            Spacer(minLength: 4)
            pill
            if talk.draft == nil && talk.saving == .none { arrows }
        }
        .buttonStyle(.plain).foregroundStyle(.white).padding(.horizontal, 12).padding(.top, 4)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }

    /// A card with goals, minutes or a choice opens them; a plain one opens its details.
    private func tap(_ m: LakeDay.Moment) {
        let c = m.row.card
        if m.row.parts.isEmpty, m.row.screen == nil, c.standsFor == nil, c.maybe == nil, let id = c.itemId, canOpen(id) { open(id) } else { shown = Shown(id: m.id) }
    }
    private func momentSheet(_ id: String) -> some View {
        let day = talk.held ?? LiveDay.make(day: date, items: sorted.items, draft: talk.draft, places: places, before: talk.before, kids: kids, said: said)
        let whole = MagicDay.make(day, kids: kids, draft: talk.draft, on: ymd)
        return VStack(spacing: 0) {
            HStack {
                Spacer()
                Button("Close") { shown = nil }.font(.dm(16)).foregroundStyle(Color.liveJade).padding(.horizontal, 16).frame(minHeight: 48)
            }
            ScrollView {
                if let r = whole.rows.first(where: { $0.id == id }) {
                    MagicDayView(day: MagicDay(sections: [.init(period: .of(r.card.start), items: [.row(r)])], lanes: whole.lanes), wide: false, isToday: isToday, opens: canOpen,
                                 onOpen: { id in
                                     let item = items.first { $0.id == id }
                                     shown = nil
                                     Task { try? await Task.sleep(for: .milliseconds(500)); opened = item }
                                 },
                                 onPair: talk.saving == .none ? { shelf.tell($0, $1); shown = nil } : nil, onMark: marker)
                        .padding(.horizontal, 14).padding(.bottom, 20)
                } else {
                    Text("This is no longer on the day.").font(.bodyLarge).foregroundStyle(Color.liveSoft).padding(20)
                }
            }
        }
        .background(Color.livePaper.ignoresSafeArea()).foregroundStyle(Color.liveInk)
        .presentationDetents([.medium, .large]).presentationDragIndicator(.visible)
    }

    /// Under the lake: what else is changing, and what is put away.
    @ViewBuilder private func below(_ day: LiveDay, rest: [LiveDay.Loose]) -> some View {
        let away = sorted.away.count
        if calendar == .loading || !rest.isEmpty || !day.kids.isEmpty || !day.also.isEmpty || dinner != nil || away > 0 {
            VStack(alignment: .leading, spacing: 10) {
                if calendar == .loading { quiet("Reading your calendar…") }
                if !rest.isEmpty { list("Also any time", rest.map { ($0.id, $0.title, $0.tag, $0.done, $0.itemId) }) }
                ForEach(day.kids) { kidNote($0) }
                if !day.also.isEmpty { list("Also changing", day.also.map { ($0.id, $0.title, $0.where_, false, nil) }) }
                if let dinner {
                    (Text("Dinner  ").font(.dm(16)) + Text(dinner).font(.bodyLarge)).padding(.top, 6)
                }
                if away > 0 {
                    Button { shelfOpen = true } label: { Label("\(away) put away", systemImage: "archivebox").font(.dm(15)).foregroundStyle(Color.liveSoft).frame(minHeight: 44).contentShape(Rectangle()) }
                        .buttonStyle(.plain).accessibilityIdentifier("live.away")
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 8).frame(maxWidth: 560, alignment: .leading)
            .background(Color.livePaper, in: RoundedRectangle(cornerRadius: 20))
            .overlay { RoundedRectangle(cornerRadius: 20).strokeBorder(Color.liveRule.opacity(ink.lit ? 1 : 0)) }
            .padding(.horizontal, 14).padding(.top, 10).padding(.bottom, 24)
        }
    }

    /// Opened part-way through the day: start at now, not at breakfast.
    private func showNow(_ scroll: ScrollViewProxy) async {
        try? await Task.sleep(for: .milliseconds(600))
        guard !Task.isCancelled, isToday, talk.messages.isEmpty, let id = nowRow else { return }
        if calm { scroll.scrollTo(id, anchor: .center) } else { withAnimation(.easeInOut(duration: 0.6)) { scroll.scrollTo(id, anchor: .center) } }
    }
    /// What is happening, or the last thing that began, once the morning's first things are over.
    private var nowRow: String? {
        let day = LiveDay.make(day: date, items: sorted.items, draft: talk.draft, places: places, before: talk.before, kids: kids, said: said)
        let rows = MagicDay.make(day, kids: kids, draft: talk.draft, on: PlanCalendar.ymd(date)).rows, begun = rows.filter { $0.card.start <= Date() }
        return begun.count > 2 ? begun.last?.id : nil
    }
    @ViewBuilder private func minutesBar(_ lanes: [MagicDay.Lane]) -> some View {
        if !lanes.isEmpty && !typing {
            let ask: ((String) -> Void)? = isToday && talk.canTalk ? { hardMoment($0) } : nil
            KidMinutesBar(lanes: lanes, onEdit: lanes.contains { plan($0.kid) != nil } ? { plan($0)?() } : nil, onHard: ask)
        }
    }
    /// A kid picked who has no plan that day: two ways to one.
    @ViewBuilder private func noPlan(_ lanes: [MagicDay.Lane]) -> some View {
        let has = Set(lanes.map(\.kid.id))
        if !typing, let kid = shelf.picked.reversed().compactMap({ id in kids.first { $0.id == id } }).first(where: { !has.contains($0.id) }), let set = plan(kid) {
            VStack(alignment: .leading, spacing: 8) {
                Text("\(kid.name) has no path to screen time \(isToday ? "today" : "on this day") yet.").font(.bodyLarge).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 8) {
                    Button { say("Plan \(kid.name)’s \(isToday ? "day, from now on" : "day"): the times screen time can be earned, what earns it each time, and when to use it.") } label: {
                        Text("Ask Symphony").font(.dm(15)).foregroundStyle(.white).padding(.horizontal, 14).frame(minHeight: 44).background(Color.liveKid, in: Capsule())
                    }
                    .disabled(!talk.canTalk)
                    Button(action: set) { Text("Set it up myself").font(.dm(15)).foregroundStyle(Color.liveKid).padding(.horizontal, 14).frame(minHeight: 44).background(Color.liveKidPale, in: Capsule()) }
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 14).padding(.vertical, 9).frame(maxWidth: .infinity, alignment: .leading)
            .background(.white).overlay(alignment: .top) { Rectangle().fill(Color.liveRule).frame(height: 1) }
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        }
    }
    private func told(_ s: (words: String, undo: (() -> Void)?)) -> some View {
        HStack(spacing: 10) {
            Text(s.words).font(.bodyMediumBold).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            if let undo = s.undo { Button("Undo") { shelf.hush(); undo() }.font(.dm(16)).padding(.horizontal, 12).frame(minHeight: 44).background(.white.opacity(0.18), in: Capsule()) }
        }
        .buttonStyle(.plain).foregroundStyle(.white).padding(.horizontal, 14).padding(.vertical, 6).frame(minHeight: 48).background(Color.liveInk)
        .onAppear { AccessibilityNotification.Announcement(s.words).post() }
        .transition(.move(edge: .bottom).combined(with: .opacity))
    }
    private func canOpen(_ id: String) -> Bool { talk.saving != .saving && items.contains { $0.id == id } }
    private func open(_ id: String) { opened = items.first { $0.id == id } }
    private var marker: ((MagicDay.Part, Int?) async -> Bool)? { talk.saving == .none && onMark != nil ? { await mark($0, $1) } : nil }
    private func hardMoment(_ name: String) { say("\(name) is having a hard moment right now. What do I do and say?") }
    private func mark(_ p: MagicDay.Part, _ minutes: Int?) async -> Bool {
        guard let onMark else { return false }
        let ok = await onMark(p.kidId, p.block.id, minutes)
        if ok { buzz() }
        return ok
    }

    /// The newest answer's words for a kid, until put away or the next answer.
    private var sayTo: SayTo? {
        guard let last = talk.messages.last, last.role == "assistant", talk.messages.count > putAway ?? 0 else { return nil }
        return SayTo(last.content)
    }
    private func hardMinute(_ say: SayTo) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Say to \(say.name)").font(.dm(16)).opacity(0.85)
            Text(say.words).font(.serif(28)).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            Button { putAway = talk.messages.count } label: {
                Text("Done").font(.dm(17)).foregroundStyle(Color.liveKid).padding(.horizontal, 24).frame(minHeight: 48).background(.white, in: Capsule())
            }
            .buttonStyle(.plain)
        }
        .foregroundStyle(.white).padding(.horizontal, 20).padding(.vertical, 16)
        .frame(maxWidth: .infinity, alignment: .leading).background(Color.liveKid)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .accessibilityElement(children: .contain).accessibilityIdentifier("live.sayTo")
    }

    private func kidNote(_ k: LiveKid.Note) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(k.title).font(.serif(22)).padding(.top, 14).accessibilityAddTraits(.isHeader)
            ForEach(Array(k.lines.enumerated()), id: \.offset) { _, l in Text(l).font(.bodyLarge).fixedSize(horizontal: false, vertical: true) }
            if k.hidden { Text("Only for you. They never see this.").font(.bodyMedium).foregroundStyle(Color.liveSoft) }
        }
    }

    private func back(short: Bool) -> some View {
        Button(action: onClose) {
            Group { if short { Image(systemName: "chevron.left").frame(width: 44) } else { Label("Today page", systemImage: "chevron.left").padding(.horizontal, 14) } }
                .font(.dm(16)).frame(height: 44).background(.black.opacity(0.42), in: Capsule())
        }
        .disabled(talk.saving == .saving).accessibilityLabel("Today page")
    }
    private var arrows: some View {
        ForEach([(-1, "chevron.left", "Previous day"), (1, "chevron.right", "Next day")], id: \.0) { by, icon, name in
            Button { onStep(by) } label: { Image(systemName: icon).font(.system(size: 17, weight: .bold)).frame(width: 44, height: 44).background(.black.opacity(0.42), in: Circle()) }
                .disabled(talk.draft != nil || talk.saving != .none || talk.busy)
                .opacity(talk.draft != nil ? 0.45 : 1)
                .accessibilityLabel(name)
        }
    }
    private var pill: some View {
        Text(talk.state).font(.dm(15)).foregroundStyle(talk.draft == nil ? Color.liveJade : Color(hex: 0x824609)).lineLimit(1)
            .padding(.horizontal, 13).frame(minHeight: 34).background(.white, in: Capsule())
            .accessibilityIdentifier("live.state")
    }
    private func quiet(_ text: String) -> some View { Text(text).font(.bodyLarge).foregroundStyle(Color.liveSoft).padding(.vertical, 8) }

    @ViewBuilder private func tappable<V: View>(_ id: String?, @ViewBuilder _ label: () -> V) -> some View {
        if let item = id.flatMap({ id in items.first { $0.id == id } }) {
            Button { opened = item } label: { label().contentShape(Rectangle()) }.buttonStyle(.plain).disabled(talk.saving == .saving)
        } else { label() }
    }

    private func list(_ name: String, _ rows: [(id: String, title: String, tag: String?, done: Bool, item: String?)]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(name).font(.serif(22)).padding(.top, 14).padding(.bottom, 4).accessibilityAddTraits(.isHeader)
            ForEach(rows, id: \.id) { r in
                tappable(r.item) {
                    HStack(spacing: 10) {
                        Text(r.title).font(.dm(16)).strikethrough(r.done).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                        if let t = r.tag { LiveTag(text: t, clash: false) }
                    }
                    .opacity(r.done ? 0.6 : 1)
                    .padding(.vertical, 6).frame(minHeight: 44)
                }
                .overlay(alignment: .top) { Rectangle().fill(Color.liveRule).frame(height: 1) }
            }
        }
    }

    // MARK: The conversation

    private func conversation(_ day: LiveDay, room: CGFloat, docked: Bool) -> some View {
        let said = docked ? Array(talk.messages.suffix(2)) : talk.messages
        return VStack(alignment: .leading, spacing: 10) {
            if !docked || !talk.messages.isEmpty {
                HStack {
                    Text("Symphony").font(.serif(docked ? 20 : 25)).accessibilityAddTraits(.isHeader)
                    Spacer()
                    if !talk.messages.isEmpty {
                        Button("New talk") { talk.newTalk() }.font(.dm(15)).foregroundStyle(Color.liveJade).buttonStyle(.plain).frame(minHeight: 44).disabled(!talk.canTalk)
                    }
                }
            }
            ScrollViewReader { scroll in
                ScrollView {
                    VStack(alignment: .leading, spacing: 10) {
                        if talk.messages.isEmpty && !talk.busy { starting(docked: docked) }
                        ForEach(Array(said.enumerated()), id: \.offset) { _, m in bubble(m) }
                        // It spoke of a routine the timeline doesn't show: one tap shows it.
                        if !talk.busy, let last = talk.messages.last, last.role == "assistant" {
                            ForEach(DaySort.away(in: last.content, sorted.away)) { a in
                                Button { bringBack(a) } label: {
                                    Label("Show “\(DaySort.short(a.title))” on the timeline", systemImage: "eye").font(.dm(15)).foregroundStyle(Color.liveJade)
                                        .padding(.horizontal, 14).frame(minHeight: 44).background(Color(hex: 0xEAF4EF), in: Capsule())
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        if talk.readHere { readHere }
                        if talk.busy { HStack(spacing: 8) { ProgressView(); Text("Thinking…").font(.bodyMedium).foregroundStyle(Color.liveSoft) } }
                        if let p = talk.problem ?? talk.beyondPhone {
                            Text(p).font(.bodyMediumBold).foregroundStyle(Color(hex: 0x8A2F1B)).fixedSize(horizontal: false, vertical: true)
                        }
                        Color.clear.frame(height: 1).id("end")
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { saidHeight = $0 }
                }
                .scrollBounceBehavior(.basedOnSize)
                .frame(height: docked ? min(saidHeight, max(70, room * 0.56 - 190)) : nil)
                .onChange(of: "\(talk.messages.count)\(talk.busy)\(talk.problem ?? "")") { _, _ in withAnimation { scroll.scrollTo("end", anchor: .bottom) } }
            }
            if talk.draft != nil || talk.receipt != nil { actions(day) }
            if talk.saving != .saving, let tablets = talk.draft?.tablets, !tablets.isEmpty {
                Text("Save also puts \(tablets.map { "\($0)’s" }.formatted(.list(type: .and))) changes on their tablet, in the words shown.")
                    .font(.bodyMedium).foregroundStyle(Color.liveSoft).fixedSize(horizontal: false, vertical: true)
            }
            composer
        }
        .padding(.horizontal, 16).padding(.top, docked ? 12 : 14).padding(.bottom, 10)
    }

    /// Under an answer the phone read by itself: it cost nothing, and Symphony can still be asked.
    private var readHere: some View {
        HStack(spacing: 10) {
            Text("NO AI USED").font(.dm(12)).fontWeight(.bold).kerning(0.6).foregroundStyle(Color.liveJade)
                .padding(.horizontal, 9).padding(.vertical, 3).overlay(Capsule().stroke(Color.liveJade, lineWidth: 1))
                .accessibilityLabel("No AI used").accessibilityIdentifier("live.free")
            Button("Ask Symphony instead") { Task { _ = await talk.askInstead(about: date, with: services) } }
                .font(.dm(15)).foregroundStyle(Color.liveJade).buttonStyle(.plain).frame(minHeight: 44).disabled(!talk.canTalk)
        }
    }

    @ViewBuilder private func starting(docked: Bool) -> some View {
        Text("Tell me about the day. It changes as we talk, and nothing is saved until you say so.")
            .font(.bodyLarge).foregroundStyle(Color.liveSoft).fixedSize(horizontal: false, vertical: true)
        let buttons = ForEach(Self.starters, id: \.self) { s in
            Button { say(s) } label: {
                Text(s).font(.dm(15)).foregroundStyle(Color.liveJade).padding(.horizontal, 14).frame(minHeight: 44)
                    .background(Color(hex: 0xEAF4EF), in: Capsule())
            }
            .buttonStyle(.plain)
        }
        // On a phone they run sideways, so the day keeps its room.
        if docked { ScrollView(.horizontal) { HStack(spacing: 8) { buttons } }.scrollIndicators(.hidden) } else { buttons }
    }

    private func bubble(_ m: SymphonyAgent.Message) -> some View {
        let mine = m.role == "user"
        let text = (try? AttributedString(markdown: m.content, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(m.content)
        return Text(text).font(.bodyLarge).foregroundStyle(mine ? .white : Color.liveInk).textSelection(.enabled)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 14).padding(.vertical, 10)
            .background(mine ? Color.liveJade : Color(hex: 0xF0F3EF), in: RoundedRectangle(cornerRadius: 17))
            .padding(mine ? .leading : .trailing, 26)
            .frame(maxWidth: .infinity, alignment: mine ? .trailing : .leading)
            .accessibilityLabel("\(mine ? "You" : "Symphony"): \(m.content)")
    }

    private func actions(_ day: LiveDay) -> some View {
        HStack(spacing: 8) {
            if talk.draft != nil {
                Button { Task { await talk.save(drawn: day, with: services); if talk.receipt != nil { buzz() } } } label: {
                    Text(talk.saving == .saving ? "Saving…" : talk.saving == .unknown ? "Check save" : "Save the day").font(.dm(17)).foregroundStyle(.white)
                        .lineLimit(1).minimumScaleFactor(0.75)
                        .frame(maxWidth: .infinity, minHeight: 48).background(Color.liveJade, in: RoundedRectangle(cornerRadius: 14))
                }
                .disabled(!talk.canSave).opacity(talk.canSave ? 1 : 0.5)
            }
            quietButton("Undo") { Task { await talk.undo(drawn: day, with: services) } }.disabled(!talk.canUndo).opacity(talk.canUndo ? 1 : 0.5)
            if talk.draft != nil {
                let can = !talk.busy && (talk.saving == .none || talk.saving == .stuck)
                quietButton("Start over") { talk.startOver() }.disabled(!can).opacity(can ? 1 : 0.5)
            } else { Spacer(minLength: 0) }
        }
        .buttonStyle(.plain)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }
    private func quietButton(_ name: String, _ go: @escaping () -> Void) -> some View {
        Button(action: go) {
            Text(name).font(.dm(16)).lineLimit(1).minimumScaleFactor(0.75).padding(.horizontal, 13).frame(minHeight: 48)
                .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(Color(hex: 0xB9C5C0), lineWidth: 1.5) }.contentShape(Rectangle())
        }
    }

    private var composer: some View {
        VStack(alignment: .leading, spacing: 6) {
            #if os(iOS)
            if let p = ear.problem { Text(p).font(.bodySmall).foregroundStyle(Color.liveSoft) }
            #endif
            HStack(alignment: .bottom, spacing: 8) {
                field
                    .padding(.horizontal, 15).padding(.vertical, 12)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 24))
                    .overlay { RoundedRectangle(cornerRadius: 24).strokeBorder(Color(hex: 0xB9C5C0), lineWidth: 1.5) }
                #if os(iOS)
                Button { if ear.listening { ear.stop() } else { typing = false; Task { await ear.start() } } } label: {
                    round(ear.listening ? "stop.fill" : "mic.fill", fill: ear.listening ? Color.amberStrong : Color(hex: 0xEAF4EF), ink: ear.listening ? .white : .liveJade)
                }
                .disabled(!talk.canTalk && !ear.listening).accessibilityLabel(ear.listening ? "Stop listening" : "Start talking")
                #endif
                #if os(iOS)
                let spoken = ear.listening && !ear.live.isEmpty
                #else
                let spoken = false
                #endif
                let ready = spoken || talk.canTalk && !words.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                Button { spoken ? sendSpoken() : say(words) } label: { round("arrow.up", fill: .liveJade, ink: .white) }
                    .disabled(!ready).opacity(ready ? 1 : 0.4).accessibilityLabel("Send")
            }
            .buttonStyle(.plain)
        }
    }
    private func sendSpoken() {
        #if os(iOS)
        ear.send()
        #endif
    }
    /// While the microphone is open it shows what was heard; a pause sends it.
    @ViewBuilder private var field: some View {
        #if os(iOS)
        if ear.listening {
            Text(ear.live.isEmpty ? "Listening. A pause sends it." : ear.live).font(.bodyLarge).foregroundStyle(ear.live.isEmpty ? Color.liveSoft : .liveInk)
                .lineLimit(4).truncationMode(.head).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        } else { typed }
        #else
        typed
        #endif
    }
    private var typed: some View {
        TextField("Say or type anything", text: $words, axis: .vertical).textFieldStyle(.plain).font(.bodyLarge).lineLimit(1...4).focused($typing)
    }
    private func round(_ symbol: String, fill: Color, ink: Color) -> some View {
        Image(systemName: symbol).font(.system(size: 18, weight: .semibold)).foregroundStyle(ink).frame(width: 48, height: 48).background(fill, in: Circle())
    }

    /// What is on the day, for an entry plain enough to read here (`PlainEntry`). Not for a day gone by.
    private var plain: PlainEntry.Day? {
        guard date >= PlanCalendar.calendar.startOfDay(for: Date()) else { return nil }
        let planned = Set(kids.filter { $0.plan != nil }.map { $0.id.lowercased() })
        let things = items.map { i in
            PlainEntry.Thing(kind: i.type == .task ? .task : i.type == .routine ? .routine : .event, id: i.entityId.uuidString.lowercased(), title: i.title,
                             start: i.isAllDay ? nil : i.startTime, kid: i.assignedTo.contains { planned.contains($0.uuidString.lowercased()) })
        }
        return PlainEntry.Day(ymd: PlanCalendar.ymd(date), things: things, names: people.map(\.name), several: people.count > 1, kidPlan: !planned.isEmpty, now: isToday ? Date() : nil)
    }
    private func say(_ text: String) {
        guard talk.canTalk else { return }
        words = ""
        typing = false
        Task { if await !talk.say(text, about: date, with: services, plain: plain), words.isEmpty { words = text } }
    }
    #if os(iOS)
    /// Heard, not typed: what's typed stays where it is.
    private func heard(_ text: String) {
        guard talk.canTalk else { waiting = "\(waiting) \(text)".trimmingCharacters(in: .whitespaces); return }
        Task { if await !talk.say(text, about: date, with: services, plain: plain), words.isEmpty { words = text } }
    }
    #endif
    private func buzz() {
        #if os(iOS)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        #endif
    }
}
