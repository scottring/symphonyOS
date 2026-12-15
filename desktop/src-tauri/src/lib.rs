use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use objc2::{class, msg_send};
use objc2::runtime::AnyObject;
use serde::{Deserialize, Serialize};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::time::Duration;
use tauri::menu::{
    AboutMetadata, CheckMenuItemBuilder, Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder,
};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Listener, Manager};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::ShortcutState;

// Schemes macOS owns and WKWebView silently drops. Kept in sync with the
// SYSTEM_SCHEMES list inside EXTERNAL_LINKS_JS below.
const SYSTEM_SCHEMES: [&str; 4] = ["tel", "mailto", "sms", "facetime"];

/// Hand a URL to macOS. The allowlist is the security boundary: the page can
/// ask for these and nothing else (no file://, no arbitrary app schemes).
///
/// Plain `open <url>` is NOT enough for tel:. Launch Services sends a scheme to
/// whichever app claimed the default, and on this machine Google Chrome claimed
/// `tel:` — so tapping a phone number yanked focus to a browser that cannot
/// place a call and then did nothing. Handing off "correctly" was
/// indistinguishable from the shell being broken, which is why this looked
/// unfixed after the navigation hook landed.
///
/// Phone.app claims `tel` (alongside facetime-audio, telephony) and is what
/// actually dials; Messages claims `sms`. Pin the two schemes that have exactly
/// one right destination rather than trusting whatever registered last.
/// mailto: → Mail and http(s) → the default browser are already correct, so
/// those still go through the normal default.
fn open_externally(url: &str) {
    let allowed = ["https://", "http://", "tel:", "mailto:", "sms:", "facetime:"];
    if !allowed.iter().any(|p| url.starts_with(p)) {
        return;
    }

    let pinned = if url.starts_with("tel:") {
        // Phone.app is macOS 26+; before that FaceTime was the dialer.
        if std::path::Path::new("/System/Applications/Phone.app").exists() {
            Some("Phone")
        } else {
            Some("FaceTime")
        }
    } else if url.starts_with("sms:") {
        Some("Messages")
    } else {
        None
    };

    let mut cmd = std::process::Command::new("open");
    if let Some(app) = pinned {
        cmd.arg("-a").arg(app);
    }
    let _ = cmd.arg(url).spawn();
}

/// Catch `tel:`/`sms:`/`mailto:`/`facetime:` **navigations** and hand them to
/// macOS.
///
/// EXTERNAL_LINKS_JS already intercepts anchor *clicks*, but a click is only
/// one of the ways the app reaches a phone: it also does
/// `window.location.href = 'tel:…'` (ContactCard, DetailPanelRedesign) and
/// `window.open('tel:…', '_self')` (TodayView, DailyBriefing,
/// ProactiveSuggestionChips). Neither is a click, so neither was intercepted —
/// WKWebView accepted the navigation and then did nothing with it, and every
/// call/text/email action in those surfaces was dead in the Mac app while
/// working in any browser.
///
/// A navigation policy hook is the one place ALL of them converge — anchors,
/// `location.href`, `window.open(…, '_self')`, form submits, and anything added
/// later. Returning false cancels the doomed navigation.
fn system_scheme_plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("symphony-system-schemes")
        .on_navigation(|_webview, url| {
            if SYSTEM_SCHEMES.contains(&url.scheme()) {
                open_externally(url.as_str());
                return false;
            }
            true
        })
        .build()
}

