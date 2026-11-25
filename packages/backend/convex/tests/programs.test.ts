import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";

import type { Id } from "../_generated/dataModel";
import { api, internal } from "../_generated/api";
import {
  DEFAULT_PROGRAM_SETTINGS,
  resolveProgramSettings,
} from "../programFields";
import schema from "../schema";
import { modules } from "./test.setup";

// permissions.ts treats every non-production environment as an e2e run (all
// users are site admins), which would make the permission checks below
// vacuous. Must be set before the modules are first loaded.
vi.stubEnv("NODE_ENV", "production");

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
      workspaceId: otherWorkspaceId,
      userId: "other_admin",
      role: "admin",
    });
    await ctx.db.insert("siteUser", { userId: "site_admin", role: "admin" });

    const projectId = await ctx.db.insert("projects", {
      name: "Orca Fundraiser",
      description: "GoFundMe",
      workspaceId,
    });
    const otherProjectId = await ctx.db.insert("projects", {
      name: "Other team",
      description: "",
      workspaceId: otherWorkspaceId,
    });
    for (const [userId, role] of [
      ["coach_user", "coach"],
      ["member_user", "member"],
    ] as const) {
      await ctx.db.insert("userToProject", {
        workspaceId,
        userId,
        projectId,
        role,
      });
    }

    return { workspaceId, otherWorkspaceId, projectId, otherProjectId };
  });

  return {
    t,
    ...ids,
    asAdmin: t.withIdentity({ subject: "ws_admin" }),
    asOtherAdmin: t.withIdentity({ subject: "other_admin" }),
    asSiteAdmin: t.withIdentity({ subject: "site_admin" }),
    asCoach: t.withIdentity({ subject: "coach_user" }),
    asMember: t.withIdentity({ subject: "member_user" }),
    asOutsider: t.withIdentity({ subject: "outsider" }),
  };
}

type Env = Awaited<ReturnType<typeof setup>>;

async function createProgram(env: Env, name = "AWS training") {
  return await env.asAdmin.mutation(api.programs.create, {
    workspaceSlug: "naamal",
    name,
  });
}

describe("resolveProgramSettings", () => {
  it("fills every unset value with its default", () => {
    expect(resolveProgramSettings(undefined)).toEqual({
      defaultTemplateId: undefined,
      ...DEFAULT_PROGRAM_SETTINGS,
    });
  });

  it("keeps values that are set, and falls back for blank labels", () => {
    const resolved = resolveProgramSettings({
      bufferMethod: "rss",
      safeRatio: 2,
      mentorPortalEnabled: false,
      coachLabel: "Trainer",
      memberLabel: "   ",
    });
    expect(resolved).toMatchObject({
      bufferMethod: "rss",
      safeRatio: 2,
      mentorPortalEnabled: false,
      coachLabel: "Trainer",
      memberLabel: "Member",
    });
  });
});

describe("creating and reading programs", () => {
  it("lets an organization admin create a program with default settings", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "  High school cohort  ",
      description: "Spring cohort",
      startDate: "2027-01-10",
      endDate: "2027-05-30",
    });

    const { program, resolvedSettings, teamCount } = await env.asAdmin.query(
      api.programs.get,
      { programId },
    );
    expect(program).toMatchObject({
      name: "High school cohort",
      description: "Spring cohort",
      status: "active",
      workspaceId: env.workspaceId,
      startDate: "2027-01-10",
      endDate: "2027-05-30",
    });
    expect(program.settings).toBeUndefined();
    expect(resolvedSettings).toMatchObject(DEFAULT_PROGRAM_SETTINGS);
    expect(teamCount).toBe(0);
  });

  it("stores settings and reports them resolved", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "University",
      settings: {
        bufferMethod: "rss",
        safeRatio: 2,
        mentorPortalEnabled: false,
        coachLabel: " Trainer ",
        memberLabel: "",
      },
    });
    const { program, resolvedSettings } = await env.asAdmin.query(
      api.programs.get,
      { programId },
    );
    // Labels are trimmed, and a blank label is not stored at all.
    expect(program.settings).toEqual({
      bufferMethod: "rss",
      safeRatio: 2,
      mentorPortalEnabled: false,
      coachLabel: "Trainer",
    });
    expect(resolvedSettings).toMatchObject({
      bufferMethod: "rss",
      coachLabel: "Trainer",
      memberLabel: "Member",
      mentorPortalEnabled: false,
    });
  });

  it("lists an organization's programs with their team counts", async () => {
    const env = await setup();
    const programId = await createProgram(env);
    await createProgram(env, "Second");
    await env.asAdmin.mutation(api.programs.assignProject, {
      projectId: env.projectId,
      programId,
    });

    const list = await env.asAdmin.query(api.programs.listByWorkspace, {
      workspaceSlug: "naamal",
    });
    expect(list.map((entry) => entry.program.name).sort()).toEqual([
      "AWS training",
      "Second",
    ]);
    const counts = Object.fromEntries(
      list.map((entry) => [entry.program.name, entry.teamCount]),
    );
    expect(counts).toEqual({ "AWS training": 1, Second: 0 });
  });
});

