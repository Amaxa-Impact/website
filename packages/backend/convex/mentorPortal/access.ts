import {
  customMutation,
  customQuery,
} from "convex-helpers/server/customFunctions";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { mutation, query } from "../_generated/server";
import { getEffectiveWorkspaceRole, requireAuth } from "../permissions";

type Ctx = QueryCtx | MutationCtx;

export async function findActiveMentor(
  ctx: Ctx,
  projectId: Id<"projects">,
  userId: string,
): Promise<Doc<"mentors"> | null> {
  const mentor = await ctx.db
    .query("mentors")
    .withIndex("by_project_and_userId", (q) =>
      q.eq("projectId", projectId).eq("userId", userId),
    )
    .first();
  return mentor?.status === "active" ? mentor : null;
}

/**
 * Whether someone administers a team's mentoring: the organization's owners and
 * admins, and site admins. Mentors are team coaches, so being a coach does NOT
 * make someone a mentoring admin: admins invite mentors and mentees and assign
 * mentees to mentors.
 */
export async function isMentoringAdmin(
  ctx: Ctx,
  userId: string,
  projectId: Id<"projects">,
): Promise<boolean> {
  const project = await ctx.db.get(projectId);
  if (!project) return false;
  const role = await getEffectiveWorkspaceRole(
    ctx,
    userId,
    project.workspaceId as Id<"workspaces">,
  );
  return role === "owner" || role === "admin";
}

async function loadProject(ctx: Ctx, projectId: Id<"projects">) {
  const project = await ctx.db.get(projectId);
  if (!project) {
    throw new ConvexError("Project not found");
  }
  return project;
}

async function asAdmin(ctx: Ctx, projectId: Id<"projects">) {
  const userId = await requireAuth(ctx);
  const project = await loadProject(ctx, projectId);
  if (!(await isMentoringAdmin(ctx, userId, projectId))) {
    throw new ConvexError("Only mentoring admins can do this");
  }
  return { userId, project };
}

async function asMentor(ctx: Ctx, projectId: Id<"projects">) {
  const userId = await requireAuth(ctx);
  const project = await loadProject(ctx, projectId);
  const mentor = await findActiveMentor(ctx, projectId, userId);
  if (!mentor) {
    throw new ConvexError("You're not a mentor on this project");
  }
  return { userId, project, mentor };
}

async function asPortalUser(ctx: Ctx, projectId: Id<"projects">) {
  const userId = await requireAuth(ctx);
  const project = await loadProject(ctx, projectId);
  const [isAdmin, mentor] = await Promise.all([
    isMentoringAdmin(ctx, userId, projectId),
    findActiveMentor(ctx, projectId, userId),
  ]);
  if (!isAdmin && !mentor) {
    throw new ConvexError("You don't have access to the mentor portal");
  }
  return { userId, project, isAdmin, mentor };
}

const projectArg = { projectId: v.id("projects") };

export const adminQuery = customQuery(query, {
  args: projectArg,
  input: async (ctx, { projectId }) => ({
    ctx: await asAdmin(ctx, projectId),
    args: {},
  }),
});

export const adminMutation = customMutation(mutation, {
  args: projectArg,
  input: async (ctx, { projectId }) => ({
    ctx: await asAdmin(ctx, projectId),
    args: {},
  }),
});

export const mentorQuery = customQuery(query, {
  args: projectArg,
  input: async (ctx, { projectId }) => ({
    ctx: await asMentor(ctx, projectId),
    args: {},
  }),
});

export const mentorMutation = customMutation(mutation, {
  args: projectArg,
  input: async (ctx, { projectId }) => ({
    ctx: await asMentor(ctx, projectId),
    args: {},
  }),
});

export const portalQuery = customQuery(query, {
  args: projectArg,
  input: async (ctx, { projectId }) => ({
    ctx: await asPortalUser(ctx, projectId),
    args: {},
  }),
});

export const portalMutation = customMutation(mutation, {
  args: projectArg,
  input: async (ctx, { projectId }) => ({
    ctx: await asPortalUser(ctx, projectId),
    args: {},
  }),
});

/** A doc from this project, or an error. Stops ids crossing projects. */
export function inProject<T extends { projectId: Id<"projects"> }>(
  doc: T | null,
  projectId: Id<"projects">,
  label: string,
): T {
  if (doc?.projectId !== projectId) {
    throw new ConvexError(`${label} not found`);
  }
  return doc;
}

/** Only web links, so a pasted "javascript:" link can never reach a mentor. */
export function assertWebUrl(url: string, label: string): string {
  const trimmed = url.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ConvexError(`${label} must be a full web address`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new ConvexError(`${label} must start with https://`);
  }
  return trimmed;
}

export function requireText(value: string, label: string, max = 200): string {
  const trimmed = value.trim();
  if (trimmed === "") {
    throw new ConvexError(`${label} is required`);
  }
  if (trimmed.length > max) {
    throw new ConvexError(`${label} is too long`);
  }
  return trimmed;
}

export async function recordAudit(
  ctx: MutationCtx,
  event: {
    projectId: Id<"projects">;
    actorId: string;
    entity: Doc<"mentorAuditEvents">["entity"];
    entityId: string;
    summary: string;
  },
): Promise<void> {
  await ctx.db.insert("mentorAuditEvents", { ...event, at: Date.now() });
}

export function participantLabel(p: {
  firstName: string;
  lastInitial: string;
}): string {
  return `${p.firstName} ${p.lastInitial}.`;
}

export type MentorType = Doc<"mentors">["mentorType"];
export type Track = Doc<"mentorGuides">["track"];

export function mentorCovers(type: MentorType, track: Track): boolean {
  return type === "both" || type === track;
}
