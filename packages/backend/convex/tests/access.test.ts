import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";

import { api } from "../_generated/api";
import {
  assertProgramAdmin,
  assertTeamAccess,
  getTeamAccess,
} from "../permissions";
import schema from "../schema";
import { modules } from "./test.setup";

// permissions.ts treats every non-production environment as an e2e run (all
// users are site admins), which would make the checks below vacuous. It reads
// the variable when first imported, so the stub has to be hoisted above the
// imports (this file imports permissions.ts directly).
vi.hoisted(() => {
  process.env.NODE_ENV = "production";
});

/**
 * Two organizations. Naamal has two teams (A and B). Team users have NO
 * organization membership: they are only on a team, as the target model says.
 * `org_member` is the legacy plain organization member who is also on team A.
 */
async function setup() {
  const t = convexTest(schema, modules);

  const ids = await t.run(async (ctx) => {
    const workspaceId = await ctx.db.insert("workspaces", {
      name: "Naamal",
      slug: "naamal",
      createdBy: "ws_admin",
      createdAt: Date.now(),
    });
    const otherWorkspaceId = await ctx.db.insert("workspaces", {
      name: "Other org",
      slug: "other-org",
      createdBy: "other_admin",
      createdAt: Date.now(),
    });
    await ctx.db.insert("workspaceToUser", {
      workspaceId,
      userId: "ws_admin",
      role: "admin",
    });
    await ctx.db.insert("workspaceToUser", {
      workspaceId,
      userId: "org_member",
      role: "member",
    });
    await ctx.db.insert("workspaceToUser", {
      workspaceId: otherWorkspaceId,
      userId: "other_admin",
      role: "admin",
    });
    await ctx.db.insert("siteUser", { userId: "site_admin", role: "admin" });

    const teamA = await ctx.db.insert("projects", {
      name: "Team A",
      description: "",
      workspaceId,
    });
    const teamB = await ctx.db.insert("projects", {
      name: "Team B",
      description: "",
      workspaceId,
    });
    const otherTeam = await ctx.db.insert("projects", {
      name: "Other team",
      description: "",
      workspaceId: otherWorkspaceId,
    });
    for (const [userId, projectId, role, ws] of [
      ["coach_a", teamA, "coach", workspaceId],
      ["member_a", teamA, "member", workspaceId],
      ["org_member", teamA, "member", workspaceId],
      ["coach_b", teamB, "coach", workspaceId],
      ["member_b", teamB, "member", workspaceId],
      ["other_coach", otherTeam, "coach", otherWorkspaceId],
    ] as const) {
      await ctx.db.insert("userToProject", {
        workspaceId: ws,
        userId,
        projectId,
        role,
      });
    }

    for (const authId of [
      "ws_admin",
      "org_member",
      "coach_a",
      "member_a",
      "coach_b",
      "member_b",
      "other_admin",
      "other_coach",
      "site_admin",
      "outsider",
    ]) {
      await ctx.db.insert("users", {
        authId,
        email: `${authId}@example.com`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    }

    const programId = await ctx.db.insert("programs", {
      name: "Program",
      status: "active",
      workspaceId,
      createdBy: "ws_admin",
      createdAt: Date.now(),
    });

    await ctx.db.patch(teamA, { programId });

    return {
      workspaceId,
      otherWorkspaceId,
      teamA,
      teamB,
      otherTeam,
      programId,
    };
  });

  return {
    t,
    ...ids,
    as: (subject: string) => t.withIdentity({ subject }),
  };
}

type Env = Awaited<ReturnType<typeof setup>>;

const emails = (users: { email: string }[]) =>
  users.map((u) => u.email.replace("@example.com", "")).sort();

describe("permission helpers", () => {
  it("getTeamAccess reports the level and the team role", async () => {
    const env = await setup();
    const access = (userId: string, projectId = env.teamA) =>
      env.t.run((ctx) => getTeamAccess(ctx, userId, projectId));

    expect(await access("site_admin")).toEqual({
      level: "site",
      teamRole: null,
    });
    expect(await access("ws_admin")).toEqual({
      level: "organization",
      teamRole: null,
    });
    expect(await access("coach_a")).toEqual({
      level: "team",
      teamRole: "coach",
    });
    expect(await access("member_a")).toEqual({
      level: "team",
      teamRole: "member",
    });
  });

  it("getTeamAccess is null for anyone with no stake in the team", async () => {
    const env = await setup();
    const access = (userId: string, projectId = env.teamA) =>
      env.t.run((ctx) => getTeamAccess(ctx, userId, projectId));

    expect(await access("outsider")).toBeNull();
    expect(await access("other_admin")).toBeNull(); // admin of another org
    expect(await access("coach_b")).toBeNull(); // coach of another team
    expect(await access("org_member", env.teamB)).toBeNull(); // org member, not on B
  });

  it("assertTeamAccess throws for outsiders and passes for the team", async () => {
    const env = await setup();
    await expect(
      env.t.run((ctx) => assertTeamAccess(ctx, "outsider", env.teamA)),
    ).rejects.toThrow(/access to this project/);
    await expect(
      env.t.run((ctx) => assertTeamAccess(ctx, "coach_a", env.teamA)),
    ).resolves.toEqual({ level: "team", teamRole: "coach" });
  });

  it("assertProgramAdmin is for organization admins only", async () => {
    const env = await setup();
    const run = (userId: string) =>
      env.t.run((ctx) => assertProgramAdmin(ctx, userId, env.programId));

    await expect(run("ws_admin")).resolves.toMatchObject({
      program: { name: "Program" },
    });
    await expect(run("site_admin")).resolves.toBeDefined();
    for (const userId of ["coach_a", "org_member", "other_admin", "outsider"]) {
      await expect(run(userId)).rejects.toThrow(/organization admins/);
    }
  });
});

describe("team data is only readable by the team and its admins", () => {
  type Call = (env: Env, subject: string | null) => Promise<unknown>;
  const calls: Record<string, Call> = {
    "userToProjects.listUsersForProject": (env, s) =>
      (s === null ? env.t : env.as(s)).query(
        api.userToProjects.listUsersForProject,
        { projectId: env.teamA },
      ),
    "userToProjects.listCoachesForProject": (env, s) =>
      (s === null ? env.t : env.as(s)).query(
        api.userToProjects.listCoachesForProject,
        { projectId: env.teamA },
      ),
    "edges.listForProject": (env, s) =>
      (s === null ? env.t : env.as(s)).query(api.edges.listForProject, {
        projectId: env.teamA,
      }),
    "userToProjects.hasAccess": (env, s) =>
      (s === null ? env.t : env.as(s)).query(api.userToProjects.hasAccess, {
        userId: "coach_a",
        projectId: env.teamA,
      }),
    "userToProjects.isCoach": (env, s) =>
      (s === null ? env.t : env.as(s)).query(api.userToProjects.isCoach, {
        userId: "coach_a",
        projectId: env.teamA,
      }),
  };

  for (const [name, call] of Object.entries(calls)) {
    describe(name, () => {
      it.each(["coach_a", "member_a", "ws_admin", "site_admin"])(
        "allows %s",
        async (subject) => {
          const env = await setup();
          await expect(call(env, subject)).resolves.toBeDefined();
        },
      );

      it.each([
        "outsider",
        "other_admin", // admin of a different organization
        "coach_b", // coach of a different team in the same organization
        "other_coach",
      ])("rejects %s", async (subject) => {
        const env = await setup();
        await expect(call(env, subject)).rejects.toThrow();
      });

      it("rejects a caller who is not signed in", async () => {
        const env = await setup();
        await expect(call(env, null)).rejects.toThrow();
      });
    });
  }
});

describe("presence is scoped to a team's room", () => {
  const room = (projectId: string) => `project:${projectId}:tasks`;

  it("lets a team member join, update and read the room", async () => {
    const env = await setup();
    const room_ = room(env.teamA);
    const asMember = env.as("member_a");
    await asMember.mutation(api.presence.update, {
      room: room_,
      user: "member_a",
      data: { x: 1 },
    });
    await asMember.mutation(api.presence.heartbeat, {
      room: room_,
      user: "member_a",
    });
    const entries = await asMember.query(api.presence.list, { room: room_ });
    expect(entries.map((e) => e.user)).toEqual(["member_a"]);
  });

  it("keeps other teams, other organizations and strangers out", async () => {
    const env = await setup();
    const room_ = room(env.teamA);
    for (const subject of ["coach_b", "other_admin", "outsider"]) {
      const as = env.as(subject);
      await expect(
        as.query(api.presence.list, { room: room_ }),
      ).rejects.toThrow();
      await expect(
        as.mutation(api.presence.update, {
          room: room_,
          user: subject,
          data: {},
        }),
      ).rejects.toThrow();
      await expect(
        as.mutation(api.presence.heartbeat, { room: room_, user: subject }),
      ).rejects.toThrow();
    }
  });

  it("rejects a room that is not a team's room", async () => {
    const env = await setup();
    await expect(
      env.as("ws_admin").query(api.presence.list, { room: "anything" }),
    ).rejects.toThrow(/room/i);
  });
});

describe("organization-level reads", () => {
  it("projects.listByWorkspace gives admins every team", async () => {
    const env = await setup();
    for (const subject of ["ws_admin", "site_admin"]) {
      const teams = await env
        .as(subject)
        .query(api.projects.listByWorkspace, { workspaceSlug: "naamal" });
      expect(teams.map((p) => p.name).sort()).toEqual(["Team A", "Team B"]);
    }
  });

  it("projects.listByWorkspace gives everyone else only their own teams", async () => {
    const env = await setup();
    // A team-only coach (no organization membership) and a plain org member.
    for (const subject of ["coach_a", "org_member"]) {
      const teams = await env
        .as(subject)
        .query(api.projects.listByWorkspace, { workspaceSlug: "naamal" });
      expect(teams.map((p) => p.name)).toEqual(["Team A"]);
    }
  });

  it("a coach of several teams sees all of them, and only them", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.insert("userToProject", {
        workspaceId: env.workspaceId,
        userId: "coach_a",
        projectId: env.teamB,
        role: "coach",
      }),
    );
    const teams = await env
      .as("coach_a")
      .query(api.projects.listByWorkspace, { workspaceSlug: "naamal" });
    expect(teams.map((p) => p.name).sort()).toEqual(["Team A", "Team B"]);
  });

  it("projects.listByWorkspace rejects people with no team in the organization", async () => {
    const env = await setup();
    for (const subject of ["outsider", "other_admin", "other_coach"]) {
      await expect(
        env
          .as(subject)
          .query(api.projects.listByWorkspace, { workspaceSlug: "naamal" }),
      ).rejects.toThrow();
    }
  });

  it("the organization's people, invitations and templates are admin-only", async () => {
    const env = await setup();
    const reads = (subject: string) => [
      env.as(subject).query(api.workspaceToUser.listUsersForWorkspace, {
        workspaceSlug: "naamal",
      }),
      env.as(subject).query(api.workspaceInvitations.listForWorkspace, {
        workspaceSlug: "naamal",
      }),
      env.as(subject).query(api.projectTemplates.listForWorkspace, {
        workspaceSlug: "naamal",
      }),
    ];

    for (const subject of ["ws_admin", "site_admin"]) {
      for (const read of reads(subject)) {
        await expect(read).resolves.toBeDefined();
      }
    }
    for (const subject of ["coach_a", "member_a", "org_member"]) {
      for (const read of reads(subject)) {
        await expect(read).rejects.toThrow();
      }
    }
  });
});