// WKWebView silently drops target="_blank" clicks and window.open() calls —
// there is no popup handler in this shell, so external links did nothing.
// This script (injected on every page load) forwards external http(s) URLs to
// Rust over the event bridge the page is already permitted to use
// (capabilities/remote.json → core:event:default); Rust hands them to the
// system browser via `open`.
//
// Division of labour with system_scheme_plugin above: that hook owns every
// tel:/sms:/mailto: *navigation*, which is the durable catch-all. This script
// owns the two things a navigation hook cannot see — popup requests
// (`window.open`, including `target="_blank"`) and http(s) links that should
// leave the app rather than replace it.
const EXTERNAL_LINKS_JS: &str = r#"
(function () {
  if (window.__symphonyExternalLinks) return;
  window.__symphonyExternalLinks = true;
  var external = function (raw) {
    try {
      var u = new URL(raw, location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      return u.origin === location.origin ? null : u.href;
    } catch (e) { return null; }
  };
  var send = function (url) {
    if (window.__TAURI__ && window.__TAURI__.event) {
      window.__TAURI__.event.emit('shell:open-external', url);
    }
  };
  var SYSTEM_SCHEMES = ['tel:', 'mailto:', 'sms:', 'facetime:'];
  var systemScheme = function (raw) {
    var s = String(raw || '').toLowerCase();
    return SYSTEM_SCHEMES.some(function (p) { return s.indexOf(p) === 0; });
  };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.href || '';
    if (systemScheme(href)) {
      // WKWebView ignores tel:/mailto:/… navigations — hand them to macOS.
      e.preventDefault();
      e.stopPropagation();
      send(href);
      return;
    }
    var url = external(href);
    if (url && (a.target === '_blank' || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      e.stopPropagation();
      send(url);
    }
  }, true);
  var originalOpen = window.open ? window.open.bind(window) : null;
  window.open = function (raw) {
    // window.open('mailto:…', '_blank') asks for a popup, and a popup request
    // is NOT a navigation — the Rust navigation hook never sees it. Catch it
    // here. ('_self' variants do navigate, so they are caught either way.)
    if (raw && systemScheme(raw)) { send(String(raw)); return null; }
    var url = raw ? external(String(raw)) : null;
    if (url) { send(url); return null; }
    return originalOpen ? originalOpen.apply(null, arguments) : null;
  };
})();
"#;

// WKWebView's window.print() is a silent no-op — there is no print path in a
// bare webview — so Today's "print the list" did nothing in the Mac app.
//
// The timing is the whole problem. A browser's window.print() BLOCKS: the page
// mounts its print-only list, calls print, and tears the list down when the
// call returns. AppKit's print panel is a SHEET — it returns immediately and
// renders the page only once the user confirms — so the page must hold its
// printable DOM for as long as the sheet is up. wry runs the operation with a
// null delegate, so there is no completion callback to wait on.
//
// Hence: the next deliberate interaction with the PAGE ends the print. Clicks
// inside the sheet never reach the page, so this fires only after the sheet is
// gone — always late, never early. Being late costs nothing: the printable list
// is `display: none` on screen (see `.print-only` in index.css), so a stale one
// is invisible until the synthetic `afterprint` clears it.
const PRINT_BRIDGE_JS: &str = r#"
(function () {
  if (window.__symphonyPrint) return;
  window.__symphonyPrint = true;
  var tauri = window.__TAURI__ && window.__TAURI__.event;
  if (!tauri) return;
  var appAsked = false;
  var endPrint = function () {
    window.removeEventListener('pointerdown', endPrint, true);
    window.removeEventListener('keydown', endPrint, true);
    window.dispatchEvent(new Event('afterprint'));
  };
  var runPrint = function () {
    tauri.emit('shell:print');
    window.addEventListener('pointerdown', endPrint, true);
    window.addEventListener('keydown', endPrint, true);
  };
  window.print = function () { appAsked = true; runPrint(); };
  // Cmd+P from the menu bar. Let the page swap in its print-only DOM first
  // (Today mounts the compact list on `beforeprint`); if nothing on the page
  // claimed it within two frames, print the page as it stands — which is what
  // Cmd+P does in a browser.
  tauri.listen('shell:print-request', function () {
    appAsked = false;
    window.dispatchEvent(new Event('beforeprint'));
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { if (!appAsked) runPrint(); });
    });
  });
})();
"#;

// The horizon rail (Today → Year) is the app's main navigation; Inbox and
// Routines follow it. Each id maps to a view the page resolves to a route.
const NAV_EVENTS: [(&str, &str); 7] = [
    ("nav-today", "today"),
    ("nav-week", "week"),
    ("nav-month", "month"),
    ("nav-season", "season"),
    ("nav-year", "year"),
    ("nav-inbox", "inbox"),
    ("nav-routines", "routines"),
];

