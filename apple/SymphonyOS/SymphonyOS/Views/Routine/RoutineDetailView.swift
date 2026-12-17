import SwiftUI
import SwiftData

/// A routine itself, as opposed to one time it comes round (`RoutineOccurrenceSheet`).
struct RoutineDetailView: View {
    @Bindable var routine: Routine
    /// Closes the whole box, when this was opened inside one; without it the way out is Back.
    var onClose: (() -> Void)?

    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \FamilyMember.name) private var familyMembers: [FamilyMember]
    @State private var deleting = false

    var body: some View {
        Form {
            Section {
                TextField("Name", text: $routine.name)
                    .onChange(of: routine.name) { _, _ in markDirty() }
                TextField("Notes", text: Binding(
                    get: { routine.routineDescription ?? "" },
                    set: { routine.routineDescription = $0.isEmpty ? nil : $0; markDirty() }
                ), axis: .vertical)
                .lineLimit(1...6)
            }

            RoutineWhen(
                pattern: Binding(get: { routine.recurrencePattern }, set: { routine.recurrencePattern = $0; markDirty() }),
                time: Binding(get: { routine.timeOfDay }, set: { routine.timeOfDay = $0; markDirty() })
            )

            Section {
                if !familyMembers.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Who does it")
                        ChipFlow(spacing: 8) { ForEach(familyMembers) { person($0) } }
                    }
                    .padding(.vertical, 2)
                }
                Picker("Area", selection: Binding(
                    get: { routine.context },
                    set: { routine.context = $0; ScopeRule.reconcile(routine, members: familyMembers); markDirty() }
                )) {
                    Text("None").tag(Optional<String>.none)
                    Text("Work").tag(Optional("work"))
                    Text("Family").tag(Optional("family"))
                    Text("Personal").tag(Optional("personal"))
                }
            }

            Section {
                Toggle("Resting", isOn: Binding(
                    get: { !RoutineRules.isActive(routine) },
                    set: { routine.visibility = $0 ? "reference" : "active"; routine.pausedUntil = nil; markDirty() }
                ))
            } footer: {
                Text("A resting routine keeps its settings but doesn’t come up.")
            }

            Section {
                Button("Delete routine", role: .destructive) { deleting = true }
                    .foregroundStyle(Color.feedbackRed)
            }
        }
        .formStyle(.grouped)
        .scrollContentBackground(.hidden)
        .background(Color.bgBase)
        .tint(Color.townGreen)
        .navigationTitle("Routine")
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .toolbar {
            if let onClose { ToolbarItem(placement: .confirmationAction) { Button("Close", action: onClose) } }
        }
        .confirmationDialog("Delete \(routine.name)?", isPresented: $deleting, titleVisibility: .visible) {
            Button("Delete routine", role: .destructive, action: delete)
        } message: { Text("It’s removed for everyone who sees it.") }
    }

    private func person(_ member: FamilyMember) -> some View {
        let on = routine.people.contains(member.id)
        return Button {
            routine.setPeople(on ? routine.people.filter { $0 != member.id } : routine.people + [member.id])
            ScopeRule.reconcile(routine, members: familyMembers)
            markDirty()
        } label: {
            Text(member.name.split(separator: " ").first.map(String.init) ?? member.name)
                .font(.bodyMedium)
                .foregroundStyle(on ? Color.white : Color.textPrimary)
                .padding(.horizontal, 14).frame(minHeight: RoutineWhen.tap)
                .background(on ? Color.townGreen : Color.bgElevated, in: Capsule())
                .overlay(Capsule().strokeBorder(on ? Color.clear : Color.textTertiary.opacity(0.5), lineWidth: 1))
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func delete() {
        modelContext.queueSync(table: "routines", recordId: routine.id, type: "delete")
        modelContext.delete(routine)
        try? modelContext.save()
        if let onClose { onClose() } else { dismiss() }
    }

    private func markDirty() {
        routine.updatedAt = Date()
        routine.syncStatus = .pending
        modelContext.queueSync(table: "routines", recordId: routine.id, type: "update")
        try? modelContext.save()
    }
}

/// Which days a routine comes round, and when: the same for a new one and an old one.
struct RoutineWhen: View {
    @Binding var pattern: RecurrencePattern
    @Binding var time: String?

    #if os(macOS)
    static let tap: CGFloat = 32
    #else
    static let tap: CGFloat = 44
    #endif

    var body: some View {
        Section {
            Picker("Repeats", selection: Binding(get: { pattern.type }, set: { if $0 != pattern.type { pattern = RoutineRules.pattern(turning: pattern, into: $0) } })) {
                Text("Every day").tag("daily")
                Text("On certain days").tag("weekly")
                // Rules made elsewhere ("first weekend", "every 3 weeks since last") are named, and kept unless changed.
                if !["daily", "weekly"].contains(pattern.type) { Text(RoutineRules.name(of: pattern)).tag(pattern.type) }
            }
            if pattern.type == "weekly" {
                HStack(spacing: 4) { ForEach(RoutineRules.weekdayKeys, id: \.self) { day($0) } }.padding(.vertical, 2)
            }
            if let n = pattern.interval, n > 1, ["daily", "weekly"].contains(pattern.type) {
                LabeledContent("How often", value: "Every \(n) \(pattern.type == "daily" ? "days" : "weeks")")
            }
            Toggle("At a set time", isOn: Binding(get: { time != nil }, set: { time = $0 ? "09:00" : nil }))
            if time != nil {
                DatePicker("Time", selection: Binding(get: { RoutineRules.clock(time) ?? Date() }, set: { time = RoutineRules.timeOfDay($0) }), displayedComponents: .hourAndMinute)
            }
        }
    }

    private func day(_ key: String) -> some View {
        let i = RoutineRules.weekdayKeys.firstIndex(of: key) ?? 0, on = RoutineRules.isOn(key, in: pattern)
        return Button { pattern = RoutineRules.pattern(pattern, setting: key, on: !on) } label: {
            Text(PlanCalendar.calendar.veryShortStandaloneWeekdaySymbols[i])
                .font(.bodyMediumBold)
                .foregroundStyle(on ? Color.white : Color.textPrimary)
                .frame(width: Self.tap, height: Self.tap)
                .background(on ? Color.townGreen : Color.bgElevated, in: Circle())
                .overlay(Circle().strokeBorder(on ? Color.clear : Color.textTertiary.opacity(0.5), lineWidth: 1))
                .frame(maxWidth: .infinity, minHeight: Self.tap)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(PlanCalendar.calendar.standaloneWeekdaySymbols[i])
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

extension Routine {
    /// Everyone whose routine it is: the whole list when there is one, else the one person.
    var people: [UUID] { assignedToAll?.isEmpty == false ? assignedToAll! : (assignedTo.map { [$0] } ?? []) }
    func setPeople(_ ids: [UUID]) { assignedTo = ids.first; assignedToAll = ids }
}
