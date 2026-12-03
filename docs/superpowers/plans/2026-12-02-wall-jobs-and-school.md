# Wall jobs and School Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the kitchen wall, show the kids' jobs as cartoon guidance in three ways: a Jobs board, a right-time cartoon on Home, and Jax's comics. Also redesign the School stage.

**Architecture:** Each part has a pure model in `src/lib/wall/jobs/` and `src/lib/wall/school/`, unit-tested first, and a presentational component in `src/components/wall-v2/jobs/` and `.../activity/`.
- **Data flow:** the Shell builds the jobs model from `wallData.routines` and the kids it already has, and hands it to the canvas through `KioskV1Data`.
- **Stages:** the canvas gains two stages, `jobs` and `howto`, plus a **Jobs** place. School replaces `DigestStage` in the `digest` stage.
- **Home:** the right-time cartoon is a new branch in `KioskWallHome`'s lead.
- **Writes:** nothing writes, apart from Task 9's one-time data tidy-up.

**Tech Stack:** React 19, TypeScript strict, Vite, Vitest with Testing Library, and plain CSS in `src/styles/`.

**Spec:** `docs/superpowers/specs/2026-12-02-wall-jobs-and-school-design.md` (approved 2026-12-02)
**Mockup source:** `.superpowers/wall-jobs-mockup/gen.py`. The SVG drawings in it are the artwork to port.

## Global Constraints

- **No completion tracking for jobs:** no ticks, checkboxes, points, streaks, "done" or "not done", and no red. Job components must not receive `onTick`, `onCompleteRow` or `markDone`.
- **The wall:** a 1920×1080 touch screen. No hover-only affordances, no scrolling, no text inputs. Touch targets are at least 80 px. Text a kid reads is at least 22 px.
- **Job style is for jobs only:** Fredoka, 5–6 px ink outlines (`#23201c`), an offset hard shadow, and bright flat fills. Everything else keeps the wall's tokens (`--kw-*`, Crimson Pro / DM Sans).
- **Kid colours:** the stored `FamilyMember.color` (Ella `teal`, Kaleb `orange`). No jobs-only colours.
- **Rules decide, not AI.** Comics are code data, not database rows. There are no new tables or migrations.
- **Privacy:** reads go through the wall's existing hooks only. Never use a service-role client.
- **Commands:** Node via `export PATH="$HOME/.nvm/versions/node/v22.14.0/bin:$PATH"`. Tests use `npx vitest run <file>` (`npm test` is watch mode). Typecheck with `npx tsc --noEmit -p tsconfig.app.json`.
- Each commit message ends with the Co-Authored-By and Claude-Session lines from the session.

## Review Focus

1. **A job with a time but no kid** (assigned to a parent, or unassigned) must never show on the board or lead Home. Task 1 tests this.
2. **Two jobs due at once** (Ella and Kaleb both at 7:30): one leads and the other is its second line, never two banners. Task 1 tests `dueJobs` ordering, and Task 6 tests the render.
3. **Out-the-door, dinner and night must keep their own content** when a job rides along. The job is an extra line, and the banner's title is unchanged. Task 6 tests this.
4. **A kid with more than four jobs today** shows four plus "+N more", which opens their day. There's no overflow or scroll. Task 4 tests this.
5. **School with no digest kept, or digest items with no `when`:** the page renders without empty bands. Task 8 tests this.

---

### Task 1: Jobs model, which routines are jobs, today and this week

**Files:**
- Create: `src/lib/wall/jobs/wallJobs.ts`
- Test: `src/lib/wall/jobs/wallJobs.test.ts`

**Interfaces:**
- Consumes: `routineOwners`, `matchesRecurrenceForDate` (`@/lib/routineUtils`); `groupRoutineSteps` (`@/lib/today/routineCollections`); `stepAppliesOnDate` (`@/lib/today/stepSchedule`). Types: `Routine` (`@/types/actionable`), `FamilyMember` (`@/types/family`).
- Produces:
  ```ts
  export type JobPicture = 'jax' | 'bookbag' | 'backpack' | 'plate' | 'clothes' | 'bedtime' | 'bed' | 'broom'
  export function jobPicture(name: string): JobPicture | null
  export interface WallJob { id: string; parentId: string | null; title: string; picture: JobPicture; kidIds: string[]; time: string | null /* 'HH:MM' */; when: string /* '7:00' or a part-of-day label */; minutes: number | null }
  export interface WallJobsModel { kids: { member: FamilyMember; jobs: WallJob[] }[]; week: { day: string /* 'Saturday' */; picture: JobPicture; titles: string[] }[] }
  export function wallJobs(input: { routines: Routine[]; kids: FamilyMember[]; date: Date }): WallJobsModel
  export function dueJobs(jobs: WallJob[], now: Date, laterStarts: number[]): WallJob[]
  ```