fn show_main(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.set_focus();
    }
}

/// The app you were in when the box opened, so closing it puts you back there.
static CAME_FROM: AtomicI32 = AtomicI32::new(0);

/// pid of the frontmost app, or 0 when that is Symphony itself.
fn frontmost_pid() -> i32 {
    unsafe {
        let ws: *mut AnyObject = msg_send![class!(NSWorkspace), sharedWorkspace];
        let front: *mut AnyObject = msg_send![ws, frontmostApplication];
        if front.is_null() {
            return 0;
        }
        let pid: i32 = msg_send![front, processIdentifier];
        if pid == std::process::id() as i32 { 0 } else { pid }
    }
}

fn activate_pid(pid: i32) {
    unsafe {
        let other: *mut AnyObject =
            msg_send![class!(NSRunningApplication), runningApplicationWithProcessIdentifier: pid];
        if !other.is_null() {
            let _: bool = msg_send![other, activateWithOptions: 0usize];
        }
    }
}

fn app_is_hidden() -> bool {
    unsafe {
        let ns_app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
        msg_send![ns_app, isHidden]
    }
}

/// ⌃⌥Space from any app. Already in Symphony: its own ⌘K opens, in place.
/// Anywhere else: the same box floats over what you're doing by itself, and
/// the main window stays exactly as it was (Scott, 2026-12-15).
fn global_quick_add(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let app = &handle;
        let main = app.get_webview_window("main");
        let in_symphony = main
            .as_ref()
            .map(|w| w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false))
            .unwrap_or(false);
        if in_symphony {
            let _ = app.emit_to("main", "shell:quick-add-global", false);
            return;
        }
        let Some(panel) = app.get_webview_window("quickadd") else { return };
        if panel.is_visible().unwrap_or(false) && panel.is_focused().unwrap_or(false) {
            return;
        }
        CAME_FROM.store(frontmost_pid(), Ordering::SeqCst);
        // Un-hiding the app (⌘H) brings back every window it had; close the
        // main one first so only the box appears. The Dock icon reopens it.
        if app_is_hidden() {
            if let Some(w) = &main {
                let _ = w.hide();
            }
        }
        place_on_active_screen(app, &panel);
        let _ = panel.show();
        let _ = panel.set_focus();
        let _ = app.emit_to("quickadd", "quickadd:shown", ());
    });
}

/// Centre the box on the screen the pointer is on.
fn place_on_active_screen(app: &AppHandle, panel: &tauri::WebviewWindow) {
    let (Ok(cursor), Ok(size)) = (app.cursor_position(), panel.outer_size()) else { return };
    let Ok(Some(screen)) = app.monitor_from_point(cursor.x, cursor.y) else { return };
    let (p, s) = (screen.position(), screen.size());
    let _ = panel.set_position(tauri::PhysicalPosition::new(
        p.x + (s.width as i32 - size.width as i32) / 2,
        p.y + (s.height as i32 - size.height as i32) / 2,
    ));
}

/// Put the box away and go back to the app you were in.
fn close_quick_add(app: &AppHandle, go_back: bool) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let Some(panel) = handle.get_webview_window("quickadd") else { return };
        // Clicked into another app already: it has the focus, leave it there.
        let had_focus = panel.is_focused().unwrap_or(false);
        let _ = panel.hide();
        let pid = CAME_FROM.swap(0, Ordering::SeqCst);
        if !go_back || !had_focus {
            return;
        }
        let main_open = handle
            .get_webview_window("main")
            .map(|w| w.is_visible().unwrap_or(false))
            .unwrap_or(false);
        if pid != 0 {
            activate_pid(pid);
        } else if !main_open {
            // Opened from Symphony with no window up: nothing left to look at.
            let _ = handle.hide();
        }
    });
}

// Shape read by requestDesktopScreenshot (src/lib/desktop.ts) — keep in sync.
// `image` is a base64 JPEG; neither field set means you pressed Esc.
#[derive(Serialize, Clone)]
struct ScreenshotResult {
    image: Option<String>,
    error: Option<String>,
}

static SCREENSHOT_RUNNING: AtomicBool = AtomicBool::new(false);

