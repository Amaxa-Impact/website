import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  adminMutation,
  adminQuery,
  mentorMutation,
  mentorQuery,
  participantLabel,
  recordAudit,
} from "./access";
import { subjectOf } from "./assignments";
import { addDays, isIsoDate } from "./schedule";
import { attendanceValidator, memberAttendanceValidator } from "./validators";

const EDIT_WINDOW_MS = 7 * 86_400_000;
const MAX_TEXT = 10_000;

async function settingsOf(
  ctx: Pick<QueryCtx, "db">,
  projectId: Id<"projects">,
) {
  return await ctx.db
    .query("mentorPortalSettings")
    .withIndex("by_project", (q) => q.eq("projectId", projectId))
    .unique();
}

/** Everything the log form needs. Null when the session isn't this mentor's. */
export const form = mentorQuery({
  args: { sessionId: v.id("mentorAssignmentSessions") },
  handler: async (ctx, { sessionId }) => {
    const session = await ctx.db.get(sessionId);
    if (session?.mentorId !== ctx.mentor._id) {
      return null;
    }
    const assignment = await ctx.db.get(session.assignmentId);
    if (!assignment || assignment.endedAt) {
      return null;
    }
    const [subject, guide, guideSession, log, settings] = await Promise.all([
      subjectOf(ctx, assignment),
      ctx.db.get(assignment.guideId),
      ctx.db
        .query("mentorGuideSessions")
        .withIndex("by_guide_and_number", (q) =>
          q
            .eq("guideId", assignment.guideId)
            .eq("sessionNumber", session.sessionNumber),
        )
        .unique(),
      ctx.db
        .query("mentorSessionLogs")
        .withIndex("by_assignmentSession", (q) =>
          q.eq("assignmentSessionId", sessionId),
        )
        .first(),
      settingsOf(ctx, ctx.project._id),
    ]);
    const followUp = log
      ? await ctx.db
          .query("mentorFollowUps")
          .withIndex("by_log", (q) => q.eq("logId", log._id))
          .first()
      : null;
    return {
      assignmentId: assignment._id,
      subject,
      guideTitle: guide?.title ?? "Guide",
      sessionNumber: session.sessionNumber,
      scheduledDate: session.date,
      suggestedTopics: guideSession?.title ?? "",
      questions: settings?.logQuestions ?? [],
      log: log && {
        date: log.date,
        attendance: log.attendance,
        memberAttendance: log.memberAttendance ?? [],
        topics: log.topics,
        notes: log.notes,
        answers: log.answers,
        canEdit: Date.now() - log.submittedAt <= EDIT_WINDOW_MS,
      },
      followUpNote: followUp?.note ?? "",
      followUpResolved: followUp?.resolvedAt !== undefined,
    };
  },
});

function changedFields(
  log: Doc<"mentorSessionLogs">,
  next: Pick<
    Doc<"mentorSessionLogs">,
    "date" | "attendance" | "topics" | "notes"
  >,
): string[] {
  return (["date", "attendance", "topics", "notes"] as const).filter(
    (key) => log[key] !== next[key],
  );
}

async function syncFollowUp(
  ctx: MutationCtx,
  log: Pick<Doc<"mentorSessionLogs">, "_id" | "projectId" | "mentorId">,
  note: string,
) {
  const existing = await ctx.db
    .query("mentorFollowUps")
    .withIndex("by_log", (q) => q.eq("logId", log._id))
    .first();
  if (existing?.resolvedAt) {
    return;
  }
  if (note === "") {
    if (existing) await ctx.db.delete(existing._id);
  } else if (existing) {
    await ctx.db.patch(existing._id, { note });
  } else {
    await ctx.db.insert("mentorFollowUps", {
      projectId: log.projectId,
      logId: log._id,
      mentorId: log.mentorId,
      note,
      createdAt: Date.now(),
    });
  }
}

/**
 * Saves a mentor's log. Sending it again updates the same log, so a retry after
 * a dropped connection can't create a duplicate.
 */
