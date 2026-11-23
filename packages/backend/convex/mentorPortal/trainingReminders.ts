import type { Id } from "../_generated/dataModel";
import type { ReminderKind } from "./trainingRules";
import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";
import { modulesForProject } from "./trainingModules";
import { todayUtc, trainingFor } from "./trainingProgress";
import { remindersFor } from "./trainingRules";

/**
 * Daily: one email per mentor listing the training that is due soon, overdue or
 * live within a day. Each kind is sent at most once per mentor and session
 * (remembered in `trainingReminders`), so running twice, or every hour, never
 * repeats an email.
 */
export const sendDue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = todayUtc();
    const now = Date.now();
    const mentors = (await ctx.db.query("mentors").collect()).filter(
      (m) => m.status === "active" && !m.remindersOff,
    );

    for (const mentor of mentors) {
      const project = await ctx.db.get(mentor.projectId);
      if (project?.programId === undefined) continue;
      const [program, workspace, settings, modules, sentBefore] =
        await Promise.all([
          ctx.db.get(project.programId),
          ctx.db.get(project.workspaceId as Id<"workspaces">),
          ctx.db
            .query("mentorPortalSettings")
            .withIndex("by_project", (q) => q.eq("projectId", project._id))
            .unique(),
          modulesForProject(ctx, project),
          ctx.db
            .query("trainingReminders")
            .withIndex("by_mentor_and_module", (q) =>
              q.eq("mentorId", mentor._id),
            )
            .collect(),
        ]);
      if (!workspace) continue;
      const already = new Set(sentBefore.map((r) => `${r.moduleId}:${r.kind}`));
      const sessions = await trainingFor(
        ctx,
        mentor,
        modules,
        program?.startDate,
      );

      const items: { title: string; kind: ReminderKind; when: string }[] = [];
      const record: {
        moduleId: Id<"mentorOnboardingModules">;
        kind: ReminderKind;
      }[] = [];
      for (const s of sessions) {
        const kinds = remindersFor({
          done: s.done,
          locked: s.locked,
          required: s.required,
          dueDate: s.dueDate,
          today,
          startsAt: s.module.live?.startsAt ?? null,
          now,
        });
        for (const kind of kinds) {
          if (already.has(`${s.module._id}:${kind}`)) continue;
          record.push({ moduleId: s.module._id, kind });
          items.push({
            title: s.module.title,
            kind,
            when:
              kind === "live_soon"
                ? new Date(s.module.live?.startsAt ?? now).toISOString()
                : (s.dueDate ?? ""),
          });
        }
      }
      if (items.length === 0) continue;
      for (const r of record) {
        await ctx.db.insert("trainingReminders", {
          mentorId: mentor._id,
          moduleId: r.moduleId,
          kind: r.kind,
          sentAt: now,
        });
      }
      await ctx.scheduler.runAfter(
        0,
        internal.mentorPortal.email.sendTrainingReminder,
        {
          to: mentor.email,
          mentorName: mentor.name,
          orgName: settings?.orgName ?? project.name,
          logoUrl: settings?.logoStorageId
            ? ((await ctx.storage.getUrl(settings.logoStorageId)) ?? undefined)
            : undefined,
          items,
          trainingPath: `/${workspace.slug}/team/${project._id}/mentor-portal/onboarding`,
        },
      );
    }
    return null;
  },
});