describe("a team-only user can enter their organization, and no other", () => {
  it("resolves the organization and a plain member role", async () => {
    const env = await setup();
    const asCoach = env.as("coach_a");

    const org = await asCoach.query(api.workspaces.getBySlug, {
      slug: "naamal",
    });
    expect(org?.name).toBe("Naamal");
    expect(
      await asCoach.query(api.workspaceToUser.getUserRole, { slug: "naamal" }),
    ).toBe("member");
    expect(
      await asCoach.query(api.workspaces.get, { workspaceSlug: "naamal" }),
    ).toMatchObject({ slug: "naamal" });
  });

  it("lists the organization they are on a team in", async () => {
    const env = await setup();
    const orgs = await env.as("coach_a").query(api.workspaces.listForUser, {});
    expect(orgs.map((o) => [o.workspace.slug, o.role])).toEqual([
      ["naamal", "member"],
    ]);
  });

  it("lists no organization for someone with no team and no membership", async () => {
    const env = await setup();
    expect(
      await env.as("outsider").query(api.workspaces.listForUser, {}),
    ).toEqual([]);
  });

  it("is refused by every other organization", async () => {
    const env = await setup();
    const asCoach = env.as("coach_a");
    await expect(
      asCoach.query(api.workspaces.getBySlug, { slug: "other-org" }),
    ).rejects.toThrow();
    expect(
      await asCoach.query(api.workspaceToUser.getUserRole, {
        slug: "other-org",
      }),
    ).toBeNull();
  });

  it("is refused for someone with no team and no membership", async () => {
    const env = await setup();
    await expect(
      env.as("outsider").query(api.workspaces.getBySlug, { slug: "naamal" }),
    ).rejects.toThrow();
    expect(
      await env
        .as("outsider")
        .query(api.workspaceToUser.getUserRole, { slug: "naamal" }),
    ).toBeNull();
  });

  it("an admin keeps their own role", async () => {
    const env = await setup();
    expect(
      await env
        .as("ws_admin")
        .query(api.workspaceToUser.getUserRole, { slug: "naamal" }),
    ).toBe("admin");
  });
});

