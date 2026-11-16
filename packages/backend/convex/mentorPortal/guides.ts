import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  adminMutation,
  adminQuery,
  inProject,
  recordAudit,
  requireText,
} from "./access";
import { addDays } from "./schedule";
import { guideSessionFields, trackValidator } from "./validators";

const MAX_SESSIONS = 60;
const MAX_FIELD = 10_000;

const sessionInput = v.object(guideSessionFields);

interface SessionText {
  title: string;
  objectives: string;
  prompts: string;
  resources: string;
  postActivities: string;
}

function cleanSession(session: SessionText): SessionText {
  const cleaned = {
    title: requireText(session.title, "Session title"),
    objectives: session.objectives.trim(),
    prompts: session.prompts.trim(),
    resources: session.resources.trim(),
    postActivities: session.postActivities.trim(),
  };
  if (
    [
      cleaned.objectives,
      cleaned.prompts,
      cleaned.resources,
      cleaned.postActivities,
    ].some((text) => text.length > MAX_FIELD)
  ) {
    throw new ConvexError("One of the fields is too long");
  }
  return cleaned;
}

async function sessionsOf(ctx: MutationCtx, guideId: Id<"mentorGuides">) {
  return await ctx.db
    .query("mentorGuideSessions")
    .withIndex("by_guide_and_number", (q) => q.eq("guideId", guideId))
    .collect();
}

/** New guide sessions extend the schedule of everyone already on the guide. */
async function extendSchedules(
  ctx: MutationCtx,
  guide: Doc<"mentorGuides">,
  sessionNumber: number,
) {
  const assignments = await ctx.db
    .query("mentorAssignments")
    .withIndex("by_guide", (q) => q.eq("guideId", guide._id))
    .collect();
  for (const assignment of assignments.filter((a) => !a.endedAt)) {
    const last = await ctx.db
      .query("mentorAssignmentSessions")
      .withIndex("by_assignment_and_number", (q) =>
        q.eq("assignmentId", assignment._id),
      )
      .order("desc")
      .first();
    await ctx.db.insert("mentorAssignmentSessions", {
      projectId: guide.projectId,
      assignmentId: assignment._id,
      mentorId: assignment.mentorId,
      sessionNumber,
      date: last ? addDays(last.date, 7) : assignment.startDate,
      needsReminder: true,
    });
  }
}

export const list = adminQuery({
  args: {},
  handler: async (ctx) => {
    const guides = await ctx.db
      .query("mentorGuides")
      .withIndex("by_project", (q) => q.eq("projectId", ctx.project._id))
      .collect();
    return await Promise.all(
      guides
        .filter((g) => !g.archivedAt)
        .map(async (g) => ({
          id: g._id,
          title: g.title,
          track: g.track,
          version: g.version,
          sessionCount: (
            await ctx.db
              .query("mentorGuideSessions")
              .withIndex("by_guide_and_number", (q) => q.eq("guideId", g._id))
              .collect()
          ).length,
        })),
    );
  },
});

export const get = adminQuery({
  args: { guideId: v.id("mentorGuides") },
  handler: async (ctx, { guideId }) => {
    const guide = await ctx.db.get(guideId);
    if (guide?.projectId !== ctx.project._id) {
      return null;
    }
    const sessions = await ctx.db
      .query("mentorGuideSessions")
      .withIndex("by_guide_and_number", (q) => q.eq("guideId", guideId))
      .collect();
    return { guide, sessions };
  },
});

export const create = adminMutation({
  args: { title: v.string(), track: trackValidator },
  returns: v.id("mentorGuides"),
  handler: async (ctx, { title, track }) => {
    const id = await ctx.db.insert("mentorGuides", {
      projectId: ctx.project._id,
      title: requireText(title, "Guide title"),
      track,
      version: 1,
    });
    await recordAudit(ctx, {
      projectId: ctx.project._id,
      actorId: ctx.userId,
      entity: "guide",
      entityId: id,
      summary: `Created guide "${title.trim()}"`,
    });
    return id;
  },
});

/** Saves a whole guide from a spreadsheet at once, or nothing at all. */
export const bulkCreate = adminMutation({
  args: {
    title: v.string(),
    track: trackValidator,
    sessions: v.array(sessionInput),
  },
  returns: v.id("mentorGuides"),
  handler: async (ctx, { title, track, sessions }) => {
    if (sessions.length === 0 || sessions.length > MAX_SESSIONS) {
      throw new ConvexError(`A guide needs 1 to ${MAX_SESSIONS} sessions`);
    }
    const cleaned = sessions.map(cleanSession);
    const guideId = await ctx.db.insert("mentorGuides", {
      projectId: ctx.project._id,
      title: requireText(title, "Guide title"),
      track,
      version: 1,
    });
    for (const [index, session] of cleaned.entries()) {
      await ctx.db.insert("mentorGuideSessions", {
        guideId,
        sessionNumber: index + 1,
        ...session,
      });
    }
    await recordAudit(ctx, {
      projectId: ctx.project._id,
      actorId: ctx.userId,
      entity: "guide",
      entityId: guideId,
      summary: `Imported guide "${title.trim()}" with ${cleaned.length} sessions`,
    });
    return guideId;
  },
});

