import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { SessionProgress, SessionRequirements } from "./trainingRules";
import { modulesForMentor, modulesForProject } from "./trainingModules";
import {
  dueDateFor,
  hasRequirements,
  isOverdue,
  lockBlockers,
  missingRequirements,
} from "./trainingRules";

/**
 * Putting a mentor's training together: every record that says how far they
 * are with a session, what it still asks for, whether it is locked and whether
 * it is overdue. Reading and the "complete it if everything is done" step share
 * this, so the checklist and the buttons can never disagree.
 */

type Ctx = Pick<QueryCtx, "db">;
type Module = Doc<"mentorOnboardingModules">;
type ModuleId = Id<"mentorOnboardingModules">;

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface ModuleState {
  completion: Doc<"mentorOnboardingCompletions"> | null;
  attempts: Doc<"mentorQuizAttempts">[];
  submission: Doc<"mentorOnboardingSubmissions"> | null;
  signoff: Doc<"mentorOnboardingSignoffs"> | null;
  attendance: Doc<"mentorSessionAttendance"> | null;
  feedback: Doc<"mentorTrainingFeedback"> | null;
}

const emptyState = (): ModuleState => ({
  completion: null,
  attempts: [],
  submission: null,
  signoff: null,
  attendance: null,
  feedback: null,
});

/** Every record of one mentor's training, grouped by session. */
export async function loadStates(
  ctx: Ctx,
  mentorId: Id<"mentors">,
): Promise<Map<ModuleId, ModuleState>> {
  const [completions, attempts, submissions, signoffs, attendance, feedback] =
    await Promise.all([
      ctx.db
        .query("mentorOnboardingCompletions")
        .withIndex("by_mentor", (q) => q.eq("mentorId", mentorId))
        .collect(),
      ctx.db
        .query("mentorQuizAttempts")
        .withIndex("by_mentor_and_module", (q) => q.eq("mentorId", mentorId))
        .collect(),
      ctx.db
        .query("mentorOnboardingSubmissions")
        .withIndex("by_mentor_and_module", (q) => q.eq("mentorId", mentorId))
        .collect(),
      ctx.db
        .query("mentorOnboardingSignoffs")
        .withIndex("by_mentor_and_module", (q) => q.eq("mentorId", mentorId))
        .collect(),
      ctx.db
        .query("mentorSessionAttendance")
        .withIndex("by_mentor_and_module", (q) => q.eq("mentorId", mentorId))
        .collect(),
      ctx.db
        .query("mentorTrainingFeedback")
        .withIndex("by_mentor_and_module", (q) => q.eq("mentorId", mentorId))
        .collect(),
    ]);

  const states = new Map<ModuleId, ModuleState>();
  const of = (id: ModuleId) => {
    let state = states.get(id);
    if (!state) {
      state = emptyState();
      states.set(id, state);
    }
    return state;
  };
  for (const c of completions) of(c.moduleId).completion = c;
  for (const a of attempts) of(a.moduleId).attempts.push(a);
  for (const s of submissions) of(s.moduleId).submission = s;
  for (const s of signoffs) of(s.moduleId).signoff = s;
  for (const a of attendance) of(a.moduleId).attendance = a;
  for (const f of feedback) of(f.moduleId).feedback = f;
  return states;
}

/** The best knowledge-check result so far (older completions carry theirs). */
export function bestResult(
  state: ModuleState,
): { score: number; total: number } | null {
  let best: { score: number; total: number } | null = null;
  for (const a of state.attempts) {
    if (!best || a.score / a.total > best.score / best.total) {
      best = { score: a.score, total: a.total };
    }
  }
  if (
    !best &&
    state.completion?.quizScore !== undefined &&
    state.completion.quizTotal !== undefined
  ) {
    best = {
      score: state.completion.quizScore,
      total: state.completion.quizTotal,
    };
  }
  return best;
}

export function requirementsOf(mod: Module): SessionRequirements {
  return {
    hasQuiz: (mod.quiz?.length ?? 0) > 0,
    passMarkPercent: mod.passMarkPercent,
    needsHomework: mod.assignment !== undefined,
    needsSignOff: mod.signOffStatement !== undefined,
    isLive: mod.kind === "live",
    hasRecording: Boolean(mod.videoUrl) && mod.isRecording === true,
    hasPolicies: (mod.policyIds?.length ?? 0) > 0,
  };
}

/** Titles of the policies on a session this mentor has yet to acknowledge. */
export async function pendingPolicies(
  ctx: Ctx,
  mentorId: Id<"mentors">,
  mod: Module,
): Promise<string[]> {
  const pending: string[] = [];
  for (const policyId of mod.policyIds ?? []) {
    const policy = await ctx.db.get(policyId);
    if (!policy || policy.retiredAt) continue;
    const ack = await ctx.db
      .query("mentorPolicyAcks")
      .withIndex("by_mentor_and_policy", (q) =>
        q.eq("mentorId", mentorId).eq("policyId", policyId),
      )
      .unique();
    if (!ack || ack.version < policy.version) pending.push(policy.title);
  }
  return pending;
}