describe("users are only visible to people who share a team or organization", () => {
  it("site admins see everyone", async () => {
    const env = await setup();
    const users = await env.as("site_admin").query(api.users.listAll, {});
    expect(users).toHaveLength(10);
  });

  it("an organization admin sees their organization, not other ones", async () => {
    const env = await setup();
    const users = await env.as("ws_admin").query(api.users.listAll, {});
    expect(emails(users)).toEqual([
      "coach_a",
      "coach_b",
      "member_a",
      "member_b",
      "org_member",
      "ws_admin",
    ]);
  });

  it("a team member sees only their teammates", async () => {
    const env = await setup();
    const users = await env.as("member_a").query(api.users.listAll, {});
    expect(emails(users)).toEqual(["coach_a", "member_a", "org_member"]);
  });

  it("a coach sees only their teammates, like a member", async () => {
    const env = await setup();
    const users = await env.as("coach_a").query(api.users.listAll, {});
    expect(emails(users)).toEqual(["coach_a", "member_a", "org_member"]);
  });

  it("a coach of several teams sees the people on all of them", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.insert("userToProject", {
        workspaceId: env.workspaceId,
        userId: "coach_a",
        projectId: env.teamB,
        role: "coach",
      }),
    );
    const users = await env.as("coach_a").query(api.users.listAll, {});
    expect(emails(users)).toEqual([
      "coach_a",
      "coach_b",
      "member_a",
      "member_b",
      "org_member",
    ]);
  });

  it("a stranger sees only themselves", async () => {
    const env = await setup();
    const users = await env.as("outsider").query(api.users.listAll, {});
    expect(emails(users)).toEqual(["outsider"]);
  });

  it("never shows another organization's people", async () => {
    const env = await setup();
    for (const subject of ["coach_a", "member_a", "ws_admin"]) {
      const users = await env.as(subject).query(api.users.listAll, {});
      expect(emails(users)).not.toContain("other_admin");
      expect(emails(users)).not.toContain("other_coach");
    }
  });

  it("listByAuthIds drops anyone the caller may not see", async () => {
    const env = await setup();
    const users = await env.as("member_a").query(api.users.listByAuthIds, {
      authIds: ["coach_a", "coach_b", "other_admin", "member_a"],
    });
    expect(emails(users)).toEqual(["coach_a", "member_a"]);
  });

  it("getByAuthId returns nothing for someone the caller may not see", async () => {
    const env = await setup();
    expect(
      await env.as("member_a").query(api.users.getByAuthId, {
        authId: "other_admin",
      }),
    ).toBeNull();
    expect(
      await env.as("member_a").query(api.users.getByAuthId, {
        authId: "coach_a",
      }),
    ).toMatchObject({ id: "coach_a" });
  });
});

