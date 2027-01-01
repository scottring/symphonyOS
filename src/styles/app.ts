// The app's stylesheets, in the order their rules apply. main.tsx loads this
// before first paint. Keep the order: later sheets settle earlier ones.

// One design system. "Your place" (Settings) is the only theme choice; the
// old Appearance switch (Kinetic Clarity) was retired 2026-09-23, so a saved
// 'kinetic' preference no longer strands anyone on a look they can't leave.
import '../index.css'
// The layout system's shared shapes, after index.css so they settle it
// (docs/design-system/LAYOUT-SYSTEM.md).
import './layout-system.css'
// The conversational canvas's shared forms, drawn on the same tokens.
import './canvas.css'
import './canvas-today.css'
// Today as an open journal (board A, 2026-11-11), over canvas-today.css.
import './today-journal.css'
// The shell in the same look: the pane as a card, the Tell Symphony bar.
import './journal-chrome.css'
import './canvas-plan.css'
// The deck: one card at a time (Friday session).
import './deck.css'
import './choose.css'
import './canvas-routines.css'
// Discussions with someone: the top-bar count, the phone's Waiting on you.
import './discussions.css'
// One menu, one look (2027-01-01): the park on every page.
import './one-look.css'
