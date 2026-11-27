import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Span } from "./programStructureRules";
import { mutation, query } from "./_generated/server";
import { assertWebUrl, requireText } from "./mentorPortal/access";
import { cleanResources } from "./mentorPortal/trainingFields";
import { requireLibraryAdmin } from "./mentorPortal/trainingHub";
import {
  sessionContentValidator,
  sessionLogQuestionValidator,
} from "./mentorPortal/validators";
import { cleanLogQuestions, sessionCount } from "./programStructureRules";

/**
 * A program's structure: how long it runs and how often it meets, which makes
 * its numbered sessions; what is in each session (a part for coaches only and a
 * part for everyone); and the questions coaches answer after each one. Only the
 * organization's admins set this up. Coaches and members read it through
 * mentorPortal/programSessions.
 */

export const DEFAULT_SESSION_LABEL = "Session";
export const DEFAULT_SESSIONS_LABEL = "Sessions";

type Content = Doc<"programSessions">["coachContent"];

const spanValidator = v.object({
  value: v.number(),
  unit: v.union(v.literal("days"), v.literal("weeks"), v.literal("months")),
});

const labelOr = (text: string | undefined, fallback: string) => {
  const trimmed = text?.trim();
  return trimmed === undefined || trimmed === "" ? fallback : trimmed;
};

/** Tidies one part of a session; undefined when nothing is in it. */
export function cleanContent(
  content: NonNullable<Content> | undefined,
): Content {
  if (!content) return undefined;
  const body = content.body?.trim();
  const videoUrl = content.videoUrl?.trim()
    ? assertWebUrl(content.videoUrl, "Video link")
    : undefined;
  const linkUrl = content.linkUrl?.trim()
    ? assertWebUrl(content.linkUrl, "Web link")
    : undefined;
  const resources = cleanResources(content.resources);
  const cleaned = {
    ...(body ? { body } : {}),
    ...(videoUrl ? { videoUrl } : {}),
    ...(linkUrl ? { linkUrl } : {}),
    ...(content.fileStorageId
      ? {
          fileStorageId: content.fileStorageId,
          fileName: labelOr(content.fileName, "File"),
        }
      : {}),
    ...(resources ? { resources } : {}),
  };
  return Object.keys(cleaned).length === 0 ? undefined : cleaned;
}

async function sessionsOf(
  ctx: QueryCtx | MutationCtx,
  programId: Id<"programs">,
) {
  const sessions = await ctx.db
    .query("programSessions")
    .withIndex("by_program_and_number", (q) => q.eq("programId", programId))
    .collect();
  return sessions.sort((a, b) => a.number - b.number);
}

const hasContent = (s: Doc<"programSessions">) =>
  s.coachContent !== undefined || s.sharedContent !== undefined;

/** What setting a structure would do to the sessions, without doing it. */
async function plan(
  ctx: QueryCtx | MutationCtx,
  programId: Id<"programs">,
  length: Span,
  frequency: Span,
) {
  const count = sessionCount(length, frequency);
  const sessions = await sessionsOf(ctx, programId);
  const removing = sessions.filter((s) => s.number > count);
  return {
    count,
    sessions,
    creating: Math.max(0, count - sessions.length),
    removing,
    removingWithContent: removing.filter(hasContent).length,
  };
}

export const get = query({
  args: { programId: v.id("programs") },
  handler: async (ctx, { programId }) => {
    await requireLibraryAdmin(ctx, programId);
    const program = await ctx.db.get(programId);
    const sessions = await sessionsOf(ctx, programId);
    return {
      structure: program?.structure ?? null,
      sessions: await Promise.all(
        sessions.map(async (session) => ({
          ...session,
          logCount: (
            await ctx.db
              .query("programSessionLogs")
              .withIndex("by_session", (q) => q.eq("sessionId", session._id))
              .collect()
          ).length,
        })),
      ),
    };
  },
});

export const preview = query({
  args: {
    programId: v.id("programs"),
    length: spanValidator,
    frequency: spanValidator,
  },
  handler: async (ctx, { programId, length, frequency }) => {
    await requireLibraryAdmin(ctx, programId);
    const p = await plan(ctx, programId, length, frequency);
    return {
      count: p.count,
      creating: p.creating,
      removing: p.removing.length,
      removingWithContent: p.removingWithContent,
    };
  },
});

/** Removes a session, the logs on it and any files it holds. */
async function deleteSession(
  ctx: MutationCtx,
  session: Doc<"programSessions">,
) {
  const logs = await ctx.db
    .query("programSessionLogs")
    .withIndex("by_session", (q) => q.eq("sessionId", session._id))
    .collect();
  for (const log of logs) await ctx.db.delete(log._id);
  for (const part of [session.coachContent, session.sharedContent]) {
    if (part?.fileStorageId) await ctx.storage.delete(part.fileStorageId);
  }
  await ctx.db.delete(session._id);
}

/**
 * Sets the program's length and how often it meets, and makes the sessions to
 * match: missing ones are added at the end, extra ones removed from the end.
 * Sessions that stay keep their content. Removing sessions that have content
 * needs `confirmRemoval`.
 */