describe("assigning people to a team", () => {
  it("refuses an organization that is not the team's own", async () => {
    const env = await setup();
    await expect(
      env.as("ws_admin").mutation(api.userToProjects.assign, {
        userId: "outsider",
        projectId: env.teamA,
        workspaceSlug: "other-org",
        role: "member",
      }),
    ).rejects.toThrow(/own organization/i);
  });

  it("records the team's real organization", async () => {
    const env = await setup();
    await env.as("ws_admin").mutation(api.userToProjects.assign, {
      userId: "outsider",
      projectId: env.teamA,
      workspaceSlug: "naamal",
      role: "member",
    });
    const row = await env.t.run((ctx) =>
      ctx.db
        .query("userToProject")
        .withIndex("by_userId_and_projectId", (q) =>
          q.eq("userId", "outsider").eq("projectId", env.teamA),
        )
        .unique(),
    );
    expect(row?.workspaceId).toBe(env.workspaceId);
  });
});

describe("managing a team's people", () => {
  const people = async (env: Env) =>
    (
      await env.as("ws_admin").query(api.userToProjects.listUsersForProject, {
        projectId: env.teamA,
      })
    )
      .map((p) => `${p.userId}:${p.role}`)
      .sort();

  const assignOutsider = (env: Env, subject: string) =>
    env.as(subject).mutation(api.userToProjects.assign, {
      userId: "outsider",
      projectId: env.teamA,
      workspaceSlug: "naamal",
      role: "member",
    });

  // Adding people is an admin task; coaches look after the people already there.
  it.each(["ws_admin", "site_admin"])(
    "%s can add, re-role and remove people",
    async (subject) => {
      const env = await setup();
      const as = env.as(subject);

      await assignOutsider(env, subject);
      expect(await people(env)).toContain("outsider:member");

      await as.mutation(api.userToProjects.updateRole, {
        userId: "outsider",
        projectId: env.teamA,
        role: "coach",
      });
      expect(await people(env)).toContain("outsider:coach");

      await as.mutation(api.userToProjects.remove, {
        userId: "outsider",
        projectId: env.teamA,
      });
      expect(await people(env)).not.toContain("outsider:coach");
    },
  );

  it("a coach cannot add people, even by id", async () => {
    const env = await setup();
    await expect(assignOutsider(env, "coach_a")).rejects.toThrow(
      /organization admins/i,
    );
    expect(await people(env)).not.toContain("outsider:member");
  });

  it("a coach can still change roles and remove people on their team", async () => {
    const env = await setup();
    const asCoach = env.as("coach_a");
    await asCoach.mutation(api.userToProjects.updateRole, {
      userId: "member_a",
      projectId: env.teamA,
      role: "coach",
    });
    expect(await people(env)).toContain("member_a:coach");
    await asCoach.mutation(api.userToProjects.remove, {
      userId: "org_member",
      projectId: env.teamA,
    });
    expect(await people(env)).not.toContain("org_member:member");
  });

  it.each(["member_a", "org_member", "outsider", "other_admin", "coach_b"])(
    "%s cannot manage the team's people at all",
    async (subject) => {
      const env = await setup();
      const as = env.as(subject);
      await expect(assignOutsider(env, subject)).rejects.toThrow();
      await expect(
        as.mutation(api.userToProjects.updateRole, {
          userId: "member_a",
          projectId: env.teamA,
          role: "coach",
        }),
      ).rejects.toThrow();
      await expect(
        as.mutation(api.userToProjects.remove, {
          userId: "member_a",
          projectId: env.teamA,
        }),
      ).rejects.toThrow();
      expect(await people(env)).toContain("member_a:member");
    },
  );
});

