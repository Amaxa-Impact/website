import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { mutation, query } from "../_generated/server";
import { mentorCovers } from "./access";
import {
  CONTRACT_MILESTONE,
  setContractSigned,
  teamReadiness,
} from "./readiness";
import { requireLibraryAdmin } from "./trainingHub";
import { finalizeIfReady, todayUtc } from "./trainingProgress";
import { dueDateFor, isOverdue } from "./trainingRules";

/**
 * What a program's admins do with mentors' training: review homework, mark who
 * came to live sessions, see how each session is doing, and see which teams are
 * ready or falling behind. All of it is per program and for organization admins.
 */

type Ctx = Pick<QueryCtx, "db">;

async function libraryOf(ctx: Ctx, programId: Id<"programs">) {
  const modules = await ctx.db
    .query("mentorOnboardingModules")
    .withIndex("by_program", (q) => q.eq("programId", programId))
    .collect();
  return modules.sort((a, b) => a.order - b.order);
}

/** The program's teams and their active mentors. */
async function teamsAndMentors(ctx: Ctx, programId: Id<"programs">) {
  const projects = await ctx.db
    .query("projects")
    .withIndex("by_programId", (q) => q.eq("programId", programId))
    .collect();
  projects.sort((a, b) => a.name.localeCompare(b.name));
  const mentors: (Doc<"mentors"> & { teamName: string })[] = [];
  for (const project of projects) {
    const rows = await ctx.db
      .query("mentors")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .collect();
    for (const mentor of rows) {
      if (mentor.status === "active") {
        mentors.push({ ...mentor, teamName: project.name });
      }
    }
  }
  mentors.sort(
    (a, b) =>
      a.teamName.localeCompare(b.teamName) || a.name.localeCompare(b.name),
  );
  return { projects, mentors };
}

async function moduleOf(
  ctx: Ctx,
  programId: Id<"programs">,
  moduleId: Id<"mentorOnboardingModules">,
) {
  const mod = await ctx.db.get(moduleId);
  if (mod?.programId !== programId) {
    throw new ConvexError("Module not found");
  }
  return mod;
}

// ---- Homework review -------------------------------------------------------

export const submissions = query({
  args: { programId: v.id("programs") },
  handler: async (ctx, { programId }) => {
    await requireLibraryAdmin(ctx, programId);
    const [modules, { projects, mentors }] = await Promise.all([
      libraryOf(ctx, programId),
      teamsAndMentors(ctx, programId),
    ]);
    const teamNames = new Map(projects.map((p) => [p._id, p.name]));
    const mentorNames = new Map(mentors.map((m) => [m._id, m.name]));
    const rows = [];
    for (const mod of modules) {
      const found = await ctx.db
        .query("mentorOnboardingSubmissions")
        .withIndex("by_module", (q) => q.eq("moduleId", mod._id))
        .collect();
      for (const s of found) {
        const name = mentorNames.get(s.mentorId);
        if (name === undefined) continue; // removed mentor
        rows.push({
          id: s._id,
          moduleId: mod._id,
          moduleTitle: mod.title,
          mentorName: name,
          teamName: teamNames.get(s.projectId) ?? "",
          kind: mod.assignment?.kind ?? "text",
          text: s.text ?? null,
          url: s.url ?? null,
          fileName: s.fileName ?? null,
          fileUrl: s.storageId ? await ctx.storage.getUrl(s.storageId) : null,
          status: s.status,
          feedback: s.feedback ?? null,
          submittedAt: s.submittedAt,
          reviewedAt: s.reviewedAt ?? null,
        });
      }
    }
    // Waiting ones first (oldest first), then the rest (newest first).
    return rows.sort((a, b) => {
      const aWaiting = a.status === "submitted";
      const bWaiting = b.status === "submitted";
      if (aWaiting !== bWaiting) return aWaiting ? -1 : 1;
      return aWaiting
        ? a.submittedAt - b.submittedAt
        : b.submittedAt - a.submittedAt;
    });
  },
});

