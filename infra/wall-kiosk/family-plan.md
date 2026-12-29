## Family plan on the kitchen wall

The wall reads a single approved Eastern day. This leaves the existing household board as the fallback. Authentication is the wall's own signed-in account. Pair only a verified account intended to receive household data. Any device using that login can read the approved items.

1. After release approval, merge the migration and client on main. Apply the migration to the matching Supabase project before enabling the publisher.
2. Generate a dedicated random 32-byte key as lowercase hex in secure storage. Provision the exact kitchen login UUID and SHA-256 digest of the UTF-8 hex text as a row in private.kitchen_days. Use parameter binding. Never put the raw key into SQL, browser code, or a repository.
3. Set KITCHEN_WRITE_KEY and KITCHEN_PUBLIC_API_KEY as server-side secrets on the owner-private planner. Use the matching Supabase public API key, never a service role key. Check outbound access and forwarding of the x-kitchen-key header.
4. Publish the approved household schedule using its current date and revision via the private kitchen-day PUT operation. Check for wall=accepted. A pending result means the planner saved but delivery failed. Read back the latest approved copy before retrying a failed delivery. No draft or calendar refresh publishes a board.
5. Verify with the paired login and an unrelated authenticated test account. Only the paired login should see the approved plan. Verify the physical screen, time zone, handoffs, clearing, and offline fallback. The family calendar stays independent of private commitments.
6. Unpair by deleting the private.kitchen_days row for that viewer and removing the dedicated key. The reader returns no schedule for a prior date. Storage retains only the last published copy until replaced or unpaired.
