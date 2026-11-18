import { ConvexError, v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import {
  assertTeamAccess,
  assertTeamAdmin,
  canManageProject,
  requireAuth,
} from "./permissions";
import { assertCoachCanLeave } from "./teamRules";

/**
 * Who may change the people already on a team (roles, removal): its coaches,
 * the organization's owners and admins, and site admins. Adding people is
 * narrower: see assertTeamAdmin.
 */
async function requireTeamManager(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<string> {
  const userId = await requireAuth(ctx);
  if (!(await canManageProject(ctx, userId, projectId))) {
    throw new Error(
      "Only team coaches and organization admins can manage a team's people",
    );
  }
  return userId;
}

/**
 * Add a person to a team with a role. Organization admins and site admins only.
 */
export const assign = mutation({
  args: {
    userId: v.string(),
    projectId: v.id("projects"),
    workspaceSlug: v.string(),
    role: v.union(v.literal("coach"), v.literal("member")),
  },
  returns: v.id("userToProject"),
  handler: async (ctx, args) => {
    const { userId, projectId, workspaceSlug, role } = args;
    await assertTeamAdmin(ctx, await requireAuth(ctx), projectId);

    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", workspaceSlug))
      .unique();

    const workspaceId = workspace?._id;

    if (!workspaceId) {
      throw new ConvexError("Workspace not found");
    }

    // The slug comes from the caller, so check it is the team's own organization.
    // Otherwise the row would claim a different organization than the team.
    const project = await ctx.db.get(projectId);
    if (project?.workspaceId !== workspaceId) {
      throw new ConvexError(
        "A team can only be assigned people in its own organization",
      );
    }

    const existing = await ctx.db
      .query("userToProject")
      .withIndex("by_userId_and_projectId", (q) =>
        q.eq("userId", userId).eq("projectId", projectId),
      )
      .unique();

    if (existing) {
      throw new Error("User is already assigned to this project");
    }

    return await ctx.db.insert("userToProject", {
      userId,
      projectId,
      workspaceId,
      role,
    });
  },
});

/**
 * Get all users assigned to a project
 */
export const listUsersForProject = query({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    await assertTeamAccess(ctx, userId, args.projectId);

    return await ctx.db
      .query("userToProject")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .collect();
  },
});

/**
 * Get all coaches for a project
 */
export const listCoachesForProject = query({
  args: {
    projectId: v.id("projects"),
  },
  returns: v.array(
    v.object({
      _id: v.id("userToProject"),
      userId: v.string(),
      projectId: v.id("projects"),
      role: v.union(v.literal("coach"), v.literal("member")),
    }),
  ),
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    await assertTeamAccess(ctx, userId, args.projectId);

    return await ctx.db
      .query("userToProject")
      .withIndex("by_projectId_and_role", (q) =>
        q.eq("projectId", args.projectId).eq("role", "coach"),
      )
      .collect();
  },
});

/**
 * Change a person's role on a team. Team coaches and organization admins.
 */
export const updateRole = mutation({
  args: {
    userId: v.string(),
    projectId: v.id("projects"),
    role: v.union(v.literal("coach"), v.literal("member")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireTeamManager(ctx, args.projectId);

    const assignment = await ctx.db
      .query("userToProject")
      .withIndex("by_userId_and_projectId", (q) =>
        q.eq("userId", args.userId).eq("projectId", args.projectId),
      )
      .unique();

    if (!assignment) {
      throw new Error("User is not assigned to this project");
    }

    if (assignment.role === "coach" && args.role === "member") {
      await assertCoachCanLeave(ctx, args.projectId);
    }

    await ctx.db.patch(assignment._id, {
      role: args.role,
    });
    return null;
  },
});

/**
 * Remove a person from a team. Team coaches and organization admins.
 */
export const remove = mutation({
  args: {
    userId: v.string(),
    projectId: v.id("projects"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireTeamManager(ctx, args.projectId);

    const assignment = await ctx.db
      .query("userToProject")
      .withIndex("by_userId_and_projectId", (q) =>
        q.eq("userId", args.userId).eq("projectId", args.projectId),
      )
      .unique();

    if (!assignment) {
      throw new Error("User is not assigned to this project");
    }

    if (assignment.role === "coach") {
      await assertCoachCanLeave(ctx, args.projectId);
    }

    await ctx.db.delete(assignment._id);
    return null;
  },
});

/**
 * Check if a user has access to a project
 */
export const hasAccess = query({
  args: {
    userId: v.string(),
    projectId: v.id("projects"),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const callerId = await requireAuth(ctx);
    await assertTeamAccess(ctx, callerId, args.projectId);

    const assignment = await ctx.db
      .query("userToProject")
      .withIndex("by_userId_and_projectId", (q) =>
        q.eq("userId", args.userId).eq("projectId", args.projectId),
      )
      .unique();

    return assignment !== null;
  },
});

/**
 * Check if a user is a coach for a project
 */
export const isCoach = query({
  args: {
    userId: v.string(),
    projectId: v.id("projects"),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const callerId = await requireAuth(ctx);
    await assertTeamAccess(ctx, callerId, args.projectId);

    const assignment = await ctx.db
      .query("userToProject")
      .withIndex("by_userId_and_projectId", (q) =>
        q.eq("userId", args.userId).eq("projectId", args.projectId),
      )
      .unique();

    return assignment !== null && assignment.role === "coach";
  },
});

/**
 * Get the current user's role in a project
 * Returns null if the user is not in the project
 */
export const getUserRole = query({
  args: {
    projectId: v.id("projects"),
  },
  returns: v.union(v.literal("coach"), v.literal("member"), v.null()),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity?.subject) {
      return null;
    }

    const assignment = await ctx.db
      .query("userToProject")
      .withIndex("by_userId_and_projectId", (q) =>
        q.eq("userId", identity.subject).eq("projectId", args.projectId),
      )
      .unique();

    if (!assignment) {
      return null;
    }

    return assignment.role;
  },
});

export const getUserTokenIdentifier = query({
  args: {},
  returns: v.union(v.string(), v.null()),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    return identity?.subject ?? null;
  },
});
