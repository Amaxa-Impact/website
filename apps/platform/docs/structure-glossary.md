# Platform structure and glossary

The product delivers, monitors and manages remote and in-person educational
programs. One vocabulary is used in the UI, docs and (eventually) code.

```
Organization  ─┬─ Program  ─┬─ Team  ─── Project (exactly one)
 (Naamal)      │ (AWS       │ (Team 3)     critical chain, dashboard,
               │  training) │              mentor portal
               └─ Program   └─ Team
```

| Term                   | Meaning                                                                                          | Today in code                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| **Organization**       | A customer: ámaxa, Naamal, …                                                                     | `workspaces` table, `/{slug}`                                          |
| **Program**            | A course or cohort run by an organization, with its own settings. Has 1+ teams. Admin-only view. | `programs` table; a team's `projects.programId` points at it (Phase 1) |
| **Team**               | A group working together: 1+ coaches and 2+ members.                                             | The project's `userToProject` rows                                     |
| **Project**            | The team's workspace: tasks, critical chain, dashboard. Exactly one per team.                    | `projects` table, `/{slug}/team/{id}`                                  |
| **Coach**              | Trainer or coach of a team. May coach several teams.                                             | `userToProject.role = "coach"`                                         |
| **Member**             | A participant on a team.                                                                         | `userToProject.role = "member"`                                        |
| **Organization admin** | Sees every program and team in the organization.                                                 | `workspaceToUser.role` owner or admin                                  |
| **Site admin**         | ámaxa staff. Sees every organization.                                                            | `siteUser.role`                                                        |

Team is the project: a team does not have its own record. The team is the set of
people on the project, and "one project per team" holds because they are the same
row.

## Who sees what

- Coaches and members see only their own team(s). Nothing above that level.
- Organization admins see programs, teams and organization settings.
- Site admins see all organizations.
- Program-scoped admins do not exist (decided 2026-11-16).

## Roles that share a name

"admin" and "coach" each exist at more than one level. When writing UI text,
say which: "organization admin", "site admin", "team coach".

## Programs in the backend (Phase 1)

- `programs`: `workspaceId`, `name`, `description`, `status` (active or
  archived), `startDate`, `endDate`, `settings`, `isDefault`.
- `projects.programId` is optional only until the backfill has run. New projects
  always get one: the program named, or the organization's "Default program".
- Per-program `settings` are all optional and fall back to the defaults in
  `programFields.ts`: critical chain buffer method (`half`) and safe ratio
  (`1.5`), mentor portal on, labels "Coach" and "Member", and an optional
  default template. Nothing reads these yet; later phases apply them.
- Only organization owners and admins, and site admins, can read or change
  programs. Coaches and members cannot.

Backfill existing projects (safe to repeat; nothing is deleted):

```bash
npx convex run migrations:backfillPrograms '{"dryRun": true}'
npx convex run migrations:backfillPrograms
```

## Access rules (Phase 2)

Enforced in the Convex functions, not just hidden in the UI. The helpers live
in `packages/backend/convex/permissions.ts`.

| Level                    | Who gets in                                                       | Helper                                     |
| ------------------------ | ----------------------------------------------------------------- | ------------------------------------------ |
| Organization             | Owners and admins (and site admins) for admin pages and lists     | `assertWorkspaceAdmin`                     |
| Program                  | Same people: there are no program-scoped admins                   | `assertProgramAdmin`                       |
| Team                     | The team's coaches and members, plus organization and site admins | `getTeamAccess` / `assertTeamAccess`       |
| Entering an organization | Members, site admins, and anyone on a team in it                  | `getEntryRole` / `assertCanEnterWorkspace` |

- A coach or member does **not** need an organization membership. Being on a
  team is enough to enter the organization and reach that team.
- Organization pages for people, invitations and templates are admin-only.
- `projects.listByWorkspace` returns every team to admins and only your own
  teams to everyone else.
- Team data (people, coaches, task graph, live presence) needs team access.
  Presence rooms are named `project:<projectId>:<surface>` and are checked.
- `users.listAll`, `listByAuthIds` and `getByAuthId` return only the people you
  may see: yourself and your teammates (coaches included, across all your
  teams), and everyone in an organization where you are an admin. Site admins
  see everyone. Nobody sees another organization's people.
- **Admins can do everything inside their teams**, including editing tasks:
  organization owners and admins in their own organization's teams, site admins
  everywhere. They do not need to be on the team.

### Where people land

- On `/`: a team user in a single organization goes straight into it.
- On `/{org}`: a team user with one team goes straight to it. A coach of several
  teams sees a list of just their teams. Admins see the full organization page.
