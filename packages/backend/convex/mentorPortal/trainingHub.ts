import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { mutation, query } from "../_generated/server";
import { assertProgramAdmin, requireAuth } from "../permissions";
import { cleanModule, moduleFields } from "./onboarding";

/**
 * The Training Hub: a program's library of mentor training modules. Modules
 * belong to the program and are shared by every team in it; a mentor works
 * through them in their team's mentor portal, and progress stays per mentor.
 * Only organization admins (and super admins) edit the library.
 */

export async function requireLibraryAdmin(
  ctx: QueryCtx | MutationCtx,
  programId: Id<"programs">,
) {
  await assertProgramAdmin(ctx, await requireAuth(ctx), programId);
}

/** A module of this program, or an error. Stops ids crossing programs. */
function inProgram(
  mod: Doc<"mentorOnboardingModules"> | null,
  programId: Id<"programs">,
) {
  if (mod?.programId !== programId) {
    throw new ConvexError("Module not found");
  }
  return mod;
}

async function libraryOf(
  ctx: QueryCtx | MutationCtx,
  programId: Id<"programs">,
) {
  const modules = await ctx.db
    .query("mentorOnboardingModules")
    .withIndex("by_program", (q) => q.eq("programId", programId))
    .collect();
  return modules.sort((a, b) => a.order - b.order);
}

export const listModules = query({
  args: { programId: v.id("programs") },
  handler: async (ctx, { programId }) => {
    await requireLibraryAdmin(ctx, programId);
    return await libraryOf(ctx, programId);
  },
});

export const saveModule = mutation({
  args: {
    programId: v.id("programs"),
    moduleId: v.optional(v.id("mentorOnboardingModules")),
    ...moduleFields,
  },
  returns: v.id("mentorOnboardingModules"),
  handler: async (ctx, { programId, moduleId, ...input }) => {
    await requireLibraryAdmin(ctx, programId);
    const fields = {
      ...cleanModule(input),
      updatedAt: Date.now(),
    };
    for (const policyId of fields.policyIds ?? []) {
      const policy = await ctx.db.get(policyId);
      if (policy?.programId !== programId) {
        throw new ConvexError("Policy not found");
      }
    }
    if (moduleId) {
      inProgram(await ctx.db.get(moduleId), programId);
      await ctx.db.patch(moduleId, fields);
      return moduleId;
    }
    const existing = await libraryOf(ctx, programId);
    return await ctx.db.insert("mentorOnboardingModules", {
      programId,
      order: Math.max(0, ...existing.map((m) => m.order)) + 1,
      ...fields,
    });
  },
});

export const reorderModules = mutation({
  args: {
    programId: v.id("programs"),
    moduleIds: v.array(v.id("mentorOnboardingModules")),
  },
  returns: v.null(),
  handler: async (ctx, { programId, moduleIds }) => {
    await requireLibraryAdmin(ctx, programId);
    for (const [index, id] of moduleIds.entries()) {
      inProgram(await ctx.db.get(id), programId);
      await ctx.db.patch(id, { order: index + 1 });
    }
    return null;
  },
});

/**
 * Deletes a module for good: the module, every mentor's completion of it (in
 * every team of the program) and its attached file. There is no undo.
 */
export const deleteModule = mutation({
  args: {
    programId: v.id("programs"),
    moduleId: v.id("mentorOnboardingModules"),
  },
  returns: v.null(),
  handler: async (ctx, { programId, moduleId }) => {
    await requireLibraryAdmin(ctx, programId);
    const mod = inProgram(await ctx.db.get(moduleId), programId);

    const completions = await ctx.db
      .query("mentorOnboardingCompletions")
      .withIndex("by_module", (q) => q.eq("moduleId", moduleId))
      .collect();
    for (const completion of completions) {
      await ctx.db.delete(completion._id);
    }
    // Everything mentors did on the session goes with it.
    const submissions = await ctx.db
      .query("mentorOnboardingSubmissions")
      .withIndex("by_module", (q) => q.eq("moduleId", moduleId))
      .collect();
    for (const submission of submissions) {
      if (submission.storageId) {
        await ctx.storage.delete(submission.storageId);
      }
      await ctx.db.delete(submission._id);
    }
    for (const table of [
      "mentorQuizAttempts",
      "mentorOnboardingSignoffs",
      "mentorSessionAttendance",
      "mentorTrainingFeedback",
    ] as const) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_module", (q) => q.eq("moduleId", moduleId))
        .collect();
      for (const row of rows) {
        await ctx.db.delete(row._id);
      }
    }
    if (mod.fileStorageId) {
      await ctx.storage.delete(mod.fileStorageId);
    }
    await ctx.db.delete(moduleId);
    return null;
  },
});

/** For attaching a file to a module. */
export const generateUploadUrl = mutation({
  args: { programId: v.id("programs") },
  returns: v.string(),
  handler: async (ctx, { programId }) => {
    await requireLibraryAdmin(ctx, programId);
    return await ctx.storage.generateUploadUrl();
  },
});