describe("validation", () => {
  it.each([
    ["a blank name", { name: "   " }, /needs a name/],
    [
      "an end before the start",
      { name: "X", startDate: "2027-05-01", endDate: "2027-04-01" },
      /endDate cannot be before startDate/,
    ],
    [
      "a date that is not a calendar date",
      { name: "X", startDate: "2027-02-30" },
      /YYYY-MM-DD/,
    ],
    [
      "a safe ratio below 1",
      { name: "X", settings: { safeRatio: 0.5 } },
      /safeRatio must be 1 or more/,
    ],
    [
      "a label that is too long",
      { name: "X", settings: { coachLabel: "x".repeat(31) } },
      /30 characters/,
    ],
  ])("rejects %s", async (_label, args, message) => {
    const env = await setup();
    await expect(
      env.asAdmin.mutation(api.programs.create, {
        workspaceSlug: "naamal",
        ...args,
      }),
    ).rejects.toThrow(message);
  });

  it("only accepts a default template the organization may use", async () => {
    const env = await setup();
    const ids = await env.t.run(async (ctx) => {
      const own = await ctx.db.insert("projectTemplates", {
        name: "Own",
        createdBy: "ws_admin",
        isPublic: false,
        workspaceId: env.workspaceId,
      });
      const publicGlobal = await ctx.db.insert("projectTemplates", {
        name: "Public global",
        createdBy: "site_admin",
        isPublic: true,
        workspaceId: null,
      });
      const privateGlobal = await ctx.db.insert("projectTemplates", {
        name: "Private global",
        createdBy: "site_admin",
        isPublic: false,
        workspaceId: null,
      });
      const foreign = await ctx.db.insert("projectTemplates", {
        name: "Foreign",
        createdBy: "other_admin",
        isPublic: true,
        workspaceId: env.otherWorkspaceId,
      });
      return { own, publicGlobal, privateGlobal, foreign };
    });

    for (const defaultTemplateId of [ids.own, ids.publicGlobal]) {
      await expect(
        env.asAdmin.mutation(api.programs.create, {
          workspaceSlug: "naamal",
          name: "ok",
          settings: { defaultTemplateId },
        }),
      ).resolves.toBeTruthy();
    }
    for (const defaultTemplateId of [ids.privateGlobal, ids.foreign]) {
      await expect(
        env.asAdmin.mutation(api.programs.create, {
          workspaceSlug: "naamal",
          name: "no",
          settings: { defaultTemplateId },
        }),
      ).rejects.toThrow(/not available/);
    }
  });
});

describe("who can see programs", () => {
  it.each(["asCoach", "asMember", "asOutsider", "asOtherAdmin"] as const)(
    "keeps %s out of the program level",
    async (who) => {
      const env = await setup();
      const programId = await createProgram(env);
      const as = env[who];

      await expect(
        as.query(api.programs.listByWorkspace, { workspaceSlug: "naamal" }),
      ).rejects.toThrow();
      await expect(as.query(api.programs.get, { programId })).rejects.toThrow(
        /organization admins/,
      );
      await expect(
        as.mutation(api.programs.create, {
          workspaceSlug: "naamal",
          name: "Sneaky",
        }),
      ).rejects.toThrow();
      await expect(
        as.mutation(api.programs.update, { programId, name: "Renamed" }),
      ).rejects.toThrow(/organization admins/);
      await expect(
        as.mutation(api.programs.remove, { programId }),
      ).rejects.toThrow(/organization admins/);
      await expect(
        as.mutation(api.programs.assignProject, {
          projectId: env.projectId,
          programId,
        }),
      ).rejects.toThrow(/organization admins/);

      const { program } = await env.asAdmin.query(api.programs.get, {
        programId,
      });
      expect(program.name).toBe("AWS training");
    },
  );

  it("lets a site admin manage any organization's programs", async () => {
    const env = await setup();
    const programId = await createProgram(env);
    await env.asSiteAdmin.mutation(api.programs.update, {
      programId,
      name: "Renamed by ámaxa",
    });
    const { program } = await env.asSiteAdmin.query(api.programs.get, {
      programId,
    });
    expect(program.name).toBe("Renamed by ámaxa");
  });

  it("requires sign-in", async () => {
    const env = await setup();
    const programId = await createProgram(env);
    await expect(
      env.t.query(api.programs.get, { programId }),
    ).rejects.toThrow();
  });
});

