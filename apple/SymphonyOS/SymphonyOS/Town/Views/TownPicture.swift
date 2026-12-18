import SwiftUI

/// The painting alone: the town with the lights off, the lit rooms, and one building's close-up.
/// It is laid out once in the town's own units and moved as a whole, so flying in is one transform.
struct TownPicture: View {
    let camera: TownCamera
    let lit: Set<String>
    var building: String?

    var body: some View {
        ZStack(alignment: .topLeading) {
            around
            Image("TownOff").resizable().interpolation(.high).frame(width: 1200, height: 800)
            ForEach(TownMap.buildings) { b in
                ForEach(b.rooms) { room in
                    Image("TownLit").resizable().interpolation(.high).frame(width: 1200, height: 800)
                        .offset(x: -room.light.minX, y: -room.light.minY)
                        .frame(width: room.light.width, height: room.light.height, alignment: .topLeading)
                        .clipped()
                        .offset(x: room.light.minX, y: room.light.minY)
                        .opacity(lit.contains(room.id) ? 1 : 0)
                }
            }
            if let b = building.flatMap({ TownMap.byId[$0] }) {
                closeUp(b).transition(.opacity)
            }
        }
        .frame(width: 1200, height: 800, alignment: .topLeading)
        .scaleEffect(camera.scale, anchor: .topLeading)
        .offset(x: camera.origin.x, y: camera.origin.y)
        .accessibilityHidden(true)
    }

    /// Sky above and grass below, where a tall window shows past the picture.
    private var around: some View {
        ZStack(alignment: .topLeading) {
            Image("TownEdge-town").resizable().frame(width: 3600, height: 4000).offset(x: -1200, y: -1600)
            PaintedOn(frame: CGRect(x: 0, y: 0, width: 1200, height: 800))
        }
    }

    private func picture(_ b: TownMap.Building) -> some View {
        Image("TownIn-\(b.id)").resizable().interpolation(.high).frame(width: b.closeUp.width, height: b.closeUp.height)
    }

    private func closeUp(_ b: TownMap.Building) -> some View {
        let c = b.closeUp
        return ZStack(alignment: .topLeading) {
            Image("TownEdge-\(b.id)").resizable()
                .frame(width: c.width * 5, height: c.height * 3)
                .offset(x: c.minX - c.width * 2, y: c.minY - c.height)
            // A wide window sees past the sides: the same trees turned round, fading before the building comes again.
            ForEach([-1.0, 1.0], id: \.self) { side in
                ZStack(alignment: .topLeading) { PaintedOn(frame: CGRect(origin: .zero, size: c.size)); picture(b) }
                    .frame(width: c.width, height: c.height, alignment: .topLeading)
                    .scaleEffect(x: -1)
                    .mask {
                        LinearGradient(stops: [.init(color: .black, location: 0.12), .init(color: .clear, location: 0.24)],
                                       startPoint: side < 0 ? .trailing : .leading, endPoint: side < 0 ? .leading : .trailing)
                            .frame(height: c.height * 3)
                    }
                    .offset(x: c.minX + c.width * side, y: c.minY)
            }
            PaintedOn(frame: c)
            picture(b).offset(x: c.minX, y: c.minY)
        }
    }
}

/// One painted sky above every picture and one lawn below, so a tall window has no seam. Each picture's
/// own top and bottom rows are painted to meet them.
private struct PaintedOn: View {
    let frame: CGRect

    var body: some View {
        let sky = frame.width * 1146 / 2304, lawn = frame.width * 1117 / 2304
        Image("TownSky").resizable().interpolation(.high).frame(width: frame.width, height: sky + 0.3).offset(x: frame.minX, y: frame.minY - sky)
        Image("TownLawn").resizable().interpolation(.high).frame(width: frame.width, height: lawn + 0.3).offset(x: frame.minX, y: frame.maxY - 0.3)
    }
}

/// A room as a small picture: where a thing is, at a glance.
struct RoomPicture: View {
    let room: TownMap.Room
    var side: CGFloat = 46

