import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { workspaceMutation, workspaceQuery } from "./custom";
import {
  assertProgramAdmin,
  assertTeamAccess,
  requireAuth,
} from "./permissions";
import {
  assertValidProgramDates,
  assertValidProgramName,
  assertValidProgramSettings,
  nonBlank,
  normalizeProgramSettings,
  programSettingsValidator,
  programStatusValidator,
  resolveProgramSettings,
} from "./programFields";
import { missingStaff, teamStaffing } from "./teamRules";

const programDocValidator = v.object({
  _id: v.id("programs"),
  _creationTime: v.number(),
  workspaceId: v.id("workspaces"),
  name: v.string(),
  description: v.optional(v.string()),
  status: programStatusValidator,
  startDate: v.optional(v.string()),
  endDate: v.optional(v.string()),
  settings: v.optional(programSettingsValidator),
  isDefault: v.optional(v.boolean()),
  createdBy: v.string(),
  createdAt: v.number(),
});

/** Settings with every default filled in, for screens that show the result. */
const resolvedSettingsValidator = v.object({
  defaultTemplateId: v.optional(v.id("projectTemplates")),
  bufferMethod: v.union(v.literal("half"), v.literal("rss")),
  safeRatio: v.number(),
  mentorPortalEnabled: v.boolean(),
  coachLabel: v.string(),
  memberLabel: v.string(),
});

const programSummaryValidator = v.object({
  program: programDocValidator,
  resolvedSettings: resolvedSettingsValidator,
  // Each team is one project, so this is also the number of projects.
  teamCount: v.number(),
  /** Teams short of the minimum coaches or members. */
  incompleteTeamCount: v.number(),
});

async function countTeams(
  ctx: QueryCtx | MutationCtx,
  programId: Id<"programs">,
): Promise<number> {
  const teams = await ctx.db
    .query("projects")
    .withIndex("by_programId", (q) => q.eq("programId", programId))
    .collect();
  return teams.length;
}

async function loadStaffing(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">,
) {
  const assignments = await ctx.db
    .query("userToProject")
    .withIndex("by_projectId", (q) => q.eq("projectId", projectId))
    .collect();
  const people = assignments.map(({ userId, role }) => ({ userId, role }));
  return { people, staffing: teamStaffing(people) };
}

async function summarize(
  ctx: QueryCtx | MutationCtx,
  program: Doc<"programs">,
) {
  const teams = await ctx.db
    .query("projects")
    .withIndex("by_programId", (q) => q.eq("programId", program._id))
    .collect();
  const staffed = await Promise.all(
    teams.map((team) => loadStaffing(ctx, team._id)),
  );
  return {
    program,
    resolvedSettings: resolveProgramSettings(program.settings),
    teamCount: teams.length,
    incompleteTeamCount: staffed.filter(({ staffing }) => !staffing.complete)
      .length,
  };
}

async function requireProgramAdmin(
  ctx: QueryCtx | MutationCtx,
  programId: Id<"programs">,
) {
  const userId = await requireAuth(ctx);
  return await assertProgramAdmin(ctx, userId, programId);
}

/** Every program in an organization, newest last, with its team count. */
export const listByWorkspace = workspaceQuery({
  args: { workspaceSlug: v.string() },
  role: "admin",
  returns: v.array(programSummaryValidator),
  handler: async (ctx) => {
    const programs = await ctx.db
      .query("programs")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", ctx.workspaceId))
      .collect();
    return await Promise.all(
      programs.map((program) => summarize(ctx, program)),
    );
  },
});

const teamSummaryValidator = v.object({
  projectId: v.id("projects"),
  name: v.string(),
  description: v.string(),
  coachCount: v.number(),
  memberCount: v.number(),
  staffing: v.object({
    coachesNeeded: v.number(),
    membersNeeded: v.number(),
    complete: v.boolean(),
  }),
  people: v.array(
    v.object({
      userId: v.string(),
      role: v.union(v.literal("coach"), v.literal("member")),
    }),
  ),
});

/**
 * The teams in a program, each with the people on it, in the order they were
 * created. One query so the program page does not ask once per team.
 */
export const listTeams = query({
  args: { programId: v.id("programs") },
  returns: v.array(teamSummaryValidator),
  handler: async (ctx, args) => {
    await requireProgramAdmin(ctx, args.programId);

    const projects = await ctx.db
      .query("projects")
      .withIndex("by_programId", (q) => q.eq("programId", args.programId))
      .collect();

    return await Promise.all(
      projects.map((project) => summarizeTeam(ctx, project)),
    );
  },
});

async function summarizeTeam(
  ctx: QueryCtx | MutationCtx,
  project: Doc<"projects">,
) {
  const { people, staffing } = await loadStaffing(ctx, project._id);
  return {
    projectId: project._id,
    name: project.name,
    description: project.description,
    coachCount: staffing.coachCount,
    memberCount: staffing.memberCount,
    staffing: missingStaff(staffing),
    people,
  };
}

