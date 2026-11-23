import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "../_generated/dataModel";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "./test.setup";

// permissions.ts treats every non-production environment as an e2e run (all
// users are site admins), which would make the access checks vacuous.
vi.stubEnv("NODE_ENV", "production");

const P = api.mentorPortal;
const TODAY = "2026-11-09";

/**
 * One organization with two programs. Program A has two teams (t1, t2),
 * program B has one (t3). `lead` coaches t1 only; `org_admin` administers the
 * organization; `other_admin` administers a different one.
 */
async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const org = await ctx.db.insert("workspaces", {
      name: "ámaxa",
      slug: "amaxa",
      createdBy: "org_admin",
      createdAt: now,
    });
    const otherOrg = await ctx.db.insert("workspaces", {
      name: "Naamal",
      slug: "naamal",
      createdBy: "other_admin",
      createdAt: now,
    });
    for (const [workspaceId, userId, role] of [
      [org, "org_admin", "admin"],
      [otherOrg, "other_admin", "admin"],
    ] as const) {
      await ctx.db.insert("workspaceToUser", { workspaceId, userId, role });
    }
    await ctx.db.insert("siteUser", { userId: "super", role: "admin" });

    const program = (name: string) =>
      ctx.db.insert("programs", {
        workspaceId: org,
        name,
        status: "active",
        createdBy: "org_admin",
        createdAt: now,
      });
    const programA = await program("Fall Cohort");
    const programB = await program("Undergraduate Research");
    const team = (name: string, programId?: Id<"programs">) =>
      ctx.db.insert("projects", {
        name,
        description: "",
        workspaceId: org,
        ...(programId ? { programId } : {}),
      });
    const t1 = await team("Team 1", programA);
    const t2 = await team("Team 2", programA);
    const t3 = await team("Team 3", programB);
    const loose = await team("Team with no program");
    await ctx.db.insert("userToProject", {
      workspaceId: org,
      userId: "lead",
      projectId: t1,
      role: "coach",
    });
    return { org, programA, programB, t1, t2, t3, loose };
  });

  const as = (subject: string) =>
    t.withIdentity({ subject, email: `${subject}@x.org` });
  const orgAdmin = as("org_admin");

  const addMentor = async (
    name: string,
    projectId: Id<"projects">,
    type: "soft_skills" | "technical" | "both" = "both",
  ) => {
    // An organization admin manages every team; a coach only their own.
    const id = await orgAdmin.mutation(P.mentors.invite, {
      projectId,
      name,
      email: `${name}@x.org`,
      mentorType: type,
    });
    const token = await t.run(async (ctx) =>
      String((await ctx.db.get(id))?.inviteToken),
    );
    await as(name).mutation(P.mentors.acceptInvite, { token });
    return { id, api: as(name) };
  };

  const saveModule = (
    programId: Id<"programs">,
    title: string,
    extra: Record<string, unknown> = {},
    who = orgAdmin,
  ) =>
    who.mutation(P.trainingHub.saveModule, {
      programId,
      title,
      tracks: ["soft_skills", "technical"],
      body: "text",
      ...extra,
    });

  return { t, as, orgAdmin, addMentor, saveModule, ...ids };
}

type Env = Awaited<ReturnType<typeof setup>>;

beforeEach(() => vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) }));
afterEach(() => vi.useRealTimers());

const titles = (rows: { title: string }[]) => rows.map((r) => r.title);

