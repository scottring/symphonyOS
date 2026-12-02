# School digest, run by Claude on Scott's laptop — design

Date: 2026-12-02 · Status: draft for Scott's approval

## Why

The 5 pm school digest broke silently from Nov 16 to Dec 1, and each fix
attempt failed. Its brain is a fixed server pipeline: one Claude call writes
the email, a second narrow call pulls homework, and both are paid from the
in-app AI allowance. When the Gmail link lost its permissions, the pipeline
kept calling Claude, burned the allowance, and then failed on every run with
nobody told.

Scott (2026-12-02): "This seems like the kind of thing that Claude would
handle much better." Symphony is now a household tool, with Claude as the
assistant layer (decided 2026-11-30). So the daily read of the school feed
moves to Claude Code on Scott's laptop. That Claude can see the whole picture
(the calendar, the homework already listed, what the wall shows) and act on
it, and it runs on Scott's Claude subscription instead of the in-app
allowance.

## What it does each day (Scott's words, 2026-12-02)

1. **Homework for the wall (the main job).** Each piece of child work, or a
   paper to sign and return, becomes a homework or paper task for the right
   child, due on the right day. The existing rules carry over exactly (see
   Constraints).
2. **Real events go on the family calendar:** "put dates for actual events
   on the family calendar". Claude adds them directly to the shared family
   Google calendar ("Scott and Iris shared family calendar") after checking
   that the day doesn't already have the same event. They are also listed in
   the email: "add them and list them in the email."
3. **Notes and announcements that affect the family or the kids** are posted
   as notices: "post relevant notes and announcements that impact us and/or
   the children". These are the `notices` rows the kid pages on the wall
   already read (KidDayView, last 14 days; `family_member_id` null means
   everyone).
4. **The email** to Scott and Iris, as today, written by Claude. It lists the
   to-dos and good-to-know items, plus three new parts: what was added to the
   calendar, what homework was added, and what was posted to the wall. A copy
   is saved to `school_digests` so More → School digest keeps working.

## Goals

- The digest arrives every school day. When it can't, someone is told
  within a day.
- Homework appears on the wall without anyone typing it.
- Events from school messages land on the family calendar once, with no
  duplicates.
- Nothing is lost when the laptop is closed. The next run covers everything
  since the last one.

## Non-goals

- No new app screens. The wall, the calendar, and More → School digest
  already show everything this writes.
- No change to how messages are collected. WhatsApp and ClassDojo stay on
  the Fly worker.
- Not running on the Mac mini. It's unreliable and Scott often can't tell
  whether it's on.

## Anti-goals (a failure even if it technically works)

- **Silent failure.** This is the failure that started all this, and it
  must not happen again.
- **Duplicates:** two emails a day, the same event twice on the calendar, or
  the same reading log twice on the wall.
- **Noise:** the automatic feed was switched off on 2026-09-12 because it
  overstuffed notes. Chatter, photos, and thank-yous are not notices, and
  generic class reminders with nothing to do are not homework.
- **Messages to anyone besides Scott and Iris.** Claude never replies in the
  school groups, never emails teachers, and never invites anyone to a
  calendar event.

## Constraints

- **Homework rules are unchanged from `school-digest/lib/homework.ts`:**
  - Two kinds: homework and paper.
  - Confidence at least 0.6.
  - "everyone" means all the children; adults are never assigned homework.
  - A paper gets one row per child; homework shared by several kids gets one
    row with `assigned_to_all`.
  - Each row is due on its stated date, or the next school day if none is
    given.
  - Dedupe against open homework, and against papers that are open or were
    finished in the last 30 days (`itemsMatch` plus `sameAudience`).
  - The row is `context` 'family', with scope from `scopeFor`, `bucket`
    'timed', all-day at noon UTC, and `needed_on` set.

  Claude decides *what* the work is. A Symphony tool applies these rules, so
  the wall's data looks the same as it does today.
- **App permissions.** The Symphony tools act as the signed-in person, under
  the database's normal access rules. There's no service-role client in the
  tools. The Fly worker is server infrastructure and already uses the
  service role; it keeps doing so for the new table.
- **Sending.** Mail goes only to the addresses already on the digest's list
  (Scott and Iris, not the Symphony inbound address). It is sent from
  Scott's Gmail.
