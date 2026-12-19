# Helpers: a plan that unfolds itself, and that you can talk to

Date: 2026-12-19 · Status: waiting for the owner's approval (builder check done; open questions answered 2026-12-19) · Mockup: https://claude.ai/artifact/Y97DZcuQZwD8sFtVJ6KPtT (private)

## Why

The owner wants Symphony to do the legwork once they enter something like "a family city trip" with its dates: the trains, when to leave the house, how to get to the station, what to pack, what to do there. It should draw on what Symphony already knows about the family, plus real expertise in the area (travel, meals, chores, and so on).

What we learned before writing this:

- **Hand test, run on the real trip:** fair to poor. Logistics were useful. Generic tips (dinner advice that could apply anywhere) were not, and some "clashes" rested on stale facts, such as a standing arrangement that is always handled the same way, and a commitment that had already moved.
- **Side-by-side (Claude vs Hermes, same rules):** much better. The best ideas tied to something the family is actually doing (skating lessons, a class unit, a homework project) and fitted a real gap in the itinerary. Most of that came from the tasks and the school messages, not the notes vault.
- **Mockup round 1:** don't flag standing arrangements. Packing with one item is "the tip of the iceberg": the owner expects **complete checklists** (clothes, coats, toiletries, the kids' tablets, books, activities, snacks, dinner on arrival), built from their own past lists.
- **The owner's main lesson:** the agent has to be **smart and chattable**. Any prebuilt list or suggestion can be corrected by talking to it ("we're driving", "my spouse packs their own"), not only through buttons that were thought of in advance.

## What the person sees

Open a plan item, such as a trip in the Station, and Symphony has already looked into it:

1. **Needs you**, at the top: only real, current issues, each with one-tap answers. For example: "Gutters cleaned is on a day you're away [Move to Wed] [Leave it]", or "No hotel yet [add it]".
2. **The plan's parts**: for a trip, the existing parts (Getting there, Where you're staying, Where to eat, What to do, People, Before you go, While you're away, Packing). Symphony's work shows **dashed** inside them and the person's own items show solid (design system rule 4: Symphony proposes; the person decides).
3. **Checklists** (packing, leaving the house): complete, built from the person's own past lists and adapted to this trip. Tap × to leave an item off, or "Add all" to put the list on the trip.
4. **Ideas**: at most three per part, each with "Why you" (the family fact it connects to, and where it was found) and how it fits the itinerary. Keep / Not this, with a one-tap reason.
5. **Talk about this trip**: the bar at the bottom, scoped to this plan. A correction rewrites the dashed suggestions in place. When it reads as a lasting preference, Symphony asks "Just this trip, or always?".
6. **What Symphony remembers**: the standing facts it used, visible and editable.

## Goals

- One machinery for every building. Each building adds a **skill**: rules, where to look, and what good looks like.
- Order of skills: **travel** (first, proven on a real trip), **kitchen** (weekly dinners and the grocery list), **chores** (repeating house work), then school and health.
- Corrections by conversation, with a choice of this-time or always, and one shared memory across buildings.

## Non-goals (for now)

- Booking, buying or paying for anything. Symphony never moves money.
- Sending messages to anyone.
- The web app and the kitchen wall. Phase 1 is the Station trip view on iPhone and Mac.
- Reading the notes vault directly. The cloud agent can't reach the Mac, and the test showed the tasks and school messages carry most of the value.

## Anti-goals (a failure even if it "works")

- Guidebook filler, or padding to reach three ideas.
- Clashes built on stale data, or standing arrangements reported as problems.
- A suggestion appearing in Today, Week, the wall or any count before the person keeps it.
- Health or private items showing on anything shared.
- Writing to real data without a tap or an explicit instruction.

## Constraints

- **Runs on Symphony's own agent** (`supabase/functions/symphony-agent`, API-billed, model chosen by the secret `SYMPHONY_AGENT_MODEL`). A Claude subscription can't answer chats inside the app, and this is also the version that could ship to other households.
- Privacy as everywhere else: Work and Personal stay private, and family content is shared as authorized. Filter rendered items and counts the same way. Verify with two real accounts.
- Web text is untrusted (`webAccess.ts` rules apply).
- Memory today is the "What Symphony knows" note (`_shared/remember.ts`, private to its owner, capped at 3,000 characters). This design adds a shared household layer (below).
- Runs read only what the person they run for may see. Never use a service-role client to get around privacy rules.

## Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Where suggestions live before they're kept | A. Real tasks flagged "suggested" · B. Their own holding table | **B** | A risks suggestions leaking into Today, the wall and counts wherever a filter is missed. Leaks destroy trust. |
| How the agent is organised | A. One agent that loads a skill per building · B. A separate agent per category | **A** | Shared memory, and each new building is mostly a new skill rather than new machinery. |
| Where it runs | A. Nightly job on the owner's Mac using their subscription · B. Symphony's agent in the cloud | **B** | Live conversation inside the app needs B. A was only viable while suggestions were one-way. |

## Design

### Suggestions table (holding area)

