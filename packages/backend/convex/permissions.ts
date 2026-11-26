import type { GenericActionCtx, GenericDataModel } from "convex/server";
import { ConvexError } from "convex/values";

import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { api } from "./_generated/api";

export type UserRole = "coach" | "member";
type HttpActionCtx = GenericActionCtx<GenericDataModel>;

const isE2ETest = process.env.NODE_ENV !== "production";
const testUserId = process.env.E2E_TEST_USER_ID ?? "e2e-test-user";

export async function requireAuth(
  ctx: QueryCtx | MutationCtx,
): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity?.subject) {
    if (isE2ETest) {
      return testUserId;
    }
    throw new Error("User not authenticated");
  }
  return identity.subject;
}

/**
 * The signed-in person's email, lowercased, or null. The login token may not
 * carry the email, so this falls back to the user record saved at sign-in.
 */
export async function getSignedInEmail(
  ctx: QueryCtx | MutationCtx,
): Promise<string | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const email =
    identity.email ??
    (
      await ctx.db
        .query("users")
        .withIndex("by_authId", (q) => q.eq("authId", identity.subject))
        .unique()
    )?.email;
  return email?.toLowerCase() ?? null;
}

export async function getUserRole(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  projectId: Id<"projects">,
): Promise<UserRole | null> {
  const assignment = await ctx.db
    .query("userToProject")
    .withIndex("by_userId_and_projectId", (q) =>
      q.eq("userId", userId).eq("projectId", projectId),
    )
    .unique();

  if (!assignment) {
    return null;
  }

  return assignment.role as UserRole;
}

/**
 * Throws unless the person can work in this team: they are on it, or they are
 * an owner/admin of its organization, or a site admin. Admins can do
 * everything inside their teams.
 */
export async function assertUserInProject(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  projectId: Id<"projects">,
): Promise<void> {
  const access = await getTeamAccess(ctx, userId, projectId);
  if (access === null) {
    throw new Error("User does not have access to this project");
  }
}

/**
 * Throws unless the person is a coach of this team, or an owner/admin of its
 * organization, or a site admin.
 */
export async function assertUserIsCoach(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  projectId: Id<"projects">,
): Promise<void> {
  const access = await getTeamAccess(ctx, userId, projectId);
  const mayCoach =
    access !== null && (access.level !== "team" || access.teamRole === "coach");
  if (!mayCoach) {
    throw new Error("User must be a coach to perform this action");
  }
}

export async function hasAccess(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  projectId: Id<"projects">,
): Promise<boolean> {
  const role = await getUserRole(ctx, userId, projectId);
  return role !== null;
}

export async function isCoach(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  projectId: Id<"projects">,
): Promise<boolean> {
  const role = await getUserRole(ctx, userId, projectId);
  return role === "coach";
}

export type SiteUserRole = "admin" | "coach";

export type WorkspaceRole = "owner" | "admin" | "member";

const WORKSPACE_ROLE_HIERARCHY: Record<WorkspaceRole, number> = {
  owner: 3,
  admin: 2,
  member: 1,
};

export async function getSiteUser(ctx: QueryCtx | MutationCtx, userId: string) {
  return await ctx.db
    .query("siteUser")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
}

export async function isSiteAdmin(
  ctx: QueryCtx | MutationCtx,
  userId: string,
): Promise<boolean> {
  if (isE2ETest) {
    return true;
  }
  const siteUser = await getSiteUser(ctx, userId);
  return siteUser?.role === "admin";
}

export async function assertSiteAdmin(
  ctx: QueryCtx | MutationCtx,
  userId: string,
): Promise<void> {
  const isAdmin = await isSiteAdmin(ctx, userId);
  if (!isAdmin) {
    throw new Error("User must be a site admin to perform this action");
  }
}

