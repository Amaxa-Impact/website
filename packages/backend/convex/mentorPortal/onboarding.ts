import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { QuizAnswer, QuizQuestion } from "./trainingRules";
import {
  adminMutation,
  adminQuery,
  assertWebUrl,
  inProject,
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
  moduleBelongsToProject,
  modulesForMentor,
  modulesForProject,
} from "./trainingModules";
import {
  acknowledgedVersion,
  bestResult,
  finalizeIfReady,
  mentorSessions,
  programStartOf,
  todayUtc,
} from "./trainingProgress";
import {
  daysUntil,
  presentationOrder,
  quizPassed,
  scoreQuiz,
} from "./trainingRules";
import {
  assignmentValidator,
  liveSessionValidator,
  quizAnswerValidator,
  quizQuestionValidator,
  resourceValidator,
  trackValidator,
} from "./validators";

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

type MentorCtx = Pick<QueryCtx, "db"> & {
  project: Doc<"projects">;
  mentor: Doc<"mentors">;
};

const viewsFor = mentorSessions;

export const myChecklist = mentorQuery({
  args: {},
  handler: async (ctx) => {
    const views = await viewsFor(ctx);
    const required = views.filter((v) => v.required);
    const next = views.find((v) => v.required && !v.done && !v.locked);
    const programStart = await programStartOf(ctx, ctx.project);
    const untilStart =
      programStart === undefined ? null : daysUntil(programStart, todayUtc());
    return {
      programStart: programStart ?? null,
      daysToStart: untilStart !== null && untilStart > 0 ? untilStart : null,
      modules: views.map((v) => ({
        id: v.module._id,
        title: v.module.title,
        done: v.done,
        hasCheck: (v.module.quiz?.length ?? 0) > 0,
        isRecording: v.module.isRecording ?? false,
        kind: v.module.kind ?? "self_paced",
        required: v.required,
        estimatedMinutes: v.module.estimatedMinutes ?? null,
        dueDate: v.dueDate,
        overdue: v.overdue,
        locked: v.locked,
        blockedBy: v.blockedBy,
        startsAt: v.module.live?.startsAt ?? null,
        joinUrl: v.module.live?.joinUrl ?? null,
        missing: v.missing,
        homework: v.state.submission?.status ?? null,
      })),
      done: views.filter((v) => v.done).length,
      total: views.length,
      requiredDone: required.filter((v) => v.done).length,
      requiredTotal: required.length,
      overdueCount: views.filter((v) => v.overdue).length,
      nextUpId: next?.module._id ?? null,
      nextUpTitle: next?.module.title ?? null,
    };
  },
});

/** A session this mentor may work on, or an error. Locked ones are refused. */
async function workableSession(
  ctx: MentorCtx,
  moduleId: Id<"mentorOnboardingModules">,
) {
  const found = (await viewsFor(ctx)).find((v) => v.module._id === moduleId);
  if (!found || !moduleBelongsToProject(found.module, ctx.project)) {
    throw new ConvexError("Module not found");
  }
  if (found.locked) {
    throw new ConvexError(
      `Finish "${found.blockedBy ?? "the previous session"}" first`,
    );
  }
  return found;
}

async function policiesOn(ctx: MentorCtx, mod: Doc<"mentorOnboardingModules">) {
  const rows = [];
  for (const policyId of mod.policyIds ?? []) {
    const policy = await ctx.db.get(policyId);
    if (!policy || policy.retiredAt) continue;
    const seen = await acknowledgedVersion(ctx, ctx.mentor._id, policyId);
    rows.push({
      id: policy._id,
      title: policy.title,
      body: policy.body,
      version: policy.version,
      changeNote: policy.changeNote ?? null,
      acknowledged: seen !== null && seen >= policy.version,
    });
  }
  return rows;
}

