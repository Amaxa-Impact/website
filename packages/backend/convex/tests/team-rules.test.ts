import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";

import type { Id } from "../_generated/dataModel";
import { api } from "../_generated/api";
import schema from "../schema";
import { MIN_COACHES, MIN_MEMBERS, teamStaffing } from "../teamRules";
import { modules } from "./test.setup";

// permissions.ts treats every non-production environment as an e2e run (all
// users are site admins), which would make the checks below vacuous. It reads
// the variable when first imported, so the stub is hoisted above the imports.
vi.hoisted(() => {
  process.env.NODE_ENV = "production";
});

/**
 * One organization with a program and three teams:
 *  - full:  1 coach, 2 members  (complete)
 *  - duo:   2 coaches, 2 members
 *  - thin:  no coach, 1 member  (incomplete)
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
    await ctx.db.insert("workspaceToUser", {
      workspaceId,
      userId: "ws_admin",
      role: "admin",
    });
    const programId = await ctx.db.insert("programs", {
      workspaceId,
      name: "AWS training",
      status: "active",
      createdBy: "ws_admin",
      createdAt: Date.now(),
    });

    const team = async (
      name: string,
      people: [string, "coach" | "member"][],
    ) => {
      const projectId = await ctx.db.insert("projects", {
        name,
        description: "",
        workspaceId,
        programId,
      });
      for (const [userId, role] of people) {
        await ctx.db.insert("userToProject", {
          workspaceId,
          userId,
          projectId,
          role,
        });
      }
      return projectId;
    };

    const full = await team("Full", [
      ["coach_f", "coach"],
      ["m1", "member"],
      ["m2", "member"],
    ]);
    const duo = await team("Duo", [
      ["coach_d1", "coach"],
      ["coach_d2", "coach"],
      ["m3", "member"],
      ["m4", "member"],
    ]);
    const thin = await team("Thin", [["m5", "member"]]);

    for (const authId of ["new_coach", "new_coach_2", "m1", "coach_f"]) {
      await ctx.db.insert("users", {
        authId,
        email: `${authId}@example.com`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    }

    return { workspaceId, programId, full, duo, thin };
  });

  return { t, ...ids, as: (subject: string) => t.withIdentity({ subject }) };
}

type Env = Awaited<ReturnType<typeof setup>>;

const peopleOf = async (env: Env, projectId: Id<"projects">) =>
  (
    await env
      .as("ws_admin")
      .query(api.userToProjects.listUsersForProject, { projectId })
  )
    .map((p) => `${p.userId}:${p.role}`)
    .sort();

describe("teamStaffing", () => {
  const people = (coaches: number, members: number) => [
    ...Array.from({ length: coaches }, () => ({ role: "coach" as const })),
    ...Array.from({ length: members }, () => ({ role: "member" as const })),
  ];

  it("asks for at least 1 coach and 2 members", () => {
    expect(MIN_COACHES).toBe(1);
    expect(MIN_MEMBERS).toBe(2);
  });

  it("is complete at the minimum and above", () => {
    expect(teamStaffing(people(1, 2))).toEqual({
      coachCount: 1,
      memberCount: 2,
      coachesNeeded: 0,
      membersNeeded: 0,
      complete: true,
    });
    expect(teamStaffing(people(3, 10)).complete).toBe(true);
  });

  it("says what is missing", () => {
    expect(teamStaffing(people(0, 0))).toMatchObject({
      coachesNeeded: 1,
      membersNeeded: 2,
      complete: false,
    });
    expect(teamStaffing(people(1, 1))).toMatchObject({
      coachesNeeded: 0,
      membersNeeded: 1,
      complete: false,
    });
    expect(teamStaffing(people(0, 5))).toMatchObject({
      coachesNeeded: 1,
      membersNeeded: 0,
      complete: false,
    });
  });
});

describe("the last coach cannot leave", () => {
  it("cannot be removed, by an admin or by themselves", async () => {
    const env = await setup();
    for (const subject of ["ws_admin", "coach_f"]) {
      await expect(
        env.as(subject).mutation(api.userToProjects.remove, {
          userId: "coach_f",
          projectId: env.full,
        }),
      ).rejects.toThrow(/at least one coach/i);
    }
    expect(await peopleOf(env, env.full)).toContain("coach_f:coach");
  });

  it("cannot be demoted to member", async () => {
    const env = await setup();
    await expect(
      env.as("ws_admin").mutation(api.userToProjects.updateRole, {
        userId: "coach_f",
        projectId: env.full,
        role: "member",
      }),
    ).rejects.toThrow(/at least one coach/i);
    expect(await peopleOf(env, env.full)).toContain("coach_f:coach");
  });

  it("can leave once another coach is on the team", async () => {
    const env = await setup();
    await env.as("ws_admin").mutation(api.userToProjects.remove, {
      userId: "coach_d1",
      projectId: env.duo,
    });
    expect(await peopleOf(env, env.duo)).toEqual([
      "coach_d2:coach",
      "m3:member",
      "m4:member",
    ]);
    // Now coach_d2 is the last one.
    await expect(
      env.as("ws_admin").mutation(api.userToProjects.remove, {
        userId: "coach_d2",
        projectId: env.duo,
      }),
    ).rejects.toThrow(/at least one coach/i);
  });

  it("can be replaced by promoting a member first", async () => {
    const env = await setup();
    const admin = env.as("ws_admin");
    await admin.mutation(api.userToProjects.updateRole, {
      userId: "m1",
      projectId: env.full,
      role: "coach",
    });
    await admin.mutation(api.userToProjects.updateRole, {
      userId: "coach_f",
      projectId: env.full,
      role: "member",
    });
    expect(await peopleOf(env, env.full)).toEqual([
      "coach_f:member",
      "m1:coach",
      "m2:member",
    ]);
  });

  it("is not blocked when the role does not change", async () => {
    const env = await setup();
    await expect(
      env.as("ws_admin").mutation(api.userToProjects.updateRole, {
        userId: "coach_f",
        projectId: env.full,
        role: "coach",
      }),
    ).resolves.toBeNull();
  });

  it("does not stop members leaving: a team may drop below 2 members", async () => {
    const env = await setup();
    await env.as("ws_admin").mutation(api.userToProjects.remove, {
      userId: "m1",
      projectId: env.full,
    });
    expect(await peopleOf(env, env.full)).toEqual([
      "coach_f:coach",
      "m2:member",
    ]);
  });

  it("does not trap a team that already has no coach", async () => {
    const env = await setup();
    await env.as("ws_admin").mutation(api.userToProjects.remove, {
      userId: "m5",
      projectId: env.thin,
    });
    expect(await peopleOf(env, env.thin)).toEqual([]);
  });
});

describe("creating a team", () => {
  it("does not make the admin who creates it a coach", async () => {
    const env = await setup();
    const projectId = await env.as("ws_admin").mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "New team",
      description: "",
      programId: env.programId,
    });
    expect(await peopleOf(env, projectId)).toEqual([]);
  });

  it("is not blocked by a missing coach or members", async () => {
    const env = await setup();
    await expect(
      env.as("ws_admin").mutation(api.projects.create, {
        workspaceSlug: "naamal",
        name: "Empty team",
        description: "",
      }),
    ).resolves.toBeDefined();
  });

  it("can name the coaches to start with", async () => {
    const env = await setup();
    const projectId = await env.as("ws_admin").mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "New team",
      description: "",
      programId: env.programId,
      coachUserIds: ["new_coach", "new_coach_2", "new_coach"],
    });
    expect(await peopleOf(env, projectId)).toEqual([
      "new_coach:coach",
      "new_coach_2:coach",
    ]);
    const rows = await env.t.run((ctx) =>
      ctx.db
        .query("userToProject")
        .withIndex("by_projectId", (q) => q.eq("projectId", projectId))
        .collect(),
    );
    expect(rows.every((r) => r.workspaceId === env.workspaceId)).toBe(true);
  });

  it("refuses a coach who is not a known user, creating nothing", async () => {
    const env = await setup();
    await expect(
      env.as("ws_admin").mutation(api.projects.create, {
        workspaceSlug: "naamal",
        name: "Typo team",
        description: "",
        coachUserIds: ["nobody"],
      }),
    ).rejects.toThrow(/not a known user/i);
    const names = await env.t.run(async (ctx) =>
      (await ctx.db.query("projects").collect()).map((p) => p.name),
    );
    expect(names).not.toContain("Typo team");
  });

  it("works the same way from a template", async () => {
    const env = await setup();
    const templateId = await env.t.run((ctx) =>
      ctx.db.insert("projectTemplates", {
        workspaceId: env.workspaceId,
        name: "Template",
        description: "",
        isPublic: false,
        createdBy: "ws_admin",
      }),
    );
    const admin = env.as("ws_admin");
    const plain = await admin.mutation(api.projects.createFromTemplate, {
      workspaceSlug: "naamal",
      templateId,
      name: "From template",
      description: "",
    });
    expect(await peopleOf(env, plain)).toEqual([]);

    const withCoach = await admin.mutation(api.projects.createFromTemplate, {
      workspaceSlug: "naamal",
      templateId,
      name: "From template 2",
      description: "",
      coachUserIds: ["new_coach"],
    });
    expect(await peopleOf(env, withCoach)).toEqual(["new_coach:coach"]);
  });
});

describe("staffing shows up in the admin queries", () => {
  it("programs.listTeams says what each team still needs", async () => {
    const env = await setup();
    const teams = await env
      .as("ws_admin")
      .query(api.programs.listTeams, { programId: env.programId });
    const byName = Object.fromEntries(teams.map((t) => [t.name, t.staffing]));

    expect(byName.Full).toEqual({
      coachesNeeded: 0,
      membersNeeded: 0,
      complete: true,
    });
    expect(byName.Duo).toEqual({
      coachesNeeded: 0,
      membersNeeded: 0,
      complete: true,
    });
    expect(byName.Thin).toEqual({
      coachesNeeded: 1,
      membersNeeded: 1,
      complete: false,
    });
  });

  it("programs.listByWorkspace counts the incomplete teams", async () => {
    const env = await setup();
    const [summary] = await env
      .as("ws_admin")
      .query(api.programs.listByWorkspace, { workspaceSlug: "naamal" });
    expect(summary.teamCount).toBe(3);
    expect(summary.incompleteTeamCount).toBe(1);
  });

  it("programs.get carries the same count", async () => {
    const env = await setup();
    const summary = await env
      .as("ws_admin")
      .query(api.programs.get, { programId: env.programId });
    expect(summary.incompleteTeamCount).toBe(1);
  });

  it("a team becomes complete as people are added", async () => {
    const env = await setup();
    const admin = env.as("ws_admin");
    await admin.mutation(api.userToProjects.assign, {
      userId: "new_coach",
      projectId: env.thin,
      workspaceSlug: "naamal",
      role: "coach",
    });
    await admin.mutation(api.userToProjects.assign, {
      userId: "m1",
      projectId: env.thin,
      workspaceSlug: "naamal",
      role: "member",
    });
    const [summary] = await admin.query(api.programs.listByWorkspace, {
      workspaceSlug: "naamal",
    });
    expect(summary.incompleteTeamCount).toBe(0);
  });
});
