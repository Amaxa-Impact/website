import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { mutation, query } from "../_generated/server";
import { mentorMutation, mentorQuery, requireText } from "./access";
import { requireLibraryAdmin } from "./trainingHub";
import {
  acknowledgedVersion,
  finalizeIfReady,
  mentorSessions,
} from "./trainingProgress";

/**
 * Shared policies. A policy is written once for a program, attached to any
 * number of training sessions, and acknowledged by each mentor by typing their
 * name. Changing the text bumps its version, which asks every mentor to
 * acknowledge it again (a session they already finished stays finished).
 */

function inProgram(
  policy: Doc<"trainingPolicies"> | null,
  programId: Id<"programs">,
) {
  if (policy?.programId !== programId) {
    throw new ConvexError("Policy not found");
  }
  return policy;
}

/** Active mentors on the teams of a program. */
async function programMentorIds(
  ctx: Pick<QueryCtx, "db">,
  programId: Id<"programs">,
): Promise<Set<Id<"mentors">>> {
  const projects = await ctx.db
    .query("projects")
    .withIndex("by_programId", (q) => q.eq("programId", programId))
    .collect();
  const ids = new Set<Id<"mentors">>();
  for (const project of projects) {
    const mentors = await ctx.db
      .query("mentors")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .collect();
    for (const mentor of mentors) {
      if (mentor.status === "active") ids.add(mentor._id);
    }
  }
  return ids;
}

export const listPolicies = query({
  args: { programId: v.id("programs") },
  handler: async (ctx, { programId }) => {
    await requireLibraryAdmin(ctx, programId);
    const [policies, mentorIds] = await Promise.all([
      ctx.db
        .query("trainingPolicies")
        .withIndex("by_program", (q) => q.eq("programId", programId))
        .collect(),
      programMentorIds(ctx, programId),
    ]);
    return await Promise.all(
      policies.map(async (policy) => {
        const acks = await ctx.db
          .query("mentorPolicyAcks")
          .withIndex("by_policy", (q) => q.eq("policyId", policy._id))
          .collect();
        return {
          ...policy,
          acknowledged: acks.filter(
            (a) => a.version >= policy.version && mentorIds.has(a.mentorId),
          ).length,
          mentors: mentorIds.size,
        };
      }),
    );
  },
});

export const savePolicy = mutation({
  args: {
    programId: v.id("programs"),
    policyId: v.optional(v.id("trainingPolicies")),
    title: v.string(),
    body: v.string(),
    changeNote: v.optional(v.string()),
  },
  returns: v.id("trainingPolicies"),
  handler: async (ctx, { programId, policyId, title, body, changeNote }) => {
    await requireLibraryAdmin(ctx, programId);
    const cleanTitle = requireText(title, "Title");
    const cleanBody = requireText(body, "Text", 20_000);
    const note = changeNote?.trim();
    if (!policyId) {
      return await ctx.db.insert("trainingPolicies", {
        programId,
        title: cleanTitle,
        body: cleanBody,
        version: 1,
        updatedAt: Date.now(),
      });
    }
    const policy = inProgram(await ctx.db.get(policyId), programId);
    const changed = policy.body !== cleanBody;
    await ctx.db.patch(policyId, {
      title: cleanTitle,
      body: cleanBody,
      updatedAt: Date.now(),
      ...(changed
        ? {
            version: policy.version + 1,
            changeNote: note === "" ? undefined : note,
          }
        : {}),
    });
    return policyId;
  },
});

/** Deletes a policy, what mentors acknowledged of it, and its place on sessions. */
export const deletePolicy = mutation({
  args: { programId: v.id("programs"), policyId: v.id("trainingPolicies") },
  returns: v.null(),
  handler: async (ctx, { programId, policyId }) => {
    await requireLibraryAdmin(ctx, programId);
    inProgram(await ctx.db.get(policyId), programId);
    const acks = await ctx.db
      .query("mentorPolicyAcks")
      .withIndex("by_policy", (q) => q.eq("policyId", policyId))
      .collect();
    for (const ack of acks) await ctx.db.delete(ack._id);
    const modules = await ctx.db
      .query("mentorOnboardingModules")
      .withIndex("by_program", (q) => q.eq("programId", programId))
      .collect();
    for (const mod of modules) {
      if (mod.policyIds?.includes(policyId)) {
        await ctx.db.patch(mod._id, {
          policyIds: mod.policyIds.filter((id) => id !== policyId),
        });
      }
    }
    await ctx.db.delete(policyId);
    return null;
  },
});

/** The policies on the sessions a mentor can see, and which need an answer. */
export const myPolicies = mentorQuery({
  args: {},
  handler: async (ctx) => {
    const sessions = await mentorSessions(ctx);
    const where = new Map<Id<"trainingPolicies">, string[]>();
    for (const s of sessions) {
      for (const id of s.module.policyIds ?? []) {
        where.set(id, [...(where.get(id) ?? []), s.module.title]);
      }
    }
    const policies = [];
    for (const [policyId, sessionTitles] of where) {
      const policy = await ctx.db.get(policyId);
      if (!policy || policy.retiredAt) continue;
      const seen = await acknowledgedVersion(ctx, ctx.mentor._id, policyId);
      policies.push({
        id: policy._id,
        title: policy.title,
        body: policy.body,
        version: policy.version,
        changeNote: policy.changeNote ?? null,
        acknowledgedVersion: seen,
        needsAcknowledgement: seen === null || seen < policy.version,
        sessions: sessionTitles,
      });
    }
    return {
      policies,
      needsAcknowledgement: policies.filter((p) => p.needsAcknowledgement)
        .length,
    };
  },
});

async function acknowledgeAs(
  ctx: MutationCtx & { mentor: Doc<"mentors"> },
  policy: Doc<"trainingPolicies">,
  typedName: string,
) {
  const existing = await ctx.db
    .query("mentorPolicyAcks")
    .withIndex("by_mentor_and_policy", (q) =>
      q.eq("mentorId", ctx.mentor._id).eq("policyId", policy._id),
    )
    .unique();
  const record = {
    version: policy.version,
    typedName,
    acknowledgedAt: Date.now(),
  };
  if (existing) {
    await ctx.db.patch(existing._id, record);
  } else {
    await ctx.db.insert("mentorPolicyAcks", {
      projectId: ctx.mentor.projectId,
      policyId: policy._id,
      mentorId: ctx.mentor._id,
      ...record,
    });
  }
}

export const acknowledge = mentorMutation({
  args: { policyId: v.id("trainingPolicies"), typedName: v.string() },
  returns: v.null(),
  handler: async (ctx, { policyId, typedName }) => {
    const name = requireText(typedName, "Name", 100);
    const sessions = await mentorSessions(ctx);
    const carrying = sessions.filter((s) =>
      s.module.policyIds?.includes(policyId),
    );
    const policy = await ctx.db.get(policyId);
    if (!policy || policy.retiredAt || carrying.length === 0) {
      throw new ConvexError("Policy not found");
    }
    await acknowledgeAs(ctx, policy, name);
    // Any session that was only waiting on this policy is now done (unless it
    // is still locked behind an earlier one).
    for (const s of carrying) {
      if (!s.locked) await finalizeIfReady(ctx, ctx.mentor, s.module);
    }
    return null;
  },
});