describe("the Training Hub library", () => {
  it("is edited by an organization admin: create, edit, reorder", async () => {
    const env = await setup();
    const a = await env.saveModule(env.programA, "First");
    const b = await env.saveModule(env.programA, "Second");
    expect(
      titles(
        await env.orgAdmin.query(P.trainingHub.listModules, {
          programId: env.programA,
        }),
      ),
    ).toEqual(["First", "Second"]);

    await env.orgAdmin.mutation(P.trainingHub.saveModule, {
      programId: env.programA,
      moduleId: a,
      title: "First (edited)",
      tracks: ["technical"],
      body: "new text",
    });
    await env.orgAdmin.mutation(P.trainingHub.reorderModules, {
      programId: env.programA,
      moduleIds: [b, a],
    });

    const list = await env.orgAdmin.query(P.trainingHub.listModules, {
      programId: env.programA,
    });
    expect(titles(list)).toEqual(["Second", "First (edited)"]);
    // Reordering numbers the modules 1, 2, ... in the new order.
    expect(list.map((m) => m.order)).toEqual([1, 2]);
  });

  it("numbers new modules one after another, so reordering can tell them apart", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "First");
    await env.saveModule(env.programA, "Second");
    await env.saveModule(env.programA, "Third");
    const list = await env.orgAdmin.query(P.trainingHub.listModules, {
      programId: env.programA,
    });
    expect(list.map((m) => [m.title, m.order])).toEqual([
      ["First", 1],
      ["Second", 2],
      ["Third", 3],
    ]);
  });

  it("belongs to the program, not to a team", async () => {
    const env = await setup();
    const id = await env.saveModule(env.programA, "Shared");
    const stored = await env.t.run((ctx) => ctx.db.get(id));
    expect(stored?.programId).toBe(env.programA);
    expect(stored?.projectId).toBeUndefined();
  });

  it("can be edited by a super admin", async () => {
    const env = await setup();
    await expect(
      env.saveModule(env.programA, "By super", {}, env.as("super")),
    ).resolves.toBeDefined();
  });

  it.each(["lead", "other_admin", "stranger"])(
    "cannot be edited, read or uploaded to by %s",
    async (subject) => {
      const env = await setup();
      const who = env.as(subject);
      const id = await env.saveModule(env.programA, "Mine");
      await expect(
        env.saveModule(env.programA, "Nope", {}, who),
      ).rejects.toThrow();
      await expect(
        who.query(P.trainingHub.listModules, { programId: env.programA }),
      ).rejects.toThrow();
      await expect(
        who.mutation(P.trainingHub.reorderModules, {
          programId: env.programA,
          moduleIds: [id],
        }),
      ).rejects.toThrow();
      await expect(
        who.mutation(P.trainingHub.deleteModule, {
          programId: env.programA,
          moduleId: id,
        }),
      ).rejects.toThrow();
      await expect(
        who.mutation(P.trainingHub.generateUploadUrl, {
          programId: env.programA,
        }),
      ).rejects.toThrow();
    },
  );

  it("never touches another program's modules", async () => {
    const env = await setup();
    const inB = await env.saveModule(env.programB, "In B");
    await expect(
      env.orgAdmin.mutation(P.trainingHub.saveModule, {
        programId: env.programA,
        moduleId: inB,
        title: "Hijack",
        tracks: ["technical"],
        body: "x",
      }),
    ).rejects.toThrow(/not found/i);
    await expect(
      env.orgAdmin.mutation(P.trainingHub.deleteModule, {
        programId: env.programA,
        moduleId: inB,
      }),
    ).rejects.toThrow(/not found/i);
    await expect(
      env.orgAdmin.mutation(P.trainingHub.reorderModules, {
        programId: env.programA,
        moduleIds: [inB],
      }),
    ).rejects.toThrow(/not found/i);
  });

  it("keeps the knowledge-check cleanup", async () => {
    const env = await setup();
    const id = await env.saveModule(env.programA, "Quiz", {
      quiz: [{ question: " Q ", options: ["a", "", "b"], correctIndex: 2 }],
    });
    const stored = await env.t.run((ctx) => ctx.db.get(id));
    expect(stored?.quiz).toEqual([
      { question: "Q", options: ["a", "b"], correctIndex: 1 },
    ]);
  });

  it("returns an upload URL to an admin", async () => {
    const env = await setup();
    await expect(
      env.orgAdmin.mutation(P.trainingHub.generateUploadUrl, {
        programId: env.programA,
      }),
    ).resolves.toEqual(expect.any(String));
  });
});

