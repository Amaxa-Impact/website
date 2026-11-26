# PRD: Project Portal (white-label)

| | |
|---|---|
| **Product** | The project-level workspace of the Ámaxa platform, offered to partner teams and clients under their own brand |
| **Status** | Draft v1, for restructuring discussion |
| **Basis** | Written from the code in `apps/platform` and `packages/backend/convex` on branch `feat/mentor-portal` (working tree). Nothing here was verified by clicking through a signed-in UI. Items marked **Planned** come from the Critical Chain v2 build brief and are not built. |

## 1. Summary

A **Project Portal** is where one team runs one time-boxed project (6–20 weeks, part-time, mostly volunteers and students). It combines three things:

1. **A live schedule.** A task canvas that draws the critical chain and its buffers, and tells the team whether they will finish on time.
2. **A weekly loop.** Each person reports on their own tasks in under a minute; the plan updates.
3. **A mentor portal** (optional per project). Mentors get training, weekly session guides, session logging and support.

Everything a client team needs sits behind one project URL. This PRD covers what a **team member, coach or mentor** sees. It deliberately excludes workspace admin, site admin and the mentor-portal admin console (see §3).

## 2. Goals and non-goals

### Goals
- A first-time project manager can build a credible plan in one sitting without learning scheduling theory.
- Everyone on the team knows, each week, whether the project will finish on time and what they should work on next.
- A client can run the portal under its own name, logo, domain and wording, with its data kept apart from every other client's.
- Mentors can be onboarded, guided and logged without a separate tool.

### Non-goals (v1)
- Automatic resource levelling, portfolio pipelining, cost or earned-value tracking, Jira/MS Project integrations.
- Kanban view, what-if previews, estimate calibration, AI suggestions.
- Anything an admin does: creating or deleting projects and workspaces, workspace templates, applications, mentor-portal administration.

## 3. Scope

| In scope (this PRD) | Out of scope |
|---|---|
| Project dashboard | Workspace and site admin (`/admin/*`, `/workspaces`, `/templates`, `/applications`) |
| Tasks canvas (critical chain) | Creating, deleting or moving projects |
| My tasks (weekly update) | Mentor-portal admin (`/mentor-portal/admin/*`): mentors, mentees, guides, training, assignments, check-ins, logs, history, settings |
| Guided setup | Workspace-level sign-in, invites and billing |
| Project users | |
| Project settings | |
| Mentor portal, mentor-facing pages | |

**Dependency to flag:** the mentor portal only works once staff have configured it in the admin console (mentors, guides, assignments). That setup is out of scope here but a client cannot use the mentor pages without it.

## 4. Users and roles

| Role | Who | How they get it |
|---|---|---|
| **Team member** | Student, volunteer, partner staff | Project role `member` |
| **Coach** | Volunteer coach, client's project lead | Project role `coach` |
| **Mentor** | Person mentoring participants | Active record in the mentor list, separate from project role |
| *Admin (out of scope)* | Workspace owner/admin, site admin | Treated as a coach for project settings and setup |

A user can hold more than one (a coach who is also a mentor sees both sets of pages).

### Permissions (as built)

| Action | Member | Coach | Notes |
|---|---|---|---|
| View dashboard, canvas, users | ✅ | ✅ | |
| Create, edit, move, delete tasks and links | ✅ | ✅ | **Any member can change anyone's task or the chain structure.** Server only checks project membership. |
| Submit a weekly update on a task | Own tasks | Any task | Enforced on the server |
| Add, remove, change role of users | ❌ | ✅ | Enforced on the server |
| Run guided setup | ❌ | ✅ | UI check; admins also pass |
| Edit project name and description | ❌ | ✅ | |
| Turn Critical Chain v2 on, set dates and buffer method | ❌ | ✅ | Also workspace and site admins |
| Use the mentor portal | Only if an active mentor | Only if an active mentor | |

**Target (from the brief):** coaches edit chain structure; members edit only their own tasks. This is not enforced today (see §11).

## 5. Information architecture

