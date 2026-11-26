import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { workspaceQuery } from "./custom";
import { closeMentorRecord } from "./mentorPortal/mentors";
import { mentorTypeValidator } from "./mentorPortal/validators";
import { assertProgramAdmin, requireAuth } from "./permissions";
import { resolveProgramSettings } from "./programFields";

/**
 * The people of a program: who is in it, their role there (coach or member),
 * which team they are on, and a coach's mentor type. A person joins the
 * program's pool and is put on a team (or moved, or taken off one) from Manage
 * Users. A coach on a team is also a mentor on it; a member on a team is also a
 * mentee there. Only organization admins manage this.
 */

const MAX_PEOPLE = 500;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY_MS = 86_400_000;

type Ctx = QueryCtx | MutationCtx;
type Role = "coach" | "member";
type MentorType = Doc<"mentors">["mentorType"];

const roleValidator = v.union(v.literal("coach"), v.literal("member"));

function nameOf(user: Doc<"users"> | null | undefined, fallback: string) {
  const full = `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim();
  return full === "" ? fallback : full;
}

async function programTeams(ctx: Ctx, programId: Id<"programs">) {
  return await ctx.db
    .query("projects")
    .withIndex("by_programId", (q) => q.eq("programId", programId))
    .collect();
}

async function teamInProgram(
  ctx: Ctx,
  programId: Id<"programs">,
  teamId: Id<"projects">,
) {
  const team = await ctx.db.get(teamId);
  if (team?.programId !== programId) {
    throw new ConvexError("That team is not in this program");
  }
  return team;
}

async function userByEmail(ctx: Ctx, email: string) {
  return await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();
}

async function userByAuthId(ctx: Ctx, authId: string) {
  return await ctx.db
    .query("users")
    .withIndex("by_authId", (q) => q.eq("authId", authId))
    .unique();
}

/** Where a person stands in a program today. */
async function standing(ctx: Ctx, programId: Id<"programs">, userId: string) {
  const [member, teams] = await Promise.all([
    ctx.db
      .query("programMembers")
      .withIndex("by_user_and_program", (q) =>
        q.eq("userId", userId).eq("programId", programId),
      )
      .unique(),
    programTeams(ctx, programId),
  ]);
  const links: Doc<"userToProject">[] = [];
  for (const team of teams) {
    const link = await ctx.db
      .query("userToProject")
      .withIndex("by_userId_and_projectId", (q) =>
        q.eq("userId", userId).eq("projectId", team._id),
      )
      .unique();
    if (link) links.push(link);
  }
  return { member, links, teams };
}

async function activeMentorOn(
  ctx: Ctx,
  projectId: Id<"projects">,
  userId: string,
) {
  const mentor = await ctx.db
    .query("mentors")
    .withIndex("by_project_and_userId", (q) =>
      q.eq("projectId", projectId).eq("userId", userId),
    )
    .first();
  return mentor?.status === "active" ? mentor : null;
}

async function activateMentor(
  ctx: MutationCtx,
  args: {
    projectId: Id<"projects">;
    userId: string;
    email: string;
    name: string;
    mentorType: MentorType;
    by: string;
  },
) {
  const active = await activeMentorOn(ctx, args.projectId, args.userId);
  if (active) {
    if (active.mentorType !== args.mentorType) {
      await ctx.db.patch(active._id, { mentorType: args.mentorType });
    }
    return;
  }
  const earlier = await ctx.db
    .query("mentors")
    .withIndex("by_project_and_email", (q) =>
      q.eq("projectId", args.projectId).eq("email", args.email),
    )
    .first();
  const fields = {
    userId: args.userId,
    name: args.name,
    mentorType: args.mentorType,
    status: "active" as const,
    inviteToken: undefined,
    inviteExpiresAt: undefined,
  };
  if (earlier) {
    await ctx.db.patch(earlier._id, fields);
  } else {
    await ctx.db.insert("mentors", {
      projectId: args.projectId,
      email: args.email,
      invitedBy: args.by,
      ...fields,
    });
  }
}

async function ensureMentee(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  userId: string,
  name: string,
) {
  const existing = await ctx.db
    .query("participants")
    .withIndex("by_project_and_userId", (q) =>
      q.eq("projectId", projectId).eq("userId", userId),
    )
    .first();
  if (existing) {
    if (existing.archivedAt !== undefined) {
      await ctx.db.patch(existing._id, { archivedAt: undefined });
    }
    return;
  }
  const [first = name, ...rest] = name.split(" ");
  const last = rest.at(-1) ?? "";
  await ctx.db.insert("participants", {
    projectId,
    firstName: first,
    lastInitial: last.slice(0, 1).toUpperCase(),
    userId,
  });
}

async function archiveMentee(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  userId: string,
) {
  const existing = await ctx.db
    .query("participants")
    .withIndex("by_project_and_userId", (q) =>
      q.eq("projectId", projectId).eq("userId", userId),
    )
    .first();
  if (existing && existing.archivedAt === undefined) {
    await ctx.db.patch(existing._id, { archivedAt: Date.now() });
  }
}

/** Takes a person off a team: their access, mentor and mentee records. */
async function leaveTeam(ctx: MutationCtx, link: Doc<"userToProject">) {
  const mentor = await activeMentorOn(ctx, link.projectId, link.userId);
  if (mentor) await closeMentorRecord(ctx, mentor);
  await archiveMentee(ctx, link.projectId, link.userId);
  await ctx.db.delete(link._id);
}

interface Placement {
  programId: Id<"programs">;
  userId: string;
  email: string;
  name: string;
  role: Role;
  mentorType?: MentorType | undefined;
  /** A team, none (take them off any team), or leave their team as it is. */
  team: Id<"projects"> | null | "keep";
  by: string;
}

/**
 * Puts a person in a program with a role, and on (or off) a team. A coach on a
 * team is made a mentor on it; a member is made a mentee. Moving between teams
 * of the program closes the old team's records.
 */
async function placePerson(ctx: MutationCtx, p: Placement) {
  const program = await ctx.db.get(p.programId);
  if (!program) throw new ConvexError("Program not found");
  const { member, links } = await standing(ctx, p.programId, p.userId);
  const mentorType: MentorType | undefined =
    p.role === "coach" ? (p.mentorType ?? "both") : undefined;

  if (member) {
    await ctx.db.patch(member._id, { role: p.role, mentorType });
  } else {
    await ctx.db.insert("programMembers", {
      programId: p.programId,
      userId: p.userId,
      role: p.role,
      mentorType,
      addedBy: p.by,
      addedAt: Date.now(),
    });
  }

  const targetTeam: Id<"projects"> | null =
    p.team === "keep" ? (links.at(0)?.projectId ?? null) : p.team;
  for (const link of links) {
    if (link.projectId !== targetTeam) await leaveTeam(ctx, link);
  }
  if (targetTeam === null) return;

  const here = links.find((l) => l.projectId === targetTeam);
  if (here) {
    if (here.role !== p.role) await ctx.db.patch(here._id, { role: p.role });
  } else {
    await ctx.db.insert("userToProject", {
      workspaceId: program.workspaceId,
      userId: p.userId,
      projectId: targetTeam,
      role: p.role,
    });
  }
  if (p.role === "coach") {
    await activateMentor(ctx, {
      projectId: targetTeam,
      userId: p.userId,
      email: p.email,
      name: p.name,
      mentorType: mentorType ?? "both",
      by: p.by,
    });
    await archiveMentee(ctx, targetTeam, p.userId);
  } else {
    const mentor = await activeMentorOn(ctx, targetTeam, p.userId);
    if (mentor) await closeMentorRecord(ctx, mentor);
    await ensureMentee(ctx, targetTeam, p.userId, p.name);
  }
}

/**
 * Applies the placements an invitation carries, once the person has joined the
 * organization. A placement whose program or team no longer exists is skipped.
 */
export async function applyInvitationPlacements(
  ctx: MutationCtx,
  invitation: Doc<"workspaceInvitations">,
  userId: string,
) {
  const user = await userByAuthId(ctx, userId);
  const email = invitation.email;
  for (const placement of invitation.placements ?? []) {
    const program = await ctx.db.get(placement.programId);
    if (program?.workspaceId !== invitation.workspaceId) continue;
    let team: Id<"projects"> | null = null;
    if (placement.teamId) {
      const found = await ctx.db.get(placement.teamId);
      if (found?.programId === placement.programId) team = found._id;
    }
    await placePerson(ctx, {
      programId: placement.programId,
      userId,
      email,
      name: nameOf(user, email),
      role: placement.role,
      mentorType: placement.mentorType,
      team,
      by: invitation.invitedBy,
    });
  }
}

const personInputValidator = v.object({
  email: v.string(),
  role: roleValidator,
  mentorType: v.optional(mentorTypeValidator),
  teamId: v.optional(v.id("projects")),
});

/**
 * Invites people to a program. Someone who already has an account in the
 * organization is added at once; anyone else gets an invitation that places
 * them in the program when they join. Safe for bulk lists.
 */
export const invite = mutation({
  args: {
    programId: v.id("programs"),
    people: v.array(personInputValidator),
  },
  returns: v.object({
    invited: v.number(),
    added: v.number(),
    alreadyIn: v.number(),
    invalid: v.array(v.string()),
  }),
  handler: async (ctx, { programId, people }) => {
    const { userId: by, program } = await assertProgramAdmin(
      ctx,
      await requireAuth(ctx),
      programId,
    );
    if (people.length === 0) {
      throw new ConvexError("Add at least one person");
    }
    if (people.length > MAX_PEOPLE) {
      throw new ConvexError(`Invite up to ${MAX_PEOPLE} people at a time`);
    }
    const workspace = await ctx.db.get(program.workspaceId);
    if (!workspace) throw new ConvexError("Organization not found");

    const seen = new Set<string>();
    const invalid: string[] = [];
    let invited = 0;
    let added = 0;
    let alreadyIn = 0;

    for (const person of people) {
      const email = person.email.trim().toLowerCase();
      if (!EMAIL.test(email)) {
        invalid.push(person.email.trim());
        continue;
      }
      if (seen.has(email)) continue;
      seen.add(email);
      if (person.teamId) await teamInProgram(ctx, programId, person.teamId);

      const account = await userByEmail(ctx, email);
      const orgMember = account
        ? await ctx.db
            .query("workspaceToUser")
            .withIndex("by_userId_and_workspaceId", (q) =>
              q
                .eq("userId", account.authId)
                .eq("workspaceId", program.workspaceId),
            )
            .unique()
        : null;

      if (account && orgMember) {
        const { member, links } = await standing(
          ctx,
          programId,
          account.authId,
        );
        if (member || links.length > 0) {
          alreadyIn++;
          continue;
        }
        await placePerson(ctx, {
          programId,
          userId: account.authId,
          email,
          name: nameOf(account, email),
          role: person.role,
          mentorType: person.mentorType,
          team: person.teamId ?? null,
          by,
        });
        added++;
        continue;
      }

      const placement = {
        programId,
        role: person.role,
        ...(person.role === "coach"
          ? { mentorType: person.mentorType ?? ("both" as const) }
          : {}),
        ...(person.teamId ? { teamId: person.teamId } : {}),
      };
      const pending = (
        await ctx.db
          .query("workspaceInvitations")
          .withIndex("by_email_and_workspaceId", (q) =>
            q.eq("email", email).eq("workspaceId", program.workspaceId),
          )
          .collect()
      ).find((i) => i.status === "pending" && i.expiresAt > Date.now());
      if (pending) {
        const placements = pending.placements ?? [];
        if (placements.some((x) => x.programId === programId)) {
          alreadyIn++;
          continue;
        }
        await ctx.db.patch(pending._id, {
          placements: [...placements, placement],
        });
        invited++;
        continue;
      }

      const token = crypto.randomUUID().replace(/-/g, "");
      const invitationId = await ctx.db.insert("workspaceInvitations", {
        workspaceId: program.workspaceId,
        email,
        role: "member",
        invitedBy: by,
        createdAt: Date.now(),
        expiresAt: Date.now() + 7 * DAY_MS,
        token,
        status: "pending",
        placements: [placement],
      });
      await ctx.scheduler.runAfter(
        0,
        internal.workspaceInvitationEmail.sendInvitationEmail,
        {
          invitationId,
          to: email,
          workspaceName: workspace.name,
          token,
          role: "member",
        },
      );
      invited++;
    }
    return { invited, added, alreadyIn, invalid };
  },
});

const personRowValidator = v.object({
  key: v.string(),
  userId: v.union(v.string(), v.null()),
  invitationId: v.union(v.id("workspaceInvitations"), v.null()),
  name: v.string(),
  email: v.string(),
  status: v.union(v.literal("active"), v.literal("invited")),
  role: roleValidator,
  mentorType: v.union(mentorTypeValidator, v.null()),
  teamId: v.union(v.id("projects"), v.null()),
  teamName: v.union(v.string(), v.null()),
  expiresAt: v.union(v.number(), v.null()),
});

export const list = query({
  args: { programId: v.id("programs") },
  returns: v.array(personRowValidator),
  handler: async (ctx, { programId }) => {
    const { program } = await assertProgramAdmin(
      ctx,
      await requireAuth(ctx),
      programId,
    );
    const [members, teams, invitations] = await Promise.all([
      ctx.db
        .query("programMembers")
        .withIndex("by_program", (q) => q.eq("programId", programId))
        .collect(),
      programTeams(ctx, programId),
      ctx.db
        .query("workspaceInvitations")
        .withIndex("by_workspaceId", (q) =>
          q.eq("workspaceId", program.workspaceId),
        )
        .collect(),
    ]);

    // Everyone with a stake: the pool plus whoever is on a team (the pool row
    // may not exist for people who were on a team before programs had one).
    const byUser = new Map<
      string,
      {
        role: Role;
        mentorType: MentorType | null;
        team: Doc<"projects"> | null;
      }
    >();
    for (const m of members) {
      byUser.set(m.userId, {
        role: m.role,
        mentorType: m.mentorType ?? null,
        team: null,
      });
    }
    for (const team of teams) {
      const links = await ctx.db
        .query("userToProject")
        .withIndex("by_projectId", (q) => q.eq("projectId", team._id))
        .collect();
      for (const link of links) {
        const row = byUser.get(link.userId);
        if (row) {
          row.team = team;
          row.role = link.role;
        } else {
          byUser.set(link.userId, {
            role: link.role,
            mentorType: null,
            team,
          });
        }
      }
    }

    const rows: (typeof personRowValidator.type)[] = [];
    for (const [userId, info] of byUser) {
      const user = await userByAuthId(ctx, userId);
      let mentorType = info.mentorType;
      if (info.role === "coach" && mentorType === null) {
        const mentor = info.team
          ? await activeMentorOn(ctx, info.team._id, userId)
          : null;
        mentorType = mentor?.mentorType ?? "both";
      }
      rows.push({
        key: userId,
        userId,
        invitationId: null,
        name: nameOf(user, user?.email ?? userId),
        email: user?.email ?? "",
        status: "active",
        role: info.role,
        mentorType: info.role === "coach" ? mentorType : null,
        teamId: info.team?._id ?? null,
        teamName: info.team?.name ?? null,
        expiresAt: null,
      });
    }
    for (const invitation of invitations) {
      if (invitation.status !== "pending") continue;
      const placement = invitation.placements?.find(
        (x) => x.programId === programId,
      );
      if (!placement) continue;
      const team = placement.teamId ? await ctx.db.get(placement.teamId) : null;
      rows.push({
        key: invitation._id,
        userId: null,
        invitationId: invitation._id,
        name: invitation.email,
        email: invitation.email,
        status: "invited",
        role: placement.role,
        mentorType:
          placement.role === "coach" ? (placement.mentorType ?? "both") : null,
        teamId: team?._id ?? null,
        teamName: team?.name ?? null,
        expiresAt: invitation.expiresAt,
      });
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

async function assertInProgram(
  ctx: Ctx,
  programId: Id<"programs">,
  userId: string,
) {
  const state = await standing(ctx, programId, userId);
  if (!state.member && state.links.length === 0) {
    throw new ConvexError("That person is not in this program");
  }
  return state;
}

/**
 * Changes a person's role, mentor type or team in a program. `teamId: null`
 * takes them off their team (they stay in the program).
 */
export const update = mutation({
  args: {
    programId: v.id("programs"),
    userId: v.string(),
    role: v.optional(roleValidator),
    mentorType: v.optional(mentorTypeValidator),
    teamId: v.optional(v.union(v.id("projects"), v.null())),
  },
  returns: v.null(),
  handler: async (ctx, { programId, userId, role, mentorType, teamId }) => {
    const { userId: by } = await assertProgramAdmin(
      ctx,
      await requireAuth(ctx),
      programId,
    );
    const state = await assertInProgram(ctx, programId, userId);
    if (teamId) await teamInProgram(ctx, programId, teamId);
    const user = await userByAuthId(ctx, userId);
    const currentRole: Role =
      state.member?.role ?? state.links.at(0)?.role ?? "member";
    const currentType =
      state.member?.mentorType ??
      (state.links.at(0)
        ? (
            await activeMentorOn(
              ctx,
              state.links.at(0)?.projectId as Id<"projects">,
              userId,
            )
          )?.mentorType
        : undefined);
    await placePerson(ctx, {
      programId,
      userId,
      email: user?.email ?? "",
      name: nameOf(user, user?.email ?? userId),
      role: role ?? currentRole,
      mentorType: mentorType ?? currentType,
      team: teamId === undefined ? "keep" : teamId,
      by,
    });
    return null;
  },
});

/** Takes someone out of the program: its pool and any team of it. */
export const remove = mutation({
  args: { programId: v.id("programs"), userId: v.string() },
  returns: v.null(),
  handler: async (ctx, { programId, userId }) => {
    await assertProgramAdmin(ctx, await requireAuth(ctx), programId);
    const { member, links } = await assertInProgram(ctx, programId, userId);
    for (const link of links) await leaveTeam(ctx, link);
    if (member) await ctx.db.delete(member._id);
    return null;
  },
});

/** Cancels the program part of a pending invitation. */
export const cancelInvite = mutation({
  args: {
    programId: v.id("programs"),
    invitationId: v.id("workspaceInvitations"),
  },
  returns: v.null(),
  handler: async (ctx, { programId, invitationId }) => {
    const { program } = await assertProgramAdmin(
      ctx,
      await requireAuth(ctx),
      programId,
    );
    const invitation = await ctx.db.get(invitationId);
    if (
      invitation?.workspaceId !== program.workspaceId ||
      !invitation.placements?.some((x) => x.programId === programId)
    ) {
      throw new ConvexError("Invitation not found");
    }
    const placements = invitation.placements.filter(
      (x) => x.programId !== programId,
    );
    if (placements.length === 0) {
      await ctx.db.patch(invitationId, { placements, status: "revoked" });
    } else {
      await ctx.db.patch(invitationId, { placements });
    }
    return null;
  },
});

/**
 * Everyone in the organization, with the programs and teams they are in, and
 * the people invited but not yet joined.
 */
export const listOrganization = workspaceQuery({
  args: {},
  role: "admin",
  handler: async (ctx) => {
    const workspaceId = ctx.workspaceId;
    const [memberships, programs, invitations, allMembers] = await Promise.all([
      ctx.db
        .query("workspaceToUser")
        .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
        .collect(),
      ctx.db
        .query("programs")
        .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
        .collect(),
      ctx.db
        .query("workspaceInvitations")
        .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
        .collect(),
      ctx.db.query("programMembers").collect(),
    ]);
    const programName = new Map(programs.map((p) => [p._id, p.name]));
    const projectsOfProgram = new Map<Id<"programs">, Doc<"projects">[]>();
    for (const program of programs) {
      projectsOfProgram.set(program._id, await programTeams(ctx, program._id));
    }

    interface ProgramEntry {
      programId: Id<"programs">;
      programName: string;
      role: Role;
      teamName: string | null;
    }
    const entriesFor = async (userId: string): Promise<ProgramEntry[]> => {
      const entries: ProgramEntry[] = [];
      for (const program of programs) {
        const member = allMembers.find(
          (m) => m.userId === userId && m.programId === program._id,
        );
        let team: Doc<"projects"> | null = null;
        let role: Role | null = member?.role ?? null;
        for (const project of projectsOfProgram.get(program._id) ?? []) {
          const link = await ctx.db
            .query("userToProject")
            .withIndex("by_userId_and_projectId", (q) =>
              q.eq("userId", userId).eq("projectId", project._id),
            )
            .unique();
          if (link) {
            team = project;
            role = link.role;
          }
        }
        if (role) {
          entries.push({
            programId: program._id,
            programName: program.name,
            role,
            teamName: team?.name ?? null,
          });
        }
      }
      return entries.sort((a, b) => a.programName.localeCompare(b.programName));
    };

    const people = [];
    for (const m of memberships) {
      const user = await userByAuthId(ctx, m.userId);
      people.push({
        key: m.userId,
        userId: m.userId as string | null,
        invitationId: null as Id<"workspaceInvitations"> | null,
        name: nameOf(user, user?.email ?? m.userId),
        email: user?.email ?? "",
        orgRole: m.role,
        status: "active" as "active" | "invited",
        programs: await entriesFor(m.userId),
      });
    }
    for (const invitation of invitations) {
      if (invitation.status !== "pending") continue;
      people.push({
        key: invitation._id,
        userId: null,
        invitationId: invitation._id,
        name: invitation.email,
        email: invitation.email,
        orgRole: invitation.role,
        status: "invited" as const,
        programs: (invitation.placements ?? []).map((placement) => ({
          programId: placement.programId,
          programName: programName.get(placement.programId) ?? "",
          role: placement.role,
          teamName: null,
        })),
      });
    }
    return people.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/**
 * What the invite screens need to choose from: each active program with what it
 * calls its coaches and members, and its teams.
 */
export const programOptions = workspaceQuery({
  args: {},
  role: "admin",
  handler: async (ctx) => {
    const programs = await ctx.db
      .query("programs")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", ctx.workspaceId))
      .collect();
    const options = [];
    for (const program of programs) {
      if (program.status !== "active") continue;
      const settings = resolveProgramSettings(program.settings);
      const teams = await programTeams(ctx, program._id);
      options.push({
        id: program._id,
        name: program.name,
        coachLabel: settings.coachLabel,
        memberLabel: settings.memberLabel,
        teams: teams
          .map((team) => ({ id: team._id, name: team.name }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      });
    }
    return options.sort((a, b) => a.name.localeCompare(b.name));
  },
});
