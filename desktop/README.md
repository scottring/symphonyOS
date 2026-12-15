# Symphony Mac Shell

Tauri v2 wrapper around the deployed web app (`https://app.symphony-os.com`).
The frontend is remote-loaded: pushing to `main` updates the Mac app on next
launch — never bundle the frontend here.

## Dev

    cd desktop && npm install && npm run dev

## Release build → /Applications

    cd desktop && npm run build
    cp -R src-tauri/target/release/bundle/macos/Symphony.app /Applications/

## Features

- **⌃⌥Space** anywhere → Symphony comes forward with its full ⌘K open (dates,
  repeats, areas, search). Add or Esc hands focus back to the app you were in;
  opening a search result keeps Symphony up. (Until 2026-10-02 this was ⌘⇧Space
  and a separate Inbox-only palette at `/capture`.)
- Native menu bar: **⌘N** new task, **⌘1–7** Today / Week / Month / Season /
  Year / Inbox / Routines, real Edit menu (⌘C/⌘V work)
- Menu-bar extra: today's remaining count + task list, live via Supabase
  realtime → web bridge → tray
- Launch at Login (Symphony menu), close-to-hide, Dock reopen
- **⌘K → Screenshot** (2026-10-30): Symphony hides, macOS's own crosshair
  (`screencapture -i`) picks a region — Space switches to a window, Esc cancels
  — and the picture comes back into the box, which files it like a photo. The
  first shot asks for **Screen Recording** permission (System Settings →
  Privacy & Security); reopen Symphony after granting it, or shots show only
  the desktop. In a browser or a shell built before
  this, the tile tells you to paste a ⌃⇧⌘4 shot instead.

## Why `dragDropEnabled: false`

The main window sets `"dragDropEnabled": false` — **do not remove it.** With
Tauri's drag-drop handler on (the default), wry subclasses the WKWebView and
overrides `draggingEntered:` / `draggingUpdated:` / `performDragOperation:`
(`wry/src/wkwebview/drag_drop.rs`). Tauri's handler returns `true`
unconditionally (`tauri-runtime-wry/src/lib.rs`), so wry never forwards to
`super` and **WebKit never sees the drag** — the page gets no `dragover` and no
`drop`.

The symptom is a drag that visibly starts and then no drop target ever lights
up: on `/month` a move could be picked up off the shelf but no week column
would accept it; same for any other HTML5 drag surface and for dragging a file
into a detail panel's Photos & files zone. All of it worked in a browser, which
is the tell. Turning the handler off is free here — the shell never listens for
Tauri drag-drop events, so nothing native depended on it.

Same class as the `target="_blank"` / `tel:` bug: the shell intercepting a web
behavior. See "Known limitations" below.

## How the shell talks to the web app

Event contract (see `src/lib/desktop.ts` and `src/desktop/` in the web repo):
`shell:navigate`, `shell:quick-capture`, `shell:quick-add-global`,
`shell:hide-app`, `shell:tray-update`, `shell:screenshot` (answered by
`shell:screenshot-started` at once, then `shell:screenshot-result` with a base64
JPEG). The remote origin is granted event access in
`src-tauri/capabilities/remote.json`; the site CSP allows Tauri IPC
(`ipc:` in connect-src, vercel.json).

### The floating Quick Add (⌃⌥Space)

With Symphony in front, ⌃⌥Space opens its own ⌘K. From any other app it shows a
second, see-through window (`quickadd`, kept loaded and hidden, at
`/quick-add`) and leaves the main window exactly as it was. The little window
draws the same Quick Add box but holds no data: the main window does the
saving and says where each thing went (`src/desktop/quickAddLink.ts`, events
`quickadd:*`). If the main window doesn't answer in four seconds the words go
to the Inbox. Closing it returns to the app you were in (`CAME_FROM`).

## Parity sweep (2026-08-05)

Every web API the app uses was checked against what this shell actually passes
through. Findings, so nobody re-derives them:

**Verified working — no action needed.** File inputs (`<input type="file">`,
10+ call sites) — wry implements `runOpenPanelWithParameters:`, so the native
open panel appears. Camera/mic — wry grants `requestMediaCapturePermission`, but only once `Info.plist` carries `NSCameraUsageDescription` / `NSMicrophoneUsageDescription`; without the mic one, tapping Talk crashes the app (TCC SIGABRT).
Clipboard read/write — WebKit supports it, and the Edit menu covers ⌘C/⌘V.
`webkitSpeechRecognition` (`useTranscription`) is absent in WKWebView, but the
hook feature-detects and hides the UI, so it degrades correctly rather than
breaking. No downloads, notifications, or service workers in the app.

**Fixed.** HTML5 drag-and-drop (see above). `tel:`/`sms:`/`mailto:` from
`location.href` and `window.open` (see `system_scheme_plugin`, and note the
hand-off *destination* matters too — `open_externally` pins Phone.app/Messages
because Chrome had claimed `tel:`). Printing (see `PRINT_BRIDGE_JS`).

**Still broken — known cost:**

- **Geolocation.** `navigator.geolocation` (DirectionsBuilder's "use my
  location", `useWeather`'s auto-location) fails in the shell: wry implements
  geolocation on Android only, and WKWebView needs the host app to vend
  CoreLocation. Fixing means a CoreLocation bridge plus an
  `NSLocationWhenInUseUsageDescription` in the bundle — real work, not a flag.
  Both call sites already feature-detect and fall back, so it degrades rather
  than hangs.
(Printing was on this list and is now fixed — see `PRINT_BRIDGE_JS` in
`lib.rs`. The subtlety worth keeping in mind: a browser's `window.print()`
blocks, AppKit's is a sheet that renders the page *after* the call returns, so
the page must hold its print-only DOM until the sheet is gone. `TodayView` now
ends a print on `afterprint` alone, guarded by a test — don't "simplify" the
eager teardown back in.)

## Known limitations (v1, deliberate)

- Google OAuth may reject the embedded webview (`disallowed_useragent`) —
  connect Google Calendar from a browser; the app uses the stored connection.
  Note `useGoogleCalendar` does `window.location.href = data.url`, which sends
  the **main window** to Google with no browser chrome and no way back. Routing
  that one URL to the system browser would likely retire this limitation, but
  it changes where auth completes — a product call, not a bug fix.
- Tray icon is the colored app icon, not a monochrome template icon.
- No native notifications, no dock badge (deferred).
- Signed with Scott's Apple Development certificate (`bundle.macOS.signingIdentity`,
  hardened runtime off, not notarized) — personal use on this machine. The
  stable signature is what lets macOS keep Screen Recording / camera / mic
  permission across rebuilds; an ad-hoc build gets a new identity every time
  and macOS asks again (2026-10-30). Someone else building needs their own
  identity there, or to remove the key for an ad-hoc build.
