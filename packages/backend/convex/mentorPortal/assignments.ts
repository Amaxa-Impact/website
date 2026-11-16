import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import {
  adminMutation,
  adminQuery,
  inProject,
  mentorCovers,
  mentorQuery,
  participantLabel,
  portalMutation,
  portalQuery,
  recordAudit,
} from "./access";
import { currentWeek, isIsoDate, weeklyDates } from "./schedule";

type Db = Pick<QueryCtx, "db">;

/** Who an assignment is for. Names only ever leave as first name + initial. */
export async function subjectOf(ctx: Db, assignment: Doc<"mentorAssignments">) {
  if (assignment.groupId) {
    const group = await ctx.db.get(assignment.groupId);
    const members = await Promise.all(
      (group?.memberIds ?? []).map((id) => ctx.db.get(id)),
    );
    return {
      kind: "group" as const,
      name: group?.name ?? "Group",
      members: members.flatMap((m) =>
        m ? [{ id: m._id, label: participantLabel(m) }] : [],
      ),
    };
  }
  const person = assignment.participantId
    ? await ctx.db.get(assignment.participantId)
    : null;
  return {
    kind: "individual" as const,
    name: person ? participantLabel(person) : "Mentee",
    members: [] as { id: Id<"participants">; label: string }[],
  };
}

function guideSessions(ctx: Db, guideId: Id<"mentorGuides">) {
  return ctx.db
    .query("mentorGuideSessions")
    .withIndex("by_guide_and_number", (q) => q.eq("guideId", guideId))
    .collect();
}

function scheduleOf(ctx: Db, assignmentId: Id<"mentorAssignments">) {
  return ctx.db
    .query("mentorAssignmentSessions")
    .withIndex("by_assignment_and_number", (q) =>
      q.eq("assignmentId", assignmentId),
    )
    .collect();
}

function logFor(ctx: Db, sessionId: Id<"mentorAssignmentSessions">) {
  return ctx.db
    .query("mentorSessionLogs")
    .withIndex("by_assignmentSession", (q) =>
      q.eq("assignmentSessionId", sessionId),
    )
    .first();
}

export const list = adminQuery({
  args: {},
  handler: async (ctx) => {
    const assignments = await ctx.db
      .query("mentorAssignments")
      .withIndex("by_project", (q) => q.eq("projectId", ctx.project._id))
      .collect();
    const rows = await Promise.all(
      assignments
        .filter((a) => !a.endedAt)
        .map(async (a) => {
          const [mentor, guide, subject] = await Promise.all([
            ctx.db.get(a.mentorId),
            ctx.db.get(a.guideId),
            subjectOf(ctx, a),
          ]);
          return {
            id: a._id,
            mentorName: mentor?.name ?? "Mentor",
            guideTitle: guide?.title ?? "Guide",
            track: a.track,
            subject: subject.name,
            startDate: a.startDate,
          };
        }),
    );
    return rows.sort((a, b) => a.mentorName.localeCompare(b.mentorName));
  },
});

export const create = adminMutation({
  args: {
    mentorId: v.id("mentors"),
    guideId: v.id("mentorGuides"),
    participantIds: v.array(v.id("participants")),
    groupId: v.optional(v.id("participantGroups")),
    startDate: v.string(),
    today: v.string(),
  },
  returns: v.number(),
  handler: async (ctx, args) => {
    const projectId = ctx.project._id;
    const mentor = inProject(
      await ctx.db.get(args.mentorId),
      projectId,
      "Mentor",
    );
    const guide = inProject(await ctx.db.get(args.guideId), projectId, "Guide");
    if (mentor.status === "removed") {
      throw new ConvexError("This mentor has been removed");
    }
    if (guide.archivedAt) {
      throw new ConvexError("This guide has been archived");
    }
    if (!mentorCovers(mentor.mentorType, guide.track)) {
      throw new ConvexError("That guide doesn't match this mentor's type");
    }
    if (!isIsoDate(args.startDate) || !isIsoDate(args.today)) {
      throw new ConvexError("Choose a valid start date");
    }
    if (args.participantIds.length > 0 === Boolean(args.groupId)) {
      throw new ConvexError("Choose mentees or a group");
    }
    const sessions = await guideSessions(ctx, guide._id);
    if (sessions.length === 0) {
      throw new ConvexError("That guide has no sessions yet");
    }

    const subjects: Pick<
      Doc<"mentorAssignments">,
      "participantId" | "groupId"
    >[] = args.groupId
      ? [{ groupId: args.groupId }]
      : [...new Set(args.participantIds)].map((participantId) => ({
          participantId,
        }));

    for (const subject of subjects) {
      const existing = subject.groupId
        ? await ctx.db
            .query("mentorAssignments")
            .withIndex("by_group", (q) => q.eq("groupId", subject.groupId))
            .collect()
        : await ctx.db
            .query("mentorAssignments")
            .withIndex("by_participant", (q) =>
              q.eq("participantId", subject.participantId),
            )
            .collect();
      const doc = subject.groupId
        ? inProject(await ctx.db.get(subject.groupId), projectId, "Group")
        : inProject(
            await ctx.db.get(subject.participantId as Id<"participants">),
            projectId,
            "Mentee",
          );
      if (existing.some((a) => !a.endedAt && a.track === guide.track)) {
        const who = "firstName" in doc ? participantLabel(doc) : doc.name;
        throw new ConvexError(
          `${who} already has a ${guide.track === "technical" ? "technical" : "soft-skills"} mentor`,
        );
      }
    }

    const dates = weeklyDates(args.startDate, sessions.length);
    for (const subject of subjects) {
      const assignmentId = await ctx.db.insert("mentorAssignments", {
        projectId,
        mentorId: mentor._id,
        guideId: guide._id,
        track: guide.track,
        startDate: args.startDate,
        ...subject,
      });
      for (const [index, date] of dates.entries()) {
        await ctx.db.insert("mentorAssignmentSessions", {
          projectId,
          assignmentId,
          mentorId: mentor._id,
          sessionNumber: index + 1,
          date,
          // A backdated start shouldn't send a burst of reminders.
          needsReminder: date >= args.today,
        });
      }
      await recordAudit(ctx, {
        projectId,
        actorId: ctx.userId,
        entity: "assignment",
        entityId: assignmentId,
        summary: `Assigned ${mentor.name} on "${guide.title}" from ${args.startDate}`,
      });
    }
    return subjects.length;
  },
});

