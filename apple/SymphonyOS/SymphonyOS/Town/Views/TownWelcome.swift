import SwiftUI
import SwiftData

/// The first look at the town: what it is, which buildings are yours, and one thing to light a room.
struct TownWelcome: View {
    let writer: TownWriter
    /// Somebody new, with nothing written down yet: they're asked for a first thing.
    let fresh: Bool
    let onDone: () -> Void

    enum Step: Int { case what, choose, first }
    @State private var step: Step = .what
    @State private var store = TownMapStore.shared
    @State private var words = ""
    @State private var room: String?
    @FocusState private var typing: Bool
    @Environment(\.accessibilityReduceMotion) private var still

    init(writer: TownWriter, fresh: Bool, step: Step = .what, onDone: @escaping () -> Void) {
        self.writer = writer; self.fresh = fresh; self.onDone = onDone
        _step = State(initialValue: step)
    }

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    switch step {
                    case .what: what
                    case .choose: choose
                    case .first: first
                    }
                }
                .frame(maxWidth: 620, alignment: .leading).frame(maxWidth: .infinity)
                .padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.interactively)
            foot.frame(maxWidth: 620).padding(.horizontal, 22).padding(.vertical, 12)
        }
        .background(Color.bgBase.ignoresSafeArea())
        .animation(still ? nil : .easeInOut(duration: 0.3), value: step)
    }

    private var what: some View {
        VStack(alignment: .leading, spacing: 12) {
            GeometryReader { geo in
                let k = max(geo.size.width / 1200, geo.size.height / 560)
                Image("TownLit").resizable().frame(width: 1200 * k, height: 800 * k)
                    .offset(x: (geo.size.width - 1200 * k) / 2, y: -140 * k)
            }
            .frame(height: 300).clipShape(RoundedRectangle(cornerRadius: 18)).accessibilityHidden(true)
            Text(TownWords.title).font(.displayLarge).foregroundStyle(Color.textPrimary).padding(.top, 14).accessibilityAddTraits(.isHeader)
            Text(TownWords.what).font(.bodyLarge).foregroundStyle(Color.textPrimary)
            Text("It’s your map. \(TownWords.yours)").font(.bodyLarge).foregroundStyle(Color.textPrimary)
            if writer.together { Text("Family things show on everyone’s map. Your own stay on yours.").font(.bodyLarge).foregroundStyle(Color.textSecondary) }
        }
        .padding(.horizontal, 22).padding(.top, 20)
    }

    private var choose: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Which parts of your life belong on it?").font(.displayLarge).foregroundStyle(Color.textPrimary).accessibilityAddTraits(.isHeader)
            Text("Tap a name to change it. You can do this again any time, rooms too, from Your map.").font(.bodyMedium).foregroundStyle(Color.textSecondary).padding(.top, 6).padding(.bottom, 16)
            TownSheet {
                ForEach(TownMap.painted) { b in
                    let off = seen.buildings[b.id]?.off == true
                    HStack(spacing: 12) {
                        Image("TownIn-\(b.id)").resizable().aspectRatio(1.5, contentMode: .fill).frame(width: 72, height: 48).clipShape(RoundedRectangle(cornerRadius: 8))
                            .saturation(off ? 0 : 1).opacity(off ? 0.5 : 1).accessibilityHidden(true)
                        TownNameField(usual: store.family.buildings[b.id]?.name ?? b.name, said: store.mine.buildings[b.id]?.name) { n in change { $0.set(building: b.id) { $0.name = n } } }.disabled(off)
                        Toggle("On your map", isOn: Binding(get: { !off }, set: { v in change { $0.set(building: b.id) { $0.off = v == (store.family.buildings[b.id]?.off != true) ? nil : !v } } }))
                            .labelsHidden().disabled(!off && onCount == 1).accessibilityLabel("\(seen.buildings[b.id]?.name ?? b.name) on your map")
                    }
                    .padding(.horizontal, 12).padding(.vertical, 8).sheetRow(inset: 12)
                }
            }
        }
        .padding(.horizontal, 22).padding(.top, 28)
    }

    private var first: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("What’s one thing on your mind today?").font(.displayLarge).foregroundStyle(Color.textPrimary).accessibilityAddTraits(.isHeader)
            TextField("Call the dentist", text: $words, axis: .vertical).textFieldStyle(.plain).font(.displayMedium).lineLimit(1...3).focused($typing).submitLabel(.done)
                .onChange(of: words) { _, now in if now.contains("\n") { words = now.replacingOccurrences(of: "\n", with: ""); typing = false } }
                .padding(16).background(Color.bgElevated, in: RoundedRectangle(cornerRadius: 14)).overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Color.cardBorder, lineWidth: 1))
                .padding(.top, 16)
            if !words.trimmingCharacters(in: .whitespaces).isEmpty {
                Text("Where does it live?").font(.displayMedium).foregroundStyle(Color.textPrimary).padding(.top, 26)
                Text("Pick the room that fits. Its light will come on.").font(.bodyMedium).foregroundStyle(Color.textSecondary).padding(.top, 2)
                ForEach(TownMap.buildings) { b in
                    Text(b.name).font(.bodyMediumBold).foregroundStyle(Color.textSecondary).padding(.top, 16).padding(.bottom, 6)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 8)], alignment: .leading, spacing: 8) {
                        ForEach(b.rooms) { r in
                            Button { room = room == r.id ? nil : r.id } label: {
                                HStack(spacing: 8) {
                                    RoomPicture(room: r, side: 34)
                                    Text(r.name).font(.bodyMedium).foregroundStyle(room == r.id ? .white : Color.textPrimary).lineLimit(2).multilineTextAlignment(.leading)
                                    Spacer(minLength: 0)
                                }
                                .padding(6).background(room == r.id ? Color.townGreen : Color.bgElevated, in: RoundedRectangle(cornerRadius: 10))
                                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Color.cardBorder, lineWidth: room == r.id ? 0 : 1)).contentShape(Rectangle())
                            }
                            .buttonStyle(.plain).accessibilityAddTraits(room == r.id ? .isSelected : [])
                        }
                    }
                }
            }
        }
        .padding(.horizontal, 22).padding(.top, 28)
    }

    private var foot: some View {
        VStack(spacing: 4) {
            Button(action: next) {
                Text(step == .what ? "Choose my buildings" : step == .choose && fresh ? "Next" : "Open my town")
                    .font(.bodyLargeBold).foregroundStyle(.white).frame(maxWidth: .infinity, minHeight: 50).background(Color.townGreen, in: RoundedRectangle(cornerRadius: 14)).contentShape(Rectangle())
            }
            .keyboardShortcut(.defaultAction)
            if step != .choose { Button(step == .what ? "Leave it as it is" : "Not now", action: onDone).font(.bodyMediumBold).foregroundStyle(Color.textSecondary).frame(minHeight: 44) }
        }
        .buttonStyle(.plain)
    }

    private var seen: TownChoices { store.mine.over(store.family) }
    private var onCount: Int { TownMap.painted.filter { seen.buildings[$0.id]?.off != true }.count }
    private func change(_ c: (inout TownChoices) -> Void) {
        var next = store.mine
        c(&next)
        store.save(next, family: false)
    }
    private func next() {
        typing = false
        switch step {
        case .what: step = .choose
        case .choose: if fresh { step = .first } else { onDone() }
        case .first:
            writer.add(words, when: .today, place: room, sharing: writer.together ? TownSharing.suggested(for: room) : "personal")
            onDone()
        }
    }
}
