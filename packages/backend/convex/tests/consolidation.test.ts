import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";

import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { programNameFromRecord } from "../consolidation";
import schema from "../schema";
import { modules } from "./test.setup";

const OWNER = "user_owner";

/**
 * Shaped like the real data: two top-level records that are really programs,
 * both owned by one person; each has a team with people. The first record also
 * has the auto-made "Default program", the second a program someone configured.
 * Plus a customer organization that must never be touched.
 */
async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const record = (name: string, slug: string, createdBy = OWNER) =>
      ctx.db.insert("workspaces", { name, slug, createdBy, createdAt: now });

    const fall = await record("Program: Fall Cohort", "team-orca");
    const research = await record(
      "Program: Undergraduate Research",
      "team-critical-chain-testing",
    );
    const naamal = await record("Naamal", "naamal", "naamal_owner");

    for (const workspaceId of [fall, research]) {
      await ctx.db.insert("workspaceToUser", {
        workspaceId,
        userId: OWNER,
        role: "owner",
      });
    }
    await ctx.db.insert("workspaceToUser", {
      workspaceId: naamal,
      userId: "naamal_owner",
      role: "owner",
    });
    // A second person on the first record, to check roles carry over.
    await ctx.db.insert("workspaceToUser", {
      workspaceId: fall,
      userId: "helper",
      role: "admin",
    });
    await ctx.db.insert("workspaceToUser", {
      workspaceId: research,
      userId: "helper",
      role: "member",
    });
    await ctx.db.insert("workspaceToUser", {
      workspaceId: research,
      userId: "other_owner",
      role: "owner",
    });
    await ctx.db.insert("siteUser", { userId: OWNER, role: "admin" });

    const defaultProgram = await ctx.db.insert("programs", {
      workspaceId: fall,
      name: "Default program",
      status: "active",
      isDefault: true,
      createdBy: OWNER,
      createdAt: now,
    });
    const configured = await ctx.db.insert("programs", {
      workspaceId: research,
      name: "Àmaxa Cohorts: Fall 2026",
      status: "active",
      settings: { coachLabel: "Trainer", safeRatio: 2 },
      createdBy: OWNER,
      createdAt: now,
    });

    const orca = await ctx.db.insert("projects", {
      name: "Orca Fundraiser",
      description: "",
      workspaceId: fall,
      programId: defaultProgram,
    });
    const bake = await ctx.db.insert("projects", {
      name: "Bake Sale Fundraiser",
      description: "",
      workspaceId: research,
      programId: configured,
    });
    const naamalTeam = await ctx.db.insert("projects", {
      name: "Naamal team",
      description: "",
      workspaceId: naamal,
    });
    for (const [workspaceId, projectId, userId, role] of [
      [fall, orca, OWNER, "coach"],
      [fall, orca, "m1", "member"],
      [research, bake, OWNER, "coach"],
      [research, bake, "m2", "member"],
      [naamal, naamalTeam, "naamal_coach", "coach"],
    ] as const) {
      await ctx.db.insert("userToProject", {
        workspaceId,
        projectId,
        userId,
        role,
      });
    }

    const template = await ctx.db.insert("projectTemplates", {
      name: "Kickoff",
      isPublic: false,
      createdBy: OWNER,
      workspaceId: fall,
    });
    const invitation = await ctx.db.insert("workspaceInvitations", {
      workspaceId: research,
      email: "new@example.com",
      role: "member",
      invitedBy: OWNER,
      createdAt: now,
      expiresAt: now + 1000,
      token: "tok",
      status: "pending",
    });

    return {
      fall,
      research,
      naamal,
      defaultProgram,
      configured,
      orca,
      bake,
      naamalTeam,
      template,
      invitation,
    };
  });
  return { t, ...ids };
}

type Env = Awaited<ReturnType<typeof setup>>;

