## Family plan on the kitchen wall

The wall reads a single approved Eastern day. This leaves the existing household board as the fallback. The feed requires the kitchen wall's own active display login, paired by a household owner or admin under Settings → General → Displays. An adult or a kid's tablet cannot use the feed.

1. After release approval, merge the migration and client on main. Apply the migration to the matching Supabase project before enabling the publisher.
2. Generate a dedicated random 32-byte key as lowercase hex in secure storage. Provision the exact kitchen login UUID and SHA-256 digest of the UTF-8 hex text as a row in private.kitchen_days. Use parameter binding. Never put the raw key into SQL, browser code, or a repository.
3. Set KITCHEN_WRITE_KEY and KITCHEN_PUBLIC_API_KEY as server-side secrets on the owner-private planner. Use the matching Supabase public API key, never a service role key. Check outbound access and forwarding of the x-kitchen-key header.
4. Publish the approved household schedule using its current date and revision via the private kitchen-day PUT operation. Check for wall=accepted. A pending result means the planner saved but delivery failed. Read back the latest approved copy before retrying a failed delivery. No draft or calendar refresh publishes a board.
5. Verify with the paired login and an unrelated authenticated test account. Only the paired login should see the approved plan. Verify the physical screen, time zone, handoffs, clearing, and offline fallback. The family calendar stays independent of private commitments.
6. Revoke the display from Settings to stop its reads and any further publication for that login. Verify both fail after revocation. Delete the private.kitchen_days row and remove the dedicated key from the planner to finish cleanup. The reader returns no schedule for a prior date. Storage retains only the most recent copy until it is replaced or deleted.

### Pairing a touch-only wall

From a personal sign-in on the wall, tap More → Settings → Pair this display. A signed-out wall opens the keyboard directly. On a separate phone or computer choose Settings → General → Displays → The kitchen wall → Pair a display. Enter the six characters on the wall and tap Pair this display within ten minutes. An invalid or expired code leaves the original login in place. Cancel closes the keyboard. Successful pairing replaces the sign-in for this browser profile, including its other Symphony tabs. A paired wall hides this action. Check paired displays on the phone before provisioning the plan for that specific login.

### Using the paired screen

Home returns to the current day even during cooking. Use Full day for the timeline and More for secondary tools. Tap Tonight to read the ingredients and directions together. Each column pans independently by finger, mouse drag or wheel. A meal without a linked recipe offers the household recipe shelf. Start cooking opens guided steps. Full recipe or Home leaves the current step and timers running. Tap the cooking shortcut on Home to resume.

For a local visual check use `/kiosk-preview?v1=dinner&kitchen=1` in development. Try a running timer, a trip through More and a return to Home. Confirm a drag across ingredients moves the list without checking a row.

### Browsing dinners

Tap Tonight (or Browse dinners when tonight is empty). Swipe the dates, use the arrows or tap a day to read its ingredients and directions. The strip includes available shared meal-plan dinners up to seven days before and after today, including entries without a recipe. Back to tonight restores the active recipe. Only tonight offers cooking, serving changes, ingredient checks and shopping. Browsing never moves meals or edits a calendar.

### Kitchen guide
Ask opens a read-only lookup for the visible family day, dinner and optional display content supplied after pairing. Home and inactivity discard the question. No personal assistant history or general agent tools are available. Use Connect map on a paired kitchen wall with an adult present. Enter the one-use code into the private guide on an adult device within three minutes, then check that the wall shows the new map. The broadcast relay receives only an encrypted map. If the relay is unavailable, choose the exported JSON map file directly. Use only display-safe content. The map is stored locally for this display and browser, never in the repository. Clear browser data when retiring a device. Update map replaces the local copy. A browser reset requires another transfer.