- **Deploys.** Anything that reaches production (the worker, edge
  functions, migrations, main) needs Scott's OK first.

## Approaches considered

- **A. The worker saves the day's raw messages in Symphony, and a laptop job
  does the rest (chosen by Scott, 2026-12-02).** Claude gets the whole
  picture, and the server allowance no longer matters. The cost is new
  Symphony tools, plus a check that Gmail and Calendar work in a scheduled,
  unattended run.
- **B. The laptop pulls messages straight from the Fly worker over
  `fly ssh`.** This avoids a new table, but the laptop then depends on the
  Fly command-line login, and marking messages as handled gets fiddly. When
  that breaks, it breaks silently.
- **C. Keep the server email and add a laptop job for the extras.** The email
  still arrives with the laptop asleep, but two brains read the same
  messages, and Claude doesn't write the email, which is the part Scott said
  it does better.

## The design

### 1. The worker stores messages instead of mailing them

- **New table `school_feed_messages`:**
  - Columns: household, user, source key and label, connector, sent at,
    sender, text, the source's own message id (when it has one), and
    `handled_at` (null until a digest covers it).
  - Unique on (source key, external id) when the id exists; otherwise on
    (source key, sent at, sender, text). This is the same identity rule as
    the worker's buffer dedupe.
  - Read access: the adults who may review school mail
    (`school_mail_can_review`), the same as `school_digests`. Kids' tablets
    and the wall can't read it.
  - Writes: the worker inserts with the service role. The "handled" mark
    goes through a security-definer function that checks
    `school_mail_can_review`.
- **Worker change:**
  - At the flush tick (moved to **4:45 pm** so the laptop job finds the day
    waiting at 5), the worker inserts the buffered messages, ignoring
    duplicates, instead of POSTing to `school-digest`.
  - High-water marks advance only after the insert succeeds, which is the
    rule it follows today.
  - ClassDojo still polls on the same tick.
  - The worker keeps writing heartbeats and `last_flush_at`.