describe("updating and removing", () => {
  it("changes only the fields sent, and null clears a date or description", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "Cohort",
      description: "Old",
      startDate: "2027-01-01",
      endDate: "2027-06-01",
      settings: { safeRatio: 2 },
    });

    await env.asAdmin.mutation(api.programs.update, {
      programId,
      name: "Cohort 2",
      description: null,
      endDate: null,
      status: "archived",
    });
    const { program } = await env.asAdmin.query(api.programs.get, {
      programId,
    });
    expect(program).toMatchObject({
      name: "Cohort 2",
      status: "archived",
      startDate: "2027-01-01",
      settings: { safeRatio: 2 },
    });
    expect(program.description).toBeUndefined();
    expect(program.endDate).toBeUndefined();
  });

  it("replaces settings as a whole, and an empty object resets them", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "Cohort",
      settings: { safeRatio: 2, coachLabel: "Trainer" },
    });
    await env.asAdmin.mutation(api.programs.update, {
      programId,
      settings: { bufferMethod: "rss" },
    });
    let summary = await env.asAdmin.query(api.programs.get, { programId });
    expect(summary.program.settings).toEqual({ bufferMethod: "rss" });

    await env.asAdmin.mutation(api.programs.update, {
      programId,
      settings: {},
    });
    summary = await env.asAdmin.query(api.programs.get, { programId });
    expect(summary.resolvedSettings).toMatchObject(DEFAULT_PROGRAM_SETTINGS);
  });

  it("checks the dates against the stored ones when only one is sent", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "Cohort",
      startDate: "2027-03-01",
    });
    await expect(
      env.asAdmin.mutation(api.programs.update, {
        programId,
        endDate: "2027-02-01",
      }),
    ).rejects.toThrow(/endDate cannot be before startDate/);
  });

  it("deletes an empty program but refuses one that has teams", async () => {
    const env = await setup();
    const programId = await createProgram(env);
    await env.asAdmin.mutation(api.programs.assignProject, {
      projectId: env.projectId,
      programId,
    });
    await expect(
      env.asAdmin.mutation(api.programs.remove, { programId }),
    ).rejects.toThrow(/still has teams/);

    const emptyId = await createProgram(env, "Empty");
    await env.asAdmin.mutation(api.programs.remove, { programId: emptyId });
    await expect(
      env.asAdmin.query(api.programs.get, { programId: emptyId }),
    ).rejects.toThrow(/not found/);
  });
});

describe("assigning teams to programs", () => {
  it("moves a team between programs of its own organization", async () => {
    const env = await setup();
    const first = await createProgram(env, "First");
    const second = await createProgram(env, "Second");

    await env.asAdmin.mutation(api.programs.assignProject, {
      projectId: env.projectId,
      programId: first,
    });
    await env.asAdmin.mutation(api.programs.assignProject, {
      projectId: env.projectId,
      programId: second,
    });

    const project = await env.t.run((ctx) => ctx.db.get(env.projectId));
    expect(project?.programId).toBe(second);
  });

  it("never lets a team join another organization's program", async () => {
    const env = await setup();
    const foreignProgram = await env.asOtherAdmin.mutation(
      api.programs.create,
      { workspaceSlug: "other-org", name: "Theirs" },
    );

    // The site admin may manage both organizations, so only the
    // organization check stands between the team and the foreign program.
    await expect(
      env.asSiteAdmin.mutation(api.programs.assignProject, {
        projectId: env.projectId,
        programId: foreignProgram,
      }),
    ).rejects.toThrow(/own organization/);
    const project = await env.t.run((ctx) => ctx.db.get(env.projectId));
    expect(project?.programId).toBeUndefined();
  });

  it("will not move a team into an archived program", async () => {
    const env = await setup();
    const programId = await createProgram(env);
    await env.asAdmin.mutation(api.programs.update, {
      programId,
      status: "archived",
    });
    await expect(
      env.asAdmin.mutation(api.programs.assignProject, {
        projectId: env.projectId,
        programId,
      }),
    ).rejects.toThrow(/archived/);
  });
});