const args = (over: Record<string, unknown> = {}) => ({
  organizationName: "ámaxa",
  organizationSlug: "amaxa",
  ownerUserId: OWNER,
  sourceSlugs: ["team-orca", "team-critical-chain-testing"],
  ...over,
});

const run = (env: Env, over: Record<string, unknown> = {}) =>
  env.t.mutation(
    internal.consolidation.consolidateIntoOrganization,
    args(over),
  );

/** Every row of every table, to prove a dry run wrote nothing. */
const snapshot = (env: Env) =>
  env.t.run(async (ctx) => {
    const out: Record<string, unknown> = {};
    for (const table of Object.keys(schema.tables)) {
      out[table] = await ctx.db.query(table as never).collect();
    }
    return JSON.stringify(out);
  });

const orgOf = (env: Env) =>
  env.t.run(async (ctx) =>
    ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", "amaxa"))
      .unique(),
  );

describe("programNameFromRecord", () => {
  it("drops the Program: prefix", () => {
    expect(programNameFromRecord("Program: Fall Cohort")).toBe("Fall Cohort");
    expect(programNameFromRecord("program:Undergraduate Research")).toBe(
      "Undergraduate Research",
    );
  });

  it("leaves other names alone", () => {
    expect(programNameFromRecord("Fall Cohort")).toBe("Fall Cohort");
    expect(programNameFromRecord("Program:")).toBe("Program:");
  });
});

describe("dry run", () => {
  it("writes nothing", async () => {
    const env = await setup();
    const before = await snapshot(env);
    await run(env, { dryRun: true });
    expect(await snapshot(env)).toBe(before);
  });

  it("reports exactly what a real run would do", async () => {
    const env = await setup();
    const report = await run(env, { dryRun: true });

    expect(report.dryRun).toBe(true);
    expect(report.organization).toEqual({
      name: "ámaxa",
      slug: "amaxa",
      created: true,
    });
    expect(report.ownerRole).toBe("will be created as owner");
    expect(report.alreadyDone).toEqual([]);

    const [fall, research] = report.programs;
    expect(fall).toMatchObject({
      fromSlug: "team-orca",
      programName: "Fall Cohort",
      programExists: false,
      teams: ["Orca Fundraiser"],
      teamPeopleRows: 2,
      templates: 1,
      invitations: 0,
      innerProgramsDeleted: ["Default program"],
      innerProgramsMoved: [],
    });
    expect(research).toMatchObject({
      fromSlug: "team-critical-chain-testing",
      programName: "Undergraduate Research",
      teams: ["Bake Sale Fundraiser"],
      invitations: 1,
      innerProgramsDeleted: [],
      innerProgramsMoved: ["Àmaxa Cohorts: Fall 2026"],
    });
  });
});

