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

export const quizQuestionValidator = v.object({
  question: v.string(),
  options: v.array(v.string()),
  correctIndex: v.number(),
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
