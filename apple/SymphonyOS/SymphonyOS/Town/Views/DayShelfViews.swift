import SwiftUI

/// Whose day to show: tap one or several. Nobody picked means everyone.
struct DayPeopleBar: View {
    let people: [DayPerson]
    @Binding var picked: [String]
    var body: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 7) {
                ForEach(people) { p in
                    let on = picked.contains(p.id)
                    Button { if on { picked.removeAll { $0 == p.id } } else { picked.append(p.id) } } label: {
                        HStack(spacing: 7) {
                            Text(p.initial).font(.dm(14)).foregroundStyle(on ? Color(hex: p.ink) : .white).frame(width: 26, height: 26).background(on ? .white : Color(hex: p.ink), in: Circle())
                            Text(p.name).font(.dm(15)).foregroundStyle(on ? .white : Color.liveInk)
                        }
                        .padding(.leading, 7).padding(.trailing, 13).frame(minHeight: 44)
                        .background(on ? Color(hex: p.ink) : .white, in: Capsule())
                        .overlay { Capsule().strokeBorder(on ? .clear : Color.liveRule) }
                        .opacity(on || picked.isEmpty ? 1 : 0.75)
                    }
                    .accessibilityLabel(p.name).accessibilityAddTraits(on ? .isSelected : []).accessibilityIdentifier("live.who.\(p.name)")
                }
                if !picked.isEmpty {
                    Button("Everyone") { picked = [] }.font(.dm(15)).foregroundStyle(Color.liveJade).padding(.horizontal, 10).frame(minHeight: 44).accessibilityLabel("Show everyone")
                }
            }
            .padding(.horizontal, 14)
        }
        .scrollIndicators(.hidden).buttonStyle(.plain).padding(.vertical, 6)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .accessibilityElement(children: .contain).accessibilityLabel("Show only these people")
    }
}

/// What was hidden or nobody does any more, each one tap from the timeline.
struct DayShelfSheet: View {
    let away: [DaySort.Away]
    let onBring: (DaySort.Away) -> Void
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            List {
                group("You hid these", .hidden, "Bring back")
                group("Routines nobody checks off", .routine, "Show")
                if away.isEmpty { Text("Everything is on the timeline.").foregroundStyle(Color.liveSoft) }
            }
            .navigationTitle("Put away")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
        .presentationDetents([.medium, .large]).preferredColorScheme(.light)
    }
    @ViewBuilder private func group(_ name: String, _ kind: DaySort.Away.Kind, _ verb: String) -> some View {
        let rows = away.filter { $0.kind == kind }
        if !rows.isEmpty {
            Section {
                ForEach(rows) { a in
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(a.title).font(.bodyLarge).fixedSize(horizontal: false, vertical: true)
                            if let n = a.note { Text(n).font(.bodyMedium).foregroundStyle(Color.liveSoft) }
                        }
                        Spacer(minLength: 4)
                        Button(verb) { onBring(a) }.font(.dm(15)).foregroundStyle(Color.liveJade).buttonStyle(.plain).padding(.horizontal, 12).frame(minHeight: 44)
                            .background(Color(hex: 0xEAF4EF), in: Capsule()).accessibilityLabel("\(verb) \(a.title)")
                    }
                }
            } header: { Text(name) } footer: { if kind == .routine { Text("Showing one puts it back for everyone. Nothing here is deleted.") } }
        }
    }
}

/// A kid's goals and prizes by hand (web `KidPlanEdit.tsx`): one part opens at a time, and nothing is
/// saved until Save.
struct KidPlanSheet: View {
    @State private var draft: KidPlanDraft
    let isToday: Bool
    /// Symphony has changes to this plan waiting.
    let drafting: Bool
    let onSave: (KidPlanDraft) async -> LiveDaySave.PlanSave
    @Environment(\.dismiss) private var dismiss
    @State private var open: String?
    @State private var saving = false
    @State private var problem: String?
    @State private var leaving = false

    init(draft: KidPlanDraft, isToday: Bool, drafting: Bool, onSave: @escaping (KidPlanDraft) async -> LiveDaySave.PlanSave) {
        _draft = State(initialValue: draft); self.isToday = isToday; self.drafting = drafting; self.onSave = onSave
    }