/** Module content for a mentor. Null when it isn't theirs to see. */
export const getModule = mentorQuery({
  args: { moduleId: v.id("mentorOnboardingModules") },
  handler: async (ctx, { moduleId }) => {
    const view = (await viewsFor(ctx)).find((x) => x.module._id === moduleId);
    if (!view || !moduleBelongsToProject(view.module, ctx.project)) {
      return null;
    }
    const { module: mod, state } = view;
    const best = bestResult(state);
    const submission = state.submission;
    const open = !view.locked;
    return {
      id: mod._id,
      title: mod.title,
      locked: view.locked,
      blockedBy: view.blockedBy,
      kind: mod.kind ?? "self_paced",
      required: view.required,
      estimatedMinutes: mod.estimatedMinutes ?? null,
      dueDate: view.dueDate,
      overdue: view.overdue,
      missing: view.missing,
      body: open ? (mod.body ?? null) : null,
      videoUrl: open ? (mod.videoUrl ?? null) : null,
      isRecording: mod.isRecording ?? false,
      linkUrl: open ? (mod.linkUrl ?? null) : null,
      fileName: open ? (mod.fileName ?? null) : null,
      fileUrl:
        open && mod.fileStorageId
          ? await ctx.storage.getUrl(mod.fileStorageId)
          : null,
      resources: open ? (mod.resources ?? []) : [],
      live: open ? (mod.live ?? null) : null,
      // Answers stay on the server until the mentor submits.
      quiz: open
        ? (mod.quiz ?? []).map((q, i) => {
            const type = q.type ?? "single";
            const shown =
              type === "order"
                ? presentationOrder(
                    q.options.length,
                    `${ctx.mentor._id}:${mod._id}:${i}`,
                  )
                : q.options.map((_, index) => index);
            return {
              question: q.question,
              scenario: q.scenario ?? null,
              type,
              options: shown.map((index) => q.options[index] ?? ""),
              optionIndexes: shown,
            };
          })
        : [],
      passMarkPercent: mod.passMarkPercent ?? null,
      attempts: state.attempts.length,
      assignment: open ? (mod.assignment ?? null) : null,
      submission: submission
        ? {
            text: submission.text ?? null,
            url: submission.url ?? null,
            fileName: submission.fileName ?? null,
            fileUrl: submission.storageId
              ? await ctx.storage.getUrl(submission.storageId)
              : null,
            status: submission.status,
            feedback: submission.feedback ?? null,
            submittedAt: submission.submittedAt,
          }
        : null,
      policies: open ? await policiesOn(ctx, mod) : [],
      signOffStatement: open ? (mod.signOffStatement ?? null) : null,
      signedOff: state.signoff
        ? {
            typedName: state.signoff.typedName,
            signedAt: state.signoff.signedAt,
          }
        : null,
      attendance: {
        attended: state.attendance?.attended ?? false,
        watchedRecording: state.attendance?.watchedRecordingAt !== undefined,
      },
      feedback: state.feedback
        ? {
            rating: state.feedback.rating,
            comment: state.feedback.comment ?? null,
          }
        : null,
      completedAt: state.completion?.completedAt ?? null,
      quizScore: best?.score ?? null,
      quizTotal: best?.total ?? null,
    };
  },
});

export const markComplete = mentorMutation({
  args: { moduleId: v.id("mentorOnboardingModules") },
  returns: v.null(),
  handler: async (ctx, { moduleId }) => {
    const found = await workableSession(ctx, moduleId);
    if (found.done) return null;
    if (found.missing.length > 0) {
      throw new ConvexError(
        `To finish this session, ${found.missing.join(", ")}`,
      );
    }
    await ctx.db.insert("mentorOnboardingCompletions", {
      projectId: ctx.project._id,
      moduleId,
      mentorId: ctx.mentor._id,
      completedAt: Date.now(),
    });
    return null;
  },
});

