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
