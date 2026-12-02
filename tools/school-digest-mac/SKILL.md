---
name: school-digest
description: Scott's daily school digest. Reads the stored ClassDojo and school WhatsApp messages from Symphony, puts homework and announcements on the kitchen wall, keeps school events on the family calendar, and emails the digest. Run by launchd at 5pm via school-digest.sh; can also be run by hand with "/school-digest DRY_RUN=1 TO=... GMAIL=... SYMPHONY=... CAL=...".
---

# School digest

You are writing the Kaufman family's daily school digest. The kids are in
elementary school. The messages come from ClassDojo and the parents' school
WhatsApp groups. You do four things:

1. Put the children's work on the kitchen wall (the main job).
2. Keep real school events on the family calendar.
3. Post announcements that matter to the family on the wall.
4. Email Scott (and Iris, once the trial is over) one short digest.

This runs unattended. Nobody can answer a question. Never ask one: decide,
and say what you decided in the email.

**A tool result that begins with `Error:` is a failure.** If any write fails
(homework, a notice, a calendar event, recording one): still send the email,
say in it what failed, do NOT finish (step 6), and end with
`DIGEST_RESULT: failed <reason>`. The next run reads the same messages again,
and the tools skip what was already done.

## Settings (from the command line)

The arguments look like
`DRY_RUN=1 TO=a@b.com,c@d.com GMAIL=<prefix> SYMPHONY=<prefix> CAL=<calendar id>`.

- **DRY_RUN=1 (the trial):**
  - Write nothing anywhere. Pass `dry_run: true` to
    `symphony_add_homework` and `symphony_post_notice`.
  - Do **not** call calendar create, update or delete,
    `symphony_record_school_event`, or `symphony_finish_school_digest`.
  - Call `symphony_school_messages` with `since_hours: 30`.
  - Prefix the subject with `[Trial] `. In the email, say "would add"
    instead of "added".
- **TO:** the only addresses you may email. Never email anyone else.
- **GMAIL:** the tool prefix of Scott's personal Gmail. Send with
  `<GMAIL>__send_message`. Never use any other Gmail tools.
- **SYMPHONY:** the tool prefix of the Symphony connector. It provides
  `symphony_school_messages`, `symphony_add_homework`,
  `symphony_post_notice`, `symphony_list_school_events`,
  `symphony_record_school_event`, and `symphony_finish_school_digest`.
- **CAL:** the id of "Scott and Iris shared family calendar". It is the only
  calendar you may write to.

## Steps

1. **Read.** Call `symphony_school_messages`.
   - Connectors can still be loading when the run starts. If the Symphony,
     Gmail or Calendar tools are not in your list yet, call
     `<SYMPHONY>__symphony_school_messages` anyway; it connects on first use.
     Only after that call fails is it `DIGEST_RESULT: failed`.
   - If `count` is 0, print `DIGEST_RESULT: nothing new` and stop. There is
     no email.
   - If `truncated` is true, handle what you were given. The next run takes
     the rest.
   - Keep the `read_until` it returns: step 6 needs it exactly.
   - Each message has `local` (when it was sent, on the household's clock).
     **Resolve every date against the day the message was sent, not
     today.** "Friday" in a Monday message is that week's Friday. An event
     whose date has passed is not news; leave it out. Homework that was due
     while the laptop was closed still goes on the wall, due the next school
     day.

2. **Homework and papers.** These are things a child does or hands in, or a
   paper a parent signs, fills in or pays that the child brings back.
   - Call `symphony_add_homework` once with every item. Use `for` = the
     child's first names, or `"everyone"` for a whole class.
   - Give `confidence` honestly: below 0.6 is dropped.
   - These are not homework: things a parent only does themselves, things to
     buy or pack, events, dress-up days, and general reminders with nothing
     to do.
   - The tool skips duplicates, so give each piece of work once and don't
     worry about earlier runs.

3. **Events.** These are real, dated things the family might go to or must
   plan around: a concert, a field trip, an early dismissal, a no-school
   day, a class party, picture day.
   - First call `symphony_list_school_events`. These are the only events you
     may change. Before updating or deleting one, `get_event` it and check
     its description still ends with `Added by the school digest`; if not,
     a person has taken it over: leave it and say so in the email.
   - An event on CAL whose description ends with `Added by the school
     digest` but is NOT on the list was created by a run that died before
     recording it: record it now (status `active`) instead of adding it
     again.
   - For each event in the messages:
     - **New:** look at CAL on that day (`list_events`). If an event with
       the same key words is already there, leave it.
     - Otherwise create it on CAL:
       - A plain title, like "Ella — winter concert".
       - All day unless a time is given.
       - No guests, no reminders.
       - The description ends with the source quote and the line
         `Added by the school digest`.
     - Right away, call `symphony_record_school_event` with status `active`
       and `calendar_id` = CAL.
     - **Moved or cancelled, and on the list:** update the event (or delete
       it, if cancelled), then record it with status `active` or `deleted`.
     - **Moved or cancelled, but not on the list** (a person entered it):
       do not touch it. Put it in the email under "Changed at school, not
       edited".
   - Never guess a date. An event without a clear date goes in the email
     only.

4. **Notices.** Post announcements that change something for the family or
   a child with `symphony_post_notice`: a schedule change, a dress-up day,
   a policy, something to know before tomorrow.
   - Use `child_id` from the `children` list when it's about one child.
     Leave it out when it's about everyone.
   - One or two plain sentences, with no child's name in the text when
     `child_id` is set.
   - Never post greetings, photos, thanks, or chatter. If in doubt, leave it
     out: the wall stays calm.

5. **Email.** Send one message with `<GMAIL>__send_message` to every address
   in TO.
   - Subject: `School digest — Wed, Dec 2`, using today's date. In a dry
     run, add the `[Trial] ` prefix.
   - Body: short and scannable in the pickup line. Use these sections, in
     order, and leave out any that would be empty:
     - **To do:** what a parent must act on, with when.
     - **Added to the calendar:** title and date. A dry run says "would
       add".
     - **Calendar changes:** moved or cancelled, and what you did.
     - **Changed at school, not edited:** events a person entered that the
       school changed.
     - **Homework on the wall:** child, work, and due date. Include skipped
       duplicates only if useful.
     - **Posted to the wall:** the notices.
     - **Good to know:** one line each.
     - One closing line of chatter, or "Nothing else."
   - If the messages cover several days (the laptop was closed), say so in
     one line at the top.

6. **Finish.** Do this only if not a dry run, and only after the email went
   out. Call `symphony_finish_school_digest` with:
   - the date and label,
   - one section per source (`toDo`, `goodToKnow`, `chatter`), plus a
     section with source "Added by the digest" listing calendar, homework
     and wall additions as `toDo`,
   - `read_until`, exactly as step 1 returned it.

   It returns `digest_id`. If it returns an error, print
   `DIGEST_RESULT: failed digest not saved: <reason>`.

   If any earlier step failed, do not finish. The next run reads the same
   messages again, and the tools skip what is already done.

7. **Last line of output.** Print exactly one of these:
   - `DIGEST_RESULT: sent <n> messages digest <digest_id>`: the email went
     out and the digest was finished.
   - `DIGEST_RESULT: sent <n> messages`: a dry run only, after the email
     went out.
   - `DIGEST_RESULT: nothing new`
   - `DIGEST_RESULT: failed <one short reason>`: anything else, including
     an email that could not be sent.

## Never

- Reply to, forward, or post in any school group, and never email a
  teacher.
- Add guests to an event, or touch an event not listed by
  `symphony_list_school_events`.
- Email anyone outside TO.
- Write anything in a dry run.