export const save = mutation({
  args: {
    programId: v.id("programs"),
    length: spanValidator,
    frequency: spanValidator,
    sessionLabel: v.optional(v.string()),
    sessionsLabel: v.optional(v.string()),
    confirmRemoval: v.optional(v.boolean()),
  },
  returns: v.object({
    count: v.number(),
    created: v.number(),
    removed: v.number(),
  }),
  handler: async (ctx, args) => {
    const { programId, length, frequency } = args;
    await requireLibraryAdmin(ctx, programId);
    const program = await ctx.db.get(programId);
    if (!program) throw new ConvexError("Program not found");
    const p = await plan(ctx, programId, length, frequency);
    if (p.removingWithContent > 0 && args.confirmRemoval !== true) {
      throw new ConvexError(
        `${p.removingWithContent} of the sessions that would be removed have content. Confirm to delete them.`,
      );
    }

    const before = program.structure;
    const oldLabel = labelOr(before?.sessionLabel, DEFAULT_SESSION_LABEL);
    const label = labelOr(
      args.sessionLabel ?? before?.sessionLabel,
      DEFAULT_SESSION_LABEL,
    );
    const plural = labelOr(
      args.sessionsLabel ?? before?.sessionsLabel,
      DEFAULT_SESSIONS_LABEL,
    );
    await ctx.db.patch(programId, {
      structure: {
        length,
        frequency,
        sessionLabel: label,
        sessionsLabel: plural,
        ...(before?.logQuestions ? { logQuestions: before.logQuestions } : {}),
      },
    });

    for (const session of p.removing) await deleteSession(ctx, session);
    // A session still called by its standard name follows a renamed label.
    for (const session of p.sessions) {
      if (
        session.number <= p.count &&
        label !== oldLabel &&
        session.title === `${oldLabel} ${session.number}`
      ) {
        await ctx.db.patch(session._id, {
          title: `${label} ${session.number}`,
        });
      }
    }
    const have = new Set(p.sessions.map((s) => s.number));
    let created = 0;
    for (let number = 1; number <= p.count; number++) {
      if (have.has(number)) continue;
      await ctx.db.insert("programSessions", {
        programId,
        number,
        title: `${label} ${number}`,
        updatedAt: Date.now(),
      });
      created++;
    }
    return { count: p.count, created, removed: p.removing.length };
  },
});

export const saveSession = mutation({
  args: {
    programId: v.id("programs"),
    sessionId: v.id("programSessions"),
    title: v.string(),
    coachContent: v.optional(sessionContentValidator),
    sharedContent: v.optional(sessionContentValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireLibraryAdmin(ctx, args.programId);
    const session = await ctx.db.get(args.sessionId);
    if (session?.programId !== args.programId) {
      throw new ConvexError("Session not found");
    }
    const coachContent = cleanContent(args.coachContent);
    const sharedContent = cleanContent(args.sharedContent);
    // A replaced or removed file is deleted from storage.
    for (const [before, after] of [
      [session.coachContent, coachContent],
      [session.sharedContent, sharedContent],
    ] as const) {
      if (
        before?.fileStorageId &&
        before.fileStorageId !== after?.fileStorageId
      ) {
        await ctx.storage.delete(before.fileStorageId);
      }
    }
    await ctx.db.patch(args.sessionId, {
      title: requireText(args.title, "Title"),
      coachContent,
      sharedContent,
      updatedAt: Date.now(),
    });
    return null;
  },
});

/** The questions in the post-session log coaches submit. */
export const saveLogQuestions = mutation({
  args: {
    programId: v.id("programs"),
    questions: v.array(sessionLogQuestionValidator),
  },
  returns: v.null(),
  handler: async (ctx, { programId, questions }) => {
    await requireLibraryAdmin(ctx, programId);
    const program = await ctx.db.get(programId);
    if (!program?.structure) {
      throw new ConvexError(
        "Set the length and how often sessions happen first",
      );
    }
    await ctx.db.patch(programId, {
      structure: {
        ...program.structure,
        logQuestions: cleanLogQuestions(questions),
      },
    });
    return null;
  },
});

/** For attaching a file to a session. */
export const generateUploadUrl = mutation({
  args: { programId: v.id("programs") },
  returns: v.string(),
  handler: async (ctx, { programId }) => {
    await requireLibraryAdmin(ctx, programId);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Every coach's post-session log for one session, for the admin to review. */
export const logs = query({
  args: { programId: v.id("programs"), sessionId: v.id("programSessions") },
  handler: async (ctx, { programId, sessionId }) => {
    await requireLibraryAdmin(ctx, programId);
    const session = await ctx.db.get(sessionId);
    if (session?.programId !== programId) {
      throw new ConvexError("Session not found");
    }
    const found = await ctx.db
      .query("programSessionLogs")
      .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
      .collect();
    const rows = [];
    for (const log of found) {
      const team = await ctx.db.get(log.projectId);
      rows.push({
        teamName: team?.name ?? "",
        projectId: log.projectId,
        answers: log.answers,
        submittedByName: log.submittedByName,
        submittedAt: log.submittedAt,
      });
    }
    return rows.sort(
      (a, b) =>
        a.teamName.localeCompare(b.teamName) ||
        a.submittedByName.localeCompare(b.submittedByName),
    );
  },
});