export const submit = mentorMutation({
  args: {
    sessionId: v.id("mentorAssignmentSessions"),
    date: v.string(),
    attendance: attendanceValidator,
    memberAttendance: v.optional(v.array(memberAttendanceValidator)),
    topics: v.string(),
    notes: v.string(),
    followUpNote: v.string(),
    answers: v.array(v.object({ questionId: v.string(), value: v.string() })),
    openedAt: v.number(),
  },
  returns: v.id("mentorSessionLogs"),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (session?.mentorId !== ctx.mentor._id) {
      throw new ConvexError("You can only log your own sessions");
    }
    const assignment = await ctx.db.get(session.assignmentId);
    if (!assignment || assignment.endedAt) {
      throw new ConvexError("This assignment has ended");
    }
    if (!isIsoDate(args.date)) {
      throw new ConvexError("Choose the session date");
    }
    const topics = args.topics.trim();
    const notes = args.notes.trim();
    const followUpNote = args.followUpNote.trim();
    if (
      topics.length > MAX_TEXT ||
      notes.length > MAX_TEXT ||
      followUpNote.length > MAX_TEXT
    ) {
      throw new ConvexError("One of the fields is too long");
    }

    let memberAttendance: Doc<"mentorSessionLogs">["memberAttendance"];
    if (assignment.groupId) {
      const group = await ctx.db.get(assignment.groupId);
      const members = new Set(group?.memberIds ?? []);
      memberAttendance = (args.memberAttendance ?? []).filter((m) =>
        members.has(m.participantId),
      );
    }

    const settings = await settingsOf(ctx, ctx.project._id);
    const answers = (settings?.logQuestions ?? []).flatMap((question) => {
      const value = args.answers
        .find((a) => a.questionId === question.id)
        ?.value.trim();
      if (!value) return [];
      if (value.length > MAX_TEXT) {
        throw new ConvexError("One of the answers is too long");
      }
      if (
        question.kind === "single_choice" &&
        !question.options?.includes(value)
      ) {
        throw new ConvexError(`Choose an option for "${question.label}"`);
      }
      if (
        question.kind === "scale" &&
        !["1", "2", "3", "4", "5"].includes(value)
      ) {
        throw new ConvexError(`Choose 1 to 5 for "${question.label}"`);
      }
      return [{ questionId: question.id, label: question.label, value }];
    });

    const guide = await ctx.db.get(assignment.guideId);
    const now = Date.now();
    const fields = {
      date: args.date,
      attendance: args.attendance,
      memberAttendance,
      topics,
      notes,
      answers,
      updatedAt: now,
    };
    const existing = await ctx.db
      .query("mentorSessionLogs")
      .withIndex("by_assignmentSession", (q) =>
        q.eq("assignmentSessionId", args.sessionId),
      )
      .first();

    let logId: Id<"mentorSessionLogs">;
    if (existing) {
      if (now - existing.submittedAt > EDIT_WINDOW_MS) {
        throw new ConvexError("Logs can only be edited for 7 days");
      }
      logId = existing._id;
      const changed = changedFields(existing, fields);
      await ctx.db.patch(logId, fields);
      if (changed.length > 0) {
        await recordAudit(ctx, {
          projectId: ctx.project._id,
          actorId: ctx.userId,
          entity: "log",
          entityId: logId,
          summary: `Edited session ${session.sessionNumber} log (${changed.join(", ")})`,
        });
      }
    } else {
      logId = await ctx.db.insert("mentorSessionLogs", {
        projectId: ctx.project._id,
        assignmentId: assignment._id,
        assignmentSessionId: session._id,
        mentorId: ctx.mentor._id,
        sessionNumber: session.sessionNumber,
        guideId: assignment.guideId,
        guideVersion: guide?.version ?? 1,
        openedAt: Math.min(args.openedAt, now),
        submittedAt: now,
        ...fields,
      });
    }
    if (session.needsReminder) {
      await ctx.db.patch(session._id, { needsReminder: false });
    }
    await syncFollowUp(
      ctx,
      {
        _id: logId,
        projectId: ctx.project._id,
        mentorId: ctx.mentor._id,
      },
      followUpNote,
    );
    return logId;
  },
});

/**
 * Scheduled sessions joined to their logs, so a session nobody logged shows up
 * as a gap. Every filter combines.
 */
