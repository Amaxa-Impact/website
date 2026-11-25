import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation } from "./_generated/server";
import { getOrCreateDefaultProgram } from "./programFields";

export const migrateDefaultToMember = mutation({
  args: {},
  returns: v.object({
    updated: v.number(),
  }),
  handler: async (ctx) => {
    const allAssignments = await ctx.db.query("userToProject").collect();
    let updated = 0;

    for (const assignment of allAssignments) {
      await ctx.db.patch(assignment._id, {
        role: "member",
      });
      updated++;
    }

    return { updated };
  },
});

export const seedE2EApplyForm = mutation({
  args: {},
  returns: v.object({
    formId: v.id("applicationForms"),
    slug: v.string(),
  }),
  handler: async (ctx) => {
    const applyFormSlug = "e2e-apply-form" as const;

    const existing = await ctx.db
      .query("applicationForms")
      .withIndex("by_slug", (q) => q.eq("slug", applyFormSlug))
      .unique();

    if (existing) {
      return { formId: existing._id, slug: applyFormSlug };
    }

    const formId = await ctx.db.insert("applicationForms", {
      title: "E2E Apply Form",
      description: "Seeded form for automated tests",
      slug: applyFormSlug,
      isPublished: true,
      createdBy: "e2e-test",
    });

    const fieldConfigs: {
      label: string;
      description: string;
      type: "text" | "textarea" | "number" | "select" | "multiselect" | "file";
      required: boolean;
      order: number;
      min?: number;
      max?: number;
      options?: string[];
      fileConfig?: {
        maxSizeBytes: number;
        allowedMimeTypes: string[];
        maxFiles?: number;
      };
    }[] = [
      {
        label: "Short Answer",
        description: "Required text input",
        type: "text",
        required: true,
        order: 0,
      },
      {
        label: "Long Answer",
        description: "Optional long response",
        type: "textarea",
        required: false,
        order: 1,
        max: 140,
      },
      {
        label: "Number Input",
        description: "Number between 1 and 5",
        type: "number",
        required: true,
        order: 2,
        min: 1,
        max: 5,
      },
      {
        label: "Experience Level",
        description: "Choose one option",
        type: "select",
        required: true,
        order: 3,
        options: ["Yes", "No"],
      },
      {
        label: "Skills",
        description: "Select all that apply",
        type: "multiselect",
        required: true,
        order: 4,
        options: ["TypeScript", "React", "Design"],
      },
      {
        label: "Resume",
        description: "Upload a PDF resume",
        type: "file",
        required: false,
        order: 5,
        fileConfig: {
          maxSizeBytes: 5 * 1024 * 1024,
          allowedMimeTypes: ["application/pdf"],
          maxFiles: 1,
        },
      },
    ];

    const fieldIds: Id<"applicationFormFields">[] = [];
    for (const config of fieldConfigs) {
      const fieldId = await ctx.db.insert("applicationFormFields", {
        formId,
        label: config.label,
        description: config.description,
        type: config.type,
        required: config.required,
        order: config.order,
        min: config.min,
        max: config.max,
        options: config.options,
        fileConfig: config.fileConfig,
      });
      fieldIds.push(fieldId);
    }

    const experienceFieldId = fieldIds[3];
    if (!experienceFieldId) {
      throw new Error("Failed to create experience field");
    }
    await ctx.db.insert("applicationFormFields", {
      formId,
      label: "Experience Details",
      description: "Shown when experience is Yes",
      type: "textarea",
      required: true,
      order: 6,
      condition: {
        sourceFieldId: experienceFieldId,
        operator: "equals",
        value: "Yes",
      },
    });

    return { formId, slug: applyFormSlug };
  },
});

export const cleanupOldTaskFields = mutation({
  args: {},
  returns: v.object({
    cleaned: v.number(),
  }),
  handler: async (ctx) => {
    const allTasks = await ctx.db.query("tasks").collect();
    let cleaned = 0;

    for (const task of allTasks) {
      const taskAny = task;

      if (taskAny.data || taskAny.position || taskAny.type) {
        cleaned++;
      }
    }

    return { cleaned };
  },
});

/**
 * Puts every project that has no program into its organization's default
 * program, creating that program on the way. Safe to run more than once: a
 * project that already has a program is never touched, and nothing is deleted.
 * Run with `{ dryRun: true }` first to see the counts without writing.
 *
 *   npx convex run migrations:backfillPrograms '{"dryRun": true}'
 *   npx convex run migrations:backfillPrograms
 *
 * Internal on purpose: unlike the older helpers above it cannot be called from
 * a browser. Projects whose workspaceId matches no organization are counted as
 * `orphaned` and left alone.
 */
