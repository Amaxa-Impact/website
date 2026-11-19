import type { Infer } from "convex/values";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internalMutation } from "./_generated/server";

/**
 * Moves top-level records that were really programs under one organization.
 *
 * Before: each program was entered as its own organization (a `workspaces`
 * row). After: one organization (for example ámaxa), and each old record
 * becomes a program inside it, with its teams, people, templates and
 * invitations moved along.
 *
 * Planned first, then applied, so a dry run shows exactly what a real run would
 * do and writes nothing. Nothing is erased: the old records are only marked
 * deleted, and a program that the old record leaves empty is the only thing
 * removed (see `innerPrograms`). One transaction, which suits a handful of
 * records; a very large organization would need batching.
 *
 *   npx convex run consolidation:consolidateIntoOrganization \
 *     '{"dryRun": true, "organizationName": "ámaxa", "organizationSlug": "amaxa", \
 *       "ownerUserId": "<auth id>", "sourceSlugs": ["team-orca"]}'
 */

type Role = "owner" | "admin" | "member";
const ROLE_RANK: Record<Role, number> = { owner: 3, admin: 2, member: 1 };

/** "Program: Fall Cohort" becomes "Fall Cohort". */
export function programNameFromRecord(name: string): string {
  const stripped = name.replace(/^\s*program\s*:\s*/i, "").trim();
  return stripped === "" ? name.trim() : stripped;
}

function higher(a: Role, b: Role): Role {
  return ROLE_RANK[a] >= ROLE_RANK[b] ? a : b;
}

function hasNoSettings(program: Doc<"programs">): boolean {
  const settings = program.settings;
  return (
    (settings === undefined || Object.keys(settings).length === 0) &&
    program.description === undefined &&
    program.startDate === undefined &&
    program.endDate === undefined
  );
}

const memberValidator = v.object({
  userId: v.string(),
  fromRole: v.string(),
  toRole: v.string(),
});

const programPlanValidator = v.object({
  fromSlug: v.string(),
  fromName: v.string(),
  programName: v.string(),
  programExists: v.boolean(),
  teams: v.array(v.string()),
  teamPeopleRows: v.number(),
  members: v.array(memberValidator),
  templates: v.number(),
  invitations: v.number(),
  innerProgramsDeleted: v.array(v.string()),
  innerProgramsMoved: v.array(v.string()),
});

export const reportValidator = v.object({
  dryRun: v.boolean(),
  organization: v.object({
    name: v.string(),
    slug: v.string(),
    created: v.boolean(),
  }),
  ownerRole: v.string(),
  programs: v.array(programPlanValidator),
  alreadyDone: v.array(v.string()),
});

type Report = Infer<typeof reportValidator>;

/** What a report shows for one program, plus what applying it needs. */
type SourcePlan = Report["programs"][number] & {
  source: Doc<"workspaces">;
  existingProgramId: Id<"programs"> | undefined;
  projects: Doc<"projects">[];
  memberRows: Doc<"workspaceToUser">[];
  innerDelete: Id<"programs">[];
  innerMove: Id<"programs">[];
};

async function findLiveBySlug(ctx: MutationCtx, slug: string) {
  const rows = await ctx.db
    .query("workspaces")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .collect();
  return { all: rows, live: rows.find((row) => row.deletedAt === undefined) };
}

async function planSource(
  ctx: MutationCtx,
  source: Doc<"workspaces">,
  org: Doc<"workspaces"> | undefined,
  ownerUserId: string,
): Promise<SourcePlan> {
  const programName = programNameFromRecord(source.name);

  const existingProgram = org
    ? (
        await ctx.db
          .query("programs")
          .withIndex("by_workspaceId", (q) => q.eq("workspaceId", org._id))
          .collect()
      ).find((program) => program.name === programName)
    : undefined;

  const projects = await ctx.db
    .query("projects")
    .withIndex("by_workspaceId", (q) => q.eq("workspaceId", source._id))
    .collect();

  let teamPeopleRows = 0;
  for (const project of projects) {
    teamPeopleRows += (
      await ctx.db
        .query("userToProject")
        .withIndex("by_projectId", (q) => q.eq("projectId", project._id))
        .collect()
    ).length;
  }

  const memberRows = await ctx.db
    .query("workspaceToUser")
    .withIndex("by_workspaceId", (q) => q.eq("workspaceId", source._id))
    .collect();
  // The person running this becomes the organization's owner; other old
  // owners become admins, so the organization has exactly one owner.
  const members = memberRows.map((row) => ({
    userId: row.userId,
    fromRole: row.role,
    toRole:
      row.userId === ownerUserId
        ? "owner"
        : row.role === "owner"
          ? "admin"
          : row.role,
  }));

  const templates = await ctx.db
    .query("projectTemplates")
    .withIndex("by_workspaceId", (q) => q.eq("workspaceId", source._id))
    .collect();
  const invitations = await ctx.db
    .query("workspaceInvitations")
    .withIndex("by_workspaceId", (q) => q.eq("workspaceId", source._id))
    .collect();

  // The old record's own programs. Every team moves into the new program, so
  // these are left empty: delete a plain one, but keep (and move) one that has
  // settings, dates or a description, so nothing someone configured is lost.
  const inner = await ctx.db
    .query("programs")
    .withIndex("by_workspaceId", (q) => q.eq("workspaceId", source._id))
    .collect();
  const innerDelete = inner.filter(hasNoSettings);
  const innerMove = inner.filter((program) => !hasNoSettings(program));

  return {
    fromSlug: source.slug,
    fromName: source.name,
    programName,
    programExists: existingProgram !== undefined,
    teams: projects.map((p) => p.name),
    teamPeopleRows,
    members,
    templates: templates.length,
    invitations: invitations.length,
    innerProgramsDeleted: innerDelete.map((p) => p.name),
    innerProgramsMoved: innerMove.map((p) => p.name),
    source,
    existingProgramId: existingProgram?._id,
    projects,
    memberRows,
    innerDelete: innerDelete.map((p) => p._id),
    innerMove: innerMove.map((p) => p._id),
  };
}

