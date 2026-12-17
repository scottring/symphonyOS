import SwiftUI
import SwiftData

struct RoutineListView: View {
    @Environment(AuthService.self) private var auth
    @Environment(AppState.self) private var appState
    @Environment(\.modelContext) private var modelContext
    @Query(sort: \Routine.name) private var allRoutines: [Routine]
    @State private var showingNewRoutine = false

    var body: some View {
        ZStack {
            Color.bgBase.ignoresSafeArea()

            if filteredRoutines.isEmpty {
                emptyState
            } else {
                List {
                    let active = filteredRoutines.filter { RoutineRules.isActive($0) }
                    let reference = filteredRoutines.filter { !RoutineRules.isActive($0) }

                    if !active.isEmpty {
                        Section("Coming up") {
                            ForEach(active, id: \.id) { routine in
                                NavigationLink {
                                    RoutineDetailView(routine: routine)
                                } label: {
                                    RoutineRow(routine: routine)
                                }
                            }
                            .onDelete { offsets in
                                for offset in offsets {
                                    modelContext.queueSync(table: "routines", recordId: active[offset].id, type: "delete")
                                    modelContext.delete(active[offset])
                                }
                                try? modelContext.save()
                            }
                        }
                    }

                    if !reference.isEmpty {
                        Section("Resting") {
                            ForEach(reference, id: \.id) { routine in
                                NavigationLink {
                                    RoutineDetailView(routine: routine)
                                } label: {
                                    RoutineRow(routine: routine)
                                }
                            }
                        }
                    }
                }
                .scrollContentBackground(.hidden)
            }
        }
        .navigationTitle("Routines")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    showingNewRoutine = true
                } label: {
                    Image(systemName: "plus")
                }
            }
        }
        .sheet(isPresented: $showingNewRoutine) {
            if let userId = auth.currentUser?.id {
                NewRoutineSheet(userId: userId)
                    .presentationDetents([.medium, .large])
                    .macBox(height: 420)
            }
        }
    }

    private var filteredRoutines: [Routine] {
        DomainFilterService.filterRoutines(allRoutines, domain: appState.domainFilter)
    }

    private var emptyState: some View {
        VStack(spacing: 16) {
            Image(systemName: "repeat")
                .font(.system(size: 48))
                .foregroundStyle(Color.textLight)
            Text("No Routines")
                .font(.displayMedium)
            Text("Add routines for recurring activities.")
                .font(.bodySmall)
                .foregroundStyle(Color.textSecondary)
        }
    }
}

// MARK: - Routine Row

struct RoutineRow: View {
    let routine: Routine

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "repeat")
                .foregroundStyle(Color.primaryTint)
                .frame(width: 24)

            VStack(alignment: .leading, spacing: 2) {
                Text(routine.name)
                    .font(.bodyMedium)
                    .foregroundStyle(Color.textPrimary)

                HStack(spacing: 6) {
                    Text(RoutineRules.name(of: routine.recurrencePattern))
                        .font(.captionText)
                        .foregroundStyle(Color.textTertiary)

                    if let time = RoutineRules.clock(routine.timeOfDay) {
                        Text(time.formatted(date: .omitted, time: .shortened))
                            .font(.captionText)
                            .foregroundStyle(Color.textSecondary)
                    }

                    if let context = routine.context {
                        ContextBadge(context: context)
                    }
                }
            }
        }
    }
}

// MARK: - New Routine Sheet

struct NewRoutineSheet: View {
    let userId: UUID
    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var pattern = RecurrencePattern(type: "daily")
    @State private var time: String?

    var body: some View {
        NavigationStack {
            Form {
                Section { TextField("Name", text: $name) }
                RoutineWhen(pattern: $pattern, time: $time)
            }
            .formStyle(.grouped)
            .scrollContentBackground(.hidden)
            .background(Color.bgBase)
            .tint(Color.townGreen)
            .navigationTitle("New routine")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") { createRoutine() }
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }

    private func createRoutine() {
        let routine = Routine(
            userId: userId,
            name: name.trimmingCharacters(in: .whitespaces),
            recurrencePattern: pattern
        )
        routine.timeOfDay = time
        // Who can see it rides on the insert (no area or assignee yet: just you).
        routine.scope = ScopeRule.derive(for: routine, members: [])
        modelContext.insert(routine)
        modelContext.queueSync(table: "routines", recordId: routine.id, type: "insert")
        try? modelContext.save()
        dismiss()
    }
}