/// Matches AppKit's default animation, which `animator` uses.
const FADE_MS: u64 = 250;

/// Animate a window's opacity with AppKit's own animator (smooth,
/// on the compositor). Tauri has no opacity API, so this talks to the
/// NSWindow directly; AppKit wants it on the main thread.
fn fade(app: &AppHandle, label: &str, alpha: f64) {
    let Some(win) = app.get_webview_window(label) else { return };
    let target = win.clone();
    let _ = win.run_on_main_thread(move || {
        let Ok(ptr) = target.ns_window() else { return };
        let Some(window) = (unsafe { (ptr as *const AnyObject).as_ref() }) else { return };
        unsafe {
            let animator: *const AnyObject = msg_send![window, animator];
            if let Some(animator) = animator.as_ref() {
                let _: () = msg_send![animator, setAlphaValue: alpha];
            }
        }
    });
}

/// ⌘K's Screenshot tile: get out of the way, let macOS's own crosshair pick a
/// region of whatever is behind, then come back with the picture. The first
/// use asks for Screen Recording permission (System Settings → Privacy &
/// Security), and Symphony has to be reopened once it is granted; until then
/// the shot shows only the desktop.
fn take_screenshot(app: &AppHandle, from: &str) -> ScreenshotResult {
    // Fade out rather than vanish, then hide so the app behind is the
    // frontmost one under the crosshair. The window stays transparent while
    // hidden and fades back in when the shot is done (see the listener).
    fade(app, from, 0.0);
    std::thread::sleep(Duration::from_millis(FADE_MS));
    if from == "quickadd" {
        // Only the box steps aside; a main window you can see may be the subject.
        let pid = CAME_FROM.load(Ordering::SeqCst);
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(w) = handle.get_webview_window("quickadd") {
                let _ = w.hide();
            }
            if pid != 0 {
                activate_pid(pid);
            }
        });
    } else {
        let _ = app.hide();
    }
    std::thread::sleep(Duration::from_millis(60));
    let path = std::env::temp_dir().join(format!("symphony-shot-{}.jpg", std::process::id()));
    let _ = std::fs::remove_file(&path);
    // -i region (Space switches to a window), -x no shutter sound.
    let status = Command::new("/usr/sbin/screencapture")
        .args(["-i", "-x", "-t", "jpg"])
        .arg(&path)
        .status();
    let result = match status {
        Err(e) => ScreenshotResult { image: None, error: Some(format!("screencapture failed: {e}")) },
        // Esc leaves no file behind.
        Ok(_) => match std::fs::read(&path) {
            Ok(bytes) => ScreenshotResult { image: Some(STANDARD.encode(bytes)), error: None },
            Err(_) => ScreenshotResult { image: None, error: None },
        },
    };
    let _ = std::fs::remove_file(&path);
    result
}

// Shape emitted by the web bridge (src/desktop/trayPayload.ts) — keep in sync.
#[derive(Deserialize)]
struct TrayItem {
    #[allow(dead_code)]
    id: String,
    title: String,
}

#[derive(Deserialize)]
struct TrayPayload {
    remaining: u32,
    items: Vec<TrayItem>,
}

fn tray_menu(app: &AppHandle, payload: &TrayPayload) -> tauri::Result<Menu<tauri::Wry>> {
    let mut builder = MenuBuilder::new(app);
    let header_text = if payload.remaining == 0 {
        "Today — all done".to_string()
    } else {
        format!("Today — {} remaining", payload.remaining)
    };
    builder = builder
        .item(
            &MenuItemBuilder::with_id("tray-header", header_text)
                .enabled(false)
                .build(app)?,
        )
        .separator();
    for (i, item) in payload.items.iter().enumerate() {
        let mut title = item.title.clone();
        if title.chars().count() > 40 {
            title = format!("{}…", title.chars().take(39).collect::<String>());
        }
        builder = builder.item(&MenuItemBuilder::with_id(format!("tray-task-{i}"), title).build(app)?);
    }
    builder
        .separator()
        .item(&MenuItemBuilder::with_id("tray-open", "Open Symphony").build(app)?)
        .item(
            &MenuItemBuilder::with_id("tray-capture", "Quick Add")
                .accelerator("Ctrl+Alt+Space")
                .build(app)?,
        )
        .separator()
        .quit()
        .build()
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let initial = TrayPayload { remaining: 0, items: vec![] };
    let menu = tray_menu(app, &initial)?;
    TrayIconBuilder::with_id("main-tray")
        .icon(app.default_window_icon().expect("app icon").clone())
        .menu(&menu)
        .show_menu_on_left_click(true)
        .build(app)?;
    Ok(())
}

