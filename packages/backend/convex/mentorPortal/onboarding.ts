import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { MentorType } from "./access";
import {
  adminMutation,
  adminQuery,
  assertWebUrl,
  inProject,
  mentorCovers,
  mentorMutation,
  mentorQuery,
  requireText,
} from "./access";
import {
  cleanAssignment,
  cleanDue,
  cleanEstimatedMinutes,
  cleanLive,
  cleanPassMark,
  cleanQuiz,
  cleanResources,
  cleanSignOff,
} from "./trainingFields";
import {
  assignmentValidator,
  liveSessionValidator,
  quizQuestionValidator,
  resourceValidator,
  trackValidator,
} from "./validators";

/**
 * The modules a mentor sees, in order. A retired module stays only for those
 * who already completed it.
 */
export function modulesForMentor<
  M extends Pick<
    Doc<"mentorOnboardingModules">,
    "_id" | "order" | "retiredAt" | "tracks"
  >,
>(
  modules: M[],
  completed: Set<Id<"mentorOnboardingModules">>,
  type: MentorType,
): M[] {
  return modules
    .filter((m) =>
      m.retiredAt
        ? completed.has(m._id)
        : m.tracks.some((track) => mentorCovers(type, track)),
    )
    .sort((a, b) => a.order - b.order);
}

/**
 * The training modules a team's mentors work through: its program's library.
 * Modules saved on the team itself before training moved to programs still
 * count until a migration hands them to the program, and a team with no
 * program keeps using only its own.
 */
export async function modulesForProject(
  ctx: Pick<QueryCtx, "db">,
  project: Doc<"projects">,
): Promise<Doc<"mentorOnboardingModules">[]> {
  const programId = project.programId;
  const [fromProgram, fromTeam] = await Promise.all([
    programId === undefined
      ? Promise.resolve([])
      : ctx.db
          .query("mentorOnboardingModules")
          .withIndex("by_program", (q) => q.eq("programId", programId))
          .collect(),
    ctx.db
      .query("mentorOnboardingModules")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .collect(),
  ]);
  // A team's own module that already belongs to a program is that program's.
  return [...fromProgram, ...fromTeam.filter((m) => m.programId === undefined)];
}

/** Whether a team's mentors may see this module. */
export function moduleBelongsToProject(
  mod: Doc<"mentorOnboardingModules">,
  project: Doc<"projects">,
): boolean {
  if (mod.programId !== undefined) {
    return mod.programId === project.programId;
  }
  return mod.projectId === project._id;
}

export const moduleFields = {
  title: v.string(),
  tracks: v.array(trackValidator),
  body: v.optional(v.string()),
  videoUrl: v.optional(v.string()),
  isRecording: v.optional(v.boolean()),
  linkUrl: v.optional(v.string()),
  fileStorageId: v.optional(v.id("_storage")),
  fileName: v.optional(v.string()),
  quiz: v.optional(v.array(quizQuestionValidator)),
  kind: v.optional(v.union(v.literal("self_paced"), v.literal("live"))),
  live: v.optional(liveSessionValidator),
  resources: v.optional(v.array(resourceValidator)),
  estimatedMinutes: v.optional(v.number()),
  required: v.optional(v.boolean()),
  dueDate: v.optional(v.string()),
  dueOffsetDays: v.optional(v.number()),
  requiresPrevious: v.optional(v.boolean()),
  assignment: v.optional(assignmentValidator),
  signOffStatement: v.optional(v.string()),
  policyIds: v.optional(v.array(v.id("trainingPolicies"))),
  passMarkPercent: v.optional(v.number()),
};

export type ModuleInput = Pick<
  Doc<"mentorOnboardingModules">,
  | "title"
  | "tracks"
  | "body"
  | "videoUrl"
  | "isRecording"
  | "linkUrl"
  | "fileStorageId"
  | "fileName"
  | "quiz"
  | "kind"
  | "live"
  | "resources"
  | "estimatedMinutes"
  | "required"
  | "dueDate"
  | "dueOffsetDays"
  | "requiresPrevious"
  | "assignment"
  | "signOffStatement"
  | "policyIds"
  | "passMarkPercent"