- `/{org}/admin/*` redirects anyone who is not an organization admin or site
  admin to `/{org}`.

## Admin screens (Phase 3)

Organization admins manage the structure from `/{org}/admin`:

- **Programs** (`/admin/programs`): every program with its team count and
  dates. Create, edit, archive or restore a program, and delete one that has no
  teams. The old Projects tab is gone; `/admin/projects` redirects here.
- **Program page** (`/admin/programs/{programId}`): the program's teams with
  coach and member counts. From here an admin can create a team (the program's
  default template is preselected), manage a team's people, move a team to
  another active program, or delete it. Archived programs cannot get new teams.
- **People on a team**: add someone, change their role, remove them. Adding
  is for organization admins and site admins only. Team coaches can still change
  roles and remove people on their own team (the in-team People page follows the
  same rule), so a team can be staffed without an admin being on it.

Backend additions: `programs.listTeams` (a program's teams with their people),
`userToProjects.assign` is admin-only, and `updateRole` and `remove` allow
coaches, organization admins and site admins.

## Team rules (Phase 4)

A team should have **at least 1 coach and 2 members** (`MIN_COACHES`,
`MIN_MEMBERS` in `packages/backend/convex/teamRules.ts`).

- It is guidance, not a gate. A team can be created empty and staffed later; a
  team that falls short gets a red "Needs a coach and 1 member" badge on the
  program page, and its program shows "N incomplete" on the programs list.
- The one hard rule: **the last coach cannot be removed or demoted.** Add or
  promote another coach first. (The people dialog disables those controls for a
  sole coach; the backend enforces it either way.) A team may still drop below
  2 members.
- **Creating a team no longer makes you its coach.** Name a first coach in the
  New team dialog (`coachUserIds`), or add coaches afterwards. Each must be a
  known user.

## Program settings and renames (Phase 5)

**Settings** (program page, Settings button). Stored on the program; the screen
only stores values that differ from the defaults, so an untouched program keeps
following them.

| Setting                   | Effect                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Buffer method, safe ratio | Copied onto each **new** team when it is created. Existing teams are not rewritten.                                                                     |
| Mentor portal on/off      | Hides the Mentor portal link in the team's sidebar when off.                                                                                            |
| Coach / Member labels     | The program's words for the roles (for example Trainer, Trainee) in the sidebar, the team People page, the add-person form and the admin people dialog. |
| Default template          | Preselected in New team.                                                                                                                                |

"Reset to defaults" clears them all. A team reads its own program's labels and
mentor-portal switch through `programs.settingsForTeam`; the rest of a program
stays an admin view.

**URLs.** A team's pages are now `/{org}/team/{id}/...`. Old
`/{org}/project/...` links redirect there (a temporary redirect in
`next.config.ts`, keeping the page and query string), including links in older
emails and mentor invitations.

**Wording.** The UI says Organization, Program, Team (and "organization admin",
"team coach"). "Project buffer" is unchanged: it is critical chain terminology,
not the old name for a team. Renamed components: `OrganizationCard`,
`OrganizationSidebar`, `OrganizationNavbar`, `OrganizationNav` (admin tabs),
`TeamCard`.

**Still named for the old terms in code** (not visible to users; renaming them
would touch many files for no gain): the Convex tables `workspaces`,
`workspaceToUser`, `projects`, `userToProject`; the `useWorkspace` hook and
`WorkspaceProvider`; the `[workspace]` and `[projectId]` route parameters; and
the `/workspaces` page URL (site admins' list of organizations).

## Pages (organization > program > team)

| Address                                                     | What it is                                                                                                                                                                                   | Who                  |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `/`                                                         | **Your programs**: a card per active program of each organization you administer, plus **Your teams** for organizations where you are only on teams                                          | everyone             |
| `/workspaces`                                               | **All organizations** (super admin): every organization with its program and user counts; clicking one opens it                                                                              | super admin          |
| `/{org}`                                                    | An organization's own page. Owners and admins go straight to its programs list; everyone else gets their team landing                                                                        | everyone             |
| `/{org}/admin/programs`                                     | The organization's **Programs** list (create, edit, archive, delete)                                                                                                                         | org admins           |
| `/{org}/program/{id}`                                       | A **program's page**: its teams, with New team, people, move, delete, Edit program and Settings. Sidebar: back arrow, Home, the program's Teams, and links to the organization's admin pages | org admins           |
| `/{org}/admin/templates`, `/people` (`/users`), `/settings` | The **organization's** templates, people and settings                                                                                                                                        | org admins           |
| `/{org}/team/{id}`                                          | A **team's** project: tasks, critical chain, dashboard                                                                                                                                       | the team, and admins |

"Super admin" is ámaxa staff who can see every organization. It is not the
same as ámaxa, which is an organization like any other.

**Old addresses.** Before the data was fixed, programs were entered as their own
top-level records (`/team-orca`). Each program remembers that address
(`programs.legacySlug`) and `/team-orca` redirects to its page. `/{org}/admin/programs/{id}`
redirects to `/{org}/program/{id}`.

**Fixing data entered one level too high.** `consolidation:consolidateIntoOrganization`
(internal, dry run first) creates or reuses an organization, turns the named old
top-level records into programs inside it, and moves their teams, people,
templates and invitations along. It marks the old records deleted instead of
erasing them, and re-running it is safe. It has been run on the dev deployment
only.

## Training Hub

Mentor training lives with the **program**, not with each team. A program page
has a **Training Hub** (`/{org}/program/{id}/training`, under Home in the
sidebar) where organization admins write the program's training modules once:
text, video, file or link, plus an optional knowledge check. Every team in the
program shares them.

- Mentors complete the training from their **team's Home** (see "What a mentor
  sees" below), and their progress stays per mentor. The team's mentor portal no
  longer has a Training tab; the old `/team/{id}/mentor-portal/admin/onboarding`
  address redirects to the Training Hub.
- **Delete is permanent.** Deleting a module (after a confirmation: "Are you sure
  you want to delete this session? This cannot be reversed.") removes it, every
  mentor's completion of it and its attached file. There is no retire or undo.
- Only organization admins (and super admins) edit the library. Team coaches
  manage their mentors, assignments and sessions but not the shared training.
- `mentorOnboardingModules.programId` holds the owner. A team that has no program
  keeps using modules saved on the team itself, and modules saved on a team before
  this change still show to that team until `migrations:moveTrainingToPrograms`
  (dry run first, safe to repeat) hands them to the team's program.

### Training Hub v2 (sessions, homework, policies, readiness)

The Training Hub page has five sections.

- **Sessions.** Each session can be self-paced or a **live session** (start and
  end time, join link, place). It has text (with `# heading`, `- bullets`,
  `1. numbered`, `[ ] checklist`, `**bold**`, `[words](https://link)`), a video, a
  file, a link and any number of labelled **resources**. It can be **required** or
  optional, **take about N minutes**, have a **deadline** (a date, or N days from
  the program's start date, negative for before) and "finish the previous required
  session first" (**locks** it until then). It can have a **knowledge check** with
  single-answer, multiple-answer and put-in-order questions, an optional scenario
  and an explanation per question, and a **pass mark**; **homework** (text, link
  or file); a **sign-off** statement; and attached **policies**.
- **Homework.** A review queue: Approve, or Ask for changes (feedback required).
  A mentor can hand in again after changes are asked for.
- **Policies.** Written once per program and attached to sessions. A mentor
  acknowledges one by typing their name. Changing a policy's text raises its
  version and asks every mentor again (with a "what changed" note); a session they
  already finished stays finished. Deleting a policy removes it from sessions.
- **Insights.** Per session: how many mentors finished, who is overdue, average
  rating, comments (shown without names), check pass rate, the most-missed
  questions, and homework waiting.
- **Readiness.** Per team: mentors trained, critical chain built (3 linked tasks;
  due 14 days after the start), weekly minutes submitted (a log in the last 7
  days, from a week into the program) and contract signed (marked by an admin or
  the team's mentors; due by the start date). Each is Done, Not yet, or Behind.

**When is a session complete?** When everything it asks for is done: the
knowledge check passed (with no pass mark, taking it is enough), homework handed
in (and not sent back for changes), the sign-off signed, policies acknowledged at
their current version, and for a live session attendance marked by an admin or
the recording watched. A session that asks for none of these is finished with
"Mark complete". Completion is never undone later.

**Reminders.** A daily job (14:00 UTC) emails each active mentor who has not
turned reminders off, once per session and reason: due within 2 days, overdue,
or a live session in the next 24 hours.

**What a mentor sees.** A mentor who is not also staff sees the Training Hub as
the team's Home (and the sidebar item is called "Training Hub") until the
program's **start date**; a program with no start date yet counts as before.
After that, Home is the normal team dashboard and the same hub stays under
Mentor portal > Training. Admins and coaches always see the dashboard.

Decisions worth knowing: due dates and "before the program" use UTC dates;
retries on a knowledge check are unlimited and the right answers are shown only
once passed; check comments are anonymous; role tracks (coach vs leadership) were
not built because the portal has no role to attach them to (mentors are only
soft skills, technical or both). The build plan is in
`training-hub-v2-plan.md`.

## The team view (mentors and team members)

The team view is for mentors and team members. It is deliberately small.

- **Sidebar:** Home, Project Plan and (mentors only) Mentor Hub. No team name at
  the top, no breadcrumb trail. Each program can rename the three items in its
  settings ("Names in the team sidebar"; defaults Home / Project Plan / Mentor
  Hub). Organization admins also see an **Admin** group (Mentoring, Users, Guided
  setup, Settings).
- **Mentors and coaches are one kind of person.** An admin invites a mentor once
  and they join the team as a **coach** (the label is the program's "Coach is
  called" word). Coaches can edit their team's plan. They are **not** mentoring
  admins: inviting mentors and mentees and assigning mentees to mentors is for
  organization admins only. `migrations:mentorsToCoaches` (dry run first) turns
  mentors who joined earlier as members into coaches.
- **Home:** for a mentor it is the training hub until every required session
  (for their track) is complete; after that it is the team dashboard with the
  support section (check-ins, channels) under it. Members always see the
  dashboard. Training stays under Mentor Hub > Training afterwards.
- **Project Plan:** one page with an All tasks / My tasks switch (`?view=mine`);
  the old My tasks address redirects. Guided setup is a link on this page for
  coaches.
- **Mentor Hub:** tabs only, no heading: Sessions (this week's sessions, logs and
  guides), Training, Preferences. The old Home and Support tabs are gone.
- **Users** is admin-only: the page redirects anyone who is not an organization
  admin.

## Managing people: Manage Users and People

- **Program pool.** Inviting someone to a program puts them in the program with a
  role (coach or member, in the program's own words) and, optionally, a team and
  (for coaches) a mentor type (default Both). They can be put on a team, moved,
  or taken off one later. A coach on a team is a mentor on it; a member on a team
  is a mentee there (mentee records for name-only people and groups are retired
  from the UI; existing data is kept).
- **Manage Users** (program sidebar, `/{org}/program/{id}/users`): the program's
  people with role, mentor type and team dropdowns, invited people, and Invite
  User. It replaces the team's Users page and the Mentors and Mentees tabs; the old
  addresses redirect here.
- **People** (admin home, `/{org}/admin/users`): everyone in the organization,
  with their programs and teams, and organization roles. Invite User asks for a
  program, then the roles in it (or "No program: organization admin").
- **Bulk invite:** paste emails, or a CSV with any of the columns `email`,
  `program`, `role`, `team`, `mentor type`. A column overrides the choice in the
  dialog for that row, so one paste can add 10 members to one program and 10
  coaches to another. Someone who already has an account in the organization is
  added at once; anyone else gets an invitation that places them when they join.
- **Admin home sidebar:** Programs, People, Templates, Settings, and for super
  admins All organizations and Applications. A program's sidebar is only the
  program (Home, Training Hub, Manage Users) and its teams.

## Program Structure and sessions

Under the Teams list on a program's Home, admins set the **Program Structure**:

- **Length of program** and **how often it meets** (every N days, weeks or
  months). The number of sessions is the length divided by the frequency, rounded
  down, at least 1, at most 200 (a month counts as 30 days, a week as 7).
  Setting it creates numbered sessions (no dates). Changing it adds sessions at the
  end or removes them from the end; sessions that stay keep their content, and
  removing sessions that have content asks for confirmation first.
- **What a session is called** is white-label: "Session"/"Sessions" by default,
  or "Meeting"/"Meetings" and so on. Standard titles follow a renamed word.
- **Each session** has a title and two parts built from the same fields as a
  Training Hub session (text with formatting, video, link, file, resources):
  **Coaches only** and **Visible to everyone**. The coaches-only part is never
  sent to team members.
- **Post-session log** (not notes for the team): after each session a coach
  submits a log for the **program admin to review**, to flag attendance, a
  student who is behaving poorly or needs support, and so on. The admin sets the
  standard questions here (long answer, short answer, yes or no, choose one, 1 to
  5, **team member (pick one)** and **team members (pick several)**). Team-member
  questions are dropdowns of the coach's own team's students, never typed names,
  and the log keeps who was chosen (user ids) as well as their names, so a later
  admin dashboard can find students who need check-ins. Each coach submits their
  own log per session and can update it. Admins read every coach's logs under the
  session in Program Structure (with a count per session).

Who sees it: coaches see the full list under **Mentor Hub > Sessions** (both
parts, and "Submit session log" with the log form; older per-mentee logs stay below it for coaches who
have assignments). Team members see the shared part, only for sessions that have
something shared, in a Sessions section on their Home.