describe("deleting a module", () => {
  const remove = (
    env: Env,
    programId: Id<"programs">,
    moduleId: Id<"mentorOnboardingModules">,
    who = env.orgAdmin,
  ) => who.mutation(P.trainingHub.deleteModule, { programId, moduleId });
  const ids = (env: Env, programId: Id<"programs">) =>
    env.orgAdmin
      .query(P.trainingHub.listModules, { programId })
      .then((rows) => titles(rows));

  it("removes the module for good", async () => {
    const env = await setup();
    const a = await env.saveModule(env.programA, "Keep");
    const b = await env.saveModule(env.programA, "Delete me");
    await remove(env, env.programA, b);

    expect(await ids(env, env.programA)).toEqual(["Keep"]);
    expect(await env.t.run((ctx) => ctx.db.get(b))).toBeNull();
    expect(await env.t.run((ctx) => ctx.db.get(a))).not.toBeNull();
  });

  it("cannot be done twice", async () => {
    const env = await setup();
    const id = await env.saveModule(env.programA, "Once");
    await remove(env, env.programA, id);
    await expect(remove(env, env.programA, id)).rejects.toThrow(/not found/i);
  });

  it("takes mentors' completions of it with it, in every team of the program, and no others", async () => {
    const env = await setup();
    const gone = await env.saveModule(env.programA, "Gone");
    const kept = await env.saveModule(env.programA, "Kept");
    const maya = await env.addMentor("maya", env.t1);
    const tomas = await env.addMentor("tomas", env.t2);
    for (const [mentor, projectId] of [
      [maya, env.t1],
      [tomas, env.t2],
    ] as const) {
      for (const moduleId of [gone, kept]) {
        await mentor.api.mutation(P.onboarding.markComplete, {
          projectId,
          moduleId,
        });
      }
    }

    await remove(env, env.programA, gone);

    const completions = await env.t.run((ctx) =>
      ctx.db.query("mentorOnboardingCompletions").collect(),
    );
    expect(completions.map((c) => c.moduleId)).toEqual([kept, kept]);
    // Mentors see the library without it, and keep credit for the others.
    for (const [mentor, projectId] of [
      [maya, env.t1],
      [tomas, env.t2],
    ] as const) {
      const checklist = await mentor.api.query(P.onboarding.myChecklist, {
        projectId,
      });
      expect(titles(checklist.modules)).toEqual(["Kept"]);
      expect(checklist).toMatchObject({ done: 1, total: 1 });
    }
  });

  it("removes the module's attached file from storage", async () => {
    const env = await setup();
    const fileStorageId = await env.t.run((ctx) =>
      ctx.storage.store(new Blob(["handout"])),
    );
    const fileExists = () =>
      env.t.run(async (ctx) => (await ctx.storage.get(fileStorageId)) !== null);
    const id = await env.saveModule(env.programA, "With a file", {
      fileStorageId,
      fileName: "handout.txt",
    });
    expect(await fileExists()).toBe(true);

    await remove(env, env.programA, id);

    expect(await fileExists()).toBe(false);
  });

  it("leaves the other modules' order alone, and new ones still go last", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "One");
    const two = await env.saveModule(env.programA, "Two");
    await env.saveModule(env.programA, "Three");
    await remove(env, env.programA, two);
    await env.saveModule(env.programA, "Four");

    const list = await env.orgAdmin.query(P.trainingHub.listModules, {
      programId: env.programA,
    });
    expect(titles(list)).toEqual(["One", "Three", "Four"]);
    expect(new Set(list.map((m) => m.order)).size).toBe(3);
  });

  it("can remove an old retired module", async () => {
    const env = await setup();
    const id = await env.saveModule(env.programA, "Old");
    await env.t.run((ctx) => ctx.db.patch(id, { retiredAt: Date.now() }));
    await remove(env, env.programA, id);
    expect(await ids(env, env.programA)).toEqual([]);
  });

  it("never touches another program's modules or their completions", async () => {
    const env = await setup();
    const inA = await env.saveModule(env.programA, "In A");
    const inB = await env.saveModule(env.programB, "In B");
    const ben = await env.addMentor("ben", env.t3);
    await ben.api.mutation(P.onboarding.markComplete, {
      projectId: env.t3,
      moduleId: inB,
    });
    await remove(env, env.programA, inA);

    expect(await ids(env, env.programB)).toEqual(["In B"]);
    const completions = await env.t.run((ctx) =>
      ctx.db.query("mentorOnboardingCompletions").collect(),
    );
    expect(completions).toHaveLength(1);
  });
});

