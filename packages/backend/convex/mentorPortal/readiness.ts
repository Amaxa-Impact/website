import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { ReadinessState } from "./trainingRules";
import { mentorMutation, mentorQuery } from "./access";
import { modulesForProject } from "./trainingModules";
import { todayUtc, trainingFor } from "./trainingProgress";
import {
  addDays,
  CHAIN_DUE_AFTER_DAYS,
  chainBuilt,
  readinessState,
  withinLastWeek,
} from "./trainingRules";

/**
 * Is a team ready for the program? Four checks per team, shown to the program's
 * admins for every team and to a team's own mentors for theirs:
 *  - training: every active mentor finished the required sessions
 *  - chain: the team has built a critical chain (due two weeks after the start)
 *  - minutes: a session log was submitted in the last 7 days (from week one)
 *  - contract: the contract is signed (a milestone someone marks)
 */

export const CONTRACT_MILESTONE = "contract_signed";

export interface ReadinessItem {
  key: "training" | "chain" | "minutes" | "contract";
  label: string;
  state: ReadinessState;
  detail: string;
}

type Ctx = Pick<QueryCtx, "db">;

export async function teamReadiness(
  ctx: Ctx,
  project: Doc<"projects">,
  programStart: string | undefined,
): Promise<{ items: ReadinessItem[]; behind: number; mentors: number }> {
  const today = todayUtc();
  const started = programStart !== undefined && today >= programStart;

  const [mentors, modules, tasks, edges, logs, contract] = await Promise.all([
    ctx.db
      .query("mentors")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .collect(),
    modulesForProject(ctx, project),
    ctx.db
      .query("tasks")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .collect(),
    ctx.db
      .query("edges")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .collect(),
    ctx.db
      .query("mentorSessionLogs")
      .withIndex("by_project_and_date", (q) =>
        q.eq("projectId", project._id).gte("date", addDays(today, -6)),
      )
      .collect(),
    ctx.db
      .query("teamMilestones")
      .withIndex("by_project_and_key", (q) =>
        q.eq("projectId", project._id).eq("key", CONTRACT_MILESTONE),
      )
      .unique(),
  ]);
  const active = mentors.filter((m) => m.status === "active");

  // Training
  let finished = 0;
  let anyOverdue = false;
  for (const mentor of active) {
    const sessions = (
      await trainingFor(ctx, mentor, modules, programStart)
    ).filter((s) => s.required);
    if (sessions.every((s) => s.done)) finished++;
    if (sessions.some((s) => s.overdue)) anyOverdue = true;
  }
  // With nothing required set up there is nothing to be done yet.
  const hasRequired = modules.some((m) => !m.retiredAt && (m.required ?? true));
  const trainingDone =
    hasRequired && active.length > 0 && finished === active.length;
  const training: ReadinessItem = {
    key: "training",
    label: "Mentors trained",
    state: trainingDone ? "done" : anyOverdue ? "behind" : "pending",
    detail: !hasRequired
      ? "No required sessions set up yet"
      : active.length === 0
        ? "No mentors yet"
        : `${finished} of ${active.length} mentors finished the required sessions`,
  };

  // Chain
  const built = chainBuilt(tasks.length, edges.length);
  const chain: ReadinessItem = {
    key: "chain",
    label: "Critical chain built",
    state: readinessState(
      built,
      programStart ? addDays(programStart, CHAIN_DUE_AFTER_DAYS) : null,
      today,
    ),
    detail: built
      ? `${tasks.length} tasks linked into a chain`
      : "Not built yet (needs 3 linked tasks)",
  };

  // Minutes
  const recent = logs.some((l) => withinLastWeek(l.date, today));
  const minutes: ReadinessItem = {
    key: "minutes",
    label: "Weekly minutes submitted",
    state: readinessState(
      recent,
      programStart ? addDays(programStart, 7) : null,
      today,
    ),
    detail: recent
      ? "Submitted in the last 7 days"
      : started
        ? "Nothing submitted in the last 7 days"
        : "Starts when the program does",
  };

  // Contract
  const contractItem: ReadinessItem = {
    key: "contract",
    label: "Contract signed",
    state: readinessState(contract !== null, programStart ?? null, today),
    detail: contract ? "Signed" : "Not marked as signed",
  };

  const items = [training, chain, minutes, contractItem];
  return {
    items,
    behind: items.filter((i) => i.state === "behind").length,
    mentors: active.length,
  };
}

export async function setContractSigned(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  done: boolean,
) {
  const existing = await ctx.db
    .query("teamMilestones")
    .withIndex("by_project_and_key", (q) =>
      q.eq("projectId", projectId).eq("key", CONTRACT_MILESTONE),
    )
    .unique();
  if (done && !existing) {
    await ctx.db.insert("teamMilestones", {
      projectId,
      key: CONTRACT_MILESTONE,
      doneAt: Date.now(),
    });
  } else if (!done && existing) {
    await ctx.db.delete(existing._id);
  }
}

async function programStartOfProject(ctx: Ctx, project: Doc<"projects">) {
  return project.programId === undefined
    ? undefined
    : (await ctx.db.get(project.programId))?.startDate;
}

/** A mentor's own team's readiness. */
export const myReadiness = mentorQuery({
  args: {},
  handler: async (ctx) =>
    await teamReadiness(
      ctx,
      ctx.project,
      await programStartOfProject(ctx, ctx.project),
    ),
});

/** A team's mentors can say the contract is signed. */
export const markContractSigned = mentorMutation({
  args: { done: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { done }) => {
    if (ctx.project.programId === undefined) {
      throw new ConvexError("This team is not in a program");
    }
    await setContractSigned(ctx, ctx.project._id, done);
    return null;
  },
});