export async function requireSiteAdmin(
  ctx: QueryCtx | MutationCtx,
): Promise<string> {
  const userId = await requireAuth(ctx);

  await assertSiteAdmin(ctx, userId);
  return userId;
}

export async function requireSiteAdminAction(
  ctx: HttpActionCtx,
): Promise<boolean> {
  if (isE2ETest) {
    return true;
  }
  const identity = await ctx.auth.getUserIdentity();
  if (!identity?.subject) {
    return false;
  }

  const status = await ctx.runQuery(api.auth.getCurrentUserStatus);
  return status.isAdmin === true;
}

export async function getWorkspaceRole(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
): Promise<WorkspaceRole | null> {
  const membership = await ctx.db
    .query("workspaceToUser")
    .withIndex("by_userId_and_workspaceId", (q) =>
      q.eq("userId", userId).eq("workspaceId", workspaceId),
    )
    .unique();

  return membership?.role ?? null;
}

export async function hasWorkspaceAccess(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
): Promise<boolean> {
  if (await isSiteAdmin(ctx, userId)) {
    return true;
  }

  const role = await getWorkspaceRole(ctx, userId, workspaceId);
  return role !== null;
}

export async function assertUserInWorkspace(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
): Promise<void> {
  if (await isSiteAdmin(ctx, userId)) {
    return;
  }

  const role = await getWorkspaceRole(ctx, userId, workspaceId);
  if (role === null) {
    throw new Error("User does not have access to this workspace");
  }
}

export async function assertWorkspaceAdmin(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
): Promise<void> {
  if (await isSiteAdmin(ctx, userId)) {
    return;
  }

  const role = await getWorkspaceRole(ctx, userId, workspaceId);
  if (
    !role ||
    WORKSPACE_ROLE_HIERARCHY[role] < WORKSPACE_ROLE_HIERARCHY.admin
  ) {
    throw new Error("User must be a workspace admin to perform this action");
  }
}

export async function assertWorkspaceOwner(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
): Promise<void> {
  if (await isSiteAdmin(ctx, userId)) {
    return;
  }

  const role = await getWorkspaceRole(ctx, userId, workspaceId);
  if (role !== "owner") {
    throw new Error("User must be the workspace owner to perform this action");
  }
}

export async function isWorkspaceAdmin(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
): Promise<boolean> {
  if (await isSiteAdmin(ctx, userId)) {
    return true;
  }

  const role = await getWorkspaceRole(ctx, userId, workspaceId);
  return (
    role !== null &&
    WORKSPACE_ROLE_HIERARCHY[role] >= WORKSPACE_ROLE_HIERARCHY.admin
  );
}

export async function isWorkspaceOwner(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
): Promise<boolean> {
  if (await isSiteAdmin(ctx, userId)) {
    return true;
  }

  const role = await getWorkspaceRole(ctx, userId, workspaceId);
  return role === "owner";
}

export async function getEffectiveWorkspaceRole(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
): Promise<WorkspaceRole | null> {
  if (await isSiteAdmin(ctx, userId)) {
    return "owner";
  }

  return await getWorkspaceRole(ctx, userId, workspaceId);
}

// ---------------------------------------------------------------------------
// Access by level: organization > program > team.
//
// Organization admins (and site admins) see every program and team in their
// organization. Everyone else is a team user: they see only the teams they are
// on, and nothing above. There are no program-scoped admins, so program access
// is organization-admin access.
// ---------------------------------------------------------------------------

/** How a person reaches a team: as staff above it, or as one of its people. */
export type AccessLevel = "site" | "organization" | "team";

export interface TeamAccess {
  level: AccessLevel;
  /** The person's own role on the team, if they are on it. */
  teamRole: UserRole | null;
}

/**
 * Team (project) access, or null when the person has no stake in it. Site
 * admins and the organization's owners and admins reach every team in the
 * organization; anyone else needs to be on the team itself.
 */
