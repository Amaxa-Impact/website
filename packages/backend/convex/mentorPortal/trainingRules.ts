/**
 * The rules of a training session, kept free of the database so they can be
 * tested on their own: due dates, scoring the three kinds of question, which
 * sessions are locked, and what a session still needs before it counts as done.
 */

export type QuestionType = "single" | "multi" | "order";

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  type?: QuestionType;
  correctIndexes?: number[];
  correctOrder?: number[];
  explanation?: string;
  scenario?: string;
}

/** What a mentor answered: one option, a set of options, or an order. */
export type QuizAnswer = number | number[];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

interface DueFields {
  dueDate?: string;
  dueOffsetDays?: number;
}

/**
 * When a session is due: a fixed date, or a number of days from the program's
 * start date (negative is before it). A fixed date wins. Null when there is no
 * deadline, or when it is relative and the program has no start date yet.
 */
export function dueDateFor(
  mod: DueFields,
  programStart: string | undefined,
): string | null {
  if (mod.dueDate && ISO_DATE.test(mod.dueDate)) {
    return mod.dueDate;
  }
  if (
    mod.dueOffsetDays !== undefined &&
    programStart &&
    ISO_DATE.test(programStart)
  ) {
    return addDays(programStart, mod.dueOffsetDays);
  }
  return null;
}

/** Overdue the day after the due date. Done sessions are never overdue. */
export function isOverdue(
  due: string | null,
  today: string,
  done: boolean,
): boolean {
  return !done && due !== null && today > due;
}

/** Whether the cohort has started: today is on or after the start date. */
export function cohortStarted(
  programStart: string | undefined,
  today: string,
): boolean {
  return programStart !== undefined && ISO_DATE.test(programStart)
    ? today >= programStart
    : false;
}

function sameSet(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return setA.size === a.length && b.every((x) => setA.has(x));
}

export function questionType(q: Pick<QuizQuestion, "type">): QuestionType {
  return q.type ?? "single";
}

/** Whether one answer to one question is right. A missing answer is wrong. */
export function isCorrect(
  q: QuizQuestion,
  answer: QuizAnswer | undefined,
): boolean {
  switch (questionType(q)) {
    case "single":
      return typeof answer === "number" && answer === q.correctIndex;
    case "multi":
      return (
        Array.isArray(answer) &&
        sameSet(answer, q.correctIndexes ?? [q.correctIndex])
      );
    case "order": {
      const expected = q.correctOrder ?? [];
      return (
        Array.isArray(answer) &&
        answer.length === expected.length &&
        answer.every((value, i) => value === expected[i])
      );
    }
  }
}

export function scoreQuiz(
  quiz: QuizQuestion[],
  answers: (QuizAnswer | undefined)[],
) {
  const results = quiz.map((q, i) => isCorrect(q, answers[i]));
  return {
    score: results.filter(Boolean).length,
    total: quiz.length,
    results,
  };
}

/** No pass mark means any submission counts (how knowledge checks began). */
export function quizPassed(
  score: number,
  total: number,
  passMarkPercent: number | undefined,
): boolean {
  if (passMarkPercent === undefined || total === 0) return true;
  return (score / total) * 100 >= passMarkPercent;
}

export interface SessionRequirements {
  hasQuiz: boolean;
  passMarkPercent?: number;
  needsHomework: boolean;
  needsSignOff: boolean;
  isLive: boolean;
  hasRecording: boolean;
  /** Policies are attached to the session. */
  hasPolicies?: boolean;
}

export interface SessionProgress {
  bestScore?: number;
  quizTotal?: number;
  homeworkSubmitted: boolean;
  signedOff: boolean;
  attended: boolean;
  watchedRecording: boolean;
  /** Titles of attached policies not yet acknowledged at their current version. */
  pendingPolicies?: string[];
}

/** What a session still needs, in words. Empty means it can be completed. */
export function missingRequirements(
  req: SessionRequirements,
  progress: SessionProgress,
): string[] {
  const missing: string[] = [];
  if (req.hasQuiz) {
    const taken = progress.bestScore !== undefined;
    if (
      !taken ||
      !quizPassed(
        progress.bestScore ?? 0,
        progress.quizTotal ?? 0,
        req.passMarkPercent,
      )
    ) {
      missing.push(
        req.passMarkPercent === undefined
          ? "take the knowledge check"
          : `pass the knowledge check (${req.passMarkPercent}% to pass)`,
      );
    }
  }
  if (req.needsHomework && !progress.homeworkSubmitted) {
    missing.push("submit the homework");
  }
  if (req.needsSignOff && !progress.signedOff) {
    missing.push("sign off");
  }
  if (
    req.isLive &&
    !progress.attended &&
    !(req.hasRecording && progress.watchedRecording)
  ) {
    missing.push(
      req.hasRecording
        ? "attend the live session or watch the recording"
        : "attend the live session",
    );
  }
  for (const title of progress.pendingPolicies ?? []) {
    missing.push(`acknowledge the ${title} policy`);
  }
  return missing;
}

