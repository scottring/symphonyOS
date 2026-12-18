import SwiftUI
import SwiftData
import Supabase

/// Detail card for a Google Calendar event — the event equivalent of
/// `TaskDetailView`. Its title, days or times and place are edited here and saved back to the
/// calendar it came from (google-calendar-create-event's update); below it the user attaches Symphony context — notes,
/// links, photos — persisted to the `event_notes` table + `attachments`
/// (`entity_type = 'event_note'`) keyed by the Google event id, exactly the
/// storage the web uses, so everything round-trips across devices.
///
/// The backing `EventNote` row is created lazily on the first edit, mirroring how
/// `TimelineItemCard.setInstanceStatus` lazily creates an `ActionableInstance`.
struct EventDetailView: View {
    let googleEventId: String
    let eventTitle: String
    let eventStart: Date?
    let eventLocation: String?
    /// The series id for a recurring event — the "Free" toggle writes the
    /// note keyed by this (a series note applies to every occurrence) instead
    /// of `googleEventId`. Nil for a one-off event.
    let recurringEventId: String?
    /// The day this card was opened for — the Skip action attaches to it.
    let date: Date
    let userId: UUID
    /// What the calendar says about its time, so it can be changed here.
    var isAllDay: Bool = false
    var eventEnd: Date? = nil
    var firstDay: Date? = nil
    var lastDay: Date? = nil

    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss

    @State private var loaded = false
    @State private var notesText = ""
    @State private var links: [TaskLink] = []
    @State private var showAddLink = false
    @State private var newLinkURL = ""
    @State private var newLinkTitle = ""
    @State private var isFree = false
    @State private var people: [UUID] = []
    // Editing the event itself, written to the calendar it came from.
    @State private var title = ""
    @State private var allDay = false
    @State private var from = Date()
    @State private var to = Date()
    @State private var place = ""
    @State private var was: Edit?
    @State private var saving = false
    @State private var said: String?
    @State private var askDelete = false

    private struct Edit: Equatable { var title: String; var allDay: Bool; var from: Date; var to: Date; var place: String }
    private var now: Edit { Edit(title: title, allDay: allDay, from: from, to: to, place: place) }
    private var changed: Bool { was != nil && was != now }
    @Query(sort: \FamilyMember.name) private var familyMembers: [FamilyMember]