fn update_tray(app: &AppHandle, payload: &TrayPayload) {
    let Some(tray) = app.tray_by_id("main-tray") else {
        return;
    };
    if let Ok(menu) = tray_menu(app, payload) {
        let _ = tray.set_menu(Some(menu));
    }
    let title = if payload.remaining > 0 {
        Some(payload.remaining.to_string())
    } else {
        None
    };
    let _ = tray.set_title(title);
}

fn build_menu(app: &AppHandle, autostart_enabled: bool) -> tauri::Result<Menu<tauri::Wry>> {
    let launch_login = CheckMenuItemBuilder::with_id("launch-login", "Launch at Login")
        .checked(autostart_enabled)
        .build(app)?;

    let app_menu = SubmenuBuilder::new(app, "Symphony")
        .about(Some(AboutMetadata::default()))
        .separator()
        .item(&launch_login)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;

    let file_menu = SubmenuBuilder::new(app, "File")
        .item(
            &MenuItemBuilder::with_id("new-capture", "New Task…")
                .accelerator("Cmd+N")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id("print", "Print…")
                .accelerator("Cmd+P")
                .build(app)?,
        )
        .separator()
        .close_window()
        .build()?;

    // A real Edit menu is what makes Cmd+C/V/X/A work inside the webview.
    let edit_menu = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;

    // The shell loads the live site; Reload picks up a new deploy or settings
    // change without quitting (Cmd+R does nothing in a bare WKWebView).
    let mut view_menu = SubmenuBuilder::new(app, "View")
        .item(
            &MenuItemBuilder::with_id("reload", "Reload")
                .accelerator("Cmd+R")
                .build(app)?,
        )
        .separator();
    for (i, (id, label)) in [
        ("nav-today", "Today"),
        ("nav-week", "Week"),
        ("nav-month", "Month"),
        ("nav-season", "Season"),
        ("nav-year", "Year"),
        ("nav-inbox", "Inbox"),
        ("nav-routines", "Routines"),
    ]
    .iter()
    .enumerate()
    {
        if i == 5 {
            view_menu = view_menu.separator();
        }
        view_menu = view_menu.item(
            &MenuItemBuilder::with_id(*id, *label)
                .accelerator(format!("Cmd+{}", i + 1))
                .build(app)?,
        );
    }
    let view_menu = view_menu.build()?;

    let window_menu = SubmenuBuilder::new(app, "Window")
        .minimize()
        .separator()
        .fullscreen()
        .build()?;

    Menu::with_items(
        app,
        &[&app_menu, &file_menu, &edit_menu, &view_menu, &window_menu],
    )
}