/** Whether a session asks for anything beyond reading it. */
export function hasRequirements(req: SessionRequirements): boolean {
  return (
    req.hasQuiz ||
    req.needsHomework ||
    req.needsSignOff ||
    req.isLive ||
    req.hasPolicies === true
  );
}

/**
 * The sessions locked behind an earlier one, and what each is waiting for. A
 * session with "finish the previous one first" is locked until the first
 * earlier REQUIRED session is complete. `ordered` is the mentor's sessions in
 * display order. The map goes from a locked session's id to its blocker's id.
 */
export function lockBlockers(
  ordered: { id: string; requiresPrevious?: boolean; required?: boolean }[],
  completed: Set<string>,
): Map<string, string> {
  const locked = new Map<string, string>();
  let blocker: string | null = null; // first earlier required session not done
  for (const session of ordered) {
    if (session.requiresPrevious && blocker !== null) {
      locked.set(session.id, blocker);
    }
    if ((session.required ?? true) && !completed.has(session.id)) {
      blocker ??= session.id;
    }
  }
  return locked;
}

export function lockedSessions(
  ordered: { id: string; requiresPrevious?: boolean; required?: boolean }[],
  completed: Set<string>,
): Set<string> {
  return new Set(lockBlockers(ordered, completed).keys());
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * The order an ordering question's items are shown in: a shuffle that is the
 * same for the same seed (so a refresh does not reshuffle) and is never the
 * correct order itself.
 */
export function presentationOrder(count: number, seed: string): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  if (count < 2) return order;
  let state = hashSeed(seed) || 1;
  const next = () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state;
  };
  const pool = [...order];
  const shuffled: number[] = [];
  while (pool.length > 0) {
    shuffled.push(...pool.splice(next() % pool.length, 1));
  }
  if (shuffled.every((value, i) => value === i)) {
    const first = shuffled.shift();
    if (first !== undefined) shuffled.push(first);
  }
  return shuffled;
}

/**
 * Whether a team has built a critical chain: enough tasks, linked into a chain.
 * Three tasks joined by at least two dependencies is the smallest real chain.
 */
export function chainBuilt(taskCount: number, edgeCount: number): boolean {
  return taskCount >= 3 && edgeCount >= 2;
}

/** The chain is due this many days after the program starts (about Meeting 2). */
export const CHAIN_DUE_AFTER_DAYS = 14;

export type ReadinessState = "done" | "pending" | "behind";

/** Done, or behind once the due date has passed, or still pending. */
export function readinessState(
  done: boolean,
  due: string | null,
  today: string,
): ReadinessState {
  if (done) return "done";
  return due !== null && today > due ? "behind" : "pending";
}

/** Whether a log dated `date` falls in the 7 days up to and including today. */
export function withinLastWeek(date: string, today: string): boolean {
  return date > addDays(today, -7) && date <= today;
}

export type ReminderKind = "due_soon" | "overdue" | "live_soon";

/** A due reminder goes out this many days ahead. */
export const DUE_SOON_DAYS = 2;
const DAY_MS = 86_400_000;

export interface ReminderInput {
  done: boolean;
  locked: boolean;
  required: boolean;
  dueDate: string | null;
  today: string;
  /** Start of a live session, in ms. */
  startsAt: number | null;
  now: number;
}

/**
 * Which reminders a session calls for right now. Each kind is sent to a mentor
 * at most once per session (the caller remembers what it sent). A finished
 * session never reminds; a locked one is not due yet so it only reminds once
 * it is overdue.
 */
export function remindersFor(input: ReminderInput): ReminderKind[] {
  if (input.done) return [];
  const kinds: ReminderKind[] = [];
  if (input.required && input.dueDate !== null) {
    if (input.today > input.dueDate) {
      kinds.push("overdue");
    } else if (
      !input.locked &&
      input.dueDate <= addDays(input.today, DUE_SOON_DAYS)
    ) {
      kinds.push("due_soon");
    }
  }
  if (
    input.startsAt !== null &&
    input.startsAt > input.now &&
    input.startsAt - input.now <= DAY_MS
  ) {
    kinds.push("live_soon");
  }
  return kinds;
}

/** Whole days from `today` to `date` (negative when `date` has passed). */
export function daysUntil(date: string, today: string): number {
  const [y1, m1, d1] = today.split("-").map(Number) as [number, number, number];
  const [y2, m2, d2] = date.split("-").map(Number) as [number, number, number];
  return Math.round(
    (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000,
  );
}
