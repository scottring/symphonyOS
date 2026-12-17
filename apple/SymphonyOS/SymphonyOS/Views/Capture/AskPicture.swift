import SwiftUI
import ImageIO
import PhotosUI
import UniformTypeIdentifiers

/// A picture for Symphony's agent, made small enough to send: a photo, a screenshot, a scan.
enum AskPicture {
    /// Upright JPEG, at most `side` across, or nil when the data isn't a picture.
    static func prepared(_ data: Data, side: Int = 1568) -> Data? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: side,
              ] as CFDictionary) else { return nil }
        let out = NSMutableData()
        guard let to = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(to, image, [kCGImageDestinationLossyCompressionQuality: 0.8] as CFDictionary)
        return CGImageDestinationFinalize(to) ? out as Data : nil
    }

    static func view(_ jpeg: Data) -> Image? {
        #if os(iOS)
        UIImage(data: jpeg).map(Image.init(uiImage:))
        #else
        NSImage(data: jpeg).map(Image.init(nsImage:))
        #endif
    }
}

/// Take a photo, choose one, or (Mac) pick a file.
struct AskPictureButton<L: View>: View {
    var onPage: (() -> Void)?
    let onPicture: (Data) -> Void
    @ViewBuilder let label: () -> L

    @State private var choosing = false
    @State private var item: PhotosPickerItem?
    #if os(iOS)
    @State private var camera = false
    #else
    @State private var files = false
    #endif

    var body: some View {
        Menu {
            #if os(iOS)
            if CameraPicker.isCameraAvailable { Button { camera = true } label: { Label("Take a photo", systemImage: "camera") } }
            Button { choosing = true } label: { Label("Choose a photo", systemImage: "photo.on.rectangle") }
            if let onPage { Button(action: onPage) { Label("Scan a paper list", systemImage: "doc.viewfinder") } }
            #else
            Button { files = true } label: { Label("Choose a file", systemImage: "folder") }
            Button { choosing = true } label: { Label("Choose from Photos", systemImage: "photo.on.rectangle") }
            #endif
        } label: { label() }
        .menuIndicator(.hidden)
        .accessibilityLabel("Add a picture")
        .photosPicker(isPresented: $choosing, selection: $item, matching: .images)
        .onChange(of: item) { _, picked in
            guard let picked else { return }
            item = nil
            Task { if let d = try? await picked.loadTransferable(type: Data.self) { give(d) } }
        }
        #if os(iOS)
        .fullScreenCover(isPresented: $camera) { CameraPicker { if let d = $0 { give(d) } }.ignoresSafeArea() }
        #else
        .fileImporter(isPresented: $files, allowedContentTypes: [.image]) { result in
            guard let url = try? result.get() else { return }
            let mine = url.startAccessingSecurityScopedResource()
            defer { if mine { url.stopAccessingSecurityScopedResource() } }
            if let d = try? Data(contentsOf: url) { give(d) }
        }
        #endif
    }

    private func give(_ data: Data) {
        if let ready = AskPicture.prepared(data) { onPicture(ready) }
    }
}

extension View {
    /// Drop a picture here, or (Mac) paste one: a screenshot goes in with Command-V.
    func takesPictures(_ onPicture: @escaping (Data) -> Void) -> some View { modifier(TakesPictures(onPicture: onPicture)) }
}

private struct TakesPictures: ViewModifier {
    let onPicture: (Data) -> Void
    #if os(macOS)
    @State private var watch: Any?
    @State private var id = UUID()
    /// The add box and the sheet above it both listen: only the one in front answers.
    @MainActor private static var front: [UUID] = []
    #endif

    func body(content: Content) -> some View {
        content
            .onDrop(of: [.image], isTargeted: nil) { providers in
                guard let p = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.image.identifier) }) else { return false }
                _ = p.loadDataRepresentation(for: .image) { data, _ in
                    guard let ready = data.flatMap({ AskPicture.prepared($0) }) else { return }
                    Task { @MainActor in onPicture(ready) }
                }
                return true
            }
            #if os(macOS)
            // A text field answers Command-V itself and ignores pictures, so they're caught on the way in.
            .onAppear {
                guard watch == nil else { return }
                Self.front.append(id)
                watch = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
                    let board = NSPasteboard.general
                    guard event.modifierFlags.intersection(.deviceIndependentFlagsMask) == .command, event.charactersIgnoringModifiers == "v", Self.front.last == id,
                          board.string(forType: .string) == nil,
                          let raw = board.data(forType: .png) ?? board.data(forType: .tiff), let ready = AskPicture.prepared(raw) else { return event }
                    onPicture(ready)
                    return nil
                }
            }
            .onDisappear { if let watch { NSEvent.removeMonitor(watch) }; watch = nil; Self.front.removeAll { $0 == id } }
            #endif
    }
}
