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
export const MAX_NOTE_QUESTIONS = 20;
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

export interface NoteQuestion {
  id: string;
  label: string;
  kind: "short_text" | "long_text" | "single_choice" | "scale";
  options?: string[] | undefined;
}

/** Tidies the questions a coach answers after each session. */
export function cleanNoteQuestions(questions: NoteQuestion[]): NoteQuestion[] {
  if (questions.length > MAX_NOTE_QUESTIONS) {
    throw new ConvexError(`You can have up to ${MAX_NOTE_QUESTIONS} questions`);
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
 * question's text is kept with the answer so old notes still read right.
 */
export function cleanNoteAnswers(
  questions: NoteQuestion[],
  answers: { questionId: string; value: string }[],
): { questionId: string; label: string; value: string }[] {
  return questions.flatMap((question) => {
    const value = answers
      .find((a) => a.questionId === question.id)
      ?.value.trim();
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
    return [{ questionId: question.id, label: question.label, value }];
  });
}