```
/{workspace}/project/{projectId}                  Dashboard
├─ /tasks                                          Critical chain canvas
├─ /my-tasks                                       Weekly update
├─ /setup                                          Guided setup            (coach)
├─ /users                                          Team
├─ /settings                                       Project settings        (coach)
└─ /mentor-portal                                  Mentor portal           (mentors; own nav)
     ├─ /                                          Home
     ├─ /onboarding  (+ /{moduleId})               Training checklist and modules
     ├─ /assignments/{assignmentId}                A mentee/group and its weekly guide
     ├─ /log/{sessionId}                           Log a session
     ├─ /support                                   Check-ins and help channels
     └─ /preferences                               Timezone and reminders
```

**Shell:** a collapsible left sidebar (Home, Tasks, My tasks, Users, Mentor portal, Guided setup, Settings; the last two for coaches; Mentor portal only for mentors) and a breadcrumb header (Brand › Workspace › Project › Page). The mentor portal replaces the sidebar content with its own top navigation.

## 6. Feature requirements

Status key: ✅ built · 🟡 built with gaps · ⬜ planned.

### 6.1 Dashboard — `/`

**Purpose:** a one-glance health check.

| # | Requirement | Status |
|---|---|---|
| D1 | Project name and a "Project Dashboard" heading | ✅ |
| D2 | Two donut charts of task counts by status: all tasks, and my tasks | ✅ |
| D3 | Status wording follows the project mode (v1: To Do / In Progress / Completed / Blocked; v2: Todo / In Progress / Waiting on someone / Done / Unable to Complete) | ✅ |
| D4 | Searchable, filterable task table (status, owner), paginated | ✅ |
| D5 | Finish-range summary and zone on the dashboard | ⬜ |
| D6 | Fever chart (see 6.7) | ⬜ |

### 6.2 Tasks canvas — `/tasks`

**Purpose:** build and watch the plan. A zoomable flow chart where each box is a task and each arrow means "finish this before starting that."

| # | Requirement | Status |
|---|---|---|
| T1 | Add a task from the header, by right-click on empty space, or by clicking a task's right-hand handle (creates a connected task) | ✅ |
| T2 | Edit a task inline: name, description, owner, status. Double-click the title or use the pencil. Save/cancel icons | ✅ |
| T3 | Draw a link by dragging from one task's handle to another's; right-click a link to delete it | ✅ |
| T4 | Delete a task by right-click or the Delete/Backspace key; links go with it; deletion is permanent | ✅ |
| T5 | Drag to rearrange; positions are saved. Zoom and pan stay where the user left them (no auto-fit) | ✅ |
| T6 | Live presence: avatars of others on the canvas and their cursors | ✅ |
| T7 | Status colouring on each box; status dropdown on the box | ✅ |
| T8 | **v2:** best-case and "if you had to be sure" estimate fields; one number only; safe optional and defaults to best × project ratio; a one-time "why two numbers" tip | ✅ |
| T9 | **v2:** the critical chain is highlighted; a status panel states the chain length and project buffer, or says what blocks it (missing estimates, a loop of tasks, no tasks yet) | ✅ |
| T10 | **v2:** buffers are drawn as dashed boxes with their size in days; feeding buffers say "start by {date}" or "start this chain now". Calculated, never hand-drawn or stored | ✅ |
| T11 | **v2:** header line "Likely finish: {earliest} – {latest} · Deadline: {deadline} · Committed: {date}", turning red past the deadline, with a warning when the plan needs longer than the deadline | ✅ |
| T12 | **v2:** a person with two tasks planned at the same time is flagged on both tasks, naming the other task; it is also listed in guided setup's review step. Flag only, nothing is rescheduled | ✅ |
| T13 | Duplicate task | 🟡 menu item exists and does nothing |
| T14 | Undo for deletes | ⬜ |

**Acceptance (T9–T11):** with the golden fixture (11 tasks, 32-day chain) the canvas shows a 16-day project buffer, a 5-day feeding buffer for the Instagram chain marked "start now", and a commitment of day 48 against a day-56 deadline.

### 6.3 My tasks — `/my-tasks`

**Purpose:** the weekly update, built for a phone and finished in under a minute.