    var body: some View {
        NavigationStack {
            List {
                if drafting { Text("Symphony has changes to this plan waiting. Save or undo those first, then change the plan here.").font(.bodyLarge) }
                else if draft.plan.blocks.isEmpty { start } else { parts }
            }
            .navigationTitle("\(draft.kid.name)’s goals and prizes")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { if draft.dirty { leaving = true } else { dismiss() } } }
                ToolbarItem(placement: .confirmationAction) { Button(saving ? "Saving…" : "Save", action: save).bold().disabled(!draft.dirty || saving || drafting) }
            }
            .confirmationDialog("Your changes aren’t saved.", isPresented: $leaving, titleVisibility: .visible) {
                Button("Drop them", role: .destructive) { dismiss() }
                Button("Keep changing", role: .cancel) {}
            }
        }
        .interactiveDismissDisabled(draft.dirty).preferredColorScheme(.light).tint(Color.liveJade)
        #if os(macOS)
        .frame(width: 480, height: 620)
        #endif
    }

    private var start: some View {
        Section {
            if let last = draft.before { shape("Same as the day before", last.plan.blocks.sorted { $0.start < $1.start }.prefix(3).map(\.what).joined(separator: ", ") + "…") { draft.begin(.before, now: nil) } }
            shape("A day at home", "Hour by hour until 5:00. Minutes are for the same day.") { draft.begin(.home, now: isToday ? Date() : nil) }
            shape("An evening after an outing", "Minutes are for the next day.") { draft.begin(.evening, now: isToday ? Date() : nil) }
            shape("Empty", "Add each part yourself.") { open = draft.add() }
        } header: { Text("Start from one of these, then change anything") }
    }
    private func shape(_ name: String, _ words: String, _ go: @escaping () -> Void) -> some View {
        Button(action: go) {
            VStack(alignment: .leading, spacing: 3) { Text(name).font(.dm(17)); Text(words).font(.bodyMedium).foregroundStyle(Color.liveSoft) }
                .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var parts: some View {
        Section {
            ForEach($draft.plan.blocks, id: \.id) { $b in
                let mark = draft.marked(b.id), on = open == b.id && mark == nil
                row(b, mark: mark, on: on)
                if on { form($b) }
            }
            Button { open = draft.add() } label: { Label("Add a part", systemImage: "plus").font(.dm(16)).frame(minHeight: 44) }.disabled(draft.plan.blocks.count >= 24)
            if let problem { Text(problem).font(.bodyMediumBold).foregroundStyle(Color(hex: 0x8A2F1B)) }
        } header: { Text("Tap a part to change it") } footer: {
            if draft.was?.marks.isEmpty == false { Text("Parts with a check are already earned, so they stay.") }
        }
    }
    private func row(_ b: LiveKid.Part, mark: Int?, on: Bool) -> some View {
        Button { withAnimation(.easeInOut(duration: 0.2)) { open = on ? nil : b.id } } label: {
            HStack(alignment: .top, spacing: 10) {
                Text(LiveKid.clock(b.start)).font(.dm(15)).foregroundStyle(Color.liveSoft).monospacedDigit().frame(width: 50, alignment: .leading)
                VStack(alignment: .leading, spacing: 2) {
                    Text(b.what.isEmpty ? "New part" : b.what).font(.dm(17))
                    if !on && !b.goal.isEmpty { Text(b.goal).font(.bodyMedium).foregroundStyle(Color.liveSoft) }
                    if !on, b.earns, let prize = b.prize, !prize.isEmpty { Text("Plus: \(prize)").font(.bodyMedium).foregroundStyle(Color.liveJade) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let mark { Label("\(mark) min", systemImage: "checkmark").font(.dm(14)).foregroundStyle(Color.liveJade) }
                else {
                    Text(b.earns ? "\(b.full) min" : "—").font(.dm(14)).foregroundStyle(b.earns ? Color(hex: 0x8A5A10) : .liveSoft)
                    Image(systemName: on ? "chevron.up" : "chevron.down").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.liveSoft).padding(.top, 3)
                }
            }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(mark != nil || saving).accessibilityIdentifier("plan.\(b.what)")
    }
    private func form(_ b: Binding<LiveKid.Part>) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            field("What happens", "Reading", b.what)
            field("What earns it, in \(draft.kid.name)’s words", "I come in when it’s time.", b.goal)
            VStack(alignment: .leading, spacing: 5) {
                Text("Minutes of screen time").font(.bodyMedium).foregroundStyle(Color.liveSoft)
                HStack(spacing: 7) {
                    worth("None", on: !b.wrappedValue.earns) { b.wrappedValue.earns = false }
                    ForEach(KidPlanDraft.worths, id: \.self) { n in worth("\(n)", on: b.wrappedValue.earns && b.wrappedValue.full == n) { b.wrappedValue.earns = true; b.wrappedValue.worth = n == 20 ? nil : n } }
                }
            }
            if b.wrappedValue.earns { field("A prize too, if you like", "I pick the music at dinner.", Binding(get: { b.wrappedValue.prize ?? "" }, set: { b.wrappedValue.prize = $0.isEmpty ? nil : $0 })) }
            HStack {
                DatePicker("Starts", selection: Binding(get: { LiveChange.moment(draft.day, b.wrappedValue.start) ?? Date() }, set: { at in
                    let c = PlanCalendar.calendar.dateComponents([.hour, .minute], from: at)
                    b.wrappedValue.start = String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
                }), displayedComponents: .hourAndMinute).font(.bodyLarge).fixedSize()
                Spacer()
                let id = b.wrappedValue.id
                Button(role: .destructive) { open = nil; draft.plan.blocks.removeAll { $0.id == id } } label: { Label("Remove", systemImage: "trash").font(.dm(15)).frame(minHeight: 44) }.buttonStyle(.borderless)
            }
        }
        .padding(.vertical, 4).disabled(saving)
    }
    private func field(_ name: String, _ hint: String, _ words: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(name).font(.bodyMedium).foregroundStyle(Color.liveSoft)
            TextField(name, text: words, prompt: Text(hint), axis: .vertical).textFieldStyle(.plain).font(.bodyLarge).lineLimit(1...3)
                .padding(.horizontal, 12).padding(.vertical, 11).background(Color.livePaper, in: RoundedRectangle(cornerRadius: 12)).overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(Color(hex: 0xB9C5C0)) }
        }
    }
    private func worth(_ name: String, on: Bool, _ go: @escaping () -> Void) -> some View {
        Button(action: go) {
            Text(name).font(.dm(16)).foregroundStyle(on ? .white : Color.liveJade).frame(maxWidth: .infinity, minHeight: 46).background(on ? Color.liveJade : Color(hex: 0xEAF4EF), in: RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.borderless).accessibilityAddTraits(on ? .isSelected : []).accessibilityLabel(name == "None" ? "No minutes" : "\(name) minutes")
    }

    private func save() {
        if let p = draft.problem { problem = p.words; open = p.at ?? open; return }
        saving = true; problem = nil
        Task {
            let went = await onSave(draft)
            saving = false
            switch went {
            case .saved: dismiss()
            case .changed: problem = "Someone changed or marked this plan while you had it open. Close this and open it again to see the newest."
            case .failed: problem = "That didn’t save. Check the connection and try again."
            }
        }
    }
}
