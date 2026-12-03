# Kitchen wall: jobs as cartoons, and School

**Date:** 2026-12-02 · **Status:** design, for Scott's approval
**Mockups:** https://claude.ai/artifact/CVkkpC4XKFhCYFJn3AcbZd (Home, School, and jobs A, B, C)

## Why

Symphony is now a household tool and the kitchen wall is its main shared surface. Scott wants the wall to keep what the family uses and to add two things:

- **School:** the school digest's content, shown well on the wall.
- **The kids' jobs:** shown as fun, cartoony pictures.

The kids' chores already exist as routines, but nobody ticks them: each was ticked at most twice in the last 30 days, and the reading timer that earns screen time hasn't been used in 60 days. Scott: "they're unlikely to keep up with the tracking of chores on the kiosk … we may want informational cartoons to be up there as guidance." So the jobs feature is **guidance, not tracking**: pictures that show what to do, when to do it, and how.

## Decisions (Scott, 2026-12-02)

- **Home stays as drawn in the first mockup** ("the very first one is great"), which is today's today-first Home. Two changes:
  - **Jobs** and **School** become places in the bottom bar.
  - A small **Jobs today** card of cartoon tiles sits in the side column, with dinner and school.
- **Jobs uses option A plus option C, with how-to comics for Jax** ("yes, A and C, with comics for Jax"):
  - **A, Jobs board:** a Jobs place showing each kid's jobs today as cartoon cards in that kid's colour. There are no ticks, checkboxes, streaks or counts. A timed job leaves the board half an hour after its time (when it stops leading Home); a job with no time stays all day. *(Scott, 2026-12-02: with ten jobs a day the board was showing "+6 more".)*
  - **C, Right on time:** when a job's time comes, Home's lead banner becomes that job's cartoon: big title, kid faces, the time, and up to three picture steps. It then steps aside on its own.
  - **B, How-to comic:** only for feeding Jax for now (breakfast and dinner differ). A Jax card on the board, or the Jax cartoon on Home, opens that meal's comic with a "Read it to me" button.
- **Keep everything else:** recipes and the meal viewer, kidsPhone, Lists, Notes, Relish, cooking timers, voice, Math and Puzzle Trail all stay and work as today.

## Goals

- From across the kitchen, a kid can tell which jobs are theirs today and which one is now, without reading much.
- Jobs look fun: thick outlines, bright flat colours, rounded type, a sticker shadow. This style is used **only** for jobs. The rest of the wall keeps its calm look (mist by day, slate at night, Crimson Pro and DM Sans).
- School shows, without paging through cards: what to bring tomorrow, each kid's homework, what the teachers said, and what's coming up.

## Non-goals and anti-goals

- **No completion tracking:** no ticks, points, rewards, screen-time earning, streaks or "not done" states. A job never turns red or scolds. If a later design wants tracking, it's a new decision.
- No new Supabase tables unless the builder shows one is unavoidable. Jobs are the kids' existing routines.
- No change to the 5pm digest's email or to how the laptop job writes it.
- No goals (Month, Season, Year) on the wall. The wall stays household-only.
- No scrolling on any wall screen. Use pages or "+N more".
- No AI deciding what leads. Rules decide, following the wall's philosophy.

## The parts

### 1. What counts as a job

A **job** is a top-level routine that:
- is assigned to a kid, or to all the kids (`assigned_to` or `assigned_to_all` includes a family member who is a child),
- has `show_on_kiosk` not set to false and is not `background`,
- has no `paused_until` in the future,
- falls due today under its recurrence,
- is not a school or transport block, and not homework or practice. Those already have their own homes: After school, Puzzle Trail and math. The builder decides the exact exclusion. A routine that is already a wall web app (Puzzle Trail) is not a job.

Kids' routines today that would count, after the data tidy-up below: Jax's breakfast (Ella), Jax's dinner (Kaleb), the School morning kid steps, Kids put clothes away (Sun), Tidy bedrooms, Kids clean out book bags (Sun), Tidy together (Sat), and Kids Bedtime routine. Proposed new ones, which Scott confirms and someone enters as routines: Plate to the sink, Backpack by the door.

**Time of day.** A job with a `time_of_day` shows that time. A job without one shows a part of the day ("Before school", "After dinner", "Before bed"). Today those labels would come from the job's picture (below) and default to "Anytime". The builder can propose a better source.

### 2. Pictures

There is a fixed set of hand-drawn cartoons, as inline SVG components in one style:

| Picture | Matches |
|---------|---------|
| Jax and his bowl | feed, jax |
| Bed | bed (not "bedtime") |
| Plate to the sink | plate, dishes, clear |
| Backpack by the door | backpack, book bag by the door |
| Clothes basket | clothes, laundry |
| Book bag clean-out | book bag, bookbag, folder |
| Broom | tidy, clean, sweep |
| Toothbrush and moon | bedtime |
| A friendly star | fallback for anything else |

Rules:
- A routine gets its picture by matching words in its name, checked in the order above, so "clean out book bags" is the book bag, not the broom.
- The match is a pure function with tests.
- Kid colours are the family members' stored colours (Ella teal, Kaleb orange today), so a kid's face is the same colour everywhere. The mockup's coral and blue were placeholders. *(My call: a jobs-only colour would make a face change colour between Home and Jobs, and changing the stored colours would make Kaleb match Scott.)*
- The mockup's drawings are the starting artwork. Jax's colours should match the real dog (Scott to say).

### 3. A: the Jobs board (a new stage)

A new `KioskStage` `{ kind: 'jobs' }`, opened from the **Jobs** place in the bar and from Home's Jobs today card.

- **Layout:** one panel per kid, side by side, each tinted in the kid's colour and headed by their face and name.
- **Cards:** each job is a white card with a thick outline and offset shadow, showing the picture, the job's title and its time or part of the day. Up to four cards per kid fit. More becomes "+N more", which opens that kid's day (the existing person stage).
- **This week strip:** below the panels, the weekly jobs that aren't due today, as one line each with a small picture ("Saturday · tidy together …", "Sunday · clothes away · clean out book bags").
- **Taps:** a card opens the how-to comic if its job has one; otherwise it does nothing visible. No ticking.
- Titles use the routine's own name, shortened only by the existing "withoutMemberList" rule.

### 4. C: Right on time (Home's lead)

Home's banner already shows "the one thing that leads" (`dayLead` / `nightLead` in `KioskWallHome`). Add a rule: **a job whose time has come leads**.

- **The window:** from the job's time until 30 minutes after it, or until the next timed item on Today, whichever is sooner. A job with no time never leads.
- **Priority:** in that window it beats the ordinary next-appointment banner. Inside the bigger moments, it rides along instead. In out-the-door, the dinner banner and the bedtime or night screens, the job appears **inside** that banner as its own line, with the cartoon, title, kid face and time. For example, the dinner banner gains "Jax's dinner · Kaleb". Tapping the line opens its comic or the board. A held activity (cooking, timers, a call) or anything open on the stage is never interrupted. *(My call; Scott skipped this question. The real job times, 7:00, 6:00 and 7:30, all fall inside those moments, and a takeover there would push out the out-the-door and dinner information the family relies on.)*
- **Two jobs at once:** the one with the earlier time leads, and the other shows as a second line.
- **What it shows:** the picture big, the title in the fun type, the kids' faces and the time. If the job is a parent routine with steps, its first three steps appear as small picture tiles. Steps use the step's own picture match and fall back to the parent's.
- **Taps:** opens the how-to comic if there is one, otherwise the Jobs board.
- **Ending:** after the window it simply goes, with no "done?" question.
- It follows the theme: on the slate evening wall the job card stays a light, warm card. That contrast is intended.

### 5. B: How-to comic (Jax only, for now)

A new stage `{ kind: 'howto'; id: 'jax-breakfast' | 'jax-dinner' }`. Jax's real routine (Scott, 2026-12-02):
- **Morning:** one probiotic (the big brown soft pill), one half of the anti-anxiety pill (the little white one), one cup of food, and make sure the water bowl is full.
- **Evening:** one cup of food, and make sure the water bowl is full.

So there are two comics, and each Jax routine opens its own:
- **Jax's breakfast:** four numbered panels with large captions: "One big brown soft pill", "Half a little white pill", "One cup of food", "Water bowl full".
- **Jax's dinner:** the last two panels only.

Which comic a Jax routine opens is decided by its time of day (before noon = breakfast), not by its name.

**Who:** Ella feeds Jax in the morning, pills included. Kaleb feeds him in the evening. The kids give the meds (Scott, 2026-12-02).
- **Read it to me:** speaks the four captions through the wall's existing `wall-say` voice. Where that voice is not deployed, the button is hidden.
- **Where comics live:** as data in code, a list of `{ id, title, matches, panels: [{ picture, caption }] }`, so another comic is one entry plus its drawings. They are not in the database.