describe("real run", () => {
  it("creates the organization owned by the named person", async () => {
    const env = await setup();
    const report = await run(env);
    expect(report.dryRun).toBe(false);

    const org = await orgOf(env);
    expect(org).toMatchObject({
      name: "ámaxa",
      slug: "amaxa",
      createdBy: OWNER,
    });
    const owners = await env.t.run((ctx) =>
      ctx.db
        .query("workspaceToUser")
        .withIndex("by_workspaceId_and_role", (q) =>
          q.eq("workspaceId", org?._id as Id<"workspaces">).eq("role", "owner"),
        )
        .collect(),
    );
    expect(owners.map((o) => o.userId)).toEqual([OWNER]);
  });

  it("turns each old record into a program, remembering its old address", async () => {
    const env = await setup();
    await run(env);
    const org = await orgOf(env);
    const programs = await env.t.run((ctx) =>
      ctx.db
        .query("programs")
        .withIndex("by_workspaceId", (q) =>
          q.eq("workspaceId", org?._id as Id<"workspaces">),
        )
        .collect(),
    );
    expect(
      programs
        .map((p) => [p.name, p.legacySlug])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      ["Àmaxa Cohorts: Fall 2026", undefined],
      ["Fall Cohort", "team-orca"],
      ["Undergraduate Research", "team-critical-chain-testing"],
    ]);
  });

  it("moves each team, with its people, into the organization and its program", async () => {
    const env = await setup();
    await run(env);
    const org = await orgOf(env);
    const orgId = org?._id as Id<"workspaces">;

    const result = await env.t.run(async (ctx) => {
      const programs = await ctx.db.query("programs").collect();
      const named = (name: string) => programs.find((p) => p.name === name);
      const orca = await ctx.db.get(env.orca);
      const bake = await ctx.db.get(env.bake);
      const people = await ctx.db.query("userToProject").collect();
      return {
        orca: [orca?.workspaceId, orca?.programId, named("Fall Cohort")?._id],
        bake: [
          bake?.workspaceId,
          bake?.programId,
          named("Undergraduate Research")?._id,
        ],
        people: people
          .filter((p) => p.projectId === env.orca || p.projectId === env.bake)
          .map((p) => p.workspaceId),
      };
    });
    expect(result.orca[0]).toBe(orgId);
    expect(result.orca[1]).toBe(result.orca[2]);
    expect(result.bake[0]).toBe(orgId);
    expect(result.bake[1]).toBe(result.bake[2]);
    expect(result.people).toHaveLength(4);
    expect(result.people.every((w) => w === orgId)).toBe(true);
  });

  it("merges people: one owner, other old owners become admins, higher role wins", async () => {
    const env = await setup();
    await run(env);
    const org = await orgOf(env);
    const rows = await env.t.run((ctx) =>
      ctx.db
        .query("workspaceToUser")
        .withIndex("by_workspaceId", (q) =>
          q.eq("workspaceId", org?._id as Id<"workspaces">),
        )
        .collect(),
    );
    const byUser = Object.fromEntries(rows.map((r) => [r.userId, r.role]));
    expect(byUser).toEqual({
      [OWNER]: "owner", // owner of both old records: one row
      helper: "admin", // admin in one, member in the other
      other_owner: "admin", // was an owner, only one owner is kept
    });
    expect(rows).toHaveLength(3);
  });

  it("moves templates and invitations", async () => {
    const env = await setup();
    await run(env);
    const org = await orgOf(env);
    const moved = await env.t.run(async (ctx) => ({
      template: (await ctx.db.get(env.template))?.workspaceId,
      invitation: (await ctx.db.get(env.invitation))?.workspaceId,
    }));
    expect(moved).toEqual({ template: org?._id, invitation: org?._id });
  });

  it("deletes an empty plain program but keeps one someone configured", async () => {
    const env = await setup();
    await run(env);
    const org = await orgOf(env);
    const kept = await env.t.run(async (ctx) => ({
      defaultProgram: await ctx.db.get(env.defaultProgram),
      configured: await ctx.db.get(env.configured),
    }));
    expect(kept.defaultProgram).toBeNull();
    expect(kept.configured?.workspaceId).toBe(org?._id);
    expect(kept.configured?.settings).toEqual({
      coachLabel: "Trainer",
      safeRatio: 2,
    });
  });

  it("marks the old records deleted instead of erasing them", async () => {
    const env = await setup();
    await run(env);
    const old = await env.t.run(async (ctx) => [
      await ctx.db.get(env.fall),
      await ctx.db.get(env.research),
    ]);
    for (const row of old) {
      expect(row).not.toBeNull();
      expect(row?.deletedAt).toBeTypeOf("number");
    }
  });

  it("never touches another organization", async () => {
    const env = await setup();
    const before = await env.t.run(async (ctx) => ({
      org: await ctx.db.get(env.naamal),
      team: await ctx.db.get(env.naamalTeam),
    }));
    await run(env);
    const after = await env.t.run(async (ctx) => ({
      org: await ctx.db.get(env.naamal),
      team: await ctx.db.get(env.naamalTeam),
    }));
    expect(after).toEqual(before);
  });

  it("leaves nobody without access: every person still has a team or a role", async () => {
    const env = await setup();
    await run(env);
    const org = await orgOf(env);
    const people = await env.t.run((ctx) =>
      ctx.db.query("userToProject").collect(),
    );
    const mine = people.filter((p) => p.workspaceId === org?._id);
    expect(mine.map((p) => p.userId).sort()).toEqual(
      [OWNER, OWNER, "m1", "m2"].sort(),
    );
  });
});

