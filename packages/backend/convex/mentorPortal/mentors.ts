import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { mutation, query } from "../_generated/server";
import { canManageProject, requireAuth } from "../permissions";
import {
  adminMutation,
  adminQuery,
  findActiveMentor,
  inProject,
  mentorMutation,
  requireText,
} from "./access";
import { modulesForMentor, modulesForProject } from "./trainingModules";
import { todayUtc } from "./trainingProgress";
import { cohortStarted } from "./trainingRules";
import { mentorTypeValidator } from "./validators";

const INVITE_DAYS = 7;
const DAY_MS = 86_400_000;

function newToken(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

async function brandFor(ctx: MutationCtx, projectId: Id<"projects">) {
  const settings = await ctx.db
    .query("mentorPortalSettings")
    .withIndex("by_project", (q) => q.eq("projectId", projectId))
    .unique();
  const project = await ctx.db.get(projectId);
  const logoUrl = settings?.logoStorageId
    ? await ctx.storage.getUrl(settings.logoStorageId)
    : null;
  return {
    orgName: settings?.orgName ?? project?.name ?? "your program",
    ...(logoUrl ? { logoUrl } : {}),
  };
}

async function sendInvite(
  ctx: MutationCtx,
  mentor: { projectId: Id<"projects">; email: string; name: string },
  token: string,
) {
  await ctx.scheduler.runAfter(0, internal.mentorPortal.email.sendInvite, {
    to: mentor.email,
    mentorName: mentor.name,
    ...(await brandFor(ctx, mentor.projectId)),
    token,
  });
}

/** Who the signed-in user is in this project's portal, and its branding. */
export const access = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    const identity = await ctx.auth.getUserIdentity();
    const project = await ctx.db.get(projectId);
    if (!identity?.subject || !project) {
      return null;
    }
    const [isAdmin, mentor, settings] = await Promise.all([
      canManageProject(ctx, identity.subject, projectId),
      findActiveMentor(ctx, projectId, identity.subject),
      ctx.db
        .query("mentorPortalSettings")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .unique(),
    ]);
    if (!isAdmin && !mentor) {
      return {
        isAdmin: false,
        mentor: null,
        trainingFirst: false,
        orgName: null,
        logoUrl: null,
      };
    }
    // A mentor who is not also staff sees their training, not the team
    // dashboard, as the team's Home until the program starts.
    const program =
      project.programId === undefined
        ? null
        : await ctx.db.get(project.programId);
    const trainingFirst =
      mentor !== null &&
      !isAdmin &&
      program !== null &&
      !cohortStarted(program.startDate, todayUtc());
    return {
      isAdmin,
      trainingFirst,
      mentor: mentor && {
        id: mentor._id,
        name: mentor.name,
        mentorType: mentor.mentorType,
        timezone: mentor.timezone ?? null,
        remindersOff: mentor.remindersOff ?? false,
      },
      orgName: settings?.orgName ?? null,
      logoUrl: settings?.logoStorageId
        ? await ctx.storage.getUrl(settings.logoStorageId)
        : null,
    };
  },
});

export const list = adminQuery({
  args: {},
  handler: async (ctx) => {
    const projectId = ctx.project._id;
    const [mentors, modules, completions] = await Promise.all([
      ctx.db
        .query("mentors")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      modulesForProject(ctx, ctx.project),
      ctx.db
        .query("mentorOnboardingCompletions")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
    ]);
    const now = Date.now();
    return mentors
      .filter((m) => m.status !== "removed")
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((m) => {
        const mine = new Set(
          completions
            .filter((c) => c.mentorId === m._id)
            .map((c) => c.moduleId),
        );
        const visible = modulesForMentor(modules, mine, m.mentorType);
        const done = visible.filter((mod) => mine.has(mod._id)).length;
        const total = visible.length;
        return {
          id: m._id,
          name: m.name,
          email: m.email,
          mentorType: m.mentorType,
          invite:
            m.status === "active"
              ? ("accepted" as const)
              : (m.inviteExpiresAt ?? 0) < now
                ? ("expired" as const)
                : ("pending" as const),
          onboarding:
            total > 0 && done === total
              ? ("complete" as const)
              : done > 0
                ? ("in_progress" as const)
                : ("not_started" as const),
          done,
          total,
        };
      });
  },
});