- **Changeover:**
  - A worker setting `DIGEST_MODE` decides whether the worker also calls
    `school-digest`. It is `both` during the trial and `table` after it.
  - **The trial is a dry run (builder's call, after review).** During the
    trial the Mac run writes nothing:
    - no homework, notices, calendar events, or `school_digests` copy;
    - no handled mark on the messages.
  - Instead it emails Scott only, listing what it *would* add. The tools
    take a `dry_run` flag for this.
  - Why: `itemsMatch` is word overlap, so two separate reads can name the
    same work differently and both land on the wall. And `onePerDay` keeps
    the newest digest each day, so a trial copy would replace the one Iris
    sees.

### 2. New Symphony tools

These are added to `_shared/symphony-tools/register.ts`.

**The scheduled job uses the hosted Symphony connector (builder's call,
after review).** Deploying the edge function then delivers new tools to the
job. The local MCP runs from the main checkout, which sessions must not
edit. Its sign-in needs the same check as the claude.ai Gmail and Calendar
connectors, so it rides on the first proof below.

- `symphony_school_messages`: unhandled messages, oldest first, grouped by
  source, with the household's children (names and ids) and today's date in
  the household time zone.
- `symphony_add_homework`: takes `HomeworkItem`-shaped input and runs
  `planHomework` against the household's existing homework and papers.
  - It writes the rows and returns what was added and what was skipped as a
    duplicate.
  - The planning code moves to `_shared` so the edge function and the tool
    use one copy.
- `symphony_post_notice`: text, an optional child, and a sender label.
  - It skips a notice whose text matches one already posted in the last 14
    days for the same child.
  - *Builder check:* `notices` has insert and select policies but no update
    policy; the tool needs only insert.
- `symphony_school_events`: records each calendar event the digest adds
  (event id, calendar, date, title, source quote) and lists the recent ones
  so a later run can find its own. It is stored in a small new table with
  the same read rule as `school_feed_messages`.
- `symphony_finish_school_digest`: saves the `school_digests` copy (the
  sections Claude wrote) and marks the given message ids handled, in one
  call.
  - This is the last step, after the email has gone. If the run dies
    earlier, the messages stay unhandled and the next run picks them up.
  - The homework and notice tools dedupe, so a retry is safe.
  - `school_digests` currently has no write policy (service role only). This
    function is security-definer and checks `school_mail_can_review`.

### 3. The laptop job

- **Mechanics:**
  - Two files, `~/.scotts-world-bin/school-digest.sh` and
    `com.scotts-world.school-digest.plist`, copy the morning-briefing
    pattern.
  - launchd runs the job at 5:00 pm every day, and on wake if the laptop
    was asleep.
  - The script runs `claude -p` with the "school digest" skill and an
    explicit MCP config: the Symphony MCP, plus Gmail and Google Calendar.
  - Tools are limited to those three servers, and send/create are
    allowlisted, so an unattended run never stops at a permission prompt.
- **The skill (instructions Claude follows):**
  1. Call `symphony_school_messages`. If nothing is unhandled, stop quietly:
     no email and no notification.
  2. Read everything since the last digest. Work out the homework, events,
     notices, to-dos, and good-to-know items.
  3. Homework: call `symphony_add_homework`.
  4. Events:
     - For each real, dated event (a concert, a field trip, an early
       dismissal, a no-school day), check the family calendar for that day
       and add it only if it isn't already there.
     - The title is plain. The description carries the source and the quote,
       plus "Added by the school digest".
     - No guests.
     - All day unless a time is given.
     - Dates must come from the message. Claude never guesses one.
     - **Moves and cancellations (Scott, 2026-12-02: "Claude should be able
       to update/delete").**
       - When a later message moves or cancels an event the digest added,
         Claude updates or deletes that event.
       - It only touches events it created. It recognises them by an event
         id it saved in Symphony when it added them, with the "Added by the
         school digest" line as a second check.
       - An event a person entered is never changed. If a message changes
         one of those, the email says so and leaves the calendar alone.
       - Every update and delete is listed in the email.
  5. Notices: call `symphony_post_notice` for announcements that change
     something for the family or a child (a schedule change, a dress-code
     day, a policy). Chatter is skipped.
  6. Email: from Scott's Gmail to the digest list, subject
     "School digest — Tue, Dec 2". Sections:
     - To do
     - Added to the calendar (with links)
     - Homework on the wall
     - Posted to the wall
     - Good to know
     - One line of chatter
  7. Call `symphony_finish_school_digest`.
- **When it fails:**
  - The script checks the exit status and that the day's digest was saved.
  - On failure it shows a Mac notification and sends an iMessage to Scott
    (the morning-briefing route) with the last log lines.
- **Backstop:** `school-feed-check` (the server job that already emails when
  feeds go stale) gains one more check. If any message has sat unhandled for
  more than 30 hours, it emails Scott once that it has stopped. This covers
  a laptop that is off for days and a job that has silently stopped loading.

### 4. Retiring the old path

- When the trial passes, the worker switches to `DIGEST_MODE=table` and the
  Mac email goes to both Scott and Iris. The pass bar is **three school days
  in a row** where:
  - the Mac email arrived,
  - the homework matched the old path's homework, and
  - no event was added twice.
- `school-digest` stays deployed but uncalled for two weeks, then it is
  removed.

## Left to the builder

- Exact column types, indexes, and migration name. DDL goes through Scott.
- Whether `planHomework` moves to `_shared` or the tool imports it in place.
- The skill's wording, the email's HTML, and whether to reuse
  `renderDigestHtml` or let Claude write the email directly (it must still
  produce `sections` for `school_digests`).
- The headless details: the `--mcp-config` file, the allowed-tools list,
  and how the script tells "nothing to do" apart from "failed".
- Tests: unit tests for the new tools (dedupe, the handled mark, the
  permission checks), plus one two-account check that a kid's login can't
  read `school_feed_messages`.

## First thing to prove (before the rest is built)

Can an unattended `claude -p` run on the laptop do the following?

- Send mail from Scott's Gmail.
- Create an event on the shared family calendar.
- Use the Symphony MCP.

All of this has to work with no prompt answered. If the claude.ai Gmail or
Calendar connectors don't load in a scheduled run, the fallback is a
hosted (server-side) Symphony tool that sends mail through the existing
Gmail path (`_shared/gmailSend.ts`, using Scott's Google link; it needs the
edge functions' Google client secret, so it can't live in the local
server). A matching hosted tool would create calendar events through the
existing calendar connection.

Note: the worker's scheduler only handles whole hours. The 4:45 flush is
left to the builder (for example, minute support, or a 4 pm flush plus the
laptop at 5).