/** Takes it off the mentor's screen. Its logs stay. */
export const end = adminMutation({
  args: { assignmentId: v.id("mentorAssignments") },
  returns: v.null(),
  handler: async (ctx, { assignmentId }) => {
    const assignment = inProject(
      await ctx.db.get(assignmentId),
      ctx.project._id,
      "Assignment",
    );
    await ctx.db.patch(assignmentId, { endedAt: Date.now() });
    for (const row of await scheduleOf(ctx, assignmentId)) {
      if (row.needsReminder) {
        await ctx.db.patch(row._id, { needsReminder: false });
      }
    }
    const mentor = await ctx.db.get(assignment.mentorId);
    await recordAudit(ctx, {
      projectId: assignment.projectId,
      actorId: ctx.userId,
      entity: "assignment",
      entityId: assignmentId,
      summary: `Ended ${mentor?.name ?? "a mentor"}'s assignment`,
    });
    return null;
  },
});

export const moveSession = portalMutation({
  args: { sessionId: v.id("mentorAssignmentSessions"), date: v.string() },
  returns: v.null(),
  handler: async (ctx, { sessionId, date }) => {
    const row = inProject(
      await ctx.db.get(sessionId),
      ctx.project._id,
      "Session",
    );
    if (!ctx.isAdmin && ctx.mentor?._id !== row.mentorId) {
      throw new ConvexError("You can only move your own sessions");
    }
    if (!isIsoDate(date)) {
      throw new ConvexError("Choose a valid date");
    }
    await ctx.db.patch(sessionId, { date });
    await recordAudit(ctx, {
      projectId: row.projectId,
      actorId: ctx.userId,
      entity: "assignment",
      entityId: row.assignmentId,
      summary: `Moved session ${row.sessionNumber} from ${row.date} to ${date}`,
    });
    return null;
  },
});

/** What the mentor should do next: this week's sessions and anything unlogged. */
export const myHome = mentorQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const assignments = (
      await ctx.db
        .query("mentorAssignments")
        .withIndex("by_mentor", (q) => q.eq("mentorId", ctx.mentor._id))
        .collect()
    ).filter((a) => !a.endedAt);

    const sessions = [];
    const summaries = [];
    for (const assignment of assignments) {
      const [guide, subject, rows] = await Promise.all([
        ctx.db.get(assignment.guideId),
        subjectOf(ctx, assignment),
        scheduleOf(ctx, assignment._id),
      ]);
      const week = currentWeek(assignment.startDate, today, rows.length);
      summaries.push({
        id: assignment._id,
        subject: subject.name,
        guideTitle: guide?.title ?? "Guide",
        week,
        totalWeeks: rows.length,
      });
      for (const row of rows) {
        if (row.sessionNumber !== week && row.date >= today) continue;
        const logged = (await logFor(ctx, row._id)) !== null;
        if (row.sessionNumber !== week && logged) continue;
        sessions.push({
          id: row._id,
          assignmentId: assignment._id,
          subject: subject.name,
          guideTitle: guide?.title ?? "Guide",
          sessionNumber: row.sessionNumber,
          date: row.date,
          logged,
          overdue: !logged && row.date < today,
        });
      }
    }
    sessions.sort((a, b) => a.date.localeCompare(b.date));
    return { sessions, assignments: summaries };
  },
});

/** One assignment's guide for a week. Null means no access (FR-1.2). */
export const view = portalQuery({
  args: {
    assignmentId: v.id("mentorAssignments"),
    week: v.optional(v.number()),
    today: v.string(),
  },
  handler: async (ctx, { assignmentId, week, today }) => {
    const assignment = await ctx.db.get(assignmentId);
    if (assignment?.projectId !== ctx.project._id) {
      return null;
    }
    const isOwner = ctx.mentor?._id === assignment.mentorId;
    if (!ctx.isAdmin && (!isOwner || assignment.endedAt)) {
      return null;
    }
    const [guide, subject, rows, content] = await Promise.all([
      ctx.db.get(assignment.guideId),
      subjectOf(ctx, assignment),
      scheduleOf(ctx, assignmentId),
      guideSessions(ctx, assignment.guideId),
    ]);
    const thisWeek = currentWeek(assignment.startDate, today, rows.length);
    const selected =
      week !== undefined && week >= 1 && week <= rows.length ? week : thisWeek;
    const schedule = await Promise.all(
      rows.map(async (row) => ({
        id: row._id,
        sessionNumber: row.sessionNumber,
        date: row.date,
        logged: (await logFor(ctx, row._id)) !== null,
      })),
    );
    return {
      subject,
      guideTitle: guide?.title ?? "Guide",
      thisWeek,
      selected,
      isOwner,
      schedule,
      content: content.find((c) => c.sessionNumber === selected) ?? null,
    };
  },
});
