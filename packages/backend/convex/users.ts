import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { isSiteAdmin, requireAuth } from "./permissions";

const userOptionValidator = v.object({
  id: v.string(),
  email: v.string(),
  firstName: v.optional(v.string()),
  lastName: v.optional(v.string()),
  profilePictureUrl: v.optional(v.string()),
});

type UserSyncInput = {
  authId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  profilePictureUrl?: string;
};

function toUserOption(user: Doc<"users">) {
  return {
    id: user.authId,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    profilePictureUrl: user.profilePictureUrl,
  };
}

/**
 * Coaches add people to their team, so they can see the organization's people
 * (names and emails) to pick from. Set to false once adding people is an admin
 * task; coaches then see only their teammates, like members do.
 */
const COACHES_SEE_ORGANIZATION_PEOPLE = true as boolean;

/**
 * Who `userId` may see: themselves and their teammates; plus everyone in an
 * organization where they are an admin (or, for now, a coach). Null means
 * everyone, for site admins. Never anyone from an organization the person has
 * no stake in.
 */
async function visibleAuthIds(
  ctx: QueryCtx,
  userId: string,
): Promise<Set<string> | null> {
  if (await isSiteAdmin(ctx, userId)) {
    return null;
  }

  const visible = new Set<string>([userId]);
  const wholeOrganizations = new Set<Id<"workspaces">>();

  const assignments = await ctx.db
    .query("userToProject")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  for (const assignment of assignments) {
    const teammates = await ctx.db
      .query("userToProject")
      .withIndex("by_projectId", (q) => q.eq("projectId", assignment.projectId))
      .collect();
    for (const teammate of teammates) {
      visible.add(teammate.userId);
    }
    if (COACHES_SEE_ORGANIZATION_PEOPLE && assignment.role === "coach") {
      const project = await ctx.db.get(assignment.projectId);
      const workspaceId = project
        ? ctx.db.normalizeId("workspaces", project.workspaceId)
        : null;
      if (workspaceId !== null) {
        wholeOrganizations.add(workspaceId);
      }
    }
  }

  const memberships = await ctx.db
    .query("workspaceToUser")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  for (const membership of memberships) {
    if (membership.role === "owner" || membership.role === "admin") {
      wholeOrganizations.add(membership.workspaceId);
    }
  }

  for (const workspaceId of wholeOrganizations) {
    const members = await ctx.db
      .query("workspaceToUser")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const member of members) {
      visible.add(member.userId);
    }
    const teams = await ctx.db
      .query("projects")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const team of teams) {
      const people = await ctx.db
        .query("userToProject")
        .withIndex("by_projectId", (q) => q.eq("projectId", team._id))
        .collect();
      for (const person of people) {
        visible.add(person.userId);
      }
    }
  }

  return visible;
}

async function findByAuthId(ctx: QueryCtx, authId: string) {
  return await ctx.db
    .query("users")
    .withIndex("by_authId", (q) => q.eq("authId", authId))
    .unique();
}

export async function upsertUserRecord(
  ctx: Pick<MutationCtx, "db">,
  input: UserSyncInput,
) {
  const now = Date.now();
  const existing = await ctx.db
    .query("users")
    .withIndex("by_authId", (q) => q.eq("authId", input.authId))
    .unique();

  if (!existing) {
    return await ctx.db.insert("users", {
      authId: input.authId,
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      profilePictureUrl: input.profilePictureUrl,
      createdAt: now,
      updatedAt: now,
    });
  }

  const updates: Partial<Doc<"users">> = {};

  if (existing.email !== input.email) {
    updates.email = input.email;
  }
  if ((existing.firstName ?? undefined) !== input.firstName) {
    updates.firstName = input.firstName;
  }
  if ((existing.lastName ?? undefined) !== input.lastName) {
    updates.lastName = input.lastName;
  }
  if ((existing.profilePictureUrl ?? undefined) !== input.profilePictureUrl) {
    updates.profilePictureUrl = input.profilePictureUrl;
  }

  if (Object.keys(updates).length === 0) {
    return existing._id;
  }

  updates.updatedAt = now;
  await ctx.db.patch(existing._id, updates);
  return existing._id;
}

export const upsertFromSession = mutation({
  args: {
    authId: v.string(),
    email: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    profilePictureUrl: v.optional(v.string()),
  },
  returns: userOptionValidator,
  handler: async (ctx, args) => {
    const currentUserId = await requireAuth(ctx);

    if (currentUserId !== args.authId) {
      throw new ConvexError("Cannot upsert a profile for another user");
    }

    const userId = await upsertUserRecord(ctx, args);
    const user = await ctx.db.get(userId);
    if (!user) {
      throw new ConvexError("Failed to upsert user profile");
    }

    return toUserOption(user);
  },
});

export const getCurrent = query({
  args: {},
  returns: v.union(userOptionValidator, v.null()),
  handler: async (ctx) => {
    const authId = await requireAuth(ctx);

    const user = await ctx.db
      .query("users")
      .withIndex("by_authId", (q) => q.eq("authId", authId))
      .unique();

    if (!user) {
      return null;
    }

    return toUserOption(user);
  },
});

export const getByAuthId = query({
  args: {
    authId: v.string(),
  },
  returns: v.union(userOptionValidator, v.null()),
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);

    const visible = await visibleAuthIds(ctx, userId);
    if (visible !== null && !visible.has(args.authId)) {
      return null;
    }

    const user = await findByAuthId(ctx, args.authId);
    return user ? toUserOption(user) : null;
  },
});

/** The people the caller may see (see visibleAuthIds), not every user. */
export const listAll = query({
  args: {},
  returns: v.array(userOptionValidator),
  handler: async (ctx) => {
    const userId = await requireAuth(ctx);
    const visible = await visibleAuthIds(ctx, userId);

    if (visible === null) {
      const users = await ctx.db.query("users").withIndex("by_email").collect();
      return users.map(toUserOption);
    }

    const users = await Promise.all(
      [...visible].map((authId) => findByAuthId(ctx, authId)),
    );
    return users
      .filter((user): user is Doc<"users"> => user !== null)
      .sort((a, b) => a.email.localeCompare(b.email))
      .map(toUserOption);
  },
});

export const listByAuthIds = query({
  args: {
    authIds: v.array(v.string()),
  },
  returns: v.array(userOptionValidator),
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    const visible = await visibleAuthIds(ctx, userId);

    const uniqueAuthIds = [...new Set(args.authIds)].filter(
      (authId) => visible === null || visible.has(authId),
    );
    const users = await Promise.all(
      uniqueAuthIds.map((authId) => findByAuthId(ctx, authId)),
    );

    return users
      .filter((user): user is Doc<"users"> => user !== null)
      .map(toUserOption);
  },
});