describe("programs.listTeams", () => {
  it("lists a program's teams with their people", async () => {
    const env = await setup();
    const teams = await env
      .as("ws_admin")
      .query(api.programs.listTeams, { programId: env.programId });

    expect(teams).toHaveLength(1);
    const [team] = teams;
    expect(team).toMatchObject({
      projectId: env.teamA,
      name: "Team A",
      coachCount: 1,
      memberCount: 2,
    });
    expect(team.people.map((p) => `${p.userId}:${p.role}`).sort()).toEqual([
      "coach_a:coach",
      "member_a:member",
      "org_member:member",
    ]);
  });

  it("leaves out teams in other programs", async () => {
    const env = await setup();
    // Team B has no program, so it is not in this one.
    const names = (
      await env
        .as("ws_admin")
        .query(api.programs.listTeams, { programId: env.programId })
    ).map((t) => t.name);
    expect(names).not.toContain("Team B");
  });

  it("is an organization-admin view", async () => {
    const env = await setup();
    await expect(
      env
        .as("site_admin")
        .query(api.programs.listTeams, { programId: env.programId }),
    ).resolves.toHaveLength(1);
    for (const subject of [
      "coach_a",
      "member_a",
      "org_member",
      "other_admin",
    ]) {
      await expect(
        env
          .as(subject)
          .query(api.programs.listTeams, { programId: env.programId }),
      ).rejects.toThrow(/organization admins/);
    }
  });
});