export async function getTeamAccess(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  projectId: Id<"projects">,
): Promise<TeamAccess | null> {
  const project = await ctx.db.get(projectId);
  if (!project) {
    return null;
  }

  const teamRole = await getUserRole(ctx, userId, projectId);

  if (await isSiteAdmin(ctx, userId)) {
    return { level: "site", teamRole };
  }

  const orgRole = await getWorkspaceRole(
    ctx,
    userId,
    project.workspaceId as Id<"workspaces">,
  );
  if (orgRole === "owner" || orgRole === "admin") {
    return { level: "organization", teamRole };
  }

  return teamRole === null ? null : { level: "team", teamRole };
}

/** Throws unless the person can see this team. */
export async function assertTeamAccess(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  projectId: Id<"projects">,
): Promise<TeamAccess> {
  const access = await getTeamAccess(ctx, userId, projectId);
  if (!access) {
    throw new Error("User does not have access to this project");
  }
  return access;
}

/**
 * Throws unless the person is an owner/admin of the team's organization, or a
 * site admin. Team coaches do not pass: they look after the people on their
 * team, but adding people is an admin task.
 */
export async function assertTeamAdmin(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  projectId: Id<"projects">,
): Promise<void> {
  const access = await getTeamAccess(ctx, userId, projectId);
  if (access === null || access.level === "team") {
    throw new ConvexError("Only organization admins can add people to a team");
  }
}

/**
 * Programs are an admin view. Throws unless the person is an owner or admin of
 * the program's organization (or a site admin). Returns the program.
 */
export async function assertProgramAdmin(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  programId: Id<"programs">,
) {
  const program = await ctx.db.get(programId);
  if (!program) {
    throw new ConvexError("Program not found");
  }
  const role = await getEffectiveWorkspaceRole(
    ctx,
    userId,
    program.workspaceId,
  );
  if (role !== "owner" && role !== "admin") {
    throw new ConvexError("Only organization admins can manage programs");
  }
  return { userId, program };
}

/** The teams a person is on inside one organization. */
export async function listTeamsInWorkspace(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
) {
  const assignments = await ctx.db
    .query("userToProject")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  const teams = await Promise.all(
    assignments.map(async (assignment) => ({
      assignment,
      project: await ctx.db.get(assignment.projectId),
    })),
  );
  // Go by the project's own organization, not the copy stored on the row.
  return teams.flatMap(({ assignment, project }) =>
    project?.workspaceId === workspaceId
      ? [{ project, role: assignment.role as UserRole }]
      : [],
  );
}

/**
 * The role a person has when they enter an organization: their membership role,
 * "owner" for a site admin, or "member" when they are only on a team in it.
 * Null means they have no business there.
 */
export async function getEntryRole(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
): Promise<WorkspaceRole | null> {
  const role = await getEffectiveWorkspaceRole(ctx, userId, workspaceId);
  if (role !== null) {
    return role;
  }
  const teams = await listTeamsInWorkspace(ctx, userId, workspaceId);
  return teams.length > 0 ? "member" : null;
}

/** Throws unless the person may enter the organization (see getEntryRole). */
export async function assertCanEnterWorkspace(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  workspaceId: Id<"workspaces">,
): Promise<void> {
  if ((await getEntryRole(ctx, userId, workspaceId)) === null) {
    throw new Error("User does not have access to this workspace");
  }
}

/**
 * Coach of the project, owner/admin of its workspace, or a site admin. Used for
 * project-level settings that site and workspace admins must also be able to
 * change without being a project member.
 */
export async function canManageProject(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  projectId: Id<"projects">,
): Promise<boolean> {
  if (await isCoach(ctx, userId, projectId)) {
    return true;
  }

  const project = await ctx.db.get(projectId);
  if (!project) {
    return false;
  }

  const role = await getEffectiveWorkspaceRole(
    ctx,
    userId,
    project.workspaceId as Id<"workspaces">,
  );
  return role === "owner" || role === "admin";
}