describe("new projects always get a program", () => {
  it("puts a project with no program into a default program, made once", async () => {
    const env = await setup();
    const first = await env.asAdmin.mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "Team A",
      description: "",
    });
    const second = await env.asAdmin.mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "Team B",
      description: "",
    });

    const { programs, a, b } = await env.t.run(async (ctx) => ({
      programs: await ctx.db
        .query("programs")
        .withIndex("by_workspaceId", (q) =>
          q.eq("workspaceId", env.workspaceId),
        )
        .collect(),
      a: await ctx.db.get(first),
      b: await ctx.db.get(second),
    }));
    expect(programs).toHaveLength(1);
    expect(programs[0]).toMatchObject({
      name: "Default program",
      isDefault: true,
      status: "active",
    });
    expect(a?.programId).toBe(programs[0]?._id);
    expect(b?.programId).toBe(programs[0]?._id);
  });

  it("uses the program it is given", async () => {
    const env = await setup();
    const programId = await createProgram(env);
    const projectId = await env.asAdmin.mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "Team A",
      description: "",
      programId,
    });
    const project = await env.asAdmin.query(api.projects.get, { projectId });
    expect(project.programId).toBe(programId);
  });

  it("rejects another organization's program, and an archived one", async () => {
    const env = await setup();
    const foreignProgram = await env.asOtherAdmin.mutation(
      api.programs.create,
      { workspaceSlug: "other-org", name: "Theirs" },
    );
    await expect(
      env.asAdmin.mutation(api.projects.create, {
        workspaceSlug: "naamal",
        name: "Team A",
        description: "",
        programId: foreignProgram,
      }),
    ).rejects.toThrow(/not found in this organization/);

    const archived = await createProgram(env, "Old");
    await env.asAdmin.mutation(api.programs.update, {
      programId: archived,
      status: "archived",
    });
    await expect(
      env.asAdmin.mutation(api.projects.create, {
        workspaceSlug: "naamal",
        name: "Team B",
        description: "",
        programId: archived,
      }),
    ).rejects.toThrow(/archived/);
  });

  it("applies to projects made from a template too", async () => {
    const env = await setup();
    const programId = await createProgram(env);
    const templateId = await env.t.run((ctx) =>
      ctx.db.insert("projectTemplates", {
        name: "Template",
        createdBy: "ws_admin",
        isPublic: false,
        workspaceId: env.workspaceId,
      }),
    );
    const projectId = await env.asAdmin.mutation(
      api.projects.createFromTemplate,
      {
        workspaceSlug: "naamal",
        templateId,
        name: "From template",
        description: "",
        programId,
      },
    );
    const project = await env.asAdmin.query(api.projects.get, { projectId });
    expect(project.programId).toBe(programId);

    const defaulted = await env.asAdmin.mutation(
      api.projects.createFromTemplate,
      {
        workspaceSlug: "naamal",
        templateId,
        name: "No program named",
        description: "",
      },
    );
    const after = await env.asAdmin.query(api.projects.get, {
      projectId: defaulted,
    });
    expect(after.programId).toBeDefined();
    expect(after.programId).not.toBe(programId);
  });

  it("returns programId when projects are listed", async () => {
    const env = await setup();
    const programId = await createProgram(env);
    await env.asAdmin.mutation(api.programs.assignProject, {
      projectId: env.projectId,
      programId,
    });
    const list = await env.asAdmin.query(api.projects.listByWorkspace, {
      workspaceSlug: "naamal",
    });
    expect(list.find((p) => p._id === env.projectId)?.programId).toBe(
      programId,
    );
  });
});