const checkResultValidator = v.object({
  score: v.number(),
  total: v.number(),
  passed: v.boolean(),
  completed: v.boolean(),
  results: v.array(
    v.object({ correct: v.boolean(), explanation: v.optional(v.string()) }),
  ),
  // The right answers, shown only once the check is passed.
  answerKey: v.optional(v.array(quizAnswerValidator)),
});

function checkAnswers(quiz: QuizQuestion[], answers: QuizAnswer[]) {
  quiz.forEach((q, i) => {
    const answer = answers[i];
    const type = q.type ?? "single";
    const valid =
      type === "single"
        ? typeof answer === "number" &&
          Number.isInteger(answer) &&
          answer >= 0 &&
          answer < q.options.length
        : Array.isArray(answer) &&
          answer.every(
            (n) => Number.isInteger(n) && n >= 0 && n < q.options.length,
          ) &&
          new Set(answer).size === answer.length &&
          (type === "multi"
            ? answer.length > 0
            : answer.length === q.options.length);
    if (!valid) {
      throw new ConvexError(
        type === "order"
          ? `Put every item in order (question ${i + 1})`
          : `Answer every question (question ${i + 1})`,
      );
    }
  });
}

export const submitCheck = mentorMutation({
  args: {
    moduleId: v.id("mentorOnboardingModules"),
    answers: v.array(quizAnswerValidator),
  },
  returns: checkResultValidator,
  handler: async (ctx, { moduleId, answers }) => {
    const found = await workableSession(ctx, moduleId);
    const quiz = found.module.quiz ?? [];
    if (quiz.length === 0) {
      throw new ConvexError("This module has no knowledge check");
    }
    if (answers.length !== quiz.length) {
      throw new ConvexError("Answer every question");
    }
    checkAnswers(quiz, answers);

    const { score, total, results } = scoreQuiz(quiz, answers);
    const passed = quizPassed(score, total, found.module.passMarkPercent);
    await ctx.db.insert("mentorQuizAttempts", {
      projectId: ctx.project._id,
      moduleId,
      mentorId: ctx.mentor._id,
      score,
      total,
      passed,
      missed: results.flatMap((ok, i) => (ok ? [] : [i])),
      attemptedAt: Date.now(),
    });
    const completed = await finalizeIfReady(ctx, ctx.mentor, found.module);
    return {
      score,
      total,
      passed,
      completed,
      results: quiz.map((q, i) => ({
        correct: results[i] ?? false,
        ...(q.explanation ? { explanation: q.explanation } : {}),
      })),
      ...(passed ? { answerKey: quiz.map(answerKeyOf) } : {}),
    };
  },
});

function answerKeyOf(q: QuizQuestion): QuizAnswer {
  switch (q.type ?? "single") {
    case "single":
      return q.correctIndex;
    case "multi":
      return q.correctIndexes ?? [q.correctIndex];
    case "order":
      return q.correctOrder ?? [];
  }
}

const MAX_HOMEWORK_TEXT = 10_000;

export const generateSubmissionUploadUrl = mentorMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