describe("admins can do everything inside their teams", () => {
  const seedTask = (env: Env, projectId = env.teamA) =>
    env.t.run(async (ctx) => {
      const taskId = await ctx.db.insert("tasks", {
        projectId,
        label: "Existing",
      });
      await ctx.db.insert("taskNodes", {
        taskId,
        projectId,
        type: "task",
        position: { x: 0, y: 0 },
      });
      return taskId;
    });

  it.each(["ws_admin", "site_admin"])(
    "%s, not on the team, can create, move, edit and delete tasks",
    async (subject) => {
      const env = await setup();
      const as = env.as(subject);

      const taskId = await as.mutation(api.tasks.create, {
        projectId: env.teamA,
        type: "task",
        position: { x: 1, y: 2 },
        data: { label: "From an admin" },
      });
      await as.mutation(api.tasks.updatePosition, {
        taskId,
        position: { x: 5, y: 6 },
      });
      await as.mutation(api.tasks.updateData, {
        taskId,
        data: { label: "Renamed" },
      });
      expect(await as.query(api.tasks.get, { taskId })).toMatchObject({
        label: "Renamed",
      });
      await as.mutation(api.tasks.remove, { taskId });
      expect(await as.query(api.tasks.get, { taskId })).toBeNull();
    },
  );

  it.each(["ws_admin", "site_admin"])(
    "%s can connect tasks, edit workstreams and update the project",
    async (subject) => {
      const env = await setup();
      const as = env.as(subject);
      const a = await seedTask(env);
      const b = await seedTask(env);

      await as.mutation(api.edges.create, {
        projectId: env.teamA,
        source: a,
        target: b,
      });
      await expect(
        as.query(api.workstreams.listForProject, { projectId: env.teamA }),
      ).resolves.toEqual([]);
      // projectMutation, coach-only: admins pass it too.
      await as.mutation(api.projects.update, {
        projectId: env.teamA,
        name: "Renamed by admin",
      });
      const project = await as.query(api.projects.get, {
        projectId: env.teamA,
      });
      expect(project.name).toBe("Renamed by admin");
    },
  );

  it("an admin's power stops at their organization's teams", async () => {
    const env = await setup();
    const asOther = env.as("other_admin");
    await expect(
      asOther.mutation(api.tasks.create, {
        projectId: env.teamA,
        type: "task",
        position: { x: 0, y: 0 },
        data: { label: "Nope" },
      }),
    ).rejects.toThrow();
    await expect(
      asOther.mutation(api.projects.update, {
        projectId: env.teamA,
        name: "Hijacked",
      }),
    ).rejects.toThrow();
  });

  it("members still cannot do what only coaches can", async () => {
    const env = await setup();
    await expect(
      env.as("member_a").mutation(api.projects.update, {
        projectId: env.teamA,
        name: "Renamed by member",
      }),
    ).rejects.toThrow(/coach/i);
    // ...but they can still work on tasks.
    await expect(
      env.as("member_a").mutation(api.tasks.create, {
        projectId: env.teamA,
        type: "task",
        position: { x: 0, y: 0 },
        data: { label: "Member task" },
      }),
    ).resolves.toBeDefined();
  });

  it("people with no stake in the team are still refused", async () => {
    const env = await setup();
    for (const subject of ["outsider", "coach_b", "other_coach"]) {
      await expect(
        env.as(subject).mutation(api.tasks.create, {
          projectId: env.teamA,
          type: "task",
          position: { x: 0, y: 0 },
          data: { label: "Nope" },
        }),
      ).rejects.toThrow();
    }
  });
});