export function progressOf(
  state: ModuleState,
  pending: string[],
): SessionProgress {
  const best = bestResult(state);
  return {
    bestScore: best?.score,
    quizTotal: best?.total,
    homeworkSubmitted:
      state.submission !== null && state.submission.status !== "needs_changes",
    signedOff: state.signoff !== null,
    attended: state.attendance?.attended === true,
    watchedRecording: state.attendance?.watchedRecordingAt !== undefined,
    pendingPolicies: pending,
  };
}

export interface SessionView {
  module: Module;
  state: ModuleState;
  done: boolean;
  required: boolean;
  dueDate: string | null;
  overdue: boolean;
  locked: boolean;
  blockedBy: string | null;
  missing: string[];
}

/**
 * A mentor's sessions in order, each with where it stands. `programStart` is
 * the program's start date, which relative deadlines count from.
 */
export async function trainingFor(
  ctx: Ctx,
  mentor: Doc<"mentors">,
  modules: Module[],
  programStart: string | undefined,
): Promise<SessionView[]> {
  const states = await loadStates(ctx, mentor._id);
  const done = new Set<ModuleId>(
    [...states].filter(([, s]) => s.completion).map(([id]) => id),
  );
  const visible = modulesForMentor(modules, done, mentor.mentorType);
  const blockers = lockBlockers(
    visible.map((m) => ({
      id: m._id,
      requiresPrevious: m.requiresPrevious,
      required: m.required,
    })),
    new Set<string>(done),
  );
  const titles = new Map<string, string>(visible.map((m) => [m._id, m.title]));
  const today = todayUtc();

  return await Promise.all(
    visible.map(async (module) => {
      const state = states.get(module._id) ?? emptyState();
      const isDone = state.completion !== null;
      const due = dueDateFor(module, programStart);
      const blocker = blockers.get(module._id);
      const missing = isDone
        ? []
        : missingRequirements(
            requirementsOf(module),
            progressOf(state, await pendingPolicies(ctx, mentor._id, module)),
          );
      return {
        module,
        state,
        done: isDone,
        required: module.required ?? true,
        dueDate: due,
        overdue: isOverdue(due, today, isDone),
        locked: !isDone && blocker !== undefined,
        blockedBy: !isDone && blocker ? (titles.get(blocker) ?? null) : null,
        missing,
      };
    }),
  );
}

/**
 * Marks a session complete when it asks for something and everything it asks
 * for is done. A session that asks for nothing is finished by the mentor
 * pressing the button. Also keeps a completed session's stored score at the
 * mentor's best. Returns whether the session is now complete.
 */
export async function finalizeIfReady(
  ctx: MutationCtx,
  mentor: Doc<"mentors">,
  mod: Module,
): Promise<boolean> {
  const states = await loadStates(ctx, mentor._id);
  const state = states.get(mod._id) ?? emptyState();
  const best = bestResult(state);
  if (state.completion) {
    if (
      best &&
      (state.completion.quizScore !== best.score ||
        state.completion.quizTotal !== best.total)
    ) {
      await ctx.db.patch(state.completion._id, {
        quizScore: best.score,
        quizTotal: best.total,
      });
    }
    return true;
  }
  const req = requirementsOf(mod);
  if (!hasRequirements(req)) return false;
  const missing = missingRequirements(
    req,
    progressOf(state, await pendingPolicies(ctx, mentor._id, mod)),
  );
  if (missing.length > 0) return false;
  await ctx.db.insert("mentorOnboardingCompletions", {
    projectId: mentor.projectId,
    moduleId: mod._id,
    mentorId: mentor._id,
    completedAt: Date.now(),
    ...(best ? { quizScore: best.score, quizTotal: best.total } : {}),
  });
  return true;
}

/** The start date of the program a team belongs to, if it has one. */
export async function programStartOf(
  ctx: Ctx,
  project: Doc<"projects">,
): Promise<string | undefined> {
  if (project.programId === undefined) return undefined;
  return (await ctx.db.get(project.programId))?.startDate;
}

/** The signed-in mentor's sessions, with where each stands. */
export async function mentorSessions(
  ctx: Ctx & { project: Doc<"projects">; mentor: Doc<"mentors"> },
): Promise<SessionView[]> {
  const [modules, programStart] = await Promise.all([
    modulesForProject(ctx, ctx.project),
    programStartOf(ctx, ctx.project),
  ]);
  return await trainingFor(ctx, ctx.mentor, modules, programStart);
}

/** What a mentor has acknowledged of one policy, at which version. */
export async function acknowledgedVersion(
  ctx: Pick<QueryCtx, "db">,
  mentorId: Id<"mentors">,
  policyId: Id<"trainingPolicies">,
): Promise<number | null> {
  const ack = await ctx.db
    .query("mentorPolicyAcks")
    .withIndex("by_mentor_and_policy", (q) =>
      q.eq("mentorId", mentorId).eq("policyId", policyId),
    )
    .unique();
  return ack?.version ?? null;
}
