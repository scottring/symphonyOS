import SwiftUI
import SwiftData

/// One occurrence of a routine — what a tap on a routine opens on Today. Done,
/// Move this time, Skip this time (web `RoutineMoveButton`, #115), and the way
/// into the routine itself. Every move is for this occurrence only; the
/// routine keeps its schedule.
struct RoutineOccurrenceSheet: View {
    let routine: Routine
    /// The day the occurrence is on (Today's selected date).
    let date: Date
    let completed: Bool

    @Environment(AuthService.self) private var auth
    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss
    @State private var pickingDate = false
    @State private var changing = false
    @State private var pickedDate = Date()

    private var writer: PlanWriter { PlanWriter(context: modelContext, userId: auth.currentUser?.id ?? UUID()) }
    private var key: String { routine.id.uuidString.lowercased() }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    heading

                    TownSheet {
                        actionRow(completed ? "Mark not done" : "Mark done", systemImage: completed ? "arrow.uturn.backward" : "checkmark.circle") {
                            writer.setOccurrence(entityType: "routine", entityId: key, on: date, status: completed ? "pending" : "completed")
                            dismiss()
                        }
                        actionRow("Skip it", systemImage: "circle.slash") {
                            writer.setOccurrence(entityType: "routine", entityId: key, on: date, status: "skipped")
                            dismiss()
                        }
                    }

                    Text("Move it to").font(.bodyMediumBold).foregroundStyle(Color.textSecondary)
                        .padding(.top, 20).padding(.bottom, 8).accessibilityAddTraits(.isHeader)
                    TownSheet {
                        ForEach(Self.targets(from: date), id: \.label) { target in
                            actionRow(target.label, detail: target.day.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day()),
                                      systemImage: "calendar") { move(to: target.day) }
                        }
                        actionRow("Pick a date", systemImage: "calendar.badge.plus") { pickingDate.toggle() }
                        if pickingDate { picker }
                    }
                    Text("This changes only this time. The routine keeps its schedule.")
                        .font(.bodySmall).foregroundStyle(Color.textSecondary).padding(.top, 8)

                    Button { changing = true } label: {
                        row("Change the routine", systemImage: "slider.horizontal.3") {
                            Image(systemName: "chevron.right").font(.captionBold).foregroundStyle(Color.textTertiary)
                        }
                    }
                    .buttonStyle(.plain)
                    .background(Color.bgElevated, in: RoundedRectangle(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.cardBorder, lineWidth: 1))
                    .padding(.top, 20)
                }
                .padding(20)
            }
            .background(Color.bgBase)
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Close") { dismiss() } } }
            .navigationDestination(isPresented: $changing) { RoutineDetailView(routine: routine) { dismiss() } }
            #if DEBUG
            .onAppear { if TownPage.argument("-TownItemEdit") != nil { changing = true } }
            #endif
        }
        .macBox(height: 620)
    }

    /// Which routine this is, and when it was due.
    private var heading: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(routine.name).font(.displayMedium).foregroundStyle(Color.textPrimary).fixedSize(horizontal: false, vertical: true)
            Text([date.formatted(.dateTime.weekday(.wide).month(.wide).day()), RoutineRules.clock(routine.timeOfDay)?.formatted(date: .omitted, time: .shortened)]
                .compactMap { $0 }.joined(separator: ", "))
                .font(.bodyMedium).foregroundStyle(Color.textSecondary)
        }
        .padding(.bottom, 16)
        .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
    }

    private var picker: some View {
        VStack(spacing: 10) {
            DatePicker("Move to", selection: $pickedDate, in: PlanCalendar.addDays(PlanCalendar.day(date), 1)..., displayedComponents: .date)
                .datePickerStyle(.graphical).labelsHidden().tint(Color.townGreen)
            Button { move(to: pickedDate) } label: {
                Text("Move to \(pickedDate.formatted(.dateTime.weekday(.wide).month(.wide).day()))")
                    .font(.bodyMediumBold).foregroundStyle(.white)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .background(Color.townGreen, in: RoundedRectangle(cornerRadius: 12))
            }
            .buttonStyle(.plain)
        }
        .padding(14).sheetRow()
        .onAppear { pickedDate = max(pickedDate, PlanCalendar.addDays(PlanCalendar.day(date), 1)) }
    }

    private func move(to day: Date) {
        writer.moveRoutine(routine, from: date, to: day)
        dismiss()
    }

    private func actionRow(_ title: String, detail: String? = nil, systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            row(title, systemImage: systemImage) {
                if let detail { Text(detail).font(.bodySmall).foregroundStyle(Color.textSecondary) }
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(detail.map { "\(title), \($0)" } ?? title)
        .sheetRow()
    }

    private func row(_ title: String, systemImage: String, @ViewBuilder end: () -> some View) -> some View {
        HStack(spacing: 12) {
            Image(systemName: systemImage).font(.system(size: 16)).foregroundStyle(Color.townGreen).frame(width: 24)
            Text(title).font(.bodyLarge).foregroundStyle(Color.textPrimary)
            Spacer()
            end()
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 46)
        .contentShape(Rectangle())
        #if os(macOS)
        .contentShape(.focusEffect, RoundedRectangle(cornerRadius: 12).inset(by: 3))
        #endif
    }

    /// The days one occurrence can move to (web ROUTINE_MOVE_WHENS: tomorrow,
    /// both weekend days, next week) — never "someday": an occurrence has to
    /// be on a day.
    static func targets(from date: Date) -> [(label: String, day: Date)] {
        let cal = PlanCalendar.calendar
        let today = PlanCalendar.day(date)
        let weekday = cal.component(.weekday, from: today)   // 1 = Sun … 7 = Sat
        var out: [(String, Date)] = [("Tomorrow", PlanCalendar.addDays(today, 1))]
        // This weekend: the coming Saturday and Sunday, or what's left of the
        // one in progress.
        let toSaturday = (7 - weekday) % 7
        let saturday = PlanCalendar.addDays(today, toSaturday)
        if weekday != 1 && toSaturday > 1 { out.append(("Saturday", saturday)) }
        if weekday != 1 { out.append(("Sunday", PlanCalendar.addDays(saturday, 1))) }
        // Next week: the coming Monday.
        let toMonday = (9 - weekday) % 7 == 0 ? 7 : (9 - weekday) % 7
        out.append(("Next week", PlanCalendar.addDays(today, toMonday)))
        // Drop anything that repeats Tomorrow.
        var seen = Set<String>()
        return out.filter { seen.insert(PlanCalendar.ymd($0.1)).inserted }.map { (label: $0.0, day: $0.1) }
    }
}