### 6. School (replaces today's DigestStage view)

The **School** place opens a redesigned School stage. Top to bottom:
1. **Bring tomorrow:** a warm band with each kid's face and the items to bring or wear for the next school day. It comes from the newest digest's to-do items whose `when` is the next school day, plus homework due then. If there is nothing, the band is not shown.
2. **Homework per kid:** two panels, using the homework tasks the digest job already writes (category homework, assigned to kids), with a due chip. "Tonight" or an overdue item uses the `now` colour; others are muted. At most three per kid, then "+N more".
3. **From the teachers:** the newest digest's other to-do and good-to-know items. Each shows its source (ClassDojo / WhatsApp group) and a kid face when the source maps to one kid's class. Show four, then a page control. A tap shows the full text in place.
4. **Coming up:** dated items from the digest and school events on the family calendar in the next 14 days, at most three.

Under the title: "From last night's digest" or the digest's date. Earlier digests stay reachable as day pills, as now. If no digest is kept, use today's empty message.

**Home's Jobs today card** shows from the morning until the dinner screen starts. It ranks after Dinner and before Waiting in the side column's line budget, so Waiting gives up lines first. It is not shown after dinner or at night, when the right-time cartoon covers the evening jobs. *(My call: this keeps Home as drawn by day without overfilling the side column.)*

**Home's School card** shows the first two of Bring tomorrow and homework due tonight, then "All of school".

## Approaches considered

For jobs:
- **A only, a board.** It's always available, but nobody goes looking. The tick data shows that a place alone isn't enough.
- **C only, the right-time cartoon.** It reaches people without them looking, but you can't see the whole day.
- **B for every job.** Comics are rich, but each needs drawings, and most jobs are one step.
- **Chosen: A plus C, with B for Jax.** The board is for looking, the cartoon catches people at the moment, and a comic only where there are real steps.

How a job gets its picture:
- **Matching words to a fixed set (chosen).** It needs no data entry and keeps one style.
- **A picture field on the routine.** Exact, but someone has to pick each picture, and it needs a migration.
- **AI-generated images.** They're inconsistent and cost money, and they don't fit "rules, not AI".

## Data tidy-up (before the build is visible)

The real routines don't yet fit the job rule (the builder check found them, 2026-12-02):
- Jax is entered twice per meal: "Feed Jax AM Meal" beside "Jax Morning Routine › Feed Jax breakfast", and "Feed Jaxx Dinner" beside "Jax Evening Routine › Feed Jax dinner". The parents aren't assigned to anyone.
- "Feed Jax AM Meal" and "Kids Bedtime routine" have `show_on_kiosk = false`.
- "Make bed and straighten room" and "Dirty clothes in the hamper" already exist as kid steps under "School morning".

Plan:
- Keep one **Jax's breakfast** routine (7:00, Ella) and one **Jax's dinner** routine (6:00, Kaleb), both shown on the wall. Retire the duplicates by pausing them, never deleting them, and keep their history.
- Don't add a new "Make your bed": the job rule also counts **kid-assigned steps** under a parent routine even when the parent is unassigned, so the existing School morning steps become jobs.

Any change to the production data is shown to Scott as a list and applied only after his OK.

## Constraints

- The wall is a 1920×1080 touch screen on a Raspberry Pi running Chromium. Touch acts as a mouse. There is no keyboard, hover or scrolling. Touch targets are at least 80 px, and text is at least 22 px for anything a kid must read.
- Fonts: Crimson Pro and DM Sans as now, plus **Fredoka** for jobs only. Load it the same way the wall loads its fonts.
- Kid names in public content are Liam and Mia. The wall itself uses the real household data.
- Pure models (the job list, picture match, lead rule, School sections) live in `src/lib/wall/` with tests. Components stay presentational, following the existing kiosk pattern.
- Reads use the wall's existing data hooks and RLS. No service role. The wall is Scott's login, as now.

## Left to the builder

- The exact routine filters for "is a job", including which routine names count as homework or practice.
- Where the parts-of-day labels come from, and the thresholds.
- How a digest source maps to a kid's class.
- Card sizes and the number of cards per kid, within the mockup's look.
- Preview routes for the new screens in `/kiosk-preview`.

## Open for Scott

- Which other jobs each kid has (Plate to the sink, Backpack by the door are proposals). This is data to enter as routines, not code.
- Jax's real colours for the drawings.
