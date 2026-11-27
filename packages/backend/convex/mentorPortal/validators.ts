import { v } from "convex/values";

export const mentorTypeValidator = v.union(
  v.literal("soft_skills"),
  v.literal("technical"),
  v.literal("both"),
);

/** What a module or guide is for. A "both" mentor sees either track. */
export const trackValidator = v.union(
  v.literal("soft_skills"),
  v.literal("technical"),
);

export const attendanceValidator = v.union(
  v.literal("held"),
  v.literal("missed"),
  v.literal("rescheduled"),
);

export const memberAttendanceValidator = v.object({
  participantId: v.id("participants"),
  present: v.boolean(),
});

export const questionTypeValidator = v.union(
  v.literal("single"),
  v.literal("multi"),
  v.literal("order"),
);

/**
 * One knowledge-check question. `single` (the original kind) has one correct
 * option; `multi` has several (`correctIndexes`); `order` asks for the options
 * in sequence (`correctOrder` lists option positions, first to last). Everything
 * past `correctIndex` is optional so checks saved before these existed still work.
 */
export const quizQuestionValidator = v.object({
  question: v.string(),
  options: v.array(v.string()),
  correctIndex: v.number(),
  type: v.optional(questionTypeValidator),
  correctIndexes: v.optional(v.array(v.number())),
  correctOrder: v.optional(v.array(v.number())),
  explanation: v.optional(v.string()),
  scenario: v.optional(v.string()),
});

/** What a mentor answers: one option, or a list of options / an order. */
export const quizAnswerValidator = v.union(v.number(), v.array(v.number()));

export const resourceValidator = v.object({
  label: v.string(),
  url: v.string(),
});

export const liveSessionValidator = v.object({
  startsAt: v.number(),
  endsAt: v.optional(v.number()),
  joinUrl: v.optional(v.string()),
  location: v.optional(v.string()),
});

export const assignmentValidator = v.object({
  instructions: v.string(),
  kind: v.union(v.literal("text"), v.literal("link"), v.literal("file")),
});

export const logQuestionValidator = v.object({
  id: v.string(),
  label: v.string(),
  kind: v.union(
    v.literal("short_text"),
    v.literal("long_text"),
    v.literal("single_choice"),
    v.literal("scale"),
  ),
  options: v.optional(v.array(v.string())),
});

export const logAnswerValidator = v.object({
  questionId: v.string(),
  label: v.string(),
  value: v.string(),
});

export const channelLinkValidator = v.object({
  label: v.string(),
  url: v.string(),
});

export const guideSessionFields = {
  title: v.string(),
  objectives: v.string(),
  prompts: v.string(),
  resources: v.string(),
  postActivities: v.string(),
};

/**
 * What one part of a program session holds: text, a video, a link, a file and
 * labelled resources. A session has one part for coaches only and one for
 * everyone.
 */
export const sessionContentValidator = v.object({
  body: v.optional(v.string()),
  videoUrl: v.optional(v.string()),
  linkUrl: v.optional(v.string()),
  fileStorageId: v.optional(v.id("_storage")),
  fileName: v.optional(v.string()),
  resources: v.optional(v.array(resourceValidator)),
});

/** A question in a program's post-session log. */
export const sessionLogQuestionValidator = v.object({
  id: v.string(),
  label: v.string(),
  kind: v.union(
    v.literal("short_text"),
    v.literal("long_text"),
    v.literal("single_choice"),
    v.literal("scale"),
    v.literal("yes_no"),
    v.literal("member"),
    v.literal("members"),
  ),
  options: v.optional(v.array(v.string())),
});

/** An answer in a post-session log. Team-member answers also carry who. */
export const sessionLogAnswerValidator = v.object({
  questionId: v.string(),
  label: v.string(),
  value: v.string(),
  userIds: v.optional(v.array(v.string())),
});