>;

export function cleanModule(input: ModuleInput) {
  if (input.tracks.length === 0) {
    throw new ConvexError("Choose at least one mentor type");
  }
  const body = input.body?.trim() ?? "";
  const videoUrl = input.videoUrl?.trim()
    ? assertWebUrl(input.videoUrl, "Video link")
    : undefined;
  const linkUrl = input.linkUrl?.trim()
    ? assertWebUrl(input.linkUrl, "Web link")
    : undefined;

  const isLive = input.kind === "live";
  if (isLive && !input.live) {
    throw new ConvexError("A live session needs a start time");
  }
  const live = isLive && input.live ? cleanLive(input.live) : undefined;
  const resources = cleanResources(input.resources);
  if (
    body === "" &&
    !videoUrl &&
    !linkUrl &&
    !input.fileStorageId &&
    !live &&
    !resources
  ) {
    throw new ConvexError("Add text, a video, a file or a link");
  }
  const quiz = cleanQuiz(input.quiz);
  return {
    title: requireText(input.title, "Title"),
    tracks: [...new Set(input.tracks)],
    body: body === "" ? undefined : body,
    videoUrl,
    isRecording: videoUrl ? (input.isRecording ?? false) : undefined,
    linkUrl,
    fileStorageId: input.fileStorageId,
    fileName: input.fileStorageId ? input.fileName : undefined,
    quiz,
    kind: input.kind,
    live,
    resources,
    estimatedMinutes: cleanEstimatedMinutes(input.estimatedMinutes),
    required: input.required,
    ...cleanDue({
      dueDate: input.dueDate,
      dueOffsetDays: input.dueOffsetDays,
    }),
    requiresPrevious: input.requiresPrevious,
    assignment: cleanAssignment(input.assignment),
    signOffStatement: cleanSignOff(input.signOffStatement),
    policyIds: input.policyIds?.length
      ? [...new Set(input.policyIds)]
      : undefined,
    passMarkPercent: cleanPassMark(input.passMarkPercent, quiz !== undefined),
  };
}

export const generateUploadUrl = adminMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

/** One mentor's module-by-module progress and knowledge-check scores. */
export const mentorProgress = adminQuery({
  args: { mentorId: v.id("mentors") },
  handler: async (ctx, { mentorId }) => {
    const mentor = inProject(
      await ctx.db.get(mentorId),
      ctx.project._id,
      "Mentor",
    );
    const [modules, completions] = await Promise.all([
      modulesForProject(ctx, ctx.project),
      ctx.db
        .query("mentorOnboardingCompletions")
        .withIndex("by_mentor", (q) => q.eq("mentorId", mentorId))
        .collect(),
    ]);
    const byModule = new Map(completions.map((c) => [c.moduleId, c]));
    return modulesForMentor(
      modules,
      new Set(byModule.keys()),
      mentor.mentorType,
    ).map((m) => {
      const completion = byModule.get(m._id);
      return {
        id: m._id,
        title: m.title,
        completedAt: completion?.completedAt ?? null,
        quizScore: completion?.quizScore ?? null,
        quizTotal: completion?.quizTotal ?? null,
      };
    });
  },
});

export const myChecklist = mentorQuery({
  args: {},
  handler: async (ctx) => {
    const [modules, completions] = await Promise.all([
      modulesForProject(ctx, ctx.project),
      ctx.db
        .query("mentorOnboardingCompletions")
        .withIndex("by_mentor", (q) => q.eq("mentorId", ctx.mentor._id))
        .collect(),
    ]);
    const done = new Set(completions.map((c) => c.moduleId));
    const visible = modulesForMentor(modules, done, ctx.mentor.mentorType);
    return {
      modules: visible.map((m) => ({
        id: m._id,
        title: m.title,
        done: done.has(m._id),
        hasCheck: (m.quiz?.length ?? 0) > 0,
        isRecording: m.isRecording ?? false,
      })),
      done: visible.filter((m) => done.has(m._id)).length,
      total: visible.length,
    };
  },
});

