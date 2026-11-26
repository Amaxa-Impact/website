import { ConvexError, v } from "convex/values";

import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { query } from "../_generated/server";
import { assertTeamAccess, requireAuth } from "../permissions";
import {
  DEFAULT_SESSION_LABEL,
  DEFAULT_SESSIONS_LABEL,
} from "../programStructure";
import { cleanNoteAnswers } from "../programStructureRules";
import { mentorMutation, mentorQuery } from "./access";

/**
 * A program's sessions as coaches and team members read them. A coach sees both
 * parts of each session and answers the program's note questions for their team
 * after it; a team member sees only the part for everyone. The coaches-only part
 * is never sent to anyone else.
 */

type Content = Doc<"programSessions">["coachContent"];

async function withFile(ctx: Pick<QueryCtx, "storage">, content: Content) {
  if (!content) return null;
  const { fileStorageId, ...rest } = content;
  return {
    ...rest,
    fileUrl: fileStorageId ? await ctx.storage.getUrl(fileStorageId) : null,
  };
}

async function structureOf(
  ctx: Pick<QueryCtx, "db">,
  project: Doc<"projects">,
) {
  const program = project.programId
    ? await ctx.db.get(project.programId)
    : null;
  const sessions = program
    ? (
        await ctx.db
          .query("programSessions")
          .withIndex("by_program_and_number", (q) =>
            q.eq("programId", program._id),
          )
          .collect()
      ).sort((a, b) => a.number - b.number)
    : [];
  const structure = program?.structure;
  return {
    program,
    sessions,
    labels: {
      session: structure?.sessionLabel ?? DEFAULT_SESSION_LABEL,
      sessions: structure?.sessionsLabel ?? DEFAULT_SESSIONS_LABEL,
    },
    questions: structure?.noteQuestions ?? [],
  };
}

/** The full list for a coach: both parts of every session, and the team's notes. */
export const mySessions = mentorQuery({
  args: {},
  handler: async (ctx) => {
    const { sessions, labels, questions } = await structureOf(ctx, ctx.project);
    const out = [];
    for (const session of sessions) {
      const note = await ctx.db
        .query("programSessionNotes")
        .withIndex("by_project_and_session", (q) =>
          q.eq("projectId", ctx.project._id).eq("sessionId", session._id),
        )
        .unique();
      out.push({
        id: session._id,
        number: session.number,
        title: session.title,
        coachContent: await withFile(ctx, session.coachContent),
        sharedContent: await withFile(ctx, session.sharedContent),
        note: note
          ? {
              answers: note.answers,
              savedByName: note.savedByName,
              savedAt: note.savedAt,
            }
          : null,
      });
    }
    return { labels, questions, sessions: out };
  },
});

/** A team's note on a session. One per team: any of its coaches can change it. */
export const saveNote = mentorMutation({
  args: {
    sessionId: v.id("programSessions"),
    answers: v.array(v.object({ questionId: v.string(), value: v.string() })),
  },
  returns: v.null(),
  handler: async (ctx, { sessionId, answers }) => {
    const session = await ctx.db.get(sessionId);
    if (
      !session ||
      ctx.project.programId === undefined ||
      session.programId !== ctx.project.programId
    ) {
      throw new ConvexError("Session not found");
    }
    const { questions } = await structureOf(ctx, ctx.project);
    const cleaned = cleanNoteAnswers(questions, answers);
    const fields = {
      answers: cleaned,
      savedBy: ctx.userId,
      savedByName: ctx.mentor.name,
      savedAt: Date.now(),
    };
    const existing = await ctx.db
      .query("programSessionNotes")
      .withIndex("by_project_and_session", (q) =>
        q.eq("projectId", ctx.project._id).eq("sessionId", sessionId),
      )
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, fields);
    } else {
      await ctx.db.insert("programSessionNotes", {
        programId: session.programId,
        sessionId,
        projectId: ctx.project._id,
        ...fields,
      });
    }
    return null;
  },
});

/**
 * What everyone on a team sees of the program's sessions: only the sessions
 * that have something for everyone, and only that part.
 */
export const sharedForTeam = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    await assertTeamAccess(ctx, await requireAuth(ctx), projectId);
    const project = await ctx.db.get(projectId);
    if (!project) throw new ConvexError("Team not found");
    const { sessions, labels } = await structureOf(ctx, project);
    const out = [];
    for (const session of sessions) {
      if (!session.sharedContent) continue;
      out.push({
        id: session._id,
        number: session.number,
        title: session.title,
        sharedContent: await withFile(ctx, session.sharedContent),
      });
    }
    return { labels, sessions: out };
  },
});
