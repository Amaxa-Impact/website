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
| **Project**            | The team's workspace: tasks, critical chain, dashboard. Exactly one per team.                    | `projects` table, `/{slug}/project/{id}`                               |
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
