import { ConvexError } from "convex/values";

import type { QuizQuestion } from "./trainingRules";
import { assertWebUrl } from "./access";

/**
 * Tidying and checking what an admin types into a training session, before it
 * is saved. Each returns the cleaned value, or undefined when it is blank, and
 * throws a message that says what to fix.
 */

const MAX_QUIZ_QUESTIONS = 5;
const MAX_ORDER_ITEMS = 6;
const MAX_RESOURCES = 20;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function trimmed(value: string | undefined): string | undefined {
  const text = value?.trim();
  return text === "" ? undefined : text;
}

export interface LiveInput {
  startsAt: number;
  endsAt?: number;
  joinUrl?: string;
  location?: string;
}

export function cleanLive(input: LiveInput) {
  if (input.endsAt !== undefined && input.endsAt <= input.startsAt) {
    throw new ConvexError("The session must end after it starts");
  }
  const joinUrl = trimmed(input.joinUrl);
  const location = trimmed(input.location);
  return {
    startsAt: input.startsAt,
    ...(input.endsAt === undefined ? {} : { endsAt: input.endsAt }),
    ...(joinUrl ? { joinUrl: assertWebUrl(joinUrl, "Join link") } : {}),
    ...(location ? { location } : {}),
  };
}

export function cleanResources(
  resources: { label: string; url: string }[] | undefined,
) {
  const rows = (resources ?? []).filter(
    (r) => r.label.trim() !== "" || r.url.trim() !== "",
  );
  if (rows.length === 0) return undefined;
  if (rows.length > MAX_RESOURCES) {
    throw new ConvexError(
      `A session can have up to ${MAX_RESOURCES} resources`,
    );
  }
  return rows.map((r, index) => {
    const label = r.label.trim();
    if (label === "") {
      throw new ConvexError(`Resource ${index + 1} needs a label`);
    }
    if (r.url.trim() === "") {
      throw new ConvexError(`Resource ${index + 1} needs a web address`);
    }
    return { label, url: assertWebUrl(r.url, `Resource ${index + 1} link`) };
  });
}

function isRealDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

export function cleanDue(input: { dueDate?: string; dueOffsetDays?: number }) {
  const result: { dueDate?: string; dueOffsetDays?: number } = {};
  const date = trimmed(input.dueDate);
  if (date !== undefined) {
    if (!isRealDate(date)) {
      throw new ConvexError("Due date must be a real date");
    }
    result.dueDate = date;
  }
  if (input.dueOffsetDays !== undefined) {
    if (!Number.isInteger(input.dueOffsetDays)) {
      throw new ConvexError("Days from the start must be a whole number");
    }
    if (Math.abs(input.dueOffsetDays) > 730) {
      throw new ConvexError("Days from the start must be within two years");
    }
    result.dueOffsetDays = input.dueOffsetDays;
  }
  return result;
}

export function cleanEstimatedMinutes(minutes: number | undefined) {
  if (minutes === undefined) return undefined;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) {
    throw new ConvexError("Estimated time is 1 to 600 minutes");
  }
  return minutes;
}

export function cleanAssignment(
  assignment:
    | { instructions: string; kind: "text" | "link" | "file" }
    | undefined,
) {
  const instructions = trimmed(assignment?.instructions);
  if (!assignment || !instructions) return undefined;
  return { instructions, kind: assignment.kind };
}

export function cleanSignOff(statement: string | undefined) {
  return trimmed(statement);
}

export function cleanPassMark(percent: number | undefined, hasQuiz: boolean) {
  if (percent === undefined || !hasQuiz) return undefined;
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) {
    throw new ConvexError("Pass mark is a whole number from 1 to 100");
  }
  return percent;
}

/**
 * Tidies a knowledge check before it is saved. The editor sends the answers box
 * split on newlines, so a trailing Enter or a blank line arrives as an empty
 * answer; those are dropped (and the correct answers follow their text to their
 * new positions) rather than rejecting the whole check. Spaces around the
 * question and answers are trimmed. What is left must still make sense, and the
 * message says which question is the problem.
 *
 * Question kinds: `single` (the default) has one correct answer; `multi` has
 * several; for `order` the items are typed in the correct order and the learner
 * is shown them shuffled.
 */
export function cleanQuiz(
  quiz: QuizQuestion[] | undefined,
): QuizQuestion[] | undefined {
  if (!quiz?.length) return undefined;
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
    const type = q.type ?? "single";
    const wanted = new Set(
      type === "multi" ? (q.correctIndexes ?? []) : [q.correctIndex],
    );

    const options: string[] = [];
    const correct: number[] = [];
    q.options.forEach((option, position) => {
      const text = option.trim();
      if (text === "") return;
      if (wanted.has(position)) correct.push(options.length);
      options.push(text);
    });

    if (options.length < 2) {
      throw new ConvexError(`Question ${number} needs at least 2 answers`);
    }

    const explanation = trimmed(q.explanation);
    const scenario = trimmed(q.scenario);
    const extras = {
      ...(explanation ? { explanation } : {}),
      ...(scenario ? { scenario } : {}),
    };
    const base = type === "single" && q.type === undefined ? {} : { type };

    if (type === "order") {
      if (options.length > MAX_ORDER_ITEMS) {
        throw new ConvexError(
          `Question ${number} can have up to ${MAX_ORDER_ITEMS} items to put in order`,
        );
      }
      return {
        question,
        ...base,
        options,
        correctIndex: 0,
        correctOrder: options.map((_, i) => i),
        ...extras,
      };
    }
    const first = correct.at(0);
    if (type === "multi") {
      if (first === undefined || correct.length < 2) {
        throw new ConvexError(
          `Question ${number} needs at least 2 correct answers`,
        );
      }
      if (correct.length === options.length) {
        throw new ConvexError(
          `Question ${number}: not all answers can be correct`,
        );
      }
      return {
        question,
        ...base,
        options,
        correctIndex: first,
        correctIndexes: correct,
        ...extras,
      };
    }
    if (first === undefined) {
      throw new ConvexError(`Question ${number} needs a correct answer`);
    }
    return {
      question,
      ...base,
      options,
      correctIndex: first,
      ...extras,
    };
  });
}