| # | Requirement | Status |
|---|---|---|
| M1 | Lists the open tasks the signed-in user owns; empty state if none | ✅ |
| M2 | For each in-progress task: "How many days are left?" and Save | ✅ |
| M3 | "It's done" asks "When did you finish?" (date, not in the future, not before the start) and marks it Done | ✅ |
| M4 | "Waiting on someone" (optionally with days left); saving days left later moves it back to In Progress | ✅ |
| M5 | A not-started task asks "Starting now? How many days will it take?" and starts it | ✅ |
| M6 | A tick shows "Updated {date}" for tasks updated in the last 7 days | ✅ |
| M7 | Every update is logged with user, date, days remaining and status | ✅ |
| M8 | On a v1 project, a banner says updates won't change the plan | ✅ |
| M9 | Weekly reminder (email or in-app) to people with stale tasks | ⬜ |

### 6.4 Guided setup — `/setup` (coach)

**Purpose:** build the chain step by step, following the paper method. The current step is held in the URL so it can be bookmarked and the back button works.

| Step | What the coach does | Status |
|---|---|---|
| 1. Goal and deadline | Describe the goal; set a start date and deadline (both required; deadline not before start) | ✅ |
| 2. List the tasks | List the tasks | ✅ |
| 3. Link them | Say what must finish before what | ✅ |
| 4. Assign owners | Assign an owner to each task | ✅ |
| 5. Estimate | Best case and safe estimate per task | ✅ |
| 6. Review the chain | See the chain, buffers and owner overlaps; fix what the engine reports | ✅ |
| 7. Commit | Confirm the finish date; it is stored with who confirmed and when, and shown on the canvas | ✅ |

Each step has a short tip, a ✔ when complete, and Back/Next. Non-coaches see "Only coaches can run the guided setup." The brief's "each step has a short tip" requirement is met.

### 6.5 Team — `/users`

| # | Requirement | Status |
|---|---|---|
| U1 | List everyone on the project with their role | 🟡 shows the raw user id under each name |
| U2 | Coach can add a user by searching, and set role Member or Coach | 🟡 the search covers **every user on the platform** (see §11) |
| U3 | Coach can change a role or remove a user (with confirmation) | ✅ |
| U4 | Invite by email to someone with no account | ⬜ (workspace invites exist outside this scope) |
| U5 | Prevent removing the last coach | ⬜ not verified |

### 6.6 Project settings — `/settings` (coach)

| # | Requirement | Status |
|---|---|---|
| S1 | Edit project name and description | ✅ |
| S2 | **Critical Chain v2** card: enable switch, start date, deadline (cohort end), buffer method (half of the chain, or the shorter square-root method), safe-estimate ratio (default 1.5) | ✅ |
| S3 | Settings are validated: deadline not before start, ratio at least 1 | ✅ |
| S4 | "Save as template" | ✅ (templates themselves are admin-managed and out of scope) |
| S5 | Turning v2 on never changes existing tasks; it is reversible | ✅ |

### 6.7 Execution loop — **Planned** (Phase 2)

Not built. Included because the portal is incomplete without it.

| # | Requirement |
|---|---|
| E1 | **Weekly snapshot** stored on demand (and optionally on a schedule): chain complete %, buffer used (days and %), zone, finish range, a note |
| E2 | **Fever chart:** green/yellow/red regions, snapshot history as connected points, latest point emphasised. Zone rule: green if buffer used ≤ 0.6 × chain complete; red if ≥ 30 + 0.6 × chain complete; yellow otherwise |
| E3 | **Priority list:** each person sees "Your priority" and why; the coach sees everyone's. The engine already ranks tasks and returns a reason per owner |
| E4 | **Meeting mode:** buffer status and zone → red/yellow items → each person's priority → new blockers → note for the change log, with "Export notes" as pasteable text |
| E5 | **External dependencies:** an "external" flag with contact and follow-up date; show the buffer days the wait is costing; nudge when the follow-up date passes |

Acceptance: the four checkpoints in the build brief (days 7, 14, 35, 42) must show the expected zones in the UI. The engine's tests already reproduce them.