export const updateTitle = adminMutation({
  args: { guideId: v.id("mentorGuides"), title: v.string() },
  returns: v.null(),
  handler: async (ctx, { guideId, title }) => {
    const guide = inProject(
      await ctx.db.get(guideId),
      ctx.project._id,
      "Guide",
    );
    const next = requireText(title, "Guide title");
    await ctx.db.patch(guideId, { title: next });
    await recordAudit(ctx, {
      projectId: guide.projectId,
      actorId: ctx.userId,
      entity: "guide",
      entityId: guideId,
      summary: `Renamed guide "${guide.title}" to "${next}"`,
    });
    return null;
  },
});

/** Adds a session (no number given) or edits one, and bumps the guide version. */
export const saveSession = adminMutation({
  args: {
    guideId: v.id("mentorGuides"),
    sessionNumber: v.optional(v.number()),
    ...guideSessionFields,
  },
  returns: v.number(),
  handler: async (ctx, { guideId, sessionNumber, ...text }) => {
    const guide = inProject(
      await ctx.db.get(guideId),
      ctx.project._id,
      "Guide",
    );
    const fields = cleanSession(text);
    const sessions = await sessionsOf(ctx, guideId);
    let number: number;
    if (sessionNumber === undefined) {
      if (sessions.length >= MAX_SESSIONS) {
        throw new ConvexError(
          `A guide can have up to ${MAX_SESSIONS} sessions`,
        );
      }
      number = sessions.length + 1;
      await ctx.db.insert("mentorGuideSessions", {
        guideId,
        sessionNumber: number,
        ...fields,
      });
      await extendSchedules(ctx, guide, number);
    } else {
      const existing = sessions.find((s) => s.sessionNumber === sessionNumber);
      if (!existing) {
        throw new ConvexError("Session not found");
      }
      number = sessionNumber;
      await ctx.db.patch(existing._id, fields);
    }
    await ctx.db.patch(guideId, { version: guide.version + 1 });
    await recordAudit(ctx, {
      projectId: guide.projectId,
      actorId: ctx.userId,
      entity: "guide",
      entityId: guideId,
      summary: `${sessionNumber === undefined ? "Added" : "Edited"} session ${number} of "${guide.title}" (now version ${guide.version + 1})`,
    });
    return number;
  },
});

/** Only the last session can go, so numbers never shift under existing logs. */
export const removeLastSession = adminMutation({
  args: { guideId: v.id("mentorGuides") },
  returns: v.null(),
  handler: async (ctx, { guideId }) => {
    const guide = inProject(
      await ctx.db.get(guideId),
      ctx.project._id,
      "Guide",
    );
    const sessions = await sessionsOf(ctx, guideId);
    const last = sessions.at(-1);
    if (!last) {
      throw new ConvexError("This guide has no sessions");
    }
    const assignments = await ctx.db
      .query("mentorAssignments")
      .withIndex("by_guide", (q) => q.eq("guideId", guideId))
      .collect();
    const scheduled = [];
    for (const assignment of assignments) {
      const row = await ctx.db
        .query("mentorAssignmentSessions")
        .withIndex("by_assignment_and_number", (q) =>
          q
            .eq("assignmentId", assignment._id)
            .eq("sessionNumber", last.sessionNumber),
        )
        .unique();
      if (!row) continue;
      const log = await ctx.db
        .query("mentorSessionLogs")
        .withIndex("by_assignmentSession", (q) =>
          q.eq("assignmentSessionId", row._id),
        )
        .first();
      if (log) {
        throw new ConvexError("This session has logs, so it can't be removed");
      }
      scheduled.push(row._id);
    }
    for (const id of scheduled) {
      await ctx.db.delete(id);
    }
    await ctx.db.delete(last._id);
    await ctx.db.patch(guideId, { version: guide.version + 1 });
    await recordAudit(ctx, {
      projectId: guide.projectId,
      actorId: ctx.userId,
      entity: "guide",
      entityId: guideId,
      summary: `Removed session ${last.sessionNumber} of "${guide.title}"`,
    });
    return null;
  },
});

export const archive = adminMutation({
  args: { guideId: v.id("mentorGuides") },
  returns: v.null(),
  handler: async (ctx, { guideId }) => {
    const guide = inProject(
      await ctx.db.get(guideId),
      ctx.project._id,
      "Guide",
    );
    const assignments = await ctx.db
      .query("mentorAssignments")
      .withIndex("by_guide", (q) => q.eq("guideId", guideId))
      .collect();
    if (assignments.some((a) => !a.endedAt)) {
      throw new ConvexError("End the assignments using this guide first");
    }
    await ctx.db.patch(guideId, { archivedAt: Date.now() });
    await recordAudit(ctx, {
      projectId: guide.projectId,
      actorId: ctx.userId,
      entity: "guide",
      entityId: guideId,
      summary: `Archived guide "${guide.title}"`,
    });
    return null;
  },
});