export const submitHomework = mentorMutation({
  args: {
    moduleId: v.id("mentorOnboardingModules"),
    text: v.optional(v.string()),
    url: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    fileName: v.optional(v.string()),
  },
  returns: v.object({ completed: v.boolean() }),
  handler: async (ctx, { moduleId, text, url, storageId, fileName }) => {
    const found = await workableSession(ctx, moduleId);
    const assignment = found.module.assignment;
    if (!assignment) {
      throw new ConvexError("This session has no homework");
    }
    const fields: {
      text?: string;
      url?: string;
      storageId?: Id<"_storage">;
      fileName?: string;
    } = {};
    if (assignment.kind === "text") {
      const written = text?.trim() ?? "";
      if (written === "") {
        throw new ConvexError("Write your answer before submitting");
      }
      if (written.length > MAX_HOMEWORK_TEXT) {
        throw new ConvexError("Your answer is too long");
      }
      fields.text = written;
    } else if (assignment.kind === "link") {
      if (!url?.trim()) {
        throw new ConvexError("Add a link to submit");
      }
      fields.url = assertWebUrl(url, "Link");
    } else {
      if (!storageId) {
        throw new ConvexError("Attach a file to submit");
      }
      if (!(await ctx.db.system.get(storageId))) {
        throw new ConvexError("That file did not upload");
      }
      fields.storageId = storageId;
      const label = fileName?.trim();
      fields.fileName = label === undefined || label === "" ? "File" : label;
    }

    const existing = found.state.submission;
    const record = {
      text: fields.text,
      url: fields.url,
      storageId: fields.storageId,
      fileName: fields.fileName,
      submittedAt: Date.now(),
      status: "submitted" as const,
      feedback: undefined,
      reviewedAt: undefined,
    };
    if (existing) {
      if (existing.storageId && existing.storageId !== fields.storageId) {
        await ctx.storage.delete(existing.storageId);
      }
      await ctx.db.patch(existing._id, record);
    } else {
      await ctx.db.insert("mentorOnboardingSubmissions", {
        projectId: ctx.project._id,
        moduleId,
        mentorId: ctx.mentor._id,
        ...record,
      });
    }
    return { completed: await finalizeIfReady(ctx, ctx.mentor, found.module) };
  },
});

export const signOff = mentorMutation({
  args: { moduleId: v.id("mentorOnboardingModules"), typedName: v.string() },
  returns: v.object({ completed: v.boolean() }),
  handler: async (ctx, { moduleId, typedName }) => {
    const found = await workableSession(ctx, moduleId);
    const statement = found.module.signOffStatement;
    if (!statement) {
      throw new ConvexError("There is nothing to sign in this session");
    }
    const name = requireText(typedName, "Name", 100);
    const record = { typedName: name, statement, signedAt: Date.now() };
    if (found.state.signoff) {
      await ctx.db.patch(found.state.signoff._id, record);
    } else {
      await ctx.db.insert("mentorOnboardingSignoffs", {
        projectId: ctx.project._id,
        moduleId,
        mentorId: ctx.mentor._id,
        ...record,
      });
    }
    return { completed: await finalizeIfReady(ctx, ctx.mentor, found.module) };
  },
});

/** "I watched the recording" stands in for attending the live session. */
export const markRecordingWatched = mentorMutation({
  args: { moduleId: v.id("mentorOnboardingModules") },
  returns: v.object({ completed: v.boolean() }),
  handler: async (ctx, { moduleId }) => {
    const found = await workableSession(ctx, moduleId);
    if (!found.module.videoUrl || !found.module.isRecording) {
      throw new ConvexError("There is no recording for this session");
    }
    const existing = found.state.attendance;
    if (existing) {
      await ctx.db.patch(existing._id, { watchedRecordingAt: Date.now() });
    } else {
      await ctx.db.insert("mentorSessionAttendance", {
        projectId: ctx.project._id,
        moduleId,
        mentorId: ctx.mentor._id,
        attended: false,
        watchedRecordingAt: Date.now(),
      });
    }
    return { completed: await finalizeIfReady(ctx, ctx.mentor, found.module) };
  },
});

export const submitFeedback = mentorMutation({
  args: {
    moduleId: v.id("mentorOnboardingModules"),
    rating: v.number(),
    comment: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { moduleId, rating, comment }) => {
    const found = await workableSession(ctx, moduleId);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new ConvexError("Rating is 1 to 5");
    }
    const text = comment?.trim();
    if (text && text.length > 2000) {
      throw new ConvexError("Comment is too long");
    }
    const record = {
      rating,
      comment: text === "" ? undefined : text,
      updatedAt: Date.now(),
    };
    if (found.state.feedback) {
      await ctx.db.patch(found.state.feedback._id, record);
    } else {
      await ctx.db.insert("mentorTrainingFeedback", {
        projectId: ctx.project._id,
        moduleId,
        mentorId: ctx.mentor._id,
        ...record,
      });
    }
    return null;
  },
});