### 6.8 Mentor portal (mentor-facing) — `/mentor-portal`

Shown only to active mentors. Anyone else sees "The mentor portal is only for this project's mentors and mentoring staff." The header shows the **client's organisation name and logo**, set by staff.

| Page | Requirements | Status |
|---|---|---|
| **Home** | Greeting; "Finish your onboarding" prompt with a link to the next module; sessions that "need a log"; this week's sessions with links to the assignment and the log | ✅ |
| **Onboarding** | Checklist of published training modules for the mentor's track; each module can hold text, a video, a link, a file and a short quiz with a score; completion is recorded | ✅ |
| **Assignment** | The mentee or group, the guide, a week selector (previous/next, "this week" marked), that week's guide content in sections, and **Move** to change the session date | ✅ |
| **Log a session** | Did it happen; who attended (per member); date; topics; notes; the project's own extra questions; **Flag for staff follow-up** with a note; confirmation "Session logged" | ✅ |
| **Support** | Upcoming check-ins with a join link; help-channel links | ✅ |
| **Preferences** | Timezone; reminders on or off | ✅ |
| Reminders | An hourly job emails mentors who have not logged a due session | ✅ |
| Invitations | A mentor is invited by email and opens a public link (`/mentor-invite/{token}`), then signs in or up to join (`/join`) | ✅ |

Mentee data is limited to **first name and last initial** by design.

## 7. White-label requirements

What "white-label" has to mean for a client, and where the product stands.

| Area | Requirement | Today |
|---|---|---|
| **Name and logo** | Client's organisation name and logo in the header, emails and page titles | Mentor portal header supports it. The project shell, breadcrumb, page titles ("Amaxa Platform") and sign-in are hard-coded to Ámaxa |
| **Colours and type** | Theme tokens (brand colour, radius, font) set per client | Design tokens exist but are global |
| **Domain** | Client serves the portal from its own domain or sub-domain | Not supported; one host, path-based `/{workspace}` |
| **Emails** | Sender name, reply-to, subject lines and templates carry the client's name | Invite and reminder emails use the org name; sender and layout are Ámaxa's |
| **Vocabulary** | Rename "Coach", "Mentor", "Critical chain", "Buffer" per client | Hard-coded strings; status labels are centralised in one file, a good start |
| **Tenant isolation** | A client's users, tasks and mentee data are invisible to every other client | Data is scoped by workspace and project, **but the user directory is not** (§11) |
| **Sign-in** | Client-branded sign-in; optionally the client's own identity provider | One WorkOS sign-in page for everyone |
| **Defaults** | Per-client defaults for buffer method, safe ratio and templates | Per project only |
| **Support content** | Client's own help links and onboarding copy | Mentor channels are configurable; the "why two numbers" tip is fixed text |

## 8. Data model (project-level, current)

| Entity | Key fields |
|---|---|
| **Project** | name, description, workspace, `ccpmV2`, startDate, deadline, bufferMethod (`half`/`rss`), safeRatio, commitment (date, confirmedAt, confirmedBy) |
| **Task** | label, description, status (`todo`, `in_progress`, `waiting`, `completed`, `blocked`), owner, best and safe days, workstream, actual start and finish, days remaining, external flag/contact/follow-up date. Position and size stored separately |
| **Link** | from task, to task (finish-to-start only) |
| **Workstream** | name, colour |
| **Task update (log)** | task, user, date, days remaining, status |
| **Weekly snapshot** | date, chain complete %, buffer used, zone, finish range, note (table exists, not yet used) |
| **Project user** | user, role (`coach`/`member`) |
| **Mentor** | name, email, type, timezone, status (`invited`/`active`/`removed`), reminders on/off |
| **Mentor content** | onboarding modules and completions, guides and their weekly sessions, assignments and dated sessions, session logs, follow-ups, check-ins, audit events |

Buffers are never stored; they are recomputed from tasks, links and settings by the scheduling engine (`packages/ccpm`), which has no I/O and is covered by tests including the golden fixture.

## 9. Non-functional requirements