export const adminList = adminQuery({
  args: {
    today: v.string(),
    weekStart: v.optional(v.string()),
    mentorId: v.optional(v.id("mentors")),
    participantId: v.optional(v.id("participants")),
    groupId: v.optional(v.id("participantGroups")),
    state: v.optional(v.union(attendanceValidator, v.literal("unlogged"))),
    flagged: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const projectId = ctx.project._id;
    const { weekStart } = args;
    const sessions = await ctx.db
      .query("mentorAssignmentSessions")
      .withIndex("by_project_and_date", (q) =>
        weekStart
          ? q
              .eq("projectId", projectId)
              .gte("date", weekStart)
              .lte("date", addDays(weekStart, 6))
          : q.eq("projectId", projectId),
      )
      .collect();

    const [
      assignments,
      mentors,
      participants,
      groups,
      guides,
      followUps,
      logs,
    ] = await Promise.all([
      ctx.db
        .query("mentorAssignments")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      ctx.db
        .query("mentors")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      ctx.db
        .query("participants")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      ctx.db
        .query("participantGroups")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      ctx.db
        .query("mentorGuides")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      ctx.db
        .query("mentorFollowUps")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      ctx.db
        .query("mentorSessionLogs")
        .withIndex("by_project_and_date", (q) => q.eq("projectId", projectId))
        .collect(),
    ]);

    const byId = <T extends { _id: string }>(docs: T[]) =>
      new Map<string, T>(docs.map((d) => [d._id, d]));
    const assignmentById = byId(assignments);
    const mentorById = byId(mentors);
    const participantById = byId(participants);
    const groupById = byId(groups);
    const guideById = byId(guides);
    const logBySession = new Map<string, Doc<"mentorSessionLogs">>(
      logs.map((l) => [l.assignmentSessionId, l]),
    );
    const followUpByLog = new Map<string, Doc<"mentorFollowUps">>(
      followUps.map((f) => [f.logId, f]),
    );

    const rows = sessions.flatMap((session) => {
      const assignment = assignmentById.get(session.assignmentId);
      if (!assignment) return [];
      const log = logBySession.get(session._id);
      if (assignment.endedAt && !log) return [];
      // "All weeks" means what has happened, not the whole future schedule.
      if (!weekStart && !log && session.date > args.today) return [];

      const state: "held" | "missed" | "rescheduled" | "unlogged" | "upcoming" =
        log?.attendance ??
        (session.date < args.today ? "unlogged" : "upcoming");
      const group = assignment.groupId
        ? groupById.get(assignment.groupId)
        : undefined;
      const person = assignment.participantId
        ? participantById.get(assignment.participantId)
        : undefined;
      const followUp = log ? followUpByLog.get(log._id) : undefined;

      if (args.mentorId && assignment.mentorId !== args.mentorId) return [];
      if (args.groupId && assignment.groupId !== args.groupId) return [];
      if (
        args.participantId &&
        assignment.participantId !== args.participantId &&
        !group?.memberIds.includes(args.participantId)
      ) {
        return [];
      }
      if (args.state && state !== args.state) return [];
      if (args.flagged && !followUp) return [];

      return [
        {
          sessionId: session._id,
          assignmentId: assignment._id,
          scheduledDate: session.date,
          loggedDate: log?.date ?? null,
          sessionNumber: session.sessionNumber,
          mentorName: mentorById.get(assignment.mentorId)?.name ?? "Mentor",
          subject:
            group?.name ?? (person ? participantLabel(person) : "Mentee"),
          guideTitle: guideById.get(assignment.guideId)?.title ?? "Guide",
          guideVersion: log?.guideVersion ?? null,
          state,
          topics: log?.topics ?? "",
          notes: log?.notes ?? "",
          memberAttendance: (log?.memberAttendance ?? []).map((m) => {
            const member = participantById.get(m.participantId);
            return {
              label: member ? participantLabel(member) : "Member",
              present: m.present,
            };
          }),
          answers: log?.answers ?? [],
          followUpNote: followUp?.note ?? null,
          followUpOpen: followUp ? !followUp.resolvedAt : false,
          openedAt: log?.openedAt ?? null,
          submittedAt: log?.submittedAt ?? null,
        },
      ];
    });
    return rows.sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));
  },
});

export const followUps = adminQuery({
  args: {},
  handler: async (ctx) => {
    const flags = await ctx.db
      .query("mentorFollowUps")
      .withIndex("by_project", (q) => q.eq("projectId", ctx.project._id))
      .order("desc")
      .collect();
    return await Promise.all(
      flags.map(async (flag) => {
        const { resolvedBy } = flag;
        const [log, mentor, resolver] = await Promise.all([
          ctx.db.get(flag.logId),
          ctx.db.get(flag.mentorId),
          resolvedBy
            ? ctx.db
                .query("users")
                .withIndex("by_authId", (q) => q.eq("authId", resolvedBy))
                .first()
            : null,
        ]);
        const assignment = log ? await ctx.db.get(log.assignmentId) : null;
        const subject = assignment ? await subjectOf(ctx, assignment) : null;
        return {
          id: flag._id,
          note: flag.note,
          createdAt: flag.createdAt,
          mentorName: mentor?.name ?? "Mentor",
          subject: subject?.name ?? "Mentee",
          sessionNumber: log?.sessionNumber ?? null,
          sessionDate: log?.date ?? null,
          resolvedAt: flag.resolvedAt ?? null,
          resolvedBy: resolver
            ? [resolver.firstName, resolver.lastName]
                .filter(Boolean)
                .join(" ") || resolver.email
            : null,
        };
      }),
    );
  },
});

export const resolveFollowUp = adminMutation({
  args: { followUpId: v.id("mentorFollowUps") },
  returns: v.null(),
  handler: async (ctx, { followUpId }) => {
    const flag = await ctx.db.get(followUpId);
    if (flag?.projectId !== ctx.project._id) {
      throw new ConvexError("Follow-up not found");
    }
    if (!flag.resolvedAt) {
      await ctx.db.patch(followUpId, {
        resolvedAt: Date.now(),
        resolvedBy: ctx.userId,
      });
    }
    return null;
  },
});

export const history = adminQuery({
  args: {},
  handler: async (ctx) => {
    const events = await ctx.db
      .query("mentorAuditEvents")
      .withIndex("by_project_and_at", (q) => q.eq("projectId", ctx.project._id))
      .order("desc")
      .take(200);
    const names = new Map<string, string>();
    for (const actorId of new Set(events.map((e) => e.actorId))) {
      const user = await ctx.db
        .query("users")
        .withIndex("by_authId", (q) => q.eq("authId", actorId))
        .first();
      names.set(
        actorId,
        user
          ? [user.firstName, user.lastName].filter(Boolean).join(" ") ||
              user.email
          : "Unknown",
      );
    }
    return events.map((e) => ({
      id: e._id,
      at: e.at,
      entity: e.entity,
      summary: e.summary,
      actor: names.get(e.actorId) ?? "Unknown",
    }));
  },
});