describe("backfillPrograms migration", () => {
  async function programsOf(env: Env, workspaceId: Id<"workspaces">) {
    return await env.t.run((ctx) =>
      ctx.db
        .query("programs")
        .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
        .collect(),
    );
  }

  it("reports what it would do on a dry run and writes nothing", async () => {
    const env = await setup();
    const result = await env.t.mutation(internal.migrations.backfillPrograms, {
      dryRun: true,
    });
    expect(result).toEqual({
      dryRun: true,
      workspacesWithUnassigned: 2,
      programsCreated: 2,
      projectsAssigned: 2,
      orphaned: 0,
    });
    expect(await programsOf(env, env.workspaceId)).toHaveLength(0);
    const project = await env.t.run((ctx) => ctx.db.get(env.projectId));
    expect(project?.programId).toBeUndefined();
  });

  it("gives each organization one default program holding its projects", async () => {
    const env = await setup();
    const result = await env.t.mutation(
      internal.migrations.backfillPrograms,
      {},
    );
    expect(result).toMatchObject({
      dryRun: false,
      programsCreated: 2,
      projectsAssigned: 2,
    });

    const [naamal] = await programsOf(env, env.workspaceId);
    const [other] = await programsOf(env, env.otherWorkspaceId);
    expect(naamal).toMatchObject({ name: "Default program", isDefault: true });
    const [project, otherProject] = await env.t.run(async (ctx) => [
      await ctx.db.get(env.projectId),
      await ctx.db.get(env.otherProjectId),
    ]);
    expect(project?.programId).toBe(naamal._id);
    // Each team lands in its own organization's program.
    expect(otherProject?.programId).toBe(other._id);
    expect(other._id).not.toBe(naamal._id);
  });

  it("is safe to run again, and leaves assigned projects alone", async () => {
    const env = await setup();
    const chosen = await createProgram(env);
    await env.asAdmin.mutation(api.programs.assignProject, {
      projectId: env.projectId,
      programId: chosen,
    });

    await env.t.mutation(internal.migrations.backfillPrograms, {});
    const again = await env.t.mutation(
      internal.migrations.backfillPrograms,
      {},
    );
    expect(again).toMatchObject({
      workspacesWithUnassigned: 0,
      programsCreated: 0,
      projectsAssigned: 0,
    });

    const project = await env.t.run((ctx) => ctx.db.get(env.projectId));
    expect(project?.programId).toBe(chosen);
    // Naamal's only project was already assigned, so it got no default program.
    expect(await programsOf(env, env.workspaceId)).toHaveLength(1);
    expect(await programsOf(env, env.otherWorkspaceId)).toHaveLength(1);
  });

  it("reuses an existing default program instead of adding another", async () => {
    const env = await setup();
    await env.asAdmin.mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "Made after programs",
      description: "",
    });
    await env.t.mutation(internal.migrations.backfillPrograms, {});
    const programs = await programsOf(env, env.workspaceId);
    expect(programs.filter((p) => p.isDefault)).toHaveLength(1);
    const project = await env.t.run((ctx) => ctx.db.get(env.projectId));
    expect(project?.programId).toBe(programs.find((p) => p.isDefault)?._id);
  });

  it("counts projects whose organization is missing and leaves them alone", async () => {
    const env = await setup();
    const orphanId = await env.t.run((ctx) =>
      ctx.db.insert("projects", {
        name: "Orphan",
        description: "",
        workspaceId: "not-a-real-workspace-id",
      }),
    );
    const result = await env.t.mutation(
      internal.migrations.backfillPrograms,
      {},
    );
    expect(result.orphaned).toBe(1);
    const orphan = await env.t.run((ctx) => ctx.db.get(orphanId));
    expect(orphan?.programId).toBeUndefined();
  });
});