async function visibleModule(
  ctx: Pick<QueryCtx, "db"> & {
    project: Doc<"projects">;
    mentor: Doc<"mentors">;
  },
  moduleId: Id<"mentorOnboardingModules">,
) {
  const mod = await ctx.db.get(moduleId);
  if (!mod || !moduleBelongsToProject(mod, ctx.project)) {
    return null;
  }
  const completion = await ctx.db
    .query("mentorOnboardingCompletions")
    .withIndex("by_mentor_and_module", (q) =>
      q.eq("mentorId", ctx.mentor._id).eq("moduleId", moduleId),
    )
    .unique();
  const visible =
    modulesForMentor(
      [mod],
      new Set(completion ? [moduleId] : []),
      ctx.mentor.mentorType,
    ).length === 1;
  return visible ? { mod, completion } : null;
}

/** Module content for a mentor. Null when it isn't theirs to see. */
export const getModule = mentorQuery({
  args: { moduleId: v.id("mentorOnboardingModules") },
  handler: async (ctx, { moduleId }) => {
    const found = await visibleModule(ctx, moduleId);
    if (!found) {
      return null;
    }
    const { mod, completion } = found;
    return {
      id: mod._id,
      title: mod.title,
      body: mod.body ?? null,
      videoUrl: mod.videoUrl ?? null,
      isRecording: mod.isRecording ?? false,
      linkUrl: mod.linkUrl ?? null,
      fileName: mod.fileName ?? null,
      fileUrl: mod.fileStorageId
        ? await ctx.storage.getUrl(mod.fileStorageId)
        : null,
      // Answers stay on the server until the mentor submits.
      quiz: (mod.quiz ?? []).map((q) => ({
        question: q.question,
        options: q.options,
      })),
      completedAt: completion?.completedAt ?? null,
      quizScore: completion?.quizScore ?? null,
      quizTotal: completion?.quizTotal ?? null,
    };
  },
});

export const markComplete = mentorMutation({
  args: { moduleId: v.id("mentorOnboardingModules") },
  returns: v.null(),
  handler: async (ctx, { moduleId }) => {
    const found = await visibleModule(ctx, moduleId);
    if (!found) {
      throw new ConvexError("Module not found");
    }
    if ((found.mod.quiz?.length ?? 0) > 0) {
      throw new ConvexError("Submit the knowledge check to finish this module");
    }
    if (!found.completion) {
      await ctx.db.insert("mentorOnboardingCompletions", {
        projectId: ctx.project._id,
        moduleId,
        mentorId: ctx.mentor._id,
        completedAt: Date.now(),
      });
    }
    return null;
  },
});

export const submitCheck = mentorMutation({
  args: {
    moduleId: v.id("mentorOnboardingModules"),
    answers: v.array(v.number()),
  },
  returns: v.object({ score: v.number(), total: v.number() }),
  handler: async (ctx, { moduleId, answers }) => {
    const found = await visibleModule(ctx, moduleId);
    const quiz = found?.mod.quiz ?? [];
    if (!found || quiz.length === 0) {
      throw new ConvexError("This module has no knowledge check");
    }
    if (answers.length !== quiz.length) {
      throw new ConvexError("Answer every question");
    }
    const score = quiz.filter((q, i) => answers[i] === q.correctIndex).length;
    const result = { quizScore: score, quizTotal: quiz.length };
    if (found.completion) {
      await ctx.db.patch(found.completion._id, result);
    } else {
      await ctx.db.insert("mentorOnboardingCompletions", {
        projectId: ctx.project._id,
        moduleId,
        mentorId: ctx.mentor._id,
        completedAt: Date.now(),
        ...result,
      });
    }
    return { score, total: quiz.length };
  },
});