- **Realtime.** Edits appear for everyone on the canvas without refreshing.
- **Mobile.** My tasks and the mentor pages must work well on a phone; the canvas must at least be viewable.
- **Performance.** Plan recalculation after any edit feels instant for projects up to about 100 tasks.
- **Accessibility.** Icon buttons have names; form errors are announced; colour is never the only signal for zones or status.
- **Privacy.** Mentee data minimised (first name, last initial); the mentor portal checks access on the server, not just in the UI.
- **Reversibility.** Every v2 change is additive; a project can switch back to v1 with no data loss.
- **Dates.** Calendar days for v1, all date arithmetic in one module so working days can be swapped in later.

## 10. Success metrics

| Metric | Target |
|---|---|
| Projects with a committed plan (setup finished) | 80% of projects within 2 weeks of kickoff |
| Weekly update completion (owners updating each open task in the last 7 days) | 70% or more |
| Time to complete My tasks | Under 1 minute |
| Projects finishing within the committed date | Track; baseline in the first cohort |
| Mentor session-log rate (logged ÷ due) | 85% or more |
| Mentor onboarding completion before first session | 90% or more |

These are proposals. None is measured today, and the portal records the events needed for the first three but has no reporting view.

## 11. Known gaps and risks (found while reading the code)

1. **User directory leak.** The "Add user" search calls a query that returns **every user on the platform** to any signed-in user. For a multi-client product this exposes other clients' people. Must be scoped to the workspace before white-labelling.
2. **Members can rewrite the plan.** Task and link mutations only check project membership, so any member can edit or delete any task or link. The brief's rule (coaches own structure, members update only their own tasks) is not enforced.
3. **Breadcrumb link is wrong.** The project crumb links to `/workspace/{slug}/project/{id}` (extra `/workspace`), which does not match the route.
4. **Duplicate Task does nothing.** The menu item only closes the menu.
5. **No reminder for the weekly update** (M9); only mentors get reminders.
6. **Raw ids on the Users page** (U1).
7. **Deletes are permanent with no undo** (T14).
8. **The finish range and zone are not on the dashboard**; the fever chart and meeting mode are unbuilt.
9. **Unused page.** `_components/flow.tsx` is an empty file.
10. **Mentor portal is unreachable until staff set it up**, and that console is out of scope here.

## 12. Phasing

| Phase | Contents | State |
|---|---|---|
| **0 — Base** | Dashboard, canvas, users, settings, presence | Built |
| **1 — Schedule** | v2 data model, scheduling engine, estimates, buffers and finish range on the canvas, My tasks, guided setup | Built (confirm on the target branch) |
| **1.5 — Mentors** | Mentor-facing portal | Built |
| **2 — Execution** | Snapshots, fever chart, priority list, meeting mode, external dependencies (§6.7) | Planned |
| **3 — Oversight (client-facing parts)** | Change log on the fever-chart history, over-assignment warning in meeting mode, project templates (cohort dashboard is admin and out of scope) | Planned |
| **W — White-label** | Branding, domain, emails, vocabulary, user-directory scoping, permission model (§7, §11) | Not started |

Suggested order: fix §11.1 and §11.2 first (they block any client), then Phase 2, then white-label theming.

## 13. Open questions

1. **Working days vs calendar days.** Should exam weeks and holidays block out dates?
2. **Edit rights after kickoff.** Proposed default: coaches edit structure; members update only their own tasks. Confirm, and decide whether the plan is locked after commit.
3. **Partner access.** Do outside partners need accounts, or a read-only share link?
4. **Unable to Complete.** Proposed default: drop the task from the chain and remaining work and log it. Confirm.
5. **Who is the "coach" in a client deployment?** The client's own lead or an Ámaxa person? This decides who can run setup and change settings.
6. **Is the mentor portal a separate product or a module?** It shares login and the project but not the schedule; a client may want only one of the two.
7. **Tenancy model.** One workspace per client with path-based URLs, or one deployment per client? This drives the domain, sign-in and data-isolation answers in §7.
8. **Terminology.** Which words must be renameable per client on day one?