describe("programs.listAllTeams", () => {
  const list = (env: Env, subject: string) =>
    env
      .as(subject)
      .query(api.programs.listAllTeams, { workspaceSlug: "naamal" });

  it("lists every team, whatever inner program it is in, with people and staffing", async () => {
    const env = await setup();
    const teams = await list(env, "ws_admin");

    // Team A is in a program, Team B is in none: both appear.
    expect(teams.map((t) => t.name).sort()).toEqual(["Team A", "Team B"]);
    const a = teams.find((t) => t.name === "Team A");
    expect(a).toMatchObject({
      projectId: env.teamA,
      coachCount: 1,
      memberCount: 2,
    });
    expect(a?.staffing).toEqual({
      coachesNeeded: 0,
      membersNeeded: 0,
      complete: true,
    });
    // Team B has one coach and one member, so it still needs a member.
    const b = teams.find((t) => t.name === "Team B");
    expect(b?.staffing).toEqual({
      coachesNeeded: 0,
      membersNeeded: 1,
      complete: false,
    });
    expect(a?.people.map((p) => `${p.userId}:${p.role}`).sort()).toEqual([
      "coach_a:coach",
      "member_a:member",
      "org_member:member",
    ]);
  });

  it("flags a team that is short of people", async () => {
    const env = await setup();
    const emptyId = await env.as("ws_admin").mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "Empty team",
      description: "",
    });
    const teams = await list(env, "ws_admin");
    const empty = teams.find((t) => t.projectId === emptyId);
    expect(empty?.staffing).toEqual({
      coachesNeeded: 1,
      membersNeeded: 2,
      complete: false,
    });
  });

  it("never includes another organization's teams", async () => {
    const env = await setup();
    const names = (await list(env, "ws_admin")).map((t) => t.name);
    expect(names).not.toContain("Other team");
  });

  it("is an admin view: site admins yes; coaches, members, outsiders and other admins no", async () => {
    const env = await setup();
    await expect(list(env, "site_admin")).resolves.toHaveLength(2);
    for (const subject of [
      "coach_a",
      "member_a",
      "org_member",
      "outsider",
      "other_admin",
    ]) {
      await expect(list(env, subject)).rejects.toThrow();
    }
  });
});