export const reviewSubmission = mutation({
  args: {
    programId: v.id("programs"),
    submissionId: v.id("mentorOnboardingSubmissions"),
    status: v.union(v.literal("reviewed"), v.literal("needs_changes")),
    feedback: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { programId, submissionId, status, feedback }) => {
    await requireLibraryAdmin(ctx, programId);
    const submission = await ctx.db.get(submissionId);
    const mod = submission ? await ctx.db.get(submission.moduleId) : null;
    if (!submission || mod?.programId !== programId) {
      throw new ConvexError("Submission not found");
    }
    const note = feedback?.trim();
    if (status === "needs_changes" && !note) {
      throw new ConvexError("Say what needs to change (feedback is required)");
    }
    await ctx.db.patch(submissionId, {
      status,
      feedback: note === "" ? undefined : note,
      reviewedAt: Date.now(),
    });
    const mentor = await ctx.db.get(submission.mentorId);
    if (mentor?.status === "active") {
      await finalizeIfReady(ctx, mentor, mod);
    }
    return null;
  },
});

// ---- Live session attendance ----------------------------------------------

export const attendanceSheet = query({
  args: {
    programId: v.id("programs"),
    moduleId: v.id("mentorOnboardingModules"),
  },
  handler: async (ctx, { programId, moduleId }) => {
    await requireLibraryAdmin(ctx, programId);
    const mod = await moduleOf(ctx, programId, moduleId);
    const { mentors } = await teamsAndMentors(ctx, programId);
    const records = await ctx.db
      .query("mentorSessionAttendance")
      .withIndex("by_module", (q) => q.eq("moduleId", moduleId))
      .collect();
    const byMentor = new Map(records.map((r) => [r.mentorId, r]));
    return {
      title: mod.title,
      startsAt: mod.live?.startsAt ?? null,
      mentors: mentors.map((m) => ({
        mentorId: m._id,
        name: m.name,
        teamName: m.teamName,
        attended: byMentor.get(m._id)?.attended ?? false,
        watchedRecording: byMentor.get(m._id)?.watchedRecordingAt !== undefined,
      })),
    };
  },
});

export const markAttendance = mutation({
  args: {
    programId: v.id("programs"),
    moduleId: v.id("mentorOnboardingModules"),
    mentorId: v.id("mentors"),
    attended: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, { programId, moduleId, mentorId, attended }) => {
    await requireLibraryAdmin(ctx, programId);
    const mod = await moduleOf(ctx, programId, moduleId);
    if (mod.kind !== "live") {
      throw new ConvexError("This is not a live session");
    }
    const { mentors } = await teamsAndMentors(ctx, programId);
    const mentor = mentors.find((m) => m._id === mentorId);
    if (!mentor) {
      throw new ConvexError("Mentor not found");
    }
    const existing = await ctx.db
      .query("mentorSessionAttendance")
      .withIndex("by_mentor_and_module", (q) =>
        q.eq("mentorId", mentorId).eq("moduleId", moduleId),
      )
      .unique();
    const record = { attended, markedAt: Date.now() };
    if (existing) {
      await ctx.db.patch(existing._id, record);
    } else {
      await ctx.db.insert("mentorSessionAttendance", {
        projectId: mentor.projectId,
        moduleId,
        mentorId,
        ...record,
      });
    }
    await finalizeIfReady(ctx, mentor, mod);
    return null;
  },
});

// ---- How each session is doing ---------------------------------------------

const round = (n: number) => Math.round(n * 100) / 100;