    /// Where the Free flag is written: the series when recurring, else the
    /// instance — mirrors the web's `freeKeyFor`.
    private var freeNoteKey: String { recurringEventId ?? googleEventId }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                editSection
                if !familyMembers.isEmpty { peopleSection }
                freeSection
                Divider()
                notesSection
                AttachmentsSection(entityType: "event_note", entityId: googleEventId)
                linksSection
                Divider()
                skipButton
                deleteButton
            }
            .padding(20)
        }
        .background(Color.bgBase)
        .onAppear(perform: loadIfNeeded)
        .onDisappear(perform: saveOnClose)
        .confirmationDialog("Delete “\(was?.title ?? eventTitle)” from your calendar?", isPresented: $askDelete, titleVisibility: .visible) {
            Button("Delete event", role: .destructive) { Task { await deleteEvent() } }
        } message: { Text(recurringEventId == nil ? "It comes off Google Calendar too." : "Only this day's; the rest of the series stays.") }
    }

    // MARK: - The event itself (title, days or times, place), saved to the calendar

    private var editSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            TextField("Title", text: $title, axis: .vertical)
                .font(.displayMedium).foregroundStyle(Color.textPrimary)
                .textFieldStyle(.plain)
            Toggle("All day", isOn: $allDay).font(.bodyMedium).tint(Color.ink)
            if allDay {
                DatePicker("From", selection: $from, displayedComponents: .date).font(.bodyMedium)
                DatePicker("To", selection: $to, in: from..., displayedComponents: .date).font(.bodyMedium)
            } else {
                DatePicker("Starts", selection: $from).font(.bodyMedium)
                DatePicker("Ends", selection: $to, in: from...).font(.bodyMedium)
            }
            HStack(spacing: 6) {
                Image(systemName: isMeetingLink(place) ? "video" : "mappin").font(.system(size: 12)).foregroundStyle(Color.textSecondary)
                TextField("Place", text: $place).font(.bodyMedium).textFieldStyle(.plain)
                if !place.isEmpty {
                    Button { openLocation(place) } label: { Image(systemName: "arrow.up.right.square") }
                        .buttonStyle(.plain).foregroundStyle(Color.primaryTint).accessibilityLabel("Open")
                }
            }
            if recurringEventId != nil { Text("It repeats: a change here is for this day only.").font(.bodySmall).foregroundStyle(Color.textTertiary) }
            if changed || saving || said != nil {
                HStack(spacing: 12) {
                    if changed {
                        Button { Task { await saveEvent() } } label: {
                            Text(saving ? "Saving…" : "Save to calendar").font(.bodyMediumBold).foregroundStyle(.white)
                                .padding(.horizontal, 16).frame(minHeight: 40).background(Color.ink, in: Capsule())
                        }
                        .buttonStyle(.plain).disabled(saving || title.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                    if let said { Text(said).font(.bodySmallBold).foregroundStyle(said.hasPrefix("Saved") ? Color.textSecondary : Color.orange) }
                }
            }
        }
        .onChange(of: allDay) { _, on in
            // Switching keeps the same day: all day runs that day; timed starts at 9 for an hour.
            if on { from = PlanCalendar.day(from); to = max(PlanCalendar.day(to), from) }
            else { from = PlanCalendar.calendar.date(byAdding: .hour, value: 9, to: PlanCalendar.day(from)) ?? from; to = from.addingTimeInterval(3600) }
        }
    }

    private struct CalendarReply: Decodable { let error: String?; let needsReconnect: Bool? }

    /// What to send for the changes since `was`; nil when there are none (or no title).
    private func pendingBody() -> [String: String]? {
        guard let was, was != now else { return nil }
        var body: [String: String] = ["eventId": googleEventId]
        let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
        if name != was.title { body["title"] = name }
        if place != was.place { body["location"] = place }
        if allDay != was.allDay || from != was.from || to != was.to {
            if allDay {
                body["startDate"] = PlanCalendar.ymd(from)
                body["endDate"] = PlanCalendar.ymd(PlanCalendar.addDays(PlanCalendar.day(to), 1))   // Google's end is the day after
            } else {
                let iso = ISO8601DateFormatter()
                body["startTime"] = iso.string(from: from)
                body["endTime"] = iso.string(from: to)
                body["timeZone"] = TimeZone.current.identifier
            }
        }
        if let n = body["title"], n.isEmpty { body["title"] = nil }
        return body.count > 1 ? body : nil
    }

    /// Nil when the calendar took it, else what to tell the person.
    private static func send(_ body: [String: String]) async -> String? {
        do {
            let reply: CalendarReply = try await supabase.functions.invoke("google-calendar-create-event", options: FunctionInvokeOptions(body: body))
            guard let error = reply.error else { return nil }
            return reply.needsReconnect == true ? "The calendar needs reconnecting in Settings." : "Not saved: \(error)"
        } catch {
            return "Not saved. Check the connection and try again."
        }
    }

    /// Done, or closing the sheet any other way, saves what was changed: the big Done button
    /// used to close it without a word and the change was lost.
    private func saveOnClose() {
        guard !saving, let was, let body = pendingBody() else { return }
        let days = Set([was.from, from, to, date].map(PlanCalendar.day))
        Task {
            if await Self.send(body) == nil {
                for d in days { await GoogleCalendarService.shared.refresh(d, maxAge: 0) }
            }
        }
    }

    private func saveEvent() async {
        guard let was, let body = pendingBody() else { return }
        saving = true; said = nil
        if let error = await Self.send(body) {
            said = error
        } else {
            self.was = now
            said = "Saved to your calendar"
            await refreshCalendar(around: was.from)
        }
        saving = false
    }

    private func deleteEvent() async {
        do {
            let reply: CalendarReply = try await supabase.functions.invoke("google-calendar-delete-event", options: FunctionInvokeOptions(body: ["eventId": googleEventId]))
            if let error = reply.error { said = "Not deleted: \(error)"; return }
            await refreshCalendar(around: from)
            dismiss()
        } catch {
            said = "Not deleted. Check the connection and try again."
        }
    }

    /// The days it was and is on, read again so every screen shows the change.
    private func refreshCalendar(around old: Date) async {
        let days = Set([old, from, to, date].map(PlanCalendar.day))
        for d in days { await GoogleCalendarService.shared.refresh(d, maxAge: 0) }
    }

    private var deleteButton: some View {
        Button { askDelete = true } label: {
            HStack(spacing: 8) {
                Image(systemName: "trash").font(.system(size: 16))
                Text("Delete event").font(.bodyMedium)
            }
            .foregroundStyle(Color.red.opacity(0.85))
        }
        .buttonStyle(.plain)
    }

    // MARK: - Header (read-only)

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(eventTitle)
                .font(.displayMedium)
                .foregroundStyle(Color.textPrimary)

            HStack(spacing: 6) {
                Image(systemName: "clock")
                    .font(.system(size: 12))
                Text(timeString)
                    .font(.bodyMedium)
            }
            .foregroundStyle(Color.textSecondary)

            if let location = eventLocation, !location.isEmpty {
                Button {
                    openLocation(location)
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: isMeetingLink(location) ? "video" : "mappin")
                            .font(.system(size: 12))
                        Text(location)
                            .font(.bodySmall)
                            .lineLimit(1)
                    }
                    .foregroundStyle(Color.primaryTint)
                }
                .buttonStyle(.plain)
            }
        }
    }

    private var timeString: String {
        guard let start = eventStart else { return "All day" }
        let f = DateFormatter()
        f.dateFormat = "EEEE, MMM d · h:mm a"
        return f.string(from: start)
    }

    // MARK: - Whose it is

    /// The calendar doesn't say whose a flight is; one tap here does.
    private var peopleSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Whose is it?").eyebrowStyle()
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(familyMembers) { member in
                        let on = people.contains(member.id)
                        Button { togglePerson(member.id) } label: {
                            Text(member.name.split(separator: " ").first.map(String.init) ?? member.name)
                                .font(.bodyMedium)
                                .foregroundStyle(on ? Color.white : Color.textPrimary)
                                .padding(.horizontal, 14).frame(minHeight: 44)
                                .background(on ? Color.ink : Color.bgWarm, in: Capsule())
                        }
                        .buttonStyle(.plain)
                        .focusEffectDisabled()   // the Mac's focus ring made the first name look chosen
                        .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
            }
        }
    }

    private func togglePerson(_ id: UUID) {
        if people.contains(id) { people.removeAll { $0 == id } } else { people.append(id) }
        let note = ensureNote()
        note.assignedTo = people.first
        note.assignedToAll = people
        persist(note)
    }

    // MARK: - Free ("the kids just show up" — informational only)

    private var freeSection: some View {
        VStack(alignment: .leading, spacing: 4) {
            Toggle(isOn: Binding(
                get: { isFree },
                set: { setFree($0) }
            )) {
                Text("Free")
                    .font(.bodyMedium)
                    .foregroundStyle(Color.textPrimary)
            }
            Text(freeCaption)
                .font(.captionText)
                .foregroundStyle(Color.textTertiary)
        }
    }

    private var freeCaption: String {
        let base = "The kids just show up — no prep, no handoff, nothing for a parent to do."
        return recurringEventId != nil ? base + " Applies to every occurrence." : base
    }

    // MARK: - Notes

    private var notesSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("Notes", systemImage: "note.text")
                .eyebrowStyle()

            TextEditor(text: Binding(
                get: { notesText },
                set: { notesText = $0; saveNotes($0) }
            ))
            .font(.bodyMedium)
            .foregroundStyle(Color.textPrimary)
            .scrollContentBackground(.hidden)
            .frame(minHeight: 100)
            .padding(8)
            .background(Color.bgElevated)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .strokeBorder(Color.textTertiary.opacity(0.2), lineWidth: 1)
            )
        }
    }

    // MARK: - Links

    private var linksSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("Links", systemImage: "link")
                .eyebrowStyle()

            ForEach(Array(links.enumerated()), id: \.element) { index, link in
                HStack(spacing: 8) {
                    Button {
                        openURL(link.url)
                    } label: {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(link.title?.isEmpty == false ? link.title! : link.url)
                                .font(.bodySmall)
                                .foregroundStyle(Color.primaryTint)
                                .lineLimit(1)
                            if link.title?.isEmpty == false {
                                Text(link.url)
                                    .font(.captionText)
                                    .foregroundStyle(Color.textTertiary)
                                    .lineLimit(1)
                            }
                        }
                    }
                    .buttonStyle(.plain)
                    Spacer()
                    Button {
                        removeLink(at: index)
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .font(.system(size: 16))
                            .foregroundStyle(Color.textTertiary)
                    }
                    .buttonStyle(.plain)
                }
                .padding(.vertical, 4)
            }

            if showAddLink {
                VStack(spacing: 8) {
                    TextField("https://…", text: $newLinkURL)
                        .font(.bodySmall)
                        .autocorrectionDisabled()
                        #if os(iOS)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        #endif
                    TextField("Title (optional)", text: $newLinkTitle)
                        .font(.bodySmall)
                    HStack {
                        Button("Add") { addLink() }
                            .font(.bodySmallBold)
                            .foregroundStyle(Color.primaryTint)
                            .disabled(newLinkURL.trimmingCharacters(in: .whitespaces).isEmpty)
                        Button("Cancel") {
                            showAddLink = false
                            newLinkURL = ""
                            newLinkTitle = ""
                        }
                        .font(.bodySmall)
                        .foregroundStyle(Color.textSecondary)
                    }
                }
                .padding(10)
                .background(Color.bgElevated)
                .clipShape(RoundedRectangle(cornerRadius: 8))
            } else {
                Button {
                    showAddLink = true
                } label: {
                    Label("Add link", systemImage: "plus")
                        .font(.bodySmall)
                        .foregroundStyle(Color.primaryTint)
                }
                .buttonStyle(.plain)
            }
        }
    }

    // MARK: - Skip

    private var skipButton: some View {
        Button {
            skipToday()
            dismiss()
        } label: {
            HStack(spacing: 8) {
                Image(systemName: "arrow.uturn.forward")
                    .font(.system(size: 16))
                Text("Skip today")
                    .font(.bodyMedium)
            }
            .foregroundStyle(Color.textSecondary)
        }
        .buttonStyle(.plain)
    }

    // MARK: - EventNote resolution + persistence

    private func loadIfNeeded() {
        guard !loaded else { return }
        loaded = true
        title = eventTitle
        allDay = isAllDay || eventStart == nil
        if allDay {
            from = firstDay ?? PlanCalendar.day(date)
            to = max(lastDay ?? from, from)
        } else {
            from = eventStart ?? date
            to = max(eventEnd ?? from.addingTimeInterval(3600), from)
        }
        place = eventLocation ?? ""
        was = now
        let allNotes = (try? modelContext.fetch(FetchDescriptor<EventNote>())) ?? []
        if let note = allNotes.first(where: { $0.googleEventId == googleEventId }) {
            // Notes are stored as Tiptap HTML (or markdown-style text — the
            // web's `notesToHtml` accepts either); the editor here only ever
            // shows/edits markdown-style text.
            notesText = NotesHTML.toMarkdown(note.notes ?? "")
            links = note.links ?? []
        }
        people = TimelineViewModel.eventPeople(eventKey: googleEventId, notes: allNotes)
        isFree = TimelineViewModel.isEventFree(eventKey: googleEventId, seriesKey: recurringEventId, notes: allNotes)
    }

    /// `key` defaults to the instance id (`googleEventId`) — notes/links stay
    /// per-instance. The Free toggle passes `freeNoteKey` (the series id when
    /// recurring) so it reads/writes the series-level note.
    private func existingNote(for key: String? = nil) -> EventNote? {
        let targetKey = key ?? googleEventId
        let all = (try? modelContext.fetch(FetchDescriptor<EventNote>())) ?? []
        return all.first { $0.googleEventId == targetKey }
    }

    /// The EventNote for `key` (default the instance id), created (and queued
    /// as an insert) on first edit so merely opening a card never writes an
    /// empty row.
    private func ensureNote(for key: String? = nil) -> EventNote {
        let targetKey = key ?? googleEventId
        if let note = existingNote(for: targetKey) { return note }
        let note = EventNote(userId: userId, googleEventId: targetKey)
        note.eventTitle = eventTitle
        note.eventStartTime = eventStart
        modelContext.insert(note)
        modelContext.queueSync(table: "event_notes", recordId: note.id, type: "insert")
        return note
    }

    private func persist(_ note: EventNote) {
        note.updatedAt = Date()
        note.syncStatus = .pending
        modelContext.queueSync(table: "event_notes", recordId: note.id, type: "update")
        try? modelContext.save()
    }

    private func saveNotes(_ text: String) {
        let note = ensureNote()
        note.notes = text.isEmpty ? nil : text
        persist(note)
    }

    private func setFree(_ free: Bool) {
        isFree = free
        let note = ensureNote(for: freeNoteKey)
        note.isFree = free
        persist(note)
    }

    private func addLink() {
        var url = newLinkURL.trimmingCharacters(in: .whitespaces)
        guard !url.isEmpty else { return }
        if !url.lowercased().hasPrefix("http") { url = "https://\(url)" }
        let title = newLinkTitle.trimmingCharacters(in: .whitespaces)
        links.append(TaskLink(url: url, title: title.isEmpty ? nil : title))
        showAddLink = false
        newLinkURL = ""
        newLinkTitle = ""
        let note = ensureNote()
        note.links = links
        persist(note)
    }

    private func removeLink(at index: Int) {
        guard links.indices.contains(index) else { return }
        links.remove(at: index)
        let note = ensureNote()
        note.links = links.isEmpty ? nil : links
        persist(note)
    }

    /// Write a "skipped" status for this event/day, mirroring the swipe Skip and
    /// the web (actionable_instances keyed by entity_type "calendar_event").
    private func skipToday() {
        let cal = Calendar.current
        let all = (try? modelContext.fetch(FetchDescriptor<ActionableInstance>())) ?? []
        let existing = all.first {
            $0.entityType == "calendar_event" && $0.entityId == googleEventId &&
            cal.isDate($0.date, inSameDayAs: date)
        }
        let now = Date()
        if let existing {
            existing.status = "skipped"
            existing.skippedAt = now
            existing.updatedAt = now
            existing.syncStatus = .pending
            modelContext.queueSync(table: "actionable_instances", recordId: existing.id, type: "update")
        } else {
            let instance = ActionableInstance(
                userId: userId, entityType: "calendar_event", entityId: googleEventId, date: date
            )
            instance.status = "skipped"
            instance.skippedAt = now
            modelContext.insert(instance)
            modelContext.queueSync(table: "actionable_instances", recordId: instance.id, type: "insert")
        }
        try? modelContext.save()
    }

    // MARK: - Open helpers (mirror TaskDetailView)

    private func openURL(_ urlString: String) {
        #if os(iOS)
        if let url = URL(string: urlString) { UIApplication.shared.open(url) }
        #endif
    }

    private func isMeetingLink(_ s: String) -> Bool {
        let l = s.lowercased()
        return l.hasPrefix("http") && (l.contains("zoom") || l.contains("meet.google")
            || l.contains("teams.microsoft") || l.contains("webex"))
    }

    private func openLocation(_ location: String) {
        #if os(iOS)
        let url: URL?
        if isMeetingLink(location) {
            url = URL(string: location)
        } else {
            let q = location.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
            url = URL(string: "http://maps.apple.com/?daddr=\(q)")
        }
        if let url { UIApplication.shared.open(url) }
        #endif
    }
}
