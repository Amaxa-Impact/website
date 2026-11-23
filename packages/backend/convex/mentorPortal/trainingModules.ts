import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { MentorType } from "./access";
import { mentorCovers } from "./access";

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

/**
 * The training modules a team's mentors work through: its program's library.
 * Modules saved on the team itself before training moved to programs still
 * count until a migration hands them to the program, and a team with no
 * program keeps using only its own.
 */
export async function modulesForProject(
  ctx: Pick<QueryCtx, "db">,
  project: Doc<"projects">,
): Promise<Doc<"mentorOnboardingModules">[]> {
  const programId = project.programId;
  const [fromProgram, fromTeam] = await Promise.all([
    programId === undefined
      ? Promise.resolve([])
      : ctx.db
          .query("mentorOnboardingModules")
          .withIndex("by_program", (q) => q.eq("programId", programId))
          .collect(),
    ctx.db
      .query("mentorOnboardingModules")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .collect(),
  ]);
  // A team's own module that already belongs to a program is that program's.
  return [...fromProgram, ...fromTeam.filter((m) => m.programId === undefined)];
}

/** Whether a team's mentors may see this module. */
export function moduleBelongsToProject(
  mod: Doc<"mentorOnboardingModules">,
  project: Doc<"projects">,
): boolean {
  if (mod.programId !== undefined) {
    return mod.programId === project.programId;
  }
  return mod.projectId === project._id;
}