export const consolidateIntoOrganization = internalMutation({
  args: {
    dryRun: v.optional(v.boolean()),
    organizationName: v.string(),
    organizationSlug: v.string(),
    ownerUserId: v.string(),
    /** Required, so another customer organization is never swept in. */
    sourceSlugs: v.array(v.string()),
  },
  returns: reportValidator,
  handler: async (ctx, args): Promise<Report> => {
    const dryRun = args.dryRun ?? false;
    const { organizationName, organizationSlug, ownerUserId } = args;
    const sourceSlugs = [...new Set(args.sourceSlugs)];

    if (sourceSlugs.length === 0) {
      throw new ConvexError("Name at least one record to turn into a program");
    }
    if (sourceSlugs.includes(organizationSlug)) {
      throw new ConvexError(
        "The organization cannot also be one of the records being moved",
      );
    }
    if (ownerUserId.trim() === "") {
      throw new ConvexError("An owner is required");
    }

    const { live: org } = await findLiveBySlug(ctx, organizationSlug);

    const sources: Doc<"workspaces">[] = [];
    const alreadyDone: string[] = [];
    for (const slug of sourceSlugs) {
      const { all, live } = await findLiveBySlug(ctx, slug);
      if (live) {
        sources.push(live);
      } else if (all.length > 0) {
        alreadyDone.push(slug); // marked deleted by an earlier run
      } else {
        throw new ConvexError(`No record has the slug "${slug}"`);
      }
    }

    const plans: SourcePlan[] = [];
    for (const source of sources) {
      plans.push(await planSource(ctx, source, org, ownerUserId));
    }

    const ownerExisting = org
      ? await ctx.db
          .query("workspaceToUser")
          .withIndex("by_userId_and_workspaceId", (q) =>
            q.eq("userId", ownerUserId).eq("workspaceId", org._id),
          )
          .unique()
      : null;

    const report: Report = {
      dryRun,
      organization: {
        name: organizationName,
        slug: organizationSlug,
        created: org === undefined,
      },
      ownerRole:
        ownerExisting?.role === "owner"
          ? "already owner"
          : org === undefined
            ? "will be created as owner"
            : "will be set to owner",
      programs: plans.map(
        ({
          source: _source,
          existingProgramId: _existingProgramId,
          projects: _projects,
          memberRows: _memberRows,
          innerDelete: _innerDelete,
          innerMove: _innerMove,
          ...visible
        }) => visible,
      ),
      alreadyDone,
    };

    if (dryRun || plans.length === 0) {
      return report;
    }

    // ---- apply ----
    const now = Date.now();
    const orgId =
      org?._id ??
      (await ctx.db.insert("workspaces", {
        name: organizationName,
        slug: organizationSlug,
        createdBy: ownerUserId,
        createdAt: now,
      }));

    const setRole = async (userId: string, role: Role) => {
      const existing = await ctx.db
        .query("workspaceToUser")
        .withIndex("by_userId_and_workspaceId", (q) =>
          q.eq("userId", userId).eq("workspaceId", orgId),
        )
        .unique();
      if (!existing) {
        await ctx.db.insert("workspaceToUser", {
          workspaceId: orgId,
          userId,
          role,
        });
      } else if (existing.role !== higher(existing.role, role)) {
        await ctx.db.patch(existing._id, { role });
      }
    };
    await setRole(ownerUserId, "owner");

    for (const plan of plans) {
      const programId =
        plan.existingProgramId ??
        (await ctx.db.insert("programs", {
          workspaceId: orgId,
          name: plan.programName,
          status: "active",
          legacySlug: plan.source.slug,
          createdBy: ownerUserId,
          createdAt: now,
        }));

      for (const project of plan.projects) {
        await ctx.db.patch(project._id, { workspaceId: orgId, programId });
        const people = await ctx.db
          .query("userToProject")
          .withIndex("by_projectId", (q) => q.eq("projectId", project._id))
          .collect();
        for (const person of people) {
          await ctx.db.patch(person._id, { workspaceId: orgId });
        }
      }

      for (const member of plan.members) {
        await setRole(member.userId, member.toRole as Role);
      }

      const templates = await ctx.db
        .query("projectTemplates")
        .withIndex("by_workspaceId", (q) =>
          q.eq("workspaceId", plan.source._id),
        )
        .collect();
      for (const template of templates) {
        await ctx.db.patch(template._id, { workspaceId: orgId });
      }
      const invitations = await ctx.db
        .query("workspaceInvitations")
        .withIndex("by_workspaceId", (q) =>
          q.eq("workspaceId", plan.source._id),
        )
        .collect();
      for (const invitation of invitations) {
        await ctx.db.patch(invitation._id, { workspaceId: orgId });
      }

      for (const innerId of plan.innerDelete) {
        await ctx.db.delete(innerId);
      }
      for (const innerId of plan.innerMove) {
        await ctx.db.patch(innerId, { workspaceId: orgId });
      }

      await ctx.db.patch(plan.source._id, { deletedAt: now });
    }

    return report;
  },
});
