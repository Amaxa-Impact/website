import { ConvexError } from "convex/values";

import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

/**
 * What a team should have: at least one coach and two members. These are
 * guidance, not gates: a team can be created and staffed over time, and the
 * admin screens flag one that falls short. The one hard rule is that the last
 * coach cannot leave (see assertCoachCanLeave).
 */
export const MIN_COACHES = 1;
export const MIN_MEMBERS = 2;

export interface TeamStaffing {
  coachCount: number;
  memberCount: number;
  coachesNeeded: number;
  membersNeeded: number;
  complete: boolean;
}

export function teamStaffing(
  people: readonly { role: "coach" | "member" }[],
): TeamStaffing {
  const coachCount = people.filter((p) => p.role === "coach").length;
  const memberCount = people.length - coachCount;
  const coachesNeeded = Math.max(0, MIN_COACHES - coachCount);
  const membersNeeded = Math.max(0, MIN_MEMBERS - memberCount);
  return {
    coachCount,
    memberCount,
    coachesNeeded,
    membersNeeded,
    complete: coachesNeeded === 0 && membersNeeded === 0,
  };
}

/** What a screen needs to flag an incomplete team. */
export function missingStaff({
  coachesNeeded,
  membersNeeded,
  complete,
}: TeamStaffing) {
  return { coachesNeeded, membersNeeded, complete };
}

/**
 * A team always keeps a coach. Throws when `projectId` has only one coach: the
 * caller is about to remove or demote them. Add or promote another coach first.
 */
export async function assertCoachCanLeave(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  const coaches = await ctx.db
    .query("userToProject")
    .withIndex("by_projectId_and_role", (q) =>
      q.eq("projectId", projectId).eq("role", "coach"),
    )
    .collect();
  if (coaches.length <= MIN_COACHES) {
    throw new ConvexError(
      "A team needs at least one coach. Add or promote another coach first.",
    );
  }
}

/**
 * The people to start a team's coaching with: duplicates dropped, and each one
 * must be a known user so a typo cannot leave a team with a phantom coach.
 */
export async function resolveInitialCoaches(
  ctx: QueryCtx | MutationCtx,
  coachUserIds: readonly string[] | undefined,
): Promise<string[]> {
  const unique = [...new Set(coachUserIds ?? [])];
  for (const authId of unique) {
    const user = await ctx.db
      .query("users")
      .withIndex("by_authId", (q) => q.eq("authId", authId))
      .unique();
    if (!user) {
      throw new ConvexError(`${authId} is not a known user`);
    }
  }
  return unique;
}