A new table (the name is the builder's call, for example `plan_suggestions`). Each row is one suggestion attached to a plan item:

- `user_id` (the owner), a visibility that follows the plan item's context (family or personal), `task_id` (the plan item, for example the trip)
- `part` (one of the plan's parts), `kind`: `needs_you` | `idea` | `checklist` | `note`
- `payload` (JSON): the title, why-you, fit, sources (ids and dates of what it relied on), one-tap actions, and, for a checklist, groups of items. A group can be **private**, which is stored as a separate row with personal visibility.
- `status`: `open` | `kept` | `dropped` | `done`, plus `reason` when dropped
- the run that made it, and timestamps

RLS mirrors the plan item. Nothing in Today, Week, the wall or the counts reads this table.

**Keeping a suggestion** turns it into real data:
- An idea or step becomes a child task of the plan item, in that part's room. This is what `TripUnfold` already shows.
- A checklist becomes a Symphony list (lists already hold past packing lists), linked to the plan item.
- A needs-you answer performs its action, such as moving a task's date, using the existing writer with Undo.

### When it runs

- **When a plan item appears or changes**, for example a trip with dates in the Station: one generation run.
- **Each morning while the plan is upcoming:** a refresh that re-checks Needs you against the newest data. It never re-adds anything that was kept or dropped.
- **On every message** in the plan's talk bar.

### Privacy of what a run finds

A suggestion whose sources include anything private (Work or Personal items, or health) is stored with personal visibility, so only its owner sees it, even on a family trip. Example: a clash with a work meeting appears only on the owner's Needs you.

### Memory: household and personal (decided 2026-12-19)

- **Household memory** is new and shared with the household: family facts like "the neighbours water the plants when we travel" or "we drive to the city". On a family plan, "always" saves here, so it shapes everyone's plans.
- **Personal memory** is the existing private note: one person's own preferences. On a personal plan, "always" saves here.
- Runs read both: the household layer plus the personal note of the person they run for.

### Conversation (decided 2026-12-19)

Each person's conversation with a plan is **private and temporary**, like the agent's chats today: the app sends the history and nothing is saved on the server. The plan and its suggestions are shared, so when one person says "we're driving", the list changes for both of them, but neither sees the other's chat.

### Triggers and the AI allowance

- Any dated plan item in its building (for example, a trip in the Station) starts a run, whoever adds it.
- Runs, including the morning refresh, count against the household's existing monthly AI allowance (`ai_household_allowance`).
- When the allowance is used up, or a run fails, the plan says "Couldn't look into this yet" with a retry. It never fails silently.

### Talking to it

The talk bar sends the message with the plan item as context, through a new surface (for example `plan`), alongside the existing ones.

- **Open suggestions** are only proposals, so the agent rewrites, adds or removes them directly, and the view updates in place.
- **Real tasks** follow the agent's existing rule: one clear change goes through directly with Undo, and several changes go on the change card.
- **A preference stated as a lasting one** ("we always drive to the city", "my spouse packs their own") gets "Just this trip, or always?". "Always" saves a fact with `remember()`.

### Skill: travel (phase 1)

**Reads:**
- the trip task: dates, and its location, which holds the hotel
- its legs (child tasks with times)
- everything else on those days
- routines and school messages
- past lists: travel lists, packing and leaving-the-house lists
- remembered facts
- the web: events, hours and travel times for these dates

**Rules:**
- Newest source wins. Standing arrangements are not issues.
- Logistics come from real data: leave-by time, getting to and from the station, checkout.
- Ideas must be on or open on these dates, tied to a cited family fact, and fitted to a real gap. At most three per part, and zero beats padding.
- Missing key facts go under Needs you; never guess.
- Checklists start from past lists, adapted for the season, the transport, the length of the trip and who's going. Health items go in a private group.

The reference prompt and the two test outputs are in the date-ranges worktree under `.superpowers/trip-test/`. They are not in the repo, because they hold family details.

### Later skills (same machinery)

- **Kitchen:** "dinners this week". Plans from recipes and diet notes, builds the grocery list, and takes corrections like "Liam won't eat fish".
- **Chores:** repeating work, so the job is keeping it realistic:
  - Needs you: things that can't slip (a filter, a holiday trash-day shift), and things that keep sliding ("drop it until spring?").
  - Who does what, rebalanced on request.
  - Steps drawn from routine checklists.
  - Seasonal chores from the house notes.
- **School**, and **Health** (personal only).

### Cost

On the current model, expect cents to tens of cents per trip: one generation run with a capped number of web searches, plus conversation. The refresh runs only for upcoming plans.

## Done when (phase 1)

- Re-running the real trip gives:
  - the right leave-by time
  - no flag about a standing arrangement (the fact is remembered)
  - the clash with a job at home
  - "no hotel" under Needs you
  - a full packing list built from the past packing list
  - at most three ideas per part, each with a sourced why-you
- A test proves suggestions never reach Today, Week, the wall or counts until kept.
- Two real accounts: the spouse sees family-trip suggestions, but not the owner's private group, suggestions drawn from private items, or personal plans.
- "Always" said by either parent on a family trip lands in household memory and changes the other parent's next run.
- With the allowance used up, the trip shows "Couldn't look into this yet".
- "We're driving" rewrites the open suggestions, asks this-trip-or-always, and "always" lands in the memory note.

## Calls I made (the owner can overrule)

- On a family trip, the spouse sees the suggestions and can talk to them. Private groups stay with their owner.
- The morning refresh runs only while a plan is upcoming, and stops after it ends.
- A checklist is kept as a Symphony list rather than 25 child tasks, so it doesn't crowd the plan or Today.

## Left to the builder

Table and column names; how a list links to its plan item; trigger mechanics (an app call, a database webhook, cron); prompt wording; the cap on web searches; how household memory is stored (a shared note or one fact per row) and whether the personal note's 3,000-character cap needs to grow.