export const invite = adminMutation({
  args: {
    name: v.string(),
    email: v.string(),
    mentorType: mentorTypeValidator,
  },
  returns: v.id("mentors"),
  handler: async (ctx, args) => {
    const projectId = ctx.project._id;
    const name = requireText(args.name, "Name");
    const email = requireText(args.email, "Email").toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ConvexError("Enter a valid email address");
    }
    const existing = await ctx.db
      .query("mentors")
      .withIndex("by_project_and_email", (q) =>
        q.eq("projectId", projectId).eq("email", email),
      )
      .first();
    if (existing && existing.status !== "removed") {
      throw new ConvexError("That person is already a mentor here");
    }
    const inviteToken = newToken();
    const fields = {
      name,
      mentorType: args.mentorType,
      status: "invited" as const,
      inviteToken,
      inviteExpiresAt: Date.now() + INVITE_DAYS * DAY_MS,
      invitedBy: ctx.userId,
    };
    let id: Id<"mentors">;
    if (existing) {
      id = existing._id;
      await ctx.db.patch(id, { ...fields, userId: undefined });
    } else {
      id = await ctx.db.insert("mentors", { projectId, email, ...fields });
    }
    await sendInvite(ctx, { projectId, email, name }, inviteToken);
    return id;
  },
});

export const resendInvite = adminMutation({
  args: { mentorId: v.id("mentors") },
  returns: v.null(),
  handler: async (ctx, { mentorId }) => {
    const mentor = inProject(
      await ctx.db.get(mentorId),
      ctx.project._id,
      "Mentor",
    );
    if (mentor.status !== "invited") {
      throw new ConvexError("This mentor has already joined");
    }
    const inviteToken = newToken();
    await ctx.db.patch(mentorId, {
      inviteToken,
      inviteExpiresAt: Date.now() + INVITE_DAYS * DAY_MS,
    });
    await sendInvite(ctx, mentor, inviteToken);
    return null;
  },
});

export const update = adminMutation({
  args: {
    mentorId: v.id("mentors"),
    name: v.string(),
    mentorType: mentorTypeValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    inProject(await ctx.db.get(args.mentorId), ctx.project._id, "Mentor");
    await ctx.db.patch(args.mentorId, {
      name: requireText(args.name, "Name"),
      mentorType: args.mentorType,
    });
    return null;
  },
});

/** Removes access, ends their assignments, and keeps their logs. */
export const remove = adminMutation({
  args: { mentorId: v.id("mentors") },
  returns: v.null(),
  handler: async (ctx, { mentorId }) => {
    const mentor = inProject(
      await ctx.db.get(mentorId),
      ctx.project._id,
      "Mentor",
    );
    const now = Date.now();
    const assignments = await ctx.db
      .query("mentorAssignments")
      .withIndex("by_mentor", (q) => q.eq("mentorId", mentorId))
      .collect();
    for (const assignment of assignments) {
      if (!assignment.endedAt) {
        await ctx.db.patch(assignment._id, { endedAt: now });
      }
    }
    const sessions = await ctx.db
      .query("mentorAssignmentSessions")
      .withIndex("by_mentor", (q) => q.eq("mentorId", mentorId))
      .collect();
    for (const session of sessions) {
      if (session.needsReminder) {
        await ctx.db.patch(session._id, { needsReminder: false });
      }
    }
    if (mentor.userId) {
      await revokeGrantedAccess(ctx, mentor, mentor.userId);
    }
    await ctx.db.patch(mentorId, {
      status: "removed",
      inviteToken: undefined,
      inviteExpiresAt: undefined,
      userId: undefined,
      grantedProjectMembership: undefined,
      grantedWorkspaceMembership: undefined,
    });
    return null;
  },
});