    var body: some View {
        Image("Room-\(room.id)").resizable().frame(width: side, height: side)
            .clipShape(RoundedRectangle(cornerRadius: side * 0.2))
            .accessibilityHidden(true)
    }
}

extension EnvironmentValues {
    /// Walk to a room from anywhere its picture is shown.
    @Entry var goToRoom: ((String) -> Void)?
}

/// The town you can walk about in: tap a building to go in, a room to see what hangs there.
struct TownView: View {
    let notes: TownNotes
    let week: Bool
    @Binding var building: String?
    @Binding var room: String?
    /// What floats over the picture, kept clear of the buildings.
    var clear: (top: CGFloat, bottom: CGFloat) = (0, 0)
    var onOpen: (SymphonyTask) -> Void
    var onDrop: (UUID, String) -> Void = { _, _ in }
    /// Opens the control room, for somebody who has one: its door is the office computer.
    var onControl: (() -> Void)?
    /// A phone: the town fills the height and swipes sideways.
    var fill = false
    /// Inside the station: what its board and screens show.
    var trips: [Trip] = []

    @State private var pan: CGFloat = 0
    @State private var dragged: CGFloat = 0
    @State private var named: String?

    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.displayScale) private var pixels

    private var here: TownMap.Building? { building.flatMap { TownMap.byId[$0] } }

    var body: some View {
        GeometryReader { geo in
            // Beside a thin clock strip (the Duo open) the painting runs on under it. A wide one (the
            // Duo folded) would hide whole buildings, so there the painting stops and the page begins.
            let e = geo.safeAreaInsets, sides = e.leading + e.trailing
            let under = sides <= (geo.size.width + sides) * 0.1
            let left = under ? e.leading : 0, across = geo.size.width + (under ? sides : 0)
            let window = CGSize(width: across, height: geo.size.height)
            let aimed = TownCamera.aim(in: window, clear: clear, building: here,
                                       room: here?.rooms.first { $0.id == room }, pixels: pixels, fill: fill, pan: pan + dragged)
            let cam = TownCamera(scale: aimed.scale, origin: CGPoint(x: aimed.origin.x - left, y: aimed.origin.y))
            ZStack(alignment: .topLeading) {
                TownPicture(camera: TownCamera(scale: cam.scale, origin: CGPoint(x: cam.origin.x + left, y: cam.origin.y + e.top)),
                            lit: notes.litRooms(week: week), building: building)
                    .frame(width: across, height: geo.size.height + e.top + e.bottom, alignment: .topLeading)
                    .clipped()
                    .offset(x: -left, y: -e.top)
                if let here {
                    if let r = here.rooms.first(where: { $0.id == room }) { spotlight(cam.rect(r.inside), CGRect(x: -left, y: -e.top, width: across, height: geo.size.height + e.top + e.bottom)).transition(.opacity) }
                    rooms(here, cam)
                    if let onControl, here.id == "home", room == nil || room == "office", let office = here.rooms.first(where: { $0.id == "office" }) { controlDoor(cam.rect(office.inside), onControl) }
                } else {
                    signs(cam, across: geo.size.width)
                    if fill { edges(cam, across: geo.size.width, window: window) }
                }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
            .coordinateSpace(.named("town"))
            .contentShape(Rectangle())
            .simultaneousGesture(fill && here == nil ? swipe(window) : nil)
            .animation(still || dragged != 0 ? nil : .smooth(duration: 0.65), value: cam)
            .animation(.easeInOut(duration: 0.45), value: building)
            .animation(.easeInOut(duration: 0.35), value: room)
            .animation(.easeInOut(duration: 0.5), value: notes.litRooms(week: week))
        }
    }

    // MARK: The town

    private func signs(_ cam: TownCamera, across: CGFloat) -> some View {
        ForEach(TownMap.buildings) { b in
            let r = cam.rect(b.outline)
            let count = notes.hot(week: week).filter { TownMap.building(of: $0.place)?.id == b.id }.count
            Button { building = b.id } label: { Color.clear.contentShape(Rectangle()) }
                .buttonStyle(SignPress { pressed in
                    TownSign(name: b.name, icon: TownMap.icon(b.id), lit: count > 0, named: pressed || named == b.id, across: across)
                        .offset(y: signDrop(b, cam))
                })
                .frame(width: r.width, height: r.height)
                .onHover { named = $0 ? b.id : (named == b.id ? nil : named) }
                .offset(x: r.minX, y: r.minY)
                .accessibilityLabel(count > 0 ? "\(b.name), \(count) to look at" : b.name)
                .accessibilityHint("Goes inside")
        }
    }

    private func signDrop(_ b: TownMap.Building, _ cam: TownCamera) -> CGFloat {
        let units: CGFloat = b.id == "home" ? 6 : b.id == "park" ? 18 : -2
        return units * cam.scale - 22
    }

    /// The phone swipes the town sideways; past either end it stops.
    private func swipe(_ window: CGSize) -> some Gesture {
        DragGesture(minimumDistance: 12)
            .onChanged { dragged = $0.translation.width }
            .onEnded { g in
                let total = pan + g.translation.width + (still ? 0 : g.predictedEndTranslation.width - g.translation.width) * 0.35
                let at = TownCamera.aim(in: window, clear: clear, pixels: pixels, fill: true, pan: total)
                let middle = TownCamera.aim(in: window, clear: clear, pixels: pixels, fill: true, pan: 0)
                dragged = 0
                withAnimation(still ? nil : .smooth(duration: 0.35)) { pan = at.origin.x - middle.origin.x }
            }
    }

    /// Lights out of sight past either side of a phone: a mark there, and a tap brings them in.
    @ViewBuilder private func edges(_ cam: TownCamera, across: CGFloat, window: CGSize) -> some View {
        let hot = Set(notes.hot(week: week).compactMap { TownMap.building(of: $0.place)?.id })
        let lit = TownMap.buildings.filter { hot.contains($0.id) }
        let left = lit.filter { cam.rect($0.outline).midX < 12 }, right = lit.filter { cam.rect($0.outline).midX > across - 12 }
        VStack {
            Spacer(minLength: 0)
            HStack {
                if let first = left.first { edge(left, chevron: "chevron.left") { go(first, window) } }
                Spacer(minLength: 0)
                if let first = right.first { edge(right, chevron: "chevron.right") { go(first, window) } }
            }
            .padding(.horizontal, 8)
            Spacer(minLength: 0)
        }
        .padding(.top, clear.top).padding(.bottom, clear.bottom)
        // The buildings' own buttons can reach past the screen; the marks stay at its edges.
        .frame(width: across, height: window.height)
    }

    private func edge(_ bs: [TownMap.Building], chevron: String, go: @escaping () -> Void) -> some View {
        Button(action: go) {
            HStack(spacing: 5) {
                if chevron == "chevron.left" { Image(systemName: chevron) }
                ForEach(bs) { Image(systemName: TownMap.icon($0.id)) }
                Circle().fill(Color.townAlert).frame(width: 8, height: 8)
                if chevron == "chevron.right" { Image(systemName: chevron) }
            }
            .font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.townNight)
            .padding(.horizontal, 10).frame(height: 36)
            .background(.white.opacity(0.94), in: Capsule())
            .shadow(color: .black.opacity(0.22), radius: 3, y: 1)
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("More lights: \(bs.map(\.name).joined(separator: ", "))")
    }

    private func go(_ b: TownMap.Building, _ window: CGSize) {
        let middle = TownCamera.aim(in: window, clear: clear, pixels: pixels, fill: true, pan: 0)
        let want = window.width / 2 - b.outline.midX * middle.scale
        let at = TownCamera.aim(in: window, clear: clear, pixels: pixels, fill: true, pan: want - middle.origin.x)
        withAnimation(still ? nil : .smooth(duration: 0.45)) { pan = at.origin.x - middle.origin.x }
    }

    // MARK: Inside a building

    /// The room you're in stays bright and the rest of the building dims round it.
    private func spotlight(_ room: CGRect, _ window: CGRect) -> some View {
        Path { p in
            p.addRect(window)
            p.addRoundedRect(in: room, cornerSize: CGSize(width: 4, height: 4))
        }
        .fill(Color.townNight.opacity(0.5), style: FillStyle(eoFill: true))
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func rooms(_ b: TownMap.Building, _ cam: TownCamera) -> some View {
        // Inside one room the others lose their labels and notes, but a tap still goes there.
        ForEach(b.rooms) { r in
            let box = cam.rect(r.inside), here = notes.inside(room: r.id), plain = room != nil && room != r.id
            Button { room = room == r.id ? nil : r.id } label: { Color.clear.contentShape(Rectangle()) }
                .buttonStyle(.plain)
                .frame(width: box.width, height: box.height)
                .overlay(alignment: b.id == "station" && Trips.rooms.contains(r.id) ? .center : .topTrailing) {
                    if b.id == "station" && Trips.rooms.contains(r.id) {
                        if room == nil || room == r.id { screen(r.id, box) }
                    } else if room == nil { NoteStack(notes: here.filter { $0.when == .today || $0.when == .week }, box: box.size, onOpen: onOpen) { room = r.id }.padding(4) }
                }
                .overlay(alignment: .bottomLeading) { if box.width >= 66 && !plain { tag(r.name, count: here.count, tight: box.width < 84) } }
                .dropDestination(for: String.self) { ids, _ in
                    guard let id = ids.first.flatMap(UUID.init(uuidString:)) else { return false }
                    onDrop(id, r.id); return true
                }
                .offset(x: box.minX, y: box.minY)
                .accessibilityLabel(here.isEmpty ? r.name : "\(r.name), \(here.count) \(here.count == 1 ? "note" : "notes")")
        }
    }

    /// The board hung in the train shed and the screen in the hangar, painted into the room.
    @ViewBuilder private func screen(_ id: String, _ box: CGRect) -> some View {
        if box.width >= 70 {
            Group {
                // Walked into the room, the board is near enough to read its numbers.
                if id == "trains" { DepartureBoard(rows: Trips.board(trips.filter { !$0.flies }), small: room != id, width: box.width * 0.86) }
                else { FlightScreen(rows: Trips.board(trips.filter(\.flies)), small: room != id, width: box.width * (room == id ? 0.8 : 0.66)) }
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }

    private func controlDoor(_ office: CGRect, _ open: @escaping () -> Void) -> some View {
        Button(action: open) {
            // On a phone the office is too small for words: the mark alone, so the rooms beside it can still be tapped.
            Group {
                if office.width >= 84 { Label("Control room", systemImage: "slider.horizontal.3").padding(.horizontal, 10) }
                else { Image(systemName: "slider.horizontal.3").frame(width: 34) }
            }
            .font(.custom("DMSans-SemiBold", size: 12, relativeTo: .footnote)).foregroundStyle(.white)
            .frame(height: office.width >= 84 ? 28 : 34)
            .background(Color.townGreen, in: Capsule())
                .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).fixedSize()
        .dynamicTypeSize(...DynamicTypeSize.large)
        .position(x: office.midX, y: office.minY + office.height * 0.42)
        .accessibilityLabel("Control room").accessibilityHint("The kiosk, the tablets, the lights and the car")
    }

    private func tag(_ name: String, count: Int, tight: Bool) -> some View {
        (Text(name) + Text(count > 0 ? "  \(count)" : "").foregroundStyle(Color.townNight.opacity(0.6)))
            .font(.custom("DMSans-Medium", size: tight ? 9 : 11, relativeTo: .caption2))
            .foregroundStyle(Color.townNight)
            .lineLimit(1)
            .padding(.horizontal, tight ? 3 : 6).padding(.vertical, 2)
            .background(Color.white.opacity(0.94), in: UnevenRoundedRectangle(topTrailingRadius: 4))
            .fixedSize()
            .dynamicTypeSize(...DynamicTypeSize.large)
            .allowsHitTesting(false)
    }
}

/// The yellow notes hanging in a room: only what is due today or this week. Everything else there
/// is in the list beside the picture.
private struct NoteStack: View {
    let notes: [TownNotes.Note]
    let box: CGSize
    let onOpen: (SymphonyTask) -> Void
    let onMore: () -> Void

    var body: some View {
        let z: CGFloat = box.width > 260 ? 92 : box.width > 120 ? 52 : 30
        let cols = max(1, Int((box.width * 0.62) / (z + 5))), rows = max(1, Int((box.height - 24) / (z + 5)))
        let fit = min(cols * rows, 6)
        let show = z < 40 ? [] : notes.count > fit ? Array(notes.prefix(max(0, fit - 1))) : notes
        let left = notes.count - show.count
        if !notes.isEmpty {
            LazyVGrid(columns: Array(repeating: GridItem(.fixed(z), spacing: 5), count: min(cols, show.count + (left > 0 ? 1 : 0))), alignment: .trailing, spacing: 5) {
                ForEach(show) { n in
                    Button { onOpen(n.task) } label: { paper(n.task.title, z: z) }
                        .buttonStyle(.plain).draggable(n.task.id.uuidString)
                }
                if left > 0 {
                    Button(action: onMore) {
                        Text(show.isEmpty ? "\(left)" : "+\(left)")
                            .font(.custom("DMSans-SemiBold", fixedSize: z < 40 ? 13 : 18))
                            .foregroundStyle(Color.townNight)
                            .frame(width: z, height: z)
                            .background(Color.townNote)
                            .shadow(color: .black.opacity(0.25), radius: 2, y: 1)
                    }
                    .buttonStyle(.plain)
                }
            }
            .fixedSize()
        }
    }

    private func paper(_ title: String, z: CGFloat) -> some View {
        Text(title)
            .font(.custom("DMSans-Medium", fixedSize: z > 80 ? 12 : 7.5))
            .foregroundStyle(Color.townNight)
            .lineLimit(z > 80 ? 5 : 4)
            .multilineTextAlignment(.leading)
            .padding(z > 80 ? 7 : 4)
            .frame(width: z, height: z, alignment: .topLeading)
            .background(Color.townNote)
            .shadow(color: .black.opacity(0.25), radius: 2, y: 1)
    }
}

extension Color {
    static let townNight = Color(hex: 0x18282D)
    static let townNote  = Color(hex: 0xFFE58A)
    static let townAlert = Color(hex: 0xEE5A2C)
    static let townGreen = Color(hex: 0x15695A)
}

/// A building's sign: its mark, a dot when something there needs you, and its name while a pointer
/// rests on it or a finger presses it.
struct TownSign: View {
    let name: String
    let icon: String
    let lit: Bool
    var named = false
    let across: CGFloat

    var body: some View {
        Image(systemName: icon)
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(lit ? Color.townNight : .white)
            .frame(width: 34, height: 34)
            .background(lit ? Color.white : Color.townNight.opacity(0.75), in: Circle())
            .shadow(color: .black.opacity(0.28), radius: 2, y: 1)
            .overlay(alignment: .topTrailing) {
                if lit { Circle().fill(Color.townAlert).frame(width: 11, height: 11).overlay(Circle().stroke(.white, lineWidth: 1.5)).offset(x: 2, y: -2) }
            }
            .overlay(alignment: .top) {
                if named {
                    Text(name)
                        .font(.custom("DMSans-SemiBold", size: 13, relativeTo: .footnote)).foregroundStyle(.white)
                        .padding(.horizontal, 10).padding(.vertical, 5)
                        .background(Color.townNight, in: RoundedRectangle(cornerRadius: 8))
                        .fixedSize()
                        // A long name at the edge slides in to stay whole.
                        .visualEffect { [across] name, at in
                            let f = at.frame(in: .named("town"))
                            return name.offset(x: f.minX < 8 ? 8 - f.minX : min(0, across - 8 - f.maxX))
                        }
                        .offset(y: 40)
                        .transition(.opacity)
                        .dynamicTypeSize(...DynamicTypeSize.xLarge)
                }
            }
            .animation(.easeOut(duration: 0.15), value: named)
            .allowsHitTesting(false)
    }
}

/// A button whose sign knows it is being pressed, so holding a finger on it shows the name.
struct SignPress<Sign: View>: ButtonStyle {
    let sign: (Bool) -> Sign
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.overlay(alignment: .top) { sign(configuration.isPressed) }
    }
}