describe("mentors see their program's library", () => {
  it("shows every team in the program the same modules", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Welcome");
    const m1 = await env.addMentor("maya", env.t1);
    const m2 = await env.addMentor("tomas", env.t2);

    for (const [mentor, projectId] of [
      [m1, env.t1],
      [m2, env.t2],
    ] as const) {
      const checklist = await mentor.api.query(P.onboarding.myChecklist, {
        projectId,
      });
      expect(titles(checklist.modules)).toEqual(["Welcome"]);
    }
  });

  it("does not show another program's modules", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Only A");
    await env.saveModule(env.programB, "Only B");
    const inB = await env.addMentor("ben", env.t3);
    const checklist = await inB.api.query(P.onboarding.myChecklist, {
      projectId: env.t3,
    });
    expect(titles(checklist.modules)).toEqual(["Only B"]);
  });

  it("lets a mentor open and finish a program module in their team", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "Welcome");
    const maya = await env.addMentor("maya", env.t1);
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(view?.title).toBe("Welcome");
    await maya.api.mutation(P.onboarding.markComplete, {
      projectId: env.t1,
      moduleId,
    });
    const checklist = await maya.api.query(P.onboarding.myChecklist, {
      projectId: env.t1,
    });
    expect(checklist).toMatchObject({ done: 1, total: 1 });
  });

  it("will not open a module from a different program", async () => {
    const env = await setup();
    const inB = await env.saveModule(env.programB, "Only B");
    const maya = await env.addMentor("maya", env.t1);
    expect(
      await maya.api.query(P.onboarding.getModule, {
        projectId: env.t1,
        moduleId: inB,
      }),
    ).toBeNull();
    await expect(
      maya.api.mutation(P.onboarding.markComplete, {
        projectId: env.t1,
        moduleId: inB,
      }),
    ).rejects.toThrow(/not found/i);
  });

  it("scores a knowledge check on a program module", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "Quiz", {
      quiz: [{ question: "Q", options: ["a", "b"], correctIndex: 1 }],
    });
    const maya = await env.addMentor("maya", env.t1);
    expect(
      await maya.api.mutation(P.onboarding.submitCheck, {
        projectId: env.t1,
        moduleId,
        answers: [1],
      }),
    ).toMatchObject({ score: 1, total: 1 });
  });

  it("shows the team's mentor list and progress against the program's modules", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "One");
    await env.saveModule(env.programA, "Two");
    await env.addMentor("maya", env.t1);
    const list = await env.orgAdmin.query(P.mentors.list, {
      projectId: env.t1,
    });
    expect(list.find((m) => m.name === "maya")).toMatchObject({
      total: 2,
    });
  });

  it("falls back to a team's own modules when the team has no program", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.insert("mentorOnboardingModules", {
        projectId: env.loose,
        title: "Team-only",
        order: 1,
        tracks: ["soft_skills", "technical"],
        body: "x",
      }),
    );
    await env.t.run((ctx) =>
      ctx.db.insert("userToProject", {
        workspaceId: env.org,
        userId: "lead",
        projectId: env.loose,
        role: "coach",
      }),
    );
    const maya = await env.addMentor("maya", env.loose);
    const checklist = await maya.api.query(P.onboarding.myChecklist, {
      projectId: env.loose,
    });
    expect(titles(checklist.modules)).toEqual(["Team-only"]);
  });

  it("keeps a team's unmigrated module to that team: another team's mentor cannot open it", async () => {
    const env = await setup();
    const legacyId = await env.t.run((ctx) =>
      ctx.db.insert("mentorOnboardingModules", {
        projectId: env.t1,
        title: "Team 1 only",
        order: 1,
        tracks: ["soft_skills", "technical"],
        body: "x",
      }),
    );
    const owner = await env.addMentor("maya", env.t1);
    const outsider = await env.addMentor("tomas", env.t2);

    expect(
      (
        await owner.api.query(P.onboarding.getModule, {
          projectId: env.t1,
          moduleId: legacyId,
        })
      )?.title,
    ).toBe("Team 1 only");
    expect(
      await outsider.api.query(P.onboarding.getModule, {
        projectId: env.t2,
        moduleId: legacyId,
      }),
    ).toBeNull();
    await expect(
      outsider.api.mutation(P.onboarding.markComplete, {
        projectId: env.t2,
        moduleId: legacyId,
      }),
    ).rejects.toThrow(/not found/i);
  });

  it("still shows a team's own module saved before the move, until the migration runs", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.insert("mentorOnboardingModules", {
        projectId: env.t1,
        title: "Old, on the team",
        order: 1,
        tracks: ["soft_skills", "technical"],
        body: "x",
      }),
    );
    await env.saveModule(env.programA, "New, in the program");
    const maya = await env.addMentor("maya", env.t1);
    const other = await env.addMentor("tomas", env.t2);
    const mine = await maya.api.query(P.onboarding.myChecklist, {
      projectId: env.t1,
    });
    expect(titles(mine.modules).sort()).toEqual([
      "New, in the program",
      "Old, on the team",
    ]);
    // Team 2 is in the same program but never had the old module.
    const theirs = await other.api.query(P.onboarding.myChecklist, {
      projectId: env.t2,
    });
    expect(titles(theirs.modules)).toEqual(["New, in the program"]);
  });
});

