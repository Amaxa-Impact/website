import { ConvexError } from "convex/values";

/**
 * The rules of a program's structure, kept free of the database: how long the
 * program runs, how often it meets, and so how many sessions it has; and what a
 * coach's session note may contain.
 */

export type Unit = "days" | "weeks" | "months";
export interface Span {
  value: number;
  unit: Unit;
}

export const UNIT_DAYS: Record<Unit, number> = {
  days: 1,
  weeks: 7,
  months: 30,
};
export const MAX_SESSIONS = 200;
export const MAX_LOG_QUESTIONS = 20;
const MAX_VALUE = 10_000;
const MAX_ANSWER_LENGTH = 5000;

export function assertValidSpan(span: Span, label: string): void {
  if (
    !Number.isInteger(span.value) ||
    span.value < 1 ||
    span.value > MAX_VALUE
  ) {
    throw new ConvexError(`${label} must be a whole number of 1 or more`);
  }
}

export const spanDays = (span: Span): number =>
  span.value * UNIT_DAYS[span.unit];

/**
 * How many sessions a program has: its length divided by how often it meets,
 * rounded down, and at least one. A month counts as 30 days.
 */
export function sessionCount(length: Span, frequency: Span): number {
  assertValidSpan(length, "Length of the program");
  assertValidSpan(frequency, "How often sessions happen");
  const count = Math.floor(spanDays(length) / spanDays(frequency));
  return Math.min(MAX_SESSIONS, Math.max(1, count));
}

export type LogQuestionKind =
  | "short_text"
  | "long_text"
  | "single_choice"
  | "scale"
  | "yes_no"
  | "member"
  | "members";

/** A question in the post-session log a coach submits for the program's admin. */
export interface LogQuestion {
  id: string;
  label: string;
  kind: LogQuestionKind;
  options?: string[] | undefined;
}

export interface TeamMember {
  userId: string;
  name: string;
}

export interface LogAnswerInput {
  questionId: string;
  value?: string | undefined;
  userIds?: string[] | undefined;
}

export interface LogAnswer {
  questionId: string;
  label: string;
  /** What was answered, in words. For team members, their names. */
  value: string;
  /** For team-member questions, who was chosen. */
  userIds?: string[];
}

/** Tidies the questions a coach answers in the post-session log. */
export function cleanLogQuestions(questions: LogQuestion[]): LogQuestion[] {
  if (questions.length > MAX_LOG_QUESTIONS) {
    throw new ConvexError(`You can have up to ${MAX_LOG_QUESTIONS} questions`);
  }
  const ids = new Set<string>();
  return questions.map((q) => {
    const label = q.label.trim();
    if (label === "") {
      throw new ConvexError("Every question needs some text");
    }
    const id = q.id.trim();
    if (id === "" || ids.has(id)) {
      throw new ConvexError("Questions need their own ids");
    }
    ids.add(id);
    if (q.kind !== "single_choice") {
      return { id, label, kind: q.kind };
    }
    const options = (q.options ?? []).map((o) => o.trim()).filter(Boolean);
    if (options.length < 2) {
      throw new ConvexError(`"${label}" needs at least 2 options`);
    }
    return { id, label, kind: q.kind, options };
  });
}

/**
 * Checks a coach's answers against the current questions. Blank answers are
 * left out and answers to questions that no longer exist are dropped. The
 * question's text is kept with the answer so old logs still read right. Team
 * member questions take the people chosen from the team (never typed names),
 * and keep both who they are and their names.
 */
export function cleanLogAnswers(
  questions: LogQuestion[],
  answers: LogAnswerInput[],
  teamMembers: TeamMember[],
): LogAnswer[] {
  const names = new Map(teamMembers.map((m) => [m.userId, m.name]));
  return questions.flatMap((question) => {
    const given = answers.find((a) => a.questionId === question.id);
    if (question.kind === "member" || question.kind === "members") {
      const chosen = [...new Set(given?.userIds ?? [])];
      if (chosen.length === 0) return [];
      if (question.kind === "member" && chosen.length > 1) {
        throw new ConvexError(`Choose one person for "${question.label}"`);
      }
      const people: string[] = [];
      for (const userId of chosen) {
        const name = names.get(userId);
        if (name === undefined) {
          throw new ConvexError(
            `"${question.label}": that person is not on your team`,
          );
        }
        people.push(name);
      }
      return [
        {
          questionId: question.id,
          label: question.label,
          value: people.join(", "),
          userIds: chosen,
        },
      ];
    }
    const value = given?.value?.trim();
    if (!value) return [];
    if (value.length > MAX_ANSWER_LENGTH) {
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
    if (question.kind === "yes_no" && !["Yes", "No"].includes(value)) {
      throw new ConvexError(`Choose Yes or No for "${question.label}"`);
    }
    return [{ questionId: question.id, label: question.label, value }];
  });
}