async function revokeGrantedAccess(
  ctx: MutationCtx,
  mentor: Doc<"mentors">,
  userId: string,
) {
  const project = await ctx.db.get(mentor.projectId);
  if (mentor.grantedProjectMembership) {
    const link = await ctx.db
      .query("userToProject")
      .withIndex("by_userId_and_projectId", (q) =>
        q.eq("userId", userId).eq("projectId", mentor.projectId),
      )
      .unique();
    if (link) await ctx.db.delete(link._id);
  }
  if (mentor.grantedWorkspaceMembership && project) {
    const link = await ctx.db
      .query("workspaceToUser")
      .withIndex("by_userId_and_workspaceId", (q) =>
        q
          .eq("userId", userId)
          .eq("workspaceId", project.workspaceId as Id<"workspaces">),
      )
      .unique();
    if (link) await ctx.db.delete(link._id);
  }
}

/** What the invite page may show. Null when the link is unknown or used. */
export const getInvite = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const mentor = await ctx.db
      .query("mentors")
      .withIndex("by_inviteToken", (q) => q.eq("inviteToken", token))
      .first();
    if (mentor?.status !== "invited") {
      return null;
    }
    const [project, settings] = await Promise.all([
      ctx.db.get(mentor.projectId),
      ctx.db
        .query("mentorPortalSettings")
        .withIndex("by_project", (q) => q.eq("projectId", mentor.projectId))
        .unique(),
    ]);
    return {
      email: mentor.email,
      name: mentor.name,
      orgName: settings?.orgName ?? project?.name ?? "your program",
      expired: (mentor.inviteExpiresAt ?? 0) < Date.now(),
    };
  },
});

export const acceptInvite = mutation({
  args: { token: v.string(), timezone: v.optional(v.string()) },
  handler: async (ctx, { token, timezone }) => {
    const userId = await requireAuth(ctx);
    const identity = await ctx.auth.getUserIdentity();
    // The login token may not carry the email; fall back to the saved user.
    const signedInEmail =
      identity?.email ??
      (
        await ctx.db
          .query("users")
          .withIndex("by_authId", (q) => q.eq("authId", userId))
          .unique()
      )?.email;
    const mentor = await ctx.db
      .query("mentors")
      .withIndex("by_inviteToken", (q) => q.eq("inviteToken", token))
      .first();
    if (mentor?.status !== "invited") {
      throw new ConvexError("This invitation has already been used");
    }
    if ((mentor.inviteExpiresAt ?? 0) < Date.now()) {
      throw new ConvexError("This invitation has expired");
    }
    if (signedInEmail?.toLowerCase() !== mentor.email) {
      throw new ConvexError("This invitation was sent to a different email");
    }
    const project = await ctx.db.get(mentor.projectId);
    if (!project) {
      throw new ConvexError("Project not found");
    }
    const workspaceId = project.workspaceId as Id<"workspaces">;
    const workspace = await ctx.db.get(workspaceId);
    if (!workspace || workspace.deletedAt) {
      throw new ConvexError("This workspace no longer exists");
    }

    // The project pages need these two memberships to open at all.
    const inWorkspace = await ctx.db
      .query("workspaceToUser")
      .withIndex("by_userId_and_workspaceId", (q) =>
        q.eq("userId", userId).eq("workspaceId", workspaceId),
      )
      .unique();
    if (!inWorkspace) {
      await ctx.db.insert("workspaceToUser", {
        workspaceId,
        userId,
        role: "member",
      });
    }
    const inProjectAlready = await ctx.db
      .query("userToProject")
      .withIndex("by_userId_and_projectId", (q) =>
        q.eq("userId", userId).eq("projectId", project._id),
      )
      .unique();
    if (!inProjectAlready) {
      await ctx.db.insert("userToProject", {
        workspaceId,
        userId,
        projectId: project._id,
        role: "member",
      });
    }

    await ctx.db.patch(mentor._id, {
      userId,
      status: "active",
      inviteToken: undefined,
      inviteExpiresAt: undefined,
      grantedProjectMembership: !inProjectAlready,
      grantedWorkspaceMembership: !inWorkspace,
      ...(timezone ? { timezone } : {}),
    });
    return { workspaceSlug: workspace.slug, projectId: project._id };
  },
});

export const updateMyPreferences = mentorMutation({
  args: { timezone: v.string(), remindersOff: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(ctx.mentor._id, args);
    return null;
  },
});