fn handle_menu_event(app: &AppHandle, id: &str) {
    if id == "tray-open" || id.starts_with("tray-task-") {
        show_main(app);
        let _ = app.emit_to("main", "shell:navigate", "today");
        return;
    }
    if id == "tray-capture" {
        global_quick_add(app);
        return;
    }
    if id == "launch-login" {
        // The CheckMenuItem toggles its own checkmark; flip the real state to match.
        let autolaunch = app.autolaunch();
        let enabled = autolaunch.is_enabled().unwrap_or(false);
        let result = if enabled {
            autolaunch.disable()
        } else {
            autolaunch.enable()
        };
        if result.is_err() {
            eprintln!("failed to toggle launch at login");
        }
        return;
    }
    if id == "reload" {
        // Both windows, so the floating box never runs an older version.
        for win in app.webview_windows().values() {
            let _ = win.eval("window.location.reload()");
        }
        return;
    }
    if id == "print" {
        show_main(app);
        let _ = app.emit_to("main", "shell:print-request", ());
        return;
    }
    if id == "new-capture" {
        show_main(app);
        let _ = app.emit_to("main", "shell:quick-capture", ());
        return;
    }
    for (menu_id, view) in NAV_EVENTS {
        if id == menu_id {
            show_main(app);
            let _ = app.emit_to("main", "shell:navigate", view);
            return;
        }
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(system_scheme_plugin())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_shortcuts(["ctrl+alt+space"])
                .expect("valid shortcut")
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        global_quick_add(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
            let menu = build_menu(app.handle(), autostart_enabled)?;
            app.set_menu(menu)?;
            build_tray(app.handle())?;
            // Today's remaining tasks stream in from the web bridge.
            let tray_handle = app.handle().clone();
            app.listen_any("shell:tray-update", move |event| {
                if let Ok(payload) = serde_json::from_str::<TrayPayload>(event.payload()) {
                    update_tray(&tray_handle, &payload);
                }
            });
            // A ⌃⌥Space add is done (added or Esc): hide Symphony so macOS
            // returns focus to the app you were in.
            let hide_handle = app.handle().clone();
            app.listen_any("shell:hide-app", move |_| {
                let _ = hide_handle.hide();
            });
            // The floating box: put away (Esc, click away), or on to Symphony.
            let close_handle = app.handle().clone();
            app.listen_any("quickadd:close", move |_| close_quick_add(&close_handle, true));
            let open_handle = app.handle().clone();
            app.listen_any("quickadd:open-main", move |_| {
                close_quick_add(&open_handle, false);
                if let Some(win) = open_handle.get_webview_window("main") {
                    let _ = win.unminimize();
                }
                show_main(&open_handle);
            });
            // ⌘K's Screenshot tile. Ack at once so the page knows this shell
            // can do it; the picture follows when the crosshair is done.
            let shot_handle = app.handle().clone();
            app.listen_any("shell:screenshot", move |_| {
                let app = shot_handle.clone();
                // Whichever box asked is the one on screen.
                let from = match app.get_webview_window("quickadd") {
                    Some(w) if w.is_visible().unwrap_or(false) => "quickadd",
                    _ => "main",
                };
                let _ = app.emit_to(from, "shell:screenshot-started", ());
                if SCREENSHOT_RUNNING.swap(true, Ordering::SeqCst) {
                    return;
                }
                std::thread::spawn(move || {
                    let result = take_screenshot(&app, from);
                    if let Some(win) = app.get_webview_window(from) {
                        let _ = win.show();
                        let _ = win.set_focus();
                    }
                    fade(&app, from, 1.0);
                    let _ = app.emit_to(from, "shell:screenshot-result", result);
                    SCREENSHOT_RUNNING.store(false, Ordering::SeqCst);
                });
            });
            // The page asks AppKit to print (see PRINT_BRIDGE_JS).
            let print_handle = app.handle().clone();
            app.listen_any("shell:print", move |_| {
                if let Some(win) = print_handle.get_webview_window("main") {
                    let _ = win.print();
                }
            });
            // External links forwarded by EXTERNAL_LINKS_JS → system browser.
            app.listen_any("shell:open-external", move |event| {
                if let Ok(url) = serde_json::from_str::<String>(event.payload()) {
                    open_externally(&url);
                }
            });
            Ok(())
        })
        .on_page_load(|webview, _payload| {
            let _ = webview.eval(EXTERNAL_LINKS_JS);
            let _ = webview.eval(PRINT_BRIDGE_JS);
        })
        .on_window_event(|window, event| {
            // Mac convention: the red button closes the window, not the app.
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    let _ = window.hide();
                    api.prevent_close();
                }
            }
            // ⌘W in the floating box puts it away; it stays loaded for next time.
            if window.label() == "quickadd" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    close_quick_add(window.app_handle(), true);
                }
            }
        })
        .on_menu_event(|app, event| handle_menu_event(app, event.id().as_ref()))
        .build(tauri::generate_context!())
        .expect("error while building Symphony")
        .run(|app, event| {
            // Dock-icon click with no visible windows restores the main window.
            if let tauri::RunEvent::Reopen { .. } = event {
                show_main(app);
            }
        });
}
