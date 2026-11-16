import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";
import { reminderCutoff, todayUtc } from "./schedule";

const BATCH = 100;

/** Hourly: at most one reminder for a session still without a log. */
export const sendDue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = reminderCutoff(todayUtc(Date.now()));
    const due = await ctx.db
      .query("mentorAssignmentSessions")
      .withIndex("by_needsReminder_and_date", (q) =>
        q.eq("needsReminder", true).lte("date", cutoff),
      )
      .take(BATCH);

    for (const session of due) {
      await ctx.db.patch(session._id, { needsReminder: false });
      const [mentor, assignment, log, project, settings] = await Promise.all([
        ctx.db.get(session.mentorId),
        ctx.db.get(session.assignmentId),
        ctx.db
          .query("mentorSessionLogs")
          .withIndex("by_assignmentSession", (q) =>
            q.eq("assignmentSessionId", session._id),
          )
          .first(),
        ctx.db.get(session.projectId),
        ctx.db
          .query("mentorPortalSettings")
          .withIndex("by_project", (q) => q.eq("projectId", session.projectId))
          .unique(),
      ]);
      if (
        log ||
        !project ||
        assignment?.endedAt !== undefined ||
        mentor?.status !== "active" ||
        mentor.remindersOff
      ) {
        continue;
      }
      const workspace = await ctx.db.get(
        project.workspaceId as Id<"workspaces">,
      );
      if (!workspace) continue;
      await ctx.scheduler.runAfter(
        0,
        internal.mentorPortal.email.sendReminder,
        {
          to: mentor.email,
          mentorName: mentor.name,
          orgName: settings?.orgName ?? project.name,
          logoUrl: settings?.logoStorageId
            ? ((await ctx.storage.getUrl(settings.logoStorageId)) ?? undefined)
            : undefined,
          sessionNumber: session.sessionNumber,
          sessionDate: session.date,
          logPath: `/${workspace.slug}/project/${project._id}/mentor-portal/log/${session._id}`,
        },
      );
    }
    return null;
  },
});