export const insights = query({
  args: { programId: v.id("programs") },
  handler: async (ctx, { programId }) => {
    await requireLibraryAdmin(ctx, programId);
    const program = await ctx.db.get(programId);
    const today = todayUtc();
    const [modules, { mentors }] = await Promise.all([
      libraryOf(ctx, programId),
      teamsAndMentors(ctx, programId),
    ]);
    const activeIds = new Set(mentors.map((m) => m._id));

    return await Promise.all(
      modules.map(async (mod) => {
        const [completions, attempts, feedback, homework] = await Promise.all([
          ctx.db
            .query("mentorOnboardingCompletions")
            .withIndex("by_module", (q) => q.eq("moduleId", mod._id))
            .collect(),
          ctx.db
            .query("mentorQuizAttempts")
            .withIndex("by_module", (q) => q.eq("moduleId", mod._id))
            .collect(),
          ctx.db
            .query("mentorTrainingFeedback")
            .withIndex("by_module", (q) => q.eq("moduleId", mod._id))
            .collect(),
          ctx.db
            .query("mentorOnboardingSubmissions")
            .withIndex("by_module", (q) => q.eq("moduleId", mod._id))
            .collect(),
        ]);
        const eligible = mentors.filter((m) =>
          mod.tracks.some((track) => mentorCovers(m.mentorType, track)),
        );
        const eligibleIds = new Set(eligible.map((m) => m._id));
        const doneIds = new Set(
          completions
            .filter((c) => activeIds.has(c.mentorId))
            .map((c) => c.mentorId),
        );
        const due = dueDateFor(mod, program?.startDate);
        const liveAttempts = attempts.filter((a) => activeIds.has(a.mentorId));
        const ratings = feedback.filter((f) => activeIds.has(f.mentorId));
        const liveHomework = homework.filter((h) => activeIds.has(h.mentorId));
        return {
          moduleId: mod._id,
          title: mod.title,
          mentors: eligible.length,
          completed: [...doneIds].filter((id) => eligibleIds.has(id)).length,
          overdue: eligible.filter(
            (m) => !doneIds.has(m._id) && isOverdue(due, today, false),
          ).length,
          ratingAverage:
            ratings.length === 0
              ? null
              : round(
                  ratings.reduce((sum, f) => sum + f.rating, 0) /
                    ratings.length,
                ),
          ratingCount: ratings.length,
          // Comments are shown without names so people can be candid.
          comments: ratings.flatMap((f) =>
            f.comment ? [{ rating: f.rating, comment: f.comment }] : [],
          ),
          attempts: liveAttempts.length,
          passRate:
            liveAttempts.length === 0
              ? null
              : round(
                  liveAttempts.filter((a) => a.passed).length /
                    liveAttempts.length,
                ),
          questions: (mod.quiz ?? []).map((q, i) => ({
            number: i + 1,
            question: q.question,
            missRate:
              liveAttempts.length === 0
                ? 0
                : round(
                    liveAttempts.filter((a) => a.missed.includes(i)).length /
                      liveAttempts.length,
                  ),
          })),
          homeworkSubmitted: liveHomework.length,
          homeworkAwaitingReview: liveHomework.filter(
            (h) => h.status === "submitted",
          ).length,
        };
      }),
    );
  },
});

// ---- Team readiness --------------------------------------------------------

export const readiness = query({
  args: { programId: v.id("programs") },
  handler: async (ctx, { programId }) => {
    await requireLibraryAdmin(ctx, programId);
    const program = await ctx.db.get(programId);
    const { projects } = await teamsAndMentors(ctx, programId);
    return await Promise.all(
      projects.map(async (project) => ({
        projectId: project._id,
        teamName: project.name,
        ...(await teamReadiness(ctx, project, program?.startDate)),
      })),
    );
  },
});

export const setMilestone = mutation({
  args: {
    programId: v.id("programs"),
    projectId: v.id("projects"),
    key: v.string(),
    done: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx: MutationCtx, { programId, projectId, key, done }) => {
    await requireLibraryAdmin(ctx, programId);
    if (key !== CONTRACT_MILESTONE) {
      throw new ConvexError("Unknown milestone");
    }
    const project = await ctx.db.get(projectId);
    if (project?.programId !== programId) {
      throw new ConvexError("Team not found");
    }
    await setContractSigned(ctx, projectId, done);
    return null;
  },
});
