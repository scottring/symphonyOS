import SwiftUI
import SwiftData

/// Your map: which buildings stand in your town, and what they and their rooms are called.
struct TownMapEditor: View {
    @Environment(AuthService.self) private var auth
    @Query private var tasks: [SymphonyTask]
    @Query private var members: [FamilyMember]
    @State private var store = TownMapStore.shared
    @State private var family = false
    @State private var askReset = false

    /// More than one person signs in here, so there's a map they share.
    private var shared: Bool { Set(members.compactMap(\.authUserId)).count > 1 }

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(shared && family ? TownWords.shared : TownWords.title).font(.displayMedium).foregroundStyle(Color.textPrimary)
                    Text("\(TownWords.what) \(TownWords.yours)").font(.bodyMedium).foregroundStyle(Color.textSecondary)
                }
                .padding(.vertical, 4)
                if shared {
                    Picker("Whose map", selection: $family) { Text("Just mine").tag(false); Text("Our family’s").tag(true) }
                        .pickerStyle(.segmented).labelsHidden()
                    Text(family ? "Everyone in the family sees these names, on the kitchen wall too." : "Only you see these. They sit on top of the family’s.")
                        .font(.bodySmall).foregroundStyle(Color.textSecondary)
                }
            }
            Section("Buildings") {
                ForEach(TownMap.painted) { b in
                    NavigationLink { TownBuildingEditor(building: b, family: shared && family) } label: { row(b) }
                }
            }
            if !layer.isEmpty {
                Section { Button("Put everything back the way it came", role: .destructive) { askReset = true } } footer: {
                    Text("Only the names and what’s turned on. Nothing you have to do is deleted.")
                }
            }
            if store.waiting { Section { Text("Saved here. It will reach your other devices when there’s a connection.").font(.bodySmall).foregroundStyle(Color.textSecondary) } }
        }
        .navigationTitle("Your map")
        .confirmationDialog("Put everything back the way it came?", isPresented: $askReset, titleVisibility: .visible) {
            Button("Put it back", role: .destructive) { let all = shared && family; store.save((all ? store.family : store.mine).asItCame, family: all) }
        }
        .task { await store.refresh() }
    }

    private var layer: TownChoices { shared && family ? store.family : store.mine }
    private var seen: TownChoices { shared && family ? store.family : store.mine.over(store.family) }

    private func row(_ b: TownMap.Building) -> some View {
        let off = seen.buildings[b.id]?.off == true
        let rooms = b.rooms.filter { seen.rooms[$0.id]?.off != true }.map { seen.rooms[$0.id]?.name ?? $0.name }
        return HStack(spacing: 12) {
            Image("TownIn-\(b.id)").resizable().aspectRatio(1.5, contentMode: .fill).frame(width: 84, height: 56).clipShape(RoundedRectangle(cornerRadius: 9))
                .saturation(off ? 0 : 1).opacity(off ? 0.5 : 1).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(seen.buildings[b.id]?.name ?? b.name).font(.bodyLargeBold).foregroundStyle(off ? Color.textTertiary : Color.textPrimary)
                Text(off ? "Not on \(shared && family ? "the family’s" : "your") map" : rooms.joined(separator: ", ")).font(.bodySmall).foregroundStyle(Color.textSecondary).lineLimit(2)
            }
        }
        .padding(.vertical, 2)
    }
}

/// One building: its name, its rooms, and which of them are on.
struct TownBuildingEditor: View {
    let building: TownMap.Building
    let family: Bool
    @Environment(AppState.self) private var appState
    @Query private var tasks: [SymphonyTask]
    @State private var store = TownMapStore.shared

    private var layer: TownChoices { family ? store.family : store.mine }
    private var under: TownChoices { family ? TownChoices() : store.family }
    private var seen: TownChoices { layer.over(under) }
    private var on: Bool { seen.buildings[building.id]?.off != true }
    /// The last building standing can't be turned off.
    private var last: Bool { on && TownMap.painted.filter { seen.buildings[$0.id]?.off != true }.count == 1 }

