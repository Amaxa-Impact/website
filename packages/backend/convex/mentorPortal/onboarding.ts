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
import { quizQuestionValidator, trackValidator } from "./validators";

const MAX_QUIZ_QUESTIONS = 5;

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

const moduleFields = {
  title: v.string(),
  tracks: v.array(trackValidator),
  body: v.optional(v.string()),
  videoUrl: v.optional(v.string()),
  isRecording: v.optional(v.boolean()),
  linkUrl: v.optional(v.string()),
  fileStorageId: v.optional(v.id("_storage")),
  fileName: v.optional(v.string()),
  quiz: v.optional(v.array(quizQuestionValidator)),
};

interface ModuleInput {
  title: string;
  tracks: Doc<"mentorOnboardingModules">["tracks"];
  body?: string;
  videoUrl?: string;
  isRecording?: boolean;
  linkUrl?: string;
  fileStorageId?: Id<"_storage">;
  fileName?: string;
  quiz?: Doc<"mentorOnboardingModules">["quiz"];
}

type QuizInput = NonNullable<ModuleInput["quiz"]>;

/**
 * Tidies a knowledge check before it is saved. The editor sends the answers box
 * split on newlines, so a trailing Enter or a blank line arrives as an empty
 * answer; those are dropped (and the correct answer follows its text to its new
 * position) rather than rejecting the whole check. Spaces around the question
 * and answers are trimmed. What is left must still make sense, and the message
 * says which question is the problem.
 */
function cleanQuiz(quiz: QuizInput | undefined): QuizInput | undefined {
  if (!quiz?.length) {
    return undefined;
  }
  if (quiz.length > MAX_QUIZ_QUESTIONS) {
    throw new ConvexError(
      `A check can have up to ${MAX_QUIZ_QUESTIONS} questions`,
    );
  }
  return quiz.map((q, index) => {
    const number = index + 1;
    const question = q.question.trim();
    if (question === "") {
      throw new ConvexError(`Question ${number} needs some text`);
    }

    const options: string[] = [];
    let correctIndex = -1;
    q.options.forEach((option, position) => {
      const text = option.trim();
      if (text === "") {
        return;
      }
      if (position === q.correctIndex) {
        correctIndex = options.length;
      }
      options.push(text);
    });

    if (options.length < 2) {
      throw new ConvexError(`Question ${number} needs at least 2 answers`);
    }
    if (correctIndex === -1) {
      throw new ConvexError(`Question ${number} needs a correct answer`);
    }
    return { question, options, correctIndex };
  });
}

function cleanModule(input: ModuleInput) {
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
  if (body === "" && !videoUrl && !linkUrl && !input.fileStorageId) {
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
  };
}

export const generateUploadUrl = adminMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

export const listAdmin = adminQuery({
  args: {},
  handler: async (ctx) => {
    const modules = await ctx.db
      .query("mentorOnboardingModules")
      .withIndex("by_project", (q) => q.eq("projectId", ctx.project._id))
      .collect();
    return modules.sort((a, b) => a.order - b.order);
  },
});

export const save = adminMutation({
  args: {
    moduleId: v.optional(v.id("mentorOnboardingModules")),
    ...moduleFields,
  },
  returns: v.id("mentorOnboardingModules"),
  handler: async (ctx, { moduleId, ...input }) => {
    const fields = cleanModule(input);
    if (moduleId) {
      inProject(await ctx.db.get(moduleId), ctx.project._id, "Module");
      await ctx.db.patch(moduleId, fields);
      return moduleId;
    }
    const existing = await ctx.db
      .query("mentorOnboardingModules")
      .withIndex("by_project", (q) => q.eq("projectId", ctx.project._id))
      .collect();
    return await ctx.db.insert("mentorOnboardingModules", {
      projectId: ctx.project._id,
      order: Math.max(0, ...existing.map((m) => m.order)) + 1,
      ...fields,
    });
  },
});

export const reorder = adminMutation({
  args: { moduleIds: v.array(v.id("mentorOnboardingModules")) },
  returns: v.null(),
  handler: async (ctx, { moduleIds }) => {
    for (const [index, id] of moduleIds.entries()) {
      inProject(await ctx.db.get(id), ctx.project._id, "Module");
      await ctx.db.patch(id, { order: index + 1 });
    }
    return null;
  },
});

export const setRetired = adminMutation({
  args: { moduleId: v.id("mentorOnboardingModules"), retired: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { moduleId, retired }) => {
    inProject(await ctx.db.get(moduleId), ctx.project._id, "Module");
    await ctx.db.patch(moduleId, {
      retiredAt: retired ? Date.now() : undefined,
    });
    return null;
  },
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
      ctx.db
        .query("mentorOnboardingModules")
        .withIndex("by_project", (q) => q.eq("projectId", ctx.project._id))
        .collect(),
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
      ctx.db
        .query("mentorOnboardingModules")
        .withIndex("by_project", (q) => q.eq("projectId", ctx.project._id))
        .collect(),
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
  if (mod?.projectId !== ctx.project._id) {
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
