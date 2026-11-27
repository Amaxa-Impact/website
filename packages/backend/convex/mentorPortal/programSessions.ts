import { ConvexError, v } from "convex/values";

import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { query } from "../_generated/server";
import { assertTeamAccess, requireAuth } from "../permissions";
import {
  DEFAULT_SESSION_LABEL,
  DEFAULT_SESSIONS_LABEL,
} from "../programStructure";
import { cleanLogAnswers } from "../programStructureRules";
import { mentorMutation, mentorQuery } from "./access";

/**
 * A program's sessions as coaches and team members read them. A coach sees both
 * parts of each session and submits a post-session log for the program's admin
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
    questions: structure?.logQuestions ?? [],
  };
}

/** The students on a team, by name, for a coach to choose from in their log. */
async function teamMembersOf(
  ctx: Pick<QueryCtx, "db">,
  projectId: Doc<"projects">["_id"],
) {
  const links = await ctx.db
    .query("userToProject")
    .withIndex("by_projectId_and_role", (q) =>
      q.eq("projectId", projectId).eq("role", "member"),
    )
    .collect();
  const people = [];
  for (const link of links) {
    const user = await ctx.db
      .query("users")
      .withIndex("by_authId", (q) => q.eq("authId", link.userId))
      .unique();
    const name = `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim();
    people.push({
      userId: link.userId,
      name: name === "" ? (user?.email ?? link.userId) : name,
    });
  }
  return people.sort((a, b) => a.name.localeCompare(b.name));
}

/** The full list for a coach: both parts of every session, and their own logs. */
export const mySessions = mentorQuery({
  args: {},
  handler: async (ctx) => {
    const { sessions, labels, questions } = await structureOf(ctx, ctx.project);
    const out = [];
    for (const session of sessions) {
      const log = await ctx.db
        .query("programSessionLogs")
        .withIndex("by_mentor_and_session", (q) =>
          q.eq("mentorId", ctx.mentor._id).eq("sessionId", session._id),
        )
        .unique();
      out.push({
        id: session._id,
        number: session.number,
        title: session.title,
        coachContent: await withFile(ctx, session.coachContent),
        sharedContent: await withFile(ctx, session.sharedContent),
        log: log
          ? { answers: log.answers, submittedAt: log.submittedAt }
          : null,
      });
    }
    return {
      labels,
      questions,
      teamMembers: await teamMembersOf(ctx, ctx.project._id),
      sessions: out,
    };
  },
});

/**
 * A coach's post-session log, for the program's admin to review. One per coach
 * per session; submitting again updates it. Questions about team members take
 * people chosen from the coach's own team.
 */
export const submitLog = mentorMutation({
  args: {
    sessionId: v.id("programSessions"),
    answers: v.array(
      v.object({
        questionId: v.string(),
        value: v.optional(v.string()),
        userIds: v.optional(v.array(v.string())),
      }),
    ),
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
    const cleaned = cleanLogAnswers(
      questions,
      answers,
      await teamMembersOf(ctx, ctx.project._id),
    );
    const now = Date.now();
    const existing = await ctx.db
      .query("programSessionLogs")
      .withIndex("by_mentor_and_session", (q) =>
        q.eq("mentorId", ctx.mentor._id).eq("sessionId", sessionId),
      )
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { answers: cleaned, updatedAt: now });
    } else {
      await ctx.db.insert("programSessionLogs", {
        programId: session.programId,
        sessionId,
        projectId: ctx.project._id,
        mentorId: ctx.mentor._id,
        answers: cleaned,
        submittedBy: ctx.userId,
        submittedByName: ctx.mentor.name,
        submittedAt: now,
        updatedAt: now,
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
