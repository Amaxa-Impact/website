# Training Hub v2: plan and decisions

Built autonomously on 2026-11-23 while Lauren was away. Branch
`feat/training-hub-v2`, stacked on `feat/training-hub`. Each stage below is its
own commit with tests. Anything marked DECISION was my call and is easy to change.

## The ten additions (from the earlier suggestion list)

| #   | Addition                           | Admin side (Training Hub, program page)                                                         | Mentor side (team Home)                                       |
| --- | ---------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 1   | Homework and submissions           | Set an assignment per session; review queue with feedback                                       | Submit text, a link or a file; see status and feedback        |
| 2   | Live sessions                      | Date, time, join link, location; mark attendance; attach recording                              | See upcoming sessions and the join link; recording afterwards |
| 3   | Several resources per session      | List of labelled links                                                                          | Resource list; Figma/Google slides open in a new tab          |
| 4   | Shared policies + re-acknowledge   | Policy library with versions; "what changed" note                                               | Acknowledge policies; asked again when one changes            |
| 5   | Better knowledge checks            | Single, multiple-select and ordering questions; explanations; pass mark                         | Scenario-style questions, feedback per question, retries      |
| 6   | Sign-offs                          | Optional sign-off statement per session                                                         | Type your name to confirm; stored with a timestamp            |
| 7   | Order and deadlines                | Required/optional, due date (fixed or days from program start), "finish the previous one first" | Due dates, overdue flag, locked sessions, reminder emails     |
| 8   | Tie training to real team activity | Team readiness table for the program                                                            | A readiness checklist for their own team                      |
| 9   | Feedback on the training           | Ratings and comments per session                                                                | Rate each session                                             |
| 10  | Roles and formatting               | Estimated time, headings/bullets/bold in session text                                           | Formatted text                                                |

## Where mentors see it

`/{org}/team/{id}` (the team's Home). For a person who is a mentor on the team
and not an admin or coach, Home is the Training Hub **until the program starts**
(program start date). After that it is the normal team dashboard, and training
stays one click away. Admins and coaches always see the dashboard.

## Decisions

- DECISION: "before the cohort" means before the program's start date. No start
  date set counts as before.
- DECISION: a session is complete when everything it asks for is done: knowledge
  check passed (if it has a pass mark; with no pass mark, submitting is enough, as
  today), homework submitted (if it has one), sign-off done (if it has one), and
  for a live session, attendance marked or the recording watched.
- DECISION: due dates are either a fixed date or "N days from program start"
  (negative = before). A fixed date wins.
- DECISION: role tracks (coach/leadership): not added. The portal has only mentor
  types today (soft skills/technical/both) and nothing to attach another role to,
  so adding the label would do nothing. Everything else in item 10 is done.
- DECISION: reminders reuse the existing hourly/daily cron and mentor email.
- DECISION: all data changes are additive and optional; existing modules keep
  working unchanged.

## Status (built 2026-11-23)

All nine stages are done and committed on `feat/training-hub-v2`, one commit per
stage. Everything is covered by automated tests and was mutation-checked; nothing
was clicked through in a signed-in browser. Role tracks were not built (see
Decisions). The new admin queries were also run against the dev deployment's real
data (the four coach modules) and returned sensible results.

## Stages

1. Schema and shared field rules (pure functions, tested)
2. Admin: editing the new session fields
3. Mentor learning backend: progress, gating, checks, homework, sign-off, feedback
4. Policies and acknowledgements
5. Admin backend: review queue, attendance, insights, readiness
6. Reminders
7. Admin UI
8. Mentor UI and team Home
9. Docs and final verification