export const backfillPrograms = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  returns: v.object({
    dryRun: v.boolean(),
    workspacesWithUnassigned: v.number(),
    programsCreated: v.number(),
    projectsAssigned: v.number(),
    orphaned: v.number(),
  }),
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? false;
    const workspaces = await ctx.db.query("workspaces").collect();
    const knownWorkspaceIds = new Set<string>(workspaces.map((w) => w._id));

    let workspacesWithUnassigned = 0;
    let programsCreated = 0;
    let projectsAssigned = 0;

    for (const workspace of workspaces) {
      const projects = await ctx.db
        .query("projects")
        .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspace._id))
        .collect();
      const unassigned = projects.filter((p) => p.programId === undefined);
      if (unassigned.length === 0) {
        continue;
      }
      workspacesWithUnassigned++;
      projectsAssigned += unassigned.length;

      const existing = await ctx.db
        .query("programs")
        .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspace._id))
        .collect();
      const hadDefault = existing.some((p) => p.isDefault === true);
      if (!hadDefault) {
        programsCreated++;
      }
      if (dryRun) {
        continue;
      }

      const programId = await getOrCreateDefaultProgram(
        ctx,
        workspace._id,
        workspace.createdBy,
      );
      for (const project of unassigned) {
        await ctx.db.patch(project._id, { programId });
      }
    }

    const allProjects = await ctx.db.query("projects").collect();
    const orphaned = allProjects.filter(
      (p) => !knownWorkspaceIds.has(p.workspaceId),
    ).length;

    return {
      dryRun,
      workspacesWithUnassigned,
      programsCreated,
      projectsAssigned,
      orphaned,
    };
  },
});

/**
 * Training used to be saved per team; it now belongs to the team's program and
 * is shared by all its teams. This gives each team's modules to that team's
 * program, keeping their order (teams of one program are merged into one
 * library, after any modules the program already has). Nothing is deleted:
 * completions keep pointing at the same modules, a module keeps its team in
 * `projectId` for the record, and one with no program stays with its team.
 * Safe to run again. Run with `{ dryRun: true }` first.
 *
 *   npx convex run migrations:moveTrainingToPrograms '{"dryRun": true}'
 *   npx convex run migrations:moveTrainingToPrograms
 */
export const moveTrainingToPrograms = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  returns: v.object({
    dryRun: v.boolean(),
    modulesMoved: v.number(),
    modulesWithoutProgram: v.number(),
    duplicateTitles: v.array(v.string()),
  }),
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? false;
    const all = await ctx.db.query("mentorOnboardingModules").collect();
    const legacy = all.filter(
      (m) => m.programId === undefined && m.projectId !== undefined,
    );

    // Group by the program of the team each module was saved on.
    const byProgram = new Map<
      Id<"programs">,
      { module: Doc<"mentorOnboardingModules">; teamCreated: number }[]
    >();
    let withoutProgram = 0;
    for (const module of legacy) {
      const project = module.projectId
        ? await ctx.db.get(module.projectId)
        : null;
      if (!project?.programId) {
        withoutProgram++;
        continue;
      }
      const group = byProgram.get(project.programId) ?? [];
      group.push({ module, teamCreated: project._creationTime });
      byProgram.set(project.programId, group);
    }

    let modulesMoved = 0;
    const duplicateTitles: string[] = [];
    for (const [programId, group] of byProgram) {
      const program = await ctx.db.get(programId);
      const existing = all.filter((m) => m.programId === programId);
      const moving = group
        .sort(
          (a, b) =>
            a.teamCreated - b.teamCreated ||
            a.module.order - b.module.order ||
            a.module._creationTime - b.module._creationTime,
        )
        .map((entry) => entry.module);

      const titleCounts = new Map<string, number>();
      for (const m of [...existing, ...moving]) {
        titleCounts.set(m.title, (titleCounts.get(m.title) ?? 0) + 1);
      }
      for (const [title, count] of titleCounts) {
        if (count > 1) {
          duplicateTitles.push(`${program?.name ?? "Program"}: ${title}`);
        }
      }

      const firstOrder = Math.max(0, ...existing.map((m) => m.order)) + 1;
      for (const [index, module] of moving.entries()) {
        modulesMoved++;
        if (!dryRun) {
          await ctx.db.patch(module._id, {
            programId,
            order: firstOrder + index,
          });
        }
      }
    }

    return {
      dryRun,
      modulesMoved,
      modulesWithoutProgram: withoutProgram,
      duplicateTitles,
    };
  },
});

/**
 * Mentors and coaches are one kind of person. A mentor who joined before that
 * was given the team's member role; this makes it coach, as joining now does.
 * Only active mentors, and only where they are currently a member. Safe to run
 * again. Run with `{ dryRun: true }` first.
 *
 *   npx convex run migrations:mentorsToCoaches '{"dryRun": true}'
 *   npx convex run migrations:mentorsToCoaches
 */
export const mentorsToCoaches = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  returns: v.object({ dryRun: v.boolean(), promoted: v.number() }),
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? false;
    const mentors = await ctx.db.query("mentors").collect();
    let promoted = 0;
    for (const mentor of mentors) {
      if (mentor.status !== "active" || mentor.userId === undefined) continue;
      const userId = mentor.userId;
      const link = await ctx.db
        .query("userToProject")
        .withIndex("by_userId_and_projectId", (q) =>
          q.eq("userId", userId).eq("projectId", mentor.projectId),
        )
        .unique();
      if (link?.role !== "member") continue;
      promoted++;
      if (!dryRun) await ctx.db.patch(link._id, { role: "coach" });
    }
    return { dryRun, promoted };
  },
});