describe("an owner who is on none of the old records", () => {
  it("still becomes the organization's only owner", async () => {
    const env = await setup();
    await run(env, { ownerUserId: "newcomer" });
    const org = await orgOf(env);
    const rows = await env.t.run((ctx) =>
      ctx.db
        .query("workspaceToUser")
        .withIndex("by_workspaceId", (q) =>
          q.eq("workspaceId", org?._id as Id<"workspaces">),
        )
        .collect(),
    );
    const byUser = Object.fromEntries(rows.map((r) => [r.userId, r.role]));
    expect(byUser.newcomer).toBe("owner");
    // The old records' owners are admins, not owners.
    expect(byUser[OWNER]).toBe("admin");
    expect(rows.filter((r) => r.role === "owner")).toHaveLength(1);
  });
});

describe("running it again", () => {
  it("is a no-op: nothing more to move, nothing duplicated", async () => {
    const env = await setup();
    await run(env);
    const after = await snapshot(env);

    const again = await run(env);
    expect(again.programs).toEqual([]);
    expect(again.alreadyDone.sort()).toEqual([
      "team-critical-chain-testing",
      "team-orca",
    ]);
    expect(again.organization.created).toBe(false);
    expect(again.ownerRole).toBe("already owner");
    expect(await snapshot(env)).toBe(after);
  });

  it("reuses an existing organization instead of creating another", async () => {
    const env = await setup();
    const existing = await env.t.run((ctx) =>
      ctx.db.insert("workspaces", {
        name: "ámaxa",
        slug: "amaxa",
        createdBy: OWNER,
        createdAt: Date.now(),
      }),
    );
    const report = await run(env);
    expect(report.organization.created).toBe(false);
    const orgs = await env.t.run((ctx) =>
      ctx.db
        .query("workspaces")
        .withIndex("by_slug", (q) => q.eq("slug", "amaxa"))
        .collect(),
    );
    expect(orgs.map((o) => o._id)).toEqual([existing]);
  });
});

describe("safety", () => {
  it("requires the records to be named, so no customer is swept in", async () => {
    const env = await setup();
    await expect(run(env, { sourceSlugs: [] })).rejects.toThrow(
      /at least one/i,
    );
  });

  it("refuses a slug that matches no record", async () => {
    const env = await setup();
    const before = await snapshot(env);
    await expect(
      run(env, { sourceSlugs: ["team-orca", "typo"] }),
    ).rejects.toThrow(/No record has the slug "typo"/);
    expect(await snapshot(env)).toBe(before);
  });

  it("refuses to move the organization into itself", async () => {
    const env = await setup();
    await expect(run(env, { sourceSlugs: ["amaxa"] })).rejects.toThrow(
      /cannot also be one of/i,
    );
  });

  it("requires an owner", async () => {
    const env = await setup();
    await expect(run(env, { ownerUserId: "  " })).rejects.toThrow(/owner/i);
  });

  it("can move just one record and leave the other for later", async () => {
    const env = await setup();
    await run(env, { sourceSlugs: ["team-orca"] });
    const left = await env.t.run((ctx) => ctx.db.get(env.research));
    expect(left?.deletedAt).toBeUndefined();
    const bake = await env.t.run((ctx) => ctx.db.get(env.bake));
    expect(bake?.workspaceId).toBe(env.research);
  });
});