/**
 * Every team the admin's program holds, with the people on each, whichever
 * inner program row it sits in. This is the Teams page.
 */
export const listAllTeams = workspaceQuery({
  args: { workspaceSlug: v.string() },
  role: "admin",
  returns: v.array(teamSummaryValidator),
  handler: async (ctx) => {
    const projects = await ctx.db
      .query("projects")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", ctx.workspaceId))
      .collect();
    return await Promise.all(
      projects.map((project) => summarizeTeam(ctx, project)),
    );
  },
});

/**
 * What a team's own screens need from its program: the Coach and Member labels
 * and whether the mentor portal is on. Readable by the team (the rest of a
 * program is an admin view). A team with no program yet gets the defaults.
 */
export const settingsForTeam = query({
  args: { projectId: v.id("projects") },
  returns: v.object({
    coachLabel: v.string(),
    memberLabel: v.string(),
    mentorPortalEnabled: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    await assertTeamAccess(ctx, userId, args.projectId);

    const project = await ctx.db.get(args.projectId);
    const program = project?.programId
      ? await ctx.db.get(project.programId)
      : null;
    const { coachLabel, memberLabel, mentorPortalEnabled } =
      resolveProgramSettings(program?.settings);
    return { coachLabel, memberLabel, mentorPortalEnabled };
  },
});

export const get = query({
  args: { programId: v.id("programs") },
  returns: programSummaryValidator,
  handler: async (ctx, args) => {
    const { program } = await requireProgramAdmin(ctx, args.programId);
    return await summarize(ctx, program);
  },
});

export const create = workspaceMutation({
  args: {
    workspaceSlug: v.string(),
    name: v.string(),
    description: v.optional(v.string()),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
    settings: v.optional(programSettingsValidator),
  },
  role: "admin",
  returns: v.id("programs"),
  handler: async (ctx, args) => {
    const name = assertValidProgramName(args.name);
    assertValidProgramDates(args.startDate, args.endDate);
    const settings = args.settings
      ? normalizeProgramSettings(args.settings)
      : undefined;
    if (settings) {
      await assertValidProgramSettings(ctx, settings, ctx.workspaceId);
    }

    return await ctx.db.insert("programs", {
      workspaceId: ctx.workspaceId,
      name,
      description: nonBlank(args.description),
      status: "active",
      startDate: args.startDate,
      endDate: args.endDate,
      settings,
      createdBy: ctx.userId,
      createdAt: Date.now(),
    });
  },
});

/**
 * Change a program. A field left out stays as it is; `null` clears the
 * description or a date. `settings` replaces the whole settings object (send the
 * full set you want), and an empty object resets everything to the defaults.
 */
export const update = mutation({
  args: {
    programId: v.id("programs"),
    name: v.optional(v.string()),
    description: v.optional(v.union(v.string(), v.null())),
    status: v.optional(programStatusValidator),
    startDate: v.optional(v.union(v.string(), v.null())),
    endDate: v.optional(v.union(v.string(), v.null())),
    settings: v.optional(programSettingsValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { program } = await requireProgramAdmin(ctx, args.programId);

    const startDate =
      args.startDate === undefined
        ? program.startDate
        : (args.startDate ?? undefined);
    const endDate =
      args.endDate === undefined
        ? program.endDate
        : (args.endDate ?? undefined);
    assertValidProgramDates(startDate, endDate);

    const patch: Partial<Doc<"programs">> = {
      startDate,
      endDate,
    };
    if (args.name !== undefined) {
      patch.name = assertValidProgramName(args.name);
    }
    if (args.description !== undefined) {
      patch.description = nonBlank(args.description ?? undefined);
    }
    if (args.status !== undefined) {
      patch.status = args.status;
    }
    if (args.settings !== undefined) {
      const settings = normalizeProgramSettings(args.settings);
      await assertValidProgramSettings(ctx, settings, program.workspaceId);
      patch.settings = settings;
    }

    await ctx.db.patch(args.programId, patch);
    return null;
  },
});

/** Only an empty program can be deleted. Archive one that has teams. */
export const remove = mutation({
  args: { programId: v.id("programs") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireProgramAdmin(ctx, args.programId);
    if ((await countTeams(ctx, args.programId)) > 0) {
      throw new ConvexError(
        "This program still has teams. Move them to another program or archive it instead.",
      );
    }
    await ctx.db.delete(args.programId);
    return null;
  },
});

/** Put a team (project) in a program of the same organization. */
export const assignProject = mutation({
  args: { projectId: v.id("projects"), programId: v.id("programs") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { program } = await requireProgramAdmin(ctx, args.programId);
    const project = await ctx.db.get(args.projectId);
    if (!project) {
      throw new ConvexError("Team not found");
    }
    if (project.workspaceId !== program.workspaceId) {
      throw new ConvexError(
        "A team can only move to a program in its own organization",
      );
    }
    if (program.status === "archived") {
      throw new ConvexError("This program is archived");
    }
    await ctx.db.patch(args.projectId, { programId: args.programId });
    return null;
  },
});