describe("a team reads its program's settings", () => {
  const settingsFor = (env: Env, as: Env["asCoach"]) =>
    as.query(api.programs.settingsForTeam, { projectId: env.projectId });

  it("falls back to the defaults when the team has no program yet", async () => {
    const env = await setup();
    expect(await settingsFor(env, env.asCoach)).toEqual({
      coachLabel: "Coach",
      memberLabel: "Member",
      mentorPortalEnabled: true,
      homeLabel: "Home",
      planLabel: "Project Plan",
      hubLabel: "Mentor Hub",
    });
  });

  it("falls back to the defaults for a program with no settings", async () => {
    const env = await setup();
    const programId = await createProgram(env);
    await env.asAdmin.mutation(api.programs.assignProject, {
      projectId: env.projectId,
      programId,
    });
    expect(await settingsFor(env, env.asMember)).toEqual({
      coachLabel: "Coach",
      memberLabel: "Member",
      mentorPortalEnabled: true,
      homeLabel: "Home",
      planLabel: "Project Plan",
      hubLabel: "Mentor Hub",
    });
  });

  it("returns the program's own names for the sidebar items, and falls back per item", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "Scrum training",
      settings: {
        planLabel: "  Sprint Board ",
        hubLabel: "Training",
        homeLabel: "   ",
      },
    });
    await env.asAdmin.mutation(api.programs.assignProject, {
      projectId: env.projectId,
      programId,
    });
    expect(await settingsFor(env, env.asMember)).toMatchObject({
      homeLabel: "Home",
      planLabel: "Sprint Board",
      hubLabel: "Training",
    });
  });

  it("limits how long a sidebar name can be", async () => {
    const env = await setup();
    await expect(
      env.asAdmin.mutation(api.programs.create, {
        workspaceSlug: "naamal",
        name: "X",
        settings: { hubLabel: "x".repeat(31) },
      }),
    ).rejects.toThrow(/hubLabel/);
  });

  it("returns the program's labels and mentor-portal switch", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "AWS training",
      settings: {
        coachLabel: "Trainer",
        memberLabel: "Trainee",
        mentorPortalEnabled: false,
        safeRatio: 2,
      },
    });
    await env.asAdmin.mutation(api.programs.assignProject, {
      projectId: env.projectId,
      programId,
    });

    // Only what a team needs: no program name, template or critical chain values.
    const expected = {
      coachLabel: "Trainer",
      memberLabel: "Trainee",
      mentorPortalEnabled: false,
      homeLabel: "Home",
      planLabel: "Project Plan",
      hubLabel: "Mentor Hub",
    };
    expect(await settingsFor(env, env.asCoach)).toEqual(expected);
    expect(await settingsFor(env, env.asMember)).toEqual(expected);
  });

  it("is readable by the team and its admins, and nobody else", async () => {
    const env = await setup();
    await expect(settingsFor(env, env.asAdmin)).resolves.toBeDefined();
    await expect(settingsFor(env, env.asSiteAdmin)).resolves.toBeDefined();
    await expect(settingsFor(env, env.asOutsider)).rejects.toThrow();
    await expect(settingsFor(env, env.asOtherAdmin)).rejects.toThrow();
  });
});

describe("new teams inherit the program's critical chain settings", () => {
  const teamFields = (env: Env, projectId: Id<"projects">) =>
    env.t.run(async (ctx) => {
      const project = await ctx.db.get(projectId);
      return {
        bufferMethod: project?.bufferMethod,
        safeRatio: project?.safeRatio,
      };
    });

  it("copies the buffer method and safe ratio the program sets", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "Cohort",
      settings: { bufferMethod: "rss", safeRatio: 2 },
    });
    const projectId = await env.asAdmin.mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "New team",
      description: "",
      programId,
    });
    expect(await teamFields(env, projectId)).toEqual({
      bufferMethod: "rss",
      safeRatio: 2,
    });
  });

  it("copies only what the program sets, leaving the rest to the engine default", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "Cohort",
      settings: { safeRatio: 3 },
    });
    const projectId = await env.asAdmin.mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "New team",
      description: "",
      programId,
    });
    expect(await teamFields(env, projectId)).toEqual({
      bufferMethod: undefined,
      safeRatio: 3,
    });
  });

  it("copies nothing from a program with no settings", async () => {
    const env = await setup();
    const projectId = await env.asAdmin.mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "New team",
      description: "",
    });
    expect(await teamFields(env, projectId)).toEqual({
      bufferMethod: undefined,
      safeRatio: undefined,
    });
  });

  it("also applies to teams made from a template", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "Cohort",
      settings: { bufferMethod: "rss", safeRatio: 2.5 },
    });
    const templateId = await env.t.run((ctx) =>
      ctx.db.insert("projectTemplates", {
        name: "T",
        isPublic: false,
        createdBy: "ws_admin",
        workspaceId: env.workspaceId,
      }),
    );
    const projectId = await env.asAdmin.mutation(
      api.projects.createFromTemplate,
      {
        workspaceSlug: "naamal",
        templateId,
        name: "From template",
        description: "",
        programId,
      },
    );
    expect(await teamFields(env, projectId)).toEqual({
      bufferMethod: "rss",
      safeRatio: 2.5,
    });
  });

  it("does not change teams that already exist when settings change later", async () => {
    const env = await setup();
    const programId = await env.asAdmin.mutation(api.programs.create, {
      workspaceSlug: "naamal",
      name: "Cohort",
      settings: { safeRatio: 2 },
    });
    const projectId = await env.asAdmin.mutation(api.projects.create, {
      workspaceSlug: "naamal",
      name: "New team",
      description: "",
      programId,
    });
    await env.asAdmin.mutation(api.programs.update, {
      programId,
      settings: { safeRatio: 4 },
    });
    expect((await teamFields(env, projectId)).safeRatio).toBe(2);
  });
});