describe("migrations:moveTrainingToPrograms", () => {
  const legacy = (
    env: Env,
    projectId: Id<"projects">,
    title: string,
    order: number,
  ) =>
    env.t.run((ctx) =>
      ctx.db.insert("mentorOnboardingModules", {
        projectId,
        title,
        order,
        tracks: ["soft_skills", "technical"],
        body: "x",
      }),
    );
  const run = (env: Env, dryRun?: boolean) =>
    env.t.mutation(internal.migrations.moveTrainingToPrograms, { dryRun });
  const snapshot = (env: Env) =>
    env.t.run(async (ctx) =>
      JSON.stringify(await ctx.db.query("mentorOnboardingModules").collect()),
    );

  it("gives each team's modules to the team's program, keeping their order", async () => {
    const env = await setup();
    const a = await legacy(env, env.t1, "Welcome", 1);
    const b = await legacy(env, env.t1, "Safety", 2);
    const report = await run(env);

    expect(report).toMatchObject({ dryRun: false, modulesMoved: 2 });
    const rows = await env.t.run(async (ctx) => [
      await ctx.db.get(a),
      await ctx.db.get(b),
    ]);
    expect(rows.map((r) => [r?.title, r?.programId, r?.order])).toEqual([
      ["Welcome", env.programA, 1],
      ["Safety", env.programA, 2],
    ]);
  });

  it("writes nothing on a dry run, and reports the same count", async () => {
    const env = await setup();
    await legacy(env, env.t1, "Welcome", 1);
    const before = await snapshot(env);
    const dry = await run(env, true);
    expect(dry).toMatchObject({ dryRun: true, modulesMoved: 1 });
    expect(await snapshot(env)).toBe(before);
  });

  it("is safe to run again", async () => {
    const env = await setup();
    await legacy(env, env.t1, "Welcome", 1);
    await run(env);
    const after = await snapshot(env);
    expect(await run(env)).toMatchObject({ modulesMoved: 0 });
    expect(await snapshot(env)).toBe(after);
  });

  it("merges teams of one program into one ordered library and reports duplicate titles", async () => {
    const env = await setup();
    await legacy(env, env.t1, "Welcome", 1);
    await legacy(env, env.t2, "Welcome", 1);
    await legacy(env, env.t2, "Extra", 2);
    const report = await run(env);

    expect(report.modulesMoved).toBe(3);
    expect(report.duplicateTitles).toEqual(["Fall Cohort: Welcome"]);
    const list = await env.orgAdmin.query(P.trainingHub.listModules, {
      programId: env.programA,
    });
    // Nothing is dropped, and orders are unique so reordering works.
    expect(titles(list).sort()).toEqual(["Extra", "Welcome", "Welcome"]);
    expect(new Set(list.map((m) => m.order)).size).toBe(3);
  });

  it("leaves a team with no program alone and says so", async () => {
    const env = await setup();
    await legacy(env, env.loose, "Team-only", 1);
    const report = await run(env);
    expect(report).toMatchObject({ modulesMoved: 0, modulesWithoutProgram: 1 });
    // ...and the team keeps seeing it (the fallback).
    await env.t.run((ctx) =>
      ctx.db.insert("userToProject", {
        workspaceId: env.org,
        userId: "lead",
        projectId: env.loose,
        role: "coach",
      }),
    );
    const maya = await env.addMentor("maya", env.loose);
    expect(
      titles(
        (
          await maya.api.query(P.onboarding.myChecklist, {
            projectId: env.loose,
          })
        ).modules,
      ),
    ).toEqual(["Team-only"]);
  });

  it("keeps completions pointing at the same modules", async () => {
    const env = await setup();
    const moduleId = await legacy(env, env.t1, "Welcome", 1);
    const maya = await env.addMentor("maya", env.t1);
    await maya.api.mutation(P.onboarding.markComplete, {
      projectId: env.t1,
      moduleId,
    });
    await run(env);
    const checklist = await maya.api.query(P.onboarding.myChecklist, {
      projectId: env.t1,
    });
    expect(checklist).toMatchObject({ done: 1, total: 1 });
  });
});