    var body: some View {
        List {
            Section {
                Image("TownIn-\(building.id)").resizable().aspectRatio(1.5, contentMode: .fit).saturation(on ? 1 : 0)
                    .listRowInsets(EdgeInsets()).accessibilityHidden(true)
            }
            Section {
                TownNameField(usual: under.buildings[building.id]?.name ?? building.name, said: layer.buildings[building.id]?.name, big: true) { n in change { $0.set(building: building.id) { $0.name = n } } }
                ScrollView(.horizontal) {
                    HStack(spacing: 8) {
                        ForEach(TownWords.ideas[building.id] ?? [], id: \.self) { idea in
                            let chosen = (seen.buildings[building.id]?.name ?? building.name) == idea
                            Button(idea) { change { $0.set(building: building.id) { $0.name = TownChoices.name(idea, or: under.buildings[building.id]?.name ?? building.name) } } }
                                .font(.bodySmallBold).foregroundStyle(chosen ? .white : Color.townNight)
                                .padding(.horizontal, 12).frame(minHeight: 34)
                                .background(chosen ? Color.townGreen : Color.bgSurface, in: Capsule())
                                .accessibilityAddTraits(chosen ? .isSelected : [])
                        }
                    }
                }
                .scrollIndicators(.hidden).buttonStyle(.plain)
                Toggle("On \(family ? "the family’s" : "your") map", isOn: Binding(get: { on }, set: { v in change { $0.set(building: building.id) { $0.off = v == (under.buildings[building.id]?.off != true) ? nil : !v } } }))
                    .disabled(last)
                if family && appState.edition == .full {
                    Toggle("May show on the kitchen wall", isOn: Binding(get: { onWall }, set: { v in change { $0.set(building: building.id) { $0.offWall = !v } } }))
                }
            } header: { Text("Building") } footer: {
                if last { Text("A town needs one building.") } else if !on { left(building.rooms.map(\.id)) }
            }
            if on {
                Section {
                    ForEach(building.rooms) { r in room(r) }
                } header: { Text("Rooms") } footer: { left(building.rooms.map(\.id).filter { seen.rooms[$0]?.off == true }) }
            }
        }
        .navigationTitle(seen.buildings[building.id]?.name ?? building.name)
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
    }

    /// The wall's own rule (src/lib/town/places.ts): health, money, work and anything renamed stay off until somebody says.
    private var onWall: Bool {
        if let said = seen.buildings[building.id]?.offWall { return !said }
        let renamed = building.id != "home" && (seen.buildings[building.id]?.name ?? building.name) != building.name
        return !(["clinic", "bank", "stacks"].contains(building.id) || renamed)
    }

    private func room(_ r: TownMap.Room) -> some View {
        let off = seen.rooms[r.id]?.off == true, usual = under.rooms[r.id]?.name ?? r.name
        return HStack(spacing: 12) {
            RoomPicture(room: r).saturation(off ? 0 : 1).opacity(off ? 0.5 : 1)
            TownNameField(usual: usual, said: layer.rooms[r.id]?.name) { n in change { $0.set(room: r.id) { $0.name = n } } }.disabled(off)
            Toggle("On the map", isOn: Binding(get: { !off }, set: { v in change { $0.set(room: r.id) { $0.off = v == (under.rooms[r.id]?.off != true) ? nil : !v } } }))
                .labelsHidden().accessibilityLabel("\(seen.rooms[r.id]?.name ?? r.name) on the map")
        }
    }

    @ViewBuilder private func left(_ off: [String]) -> some View {
        let n = tasks.filter { TownNotes.isOpen($0) && $0.place.map(off.contains) == true }.count
        if n > 0 { Text("\(n) \(n == 1 ? "thing that was" : "things that were") in there \(n == 1 ? "is" : "are") in Later, under “No place yet”.") }
    }

    private func change(_ c: (inout TownChoices) -> Void) {
        var next = layer
        c(&next)
        store.save(next, family: family)
    }
}

/// A name you can type over; empty is the usual one again.
struct TownNameField: View {
    let usual: String
    let said: String?
    var big = false
    let onName: (String?) -> Void
    @State private var words = ""
    @FocusState private var typing: Bool

    var body: some View {
        TextField(usual, text: $words)
            .textFieldStyle(.plain).font(big ? .displayMedium : .bodyLarge).minimumScaleFactor(0.7).focused($typing).submitLabel(.done)
            .frame(minHeight: 44)
            .onAppear { words = said ?? usual }
            .onChange(of: said) { _, now in if !typing { words = now ?? usual } }
            .onChange(of: words) { _, now in if typing { onName(TownChoices.name(now, or: usual)) } }
            .onChange(of: typing) { _, now in if !now { words = TownChoices.name(words, or: usual) ?? usual } }
            .accessibilityLabel("Name of \(said ?? usual)")
    }
}