**Rules** (the spec's §1–2, settled here so the tests can pin them):
- **What a job is:** a routine is a job if and only if `jobPicture(name)` is not null. This holds for standalone routines and for steps of a collection. A step's owners are its own `routineOwners(step)`, even when the parent is unassigned.
- Owners must include at least one of `kids`. `kidIds` keeps only kid ids.
- Leave out routines with `show_on_kiosk === false`, `background`, or `paused_until` after `date`. Also leave out anything not due on `date`: use `matchesRecurrenceForDate` for standalones, and the parent's recurrence plus `stepAppliesOnDate` for steps.
- `time` is the step's `time_of_day`, else its parent's, else null.
- `jobPicture` checks case-insensitive regexes in this order:
  1. `jax`: `/\bjaxx?\b|\bfeed\b/`
  2. `bookbag`: `/book ?bags?|bookbag|clean out .*bag/`
  3. `backpack`: `/backpack|bag packed|by the door/`
  4. `plate`: `/\bplates?\b|dish|clear (the|your)/`
  5. `clothes`: `/clothes|laundry|hamper/`
  6. `bedtime`: `/bedtime/`
  7. `bed`: `/\bbeds?\b/`
  8. `broom`: `/tidy|clean|sweep|straighten/`
- `when` is `h:mm` when there is a time. Otherwise it's the picture's label: `bed` "Before school", `plate` "After dinner", `backpack`/`clothes`/`bedtime` "Before bed", everything else "Anytime".
- **Sorting:** jobs per kid by `minutes`, with nulls last.
- **The week strip:** for each of the next 6 days, the jobs due that day that are **not** due on `date`, grouped by weekday. Each title appears once, in its first group. At most 2 groups.
- **`dueJobs`:** jobs where `minutes ≤ now < min(minutes + 30, first laterStart after the job's time)`. It sorts by `minutes` and then title, and drops jobs whose `time` is null.

- [ ] **Step 1: Write the failing tests.** Fixtures use Ella `teal`, Kaleb `orange`, Scott as the parent, and `date` set to Wed 2026-12-02.
  ```ts
  expect(jobPicture('Kids clean out book bags')).toBe('bookbag')
  expect(jobPicture('Make bed and straighten room')).toBe('bed')
  expect(jobPicture('Clean up your place, dishes away')).toBe('plate')
  expect(jobPicture('Kids Bedtime routine')).toBe('bedtime')
  expect(jobPicture('Get dressed')).toBeNull()
  expect(jobPicture('Puzzle Trail: 1 round')).toBeNull()
  ```
  - `wallJobs`: a "Feed Jax AM Meal" routine assigned to Ella at 07:00 → Ella has `{ picture: 'jax', when: '7:00', minutes: 420 }`.
  - A "Walk Jax" step assigned to Scott → absent (no kid).
  - A kid step "Make bed and straighten room" under an unassigned parent at 06:45 (Mon–Fri) → present for that kid, with time '06:45'.
  - `show_on_kiosk: false` → absent. `paused_until` 2026-12-10 → absent.
  - "Tidy together" with Sat only → absent today; `week` = `[{ day: 'Saturday', picture: 'broom', titles: ['Tidy together'] }]`.
  - `dueJobs`: a job at 18:00 is due at 18:10. It is not due at 18:31. It is not due at 18:10 when `laterStarts` holds 18:05. Two jobs at 19:30 come back sorted by title.
- [ ] **Step 2: Run** `npx vitest run src/lib/wall/jobs/wallJobs.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `wallJobs.ts` with the signatures above.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add src/lib/wall/jobs && git commit -m "Wall jobs: which routines are jobs, today and this week"`.

### Task 2: Jax's comics (code data)

**Files:**
- Create: `src/lib/wall/jobs/jobComics.ts`
- Test: `src/lib/wall/jobs/jobComics.test.ts`

**Interfaces:**
- Consumes: `WallJob` (Task 1).
- Produces:
  ```ts
  export type ComicArt = 'probiotic' | 'half-pill' | 'cup' | 'water'
  export interface JobComic { id: 'jax-breakfast' | 'jax-dinner'; title: string; panels: { art: ComicArt; caption: string }[] }
  export const JOB_COMICS: Record<JobComic['id'], JobComic>
  export function comicFor(job: Pick<WallJob, 'picture' | 'minutes'>): JobComic | null
  ```

- [ ] **Step 1: Write the failing tests.**
  - `JOB_COMICS['jax-breakfast']`: title "Jax’s breakfast", and captions exactly "One big brown soft pill", "Half a little white pill", "One cup of food", "Water bowl full", with art `probiotic, half-pill, cup, water`.
  - `JOB_COMICS['jax-dinner']`: title "Jax’s dinner", panels `cup, water` with the same two captions.
  - `comicFor({ picture: 'jax', minutes: 420 })` is breakfast. `minutes: 1080` is dinner. `minutes: null` is null. `{ picture: 'bed', minutes: 420 }` is null.
- [ ] **Step 2: Run** `npx vitest run src/lib/wall/jobs/jobComics.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Breakfast is `minutes < 720`.
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** "Wall jobs: Jax’s breakfast and dinner comics".

### Task 3: Cartoon art and the jobs style

**Files:**
- Create: `src/components/wall-v2/jobs/JobArt.tsx`
- Create: `src/styles/kiosk-jobs.css`, imported where `kiosk-digest.css` is imported.
- Test: `src/components/wall-v2/jobs/JobArt.test.tsx`

**Interfaces:**
- Consumes: `JobPicture` (Task 1), `ComicArt` (Task 2).
- Produces:
  - `export function JobArt({ picture }: { picture: JobPicture }): JSX.Element`
  - `export function ComicArtView({ art }: { art: ComicArt }): JSX.Element`
  - CSS classes: `.kj-card` (white, 5px `#23201c` border, radius 30px, shadow `6px 8px 0 #23201c`), `.kj-fun` (Fredoka), `.kj-tint-<memberColor>` for the panel tints.

Port each drawing from `gen.py` as inline SVG JSX: `scene_feed`→jax, `scene_bookbag`, `scene_backpack`, `scene_plate`, `scene_clothes`, `scene_bed`, `scene_broom`, and `scene_probiotic`, `scene_half_pill`, `scene_cup`, `scene_water`. `bedtime` is new: a toothbrush and a crescent moon in the same style. Each `<svg>` has `role="img"` and an `aria-label` (e.g. "A neatly made bed"). Panel tints use the member colour mixed lightly (`color-mix(in srgb, <color> 18%, #fff)`).

Fredoka loads like `useWallFonts`: the same hook appends a second `<link id="kw-fonts-jobs">` for `family=Fredoka:wght@500;600;700`.

- [ ] **Step 1: Write the failing test.** For every `JobPicture` and `ComicArt`, render it and expect exactly one `getByRole('img')` with a non-empty accessible name.
- [ ] **Step 2: Run** `npx vitest run src/components/wall-v2/jobs/JobArt.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the drawings and the CSS.
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** "Wall jobs: cartoon art and style".

### Task 4: Jobs board stage (A)

**Files:**
- Create: `src/components/wall-v2/jobs/JobsStage.tsx`
- Test: `src/components/wall-v2/jobs/JobsStage.test.tsx`
- Modify: `src/lib/wall/activity/kioskActivity.ts`. Add `| { kind: 'jobs' } | { kind: 'howto'; comic: JobComic['id'] }` to `KioskStage`.

**Interfaces:**
- Consumes: `WallJobsModel`, `WallJob`, `JobArt`, `comicFor`.
- Produces: `export function JobsStage(p: { jobs: WallJobsModel; onOpenComic: (id: JobComic['id']) => void; onOpenKid: (memberId: string) => void }): JSX.Element`

Layout follows the mockup's `Chores.dc.html`: one tinted panel per kid with a face and name, then a 2×2 grid of `.kj-card` (art, title, `when`), then the week strip. The card for a job with a comic is a `<button>` that calls `onOpenComic`. Other cards are not interactive (`<div>`). More than 4 jobs gives 4 cards plus a "+N more" button, which calls `onOpenKid`. A kid with no jobs shows "Nothing today" in their panel.

- [ ] **Step 1: Write the failing tests.**
  - Two kids → two regions named "Ella’s jobs" and "Kaleb’s jobs".
  - The Jax card click calls `onOpenComic('jax-breakfast')`.
  - 6 jobs → 4 cards plus a "+2 more" button, which calls `onOpenKid(id)`.
  - No `checkbox` role and no text matching `/done/i` anywhere.
  - The week strip shows "Saturday".
- [ ] **Step 2: Run** `npx vitest run src/components/wall-v2/jobs/JobsStage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** it and add the stage kinds. Run `npx vitest run src/lib/wall/activity/kioskActivity.test.ts`. Expected: PASS, unchanged.
- [ ] **Step 4: Run** the JobsStage test. Expected: PASS.
- [ ] **Step 5: Commit** "Wall jobs: the Jobs board".

### Task 5: How-to comic stage (B)

**Files:**
- Create: `src/components/wall-v2/jobs/JobComicStage.tsx`
- Test: `src/components/wall-v2/jobs/JobComicStage.test.tsx`

**Interfaces:**
- Consumes: `JobComic`, `ComicArtView`.
- Produces: `export function JobComicStage(p: { comic: JobComic; readAloud?: (text: string) => void }): JSX.Element`

Layout follows `ChoreHowTo.dc.html`: the title, numbered panels in a row (4 or 2), and big captions. The "Read it to me" button shows only when `readAloud` is given. It calls `readAloud` once with `"<title>. 1, <caption>. 2, <caption>. …"`. Back is the dock's Back, not part of this stage.

- [ ] **Step 1: Write the failing tests.**
  - Breakfast renders 4 figures with the 4 captions.
  - Dinner renders 2.
  - Without `readAloud` there's no "Read it to me" button. With it, a click calls it once, with a string containing "Half a little white pill".
- [ ] **Step 2: Run** `npx vitest run src/components/wall-v2/jobs/JobComicStage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** "Wall jobs: the how-to comic".

### Task 6: Home, the right-time job lead and the Jobs today card (C)

**Files:**
- Modify: `src/components/wall-v2/activity/KioskHomeV1.tsx`. Add to `KioskHomeV1Props`: `jobs?: WallJobsModel`, `onOpenJobs?: () => void`, `onOpenComic?: (id: JobComic['id']) => void`.
- Modify: `src/components/wall-v2/activity/KioskWallHome.tsx`.
- Modify: `src/components/wall-v2/activity/KioskCanvas.tsx`. Add `'jobs'` to the `KioskV1Data` Pick.
- Test: `src/components/wall-v2/activity/KioskWallHome.test.tsx`

**Interfaces:**
- Consumes: `dueJobs`, `comicFor`, `JobArt` (Tasks 1–3).
- Produces: the props above. `KioskV1Data` now carries `jobs`.

Behaviour (spec §4):
- **Which jobs are due:** `due = dueJobs(all jobs flattened and deduped by id, now, left.filter(r => r.startsAt).map(r => r.startsAt))`.
- **The ordinary day:** in `dayLead`, when the out-the-door branch does not apply and `due[0]` exists, the lead is a **JobBanner**. It shows a `.kj-card` with the art, the title in Fredoka, the kid faces and `when`, plus up to 3 sibling job tiles when the job is a step (other jobs that day with the same `parentId` and a shared kid). `due[1]`, if any, is one line beneath it.
  - A tap calls `onOpenComic` when `comicFor` matches, otherwise `onOpenJobs`.
- **The bigger moments:** in the out-the-door lead, the `DinnerBanner` and `nightLead`, `due[0]` adds a **JobLine** inside the banner: small art, title, faces and time, as a button with the same tap rule. The banner's title is unchanged.
- **The side column:** in `Side`, when `which === 'day'`, add a `JobsCard`: one line of up to 4 small art tiles across the kids, plus "See the jobs" calling `onOpenJobs`. It takes one line of the budget **before** waits, so the line becomes `budget = 4 - dinner - evening - jobsLine`. It is not shown when there are no jobs today.

- [ ] **Step 1: Write the failing tests** using the existing test fixtures.
  - At 18:10 on a `rest` pick with a Kaleb Jax job at 18:00, the lead's name contains "Jax’s dinner".
  - On an `out-the-door` pick at 7:05 with an Ella Jax job at 7:00, the lead still says "Out the door at", and a button "Jax’s breakfast" is inside it.
  - At the dinner pick with the 18:00 job, the dinner title shows and a "Jax’s dinner" button is inside the dinner banner.
  - Two due jobs → one job banner plus one second line.
  - `JobsCard` is present on a `day` pick and absent on a `night` pick.
  - Clicking the job banner with a comic calls `onOpenComic('jax-dinner')`.
- [ ] **Step 2: Run** `npx vitest run src/components/wall-v2/activity/KioskWallHome.test.tsx`. Expected: the new tests FAIL and the old ones pass.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** "Wall jobs: the job leads Home at its time".

### Task 7: Wiring, Shell → canvas → stages, the Jobs place, Read it to me, preview

**Files:**
- Modify: `src/components/wall-v2/WallV2Shell.tsx`. In the `kioskV1` memo: `jobs: wallJobs({ routines: wallData.routines, kids, date: previewAt ?? now })`, added to its deps.
- Modify: `src/components/wall-v2/activity/KioskCanvas.tsx`:
  - stage cases `jobs` → `JobsStage` and `howto` → `JobComicStage`
  - the place `{ id: 'jobs', label: 'Jobs', icon: Star }` after Dinner, current when `stage.kind === 'jobs' || stage.kind === 'howto'`
  - Home handlers `onOpenJobs` and `onOpenComic`, which dispatch `OPEN`
  - `readAloud`, defined only when `tell.live`: `(t) => void speechFor(t).then(w => w ? tell.listener.play(w) : tell.listener.say(t))`, with `speechFor` from `@/lib/wall/voice/wallVoiceActions`
  - the Fredoka link (Task 3)
- Modify: `src/components/wall-v2/activity/KioskCanvasPreview.tsx`. The fixture adds jobs: an Ella Jax at 7:00, bed, backpack; a Kaleb Jax at 18:00, plate; and a Saturday tidy. Add `?v1=jobs` and `?v1=howto` to open those stages.
- Tests: `KioskCanvas.test.tsx`, `KioskCanvasPreview.test.tsx`

- [ ] **Step 1: Write the failing tests.**
  - The canvas with `v1.jobs` shows a "Jobs" place, and clicking it renders the "Ella’s jobs" region.
  - Clicking a Jax card renders "Jax’s breakfast".
  - Dock Back returns to Jobs.
  - The preview `?v1=jobs` renders the board.
- [ ] **Step 2: Run** `npx vitest run src/components/wall-v2/activity/KioskCanvas.test.tsx src/components/wall-v2/activity/KioskCanvasPreview.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it again, then `npx tsc --noEmit -p tsconfig.app.json`. Expected: PASS, and 0 errors.
- [ ] **Step 5: Commit** "Wall jobs: Jobs place, stages and preview".

### Task 8: School stage

**Files:**
- Create: `src/lib/wall/school/schoolPage.ts`
- Test: `src/lib/wall/school/schoolPage.test.ts`
- Create: `src/components/wall-v2/activity/SchoolStage.tsx`
- Test: `src/components/wall-v2/activity/SchoolStage.test.tsx`
- Modify: `KioskCanvas.tsx`. The `digest` case renders `SchoolStage` with `kids={v1.kids}`. Delete `DigestStage.tsx` and its test only once SchoolStage covers the day pills and the empty message.
- Modify: `src/styles/kiosk-digest.css`, restyled to the mockup's `School.dc.html`.

**Interfaces:**
- Consumes: `SchoolDigest` (`@/lib/schoolDigest/schoolDigests`), `V1Kid` (its `member`, `tomorrowBag`, `work`).
- Produces:
  ```ts
  export interface SchoolPage {
    bring: { kidId: string | null; text: string }[]
    homework: { member: FamilyMember; items: { id: string; title: string; due: string; soon: boolean }[]; more: number }[]
    teachers: { source: string; kidId: string | null; title: string; details: string | null }[]
    comingUp: { when: string; title: string }[]
  }
  export function schoolPage(input: { digest: SchoolDigest | null; kids: V1Kid[]; now: Date }): SchoolPage
  export function SchoolStage(p: { digests: SchoolDigest[]; kids: V1Kid[]; now: Date }): JSX.Element
  ```

Rules (spec §6; my rulings are in the ledger):
- **`bring`:** each kid's `tomorrowBag` items (`kidId` = kid), plus digest `toDo` items whose `when` matches `/tomorrow/i` or the next school day's weekday name, with `kidId` from `kidForSource`.
- **`kidForSource`:** the kid whose first name appears in the section's `source` or the item title, else null. There's no class lookup table.
- **`homework`:** from `kid.work.today` (titles; `soon` true; `due` "Tonight") then `kid.work.week` (`due` as given). At most 3 per kid; `more` is the rest.
- **`teachers`:** the remaining `toDo` items without a `when`, plus `goodToKnow`, in digest order.
- **`comingUp`:** `toDo` items that have a `when` and aren't in `bring`, with the `when` text shown verbatim (no date parsing). At most 3.

The component draws the "Bring tomorrow" band only when `bring` is non-empty. It shows 4 teacher notes per page with Previous and Next. A note taps open in place to show `details`. The day pills come from today's `DigestStage`. With no digest, it shows today's empty message.

Home's School card keeps its current content (`boardAssignments` plus news). Its door opens this stage.

- [ ] **Step 1: Write the failing tests.**
  - `schoolPage`: a toDo with `when: 'Tomorrow 7:40am'` in a section "Kaleb – Ms Ruiz" → `bring` `{ kidId: kaleb.id }`.
  - A toDo `when: 'Fri Dec 11'` → `comingUp`. A goodToKnow → `teachers`.
  - 5 homework rows → 3 plus `more: 2`.
  - `digest: null` → all lists empty.
  - `SchoolStage`: with no digest, the empty message shows. With an empty `bring` there's no "Bring tomorrow" region. With 6 teacher notes, the pager reads "Page 1 of 2".
- [ ] **Step 2: Run** `npx vitest run src/lib/wall/school src/components/wall-v2/activity/SchoolStage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement**, then swap the canvas case.
- [ ] **Step 4: Run** both again, plus `KioskCanvas.test.tsx`. Expected: PASS.
- [ ] **Step 5: Commit** "Wall: School stage from the digest, homework and the bag".

### Task 9: Data tidy-up (production data, with Scott's OK)

**Files:** none. These are SQL updates through the Supabase MCP `execute_sql` on project `mwadppyrqzuzgstmwpuy`.

The current rows (read 2026-12-02):
- standalone `36c0c8a6…` "Feed Jax AM Meal" (07:00, `assigned_to_all` Ella, `show_on_kiosk` false)
- standalone `34a773c2…` "Feed Jaxx Dinner" (18:00, Kaleb)
- step `48889de6…` "Feed Jax breakfast" (Ella)
- step `9bd1d1e5…` "Feed Jax dinner" (Kaleb)

- [ ] **Step 1: Re-read the four rows.** Show Scott the exact changes and **stop until he says OK**:
  - `36c0c8a6`: name "Jax’s breakfast", `assigned_to` Ella, `show_on_kiosk` true
  - `34a773c2`: name "Jax’s dinner", `assigned_to` Kaleb
  - steps `48889de6` and `9bd1d1e5`: `show_on_kiosk` false. Nothing is deleted, and their history stays.
- [ ] **Step 2: After the OK,** run the four `UPDATE … WHERE id = …` statements, each with `RETURNING id, name, show_on_kiosk, assigned_to`.
- [ ] **Step 3: Check it.** `wallJobs` over a fresh read of routines gives Ella exactly one jax job at 7:00 and Kaleb one at 18:00. Run it as a throwaway script against the RLS read as Scott's user, not the service role.

### Task 10: Look at it, then finish

- [ ] **Step 1:** `npm run build`. Expected: success.
- [ ] **Step 2:** `npx vite preview --port 5196`. Screenshot at 1920×1080 the `/kiosk-preview` views `?v1=rest&at=18:05`, `?v1=out-the-door&at=7:05`, `?v1=dinner`, `?v1=night`, `?v1=jobs`, `?v1=howto` and the School stage.
- [ ] **Step 3:** compare each screenshot **side by side** with the matching mockup artboard. Fix differences in type size, card style, colour or spacing, then commit.
- [ ] **Step 4:** run the full suite with `npx vitest run`, plus lint and typecheck. Expected: all pass. Report any failure by name.
- [ ] **Step 5:** do the final whole-branch review, then open the PR. **Pushing to main and deploying need Scott's approval.**
