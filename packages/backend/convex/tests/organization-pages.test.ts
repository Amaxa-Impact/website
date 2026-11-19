import { validate } from "convex-helpers/validators";
import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";

import { api } from "../_generated/api";
import { programDocValidator, programSummaryValidator } from "../programs";
import schema from "../schema";
import { modules } from "./test.setup";

// permissions.ts treats every non-production environment as an e2e run (all
// users are site admins), which would make the checks below vacuous.
vi.hoisted(() => {
  process.env.NODE_ENV = "production";
});

/**
 * ámaxa (an organization) with two active programs and one archived, a second
 * organization (Naamal) with one program, and the people to test who sees what.
 */
async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const org = (name: string, slug: string, createdBy: string) =>
      ctx.db.insert("workspaces", { name, slug, createdBy, createdAt: now });
    const amaxa = await org("ámaxa", "amaxa", "owner");
    const naamal = await org("Naamal", "naamal", "naamal_admin");
    const gone = await org("Old record", "old-record", "owner");
    await ctx.db.patch(gone, { deletedAt: now });

    for (const [workspaceId, userId, role] of [
      [amaxa, "owner", "owner"],
      // The deleted record keeps its owner row, as the migrated data does.
      [gone, "owner", "owner"],
      [amaxa, "admin", "admin"],
      [amaxa, "plain_member", "member"],
      [naamal, "naamal_admin", "admin"],
      // A person who is an admin of one organization and a member of another.
      [naamal, "admin", "member"],
    ] as const) {
      await ctx.db.insert("workspaceToUser", { workspaceId, userId, role });
    }
    await ctx.db.insert("siteUser", { userId: "super", role: "admin" });

    const program = (
      workspaceId: typeof amaxa,
      name: string,
      extra: Record<string, unknown> = {},
    ) =>
      ctx.db.insert("programs", {
        workspaceId,
        name,
        status: "active",
        createdBy: "owner",
        createdAt: now,
        ...extra,
      });
    const fall = await program(amaxa, "Fall Cohort", {
      legacySlug: "team-orca",
    });
    const research = await program(amaxa, "Undergraduate Research", {
      legacySlug: "team-critical-chain-testing",
    });
    const archived = await program(amaxa, "Archived Cohort", {
      status: "archived",
    });
    const naamalProgram = await program(naamal, "AWS training");
    const goneProgram = await program(gone, "Ghost", { legacySlug: "ghost" });

    const team = async (
      workspaceId: typeof amaxa,
      programId: typeof fall,
      name: string,
    ) =>
      ctx.db.insert("projects", {
        name,
        description: "",
        workspaceId,
        programId,
      });
    await team(amaxa, fall, "Orca Fundraiser");
    await team(amaxa, fall, "Second team");
    await team(amaxa, research, "Bake Sale Fundraiser");
    await team(naamal, naamalProgram, "Naamal team");

    return {
      amaxa,
      naamal,
      fall,
      research,
      archived,
      naamalProgram,
      goneProgram,
    };
  });
  return { t, ...ids, as: (subject: string) => t.withIdentity({ subject }) };
}

describe("programs.listForUser", () => {
  it("lists the active programs of an organization the person administers, with team counts", async () => {
    const env = await setup();
    const programs = await env.as("owner").query(api.programs.listForUser, {});

    expect(
      programs.map((p) => [p.name, p.organization.name, p.teamCount]),
    ).toEqual([
      ["Fall Cohort", "ámaxa", 2],
      ["Undergraduate Research", "ámaxa", 1],
    ]);
    expect(programs[0]?.organization.slug).toBe("amaxa");
  });

  it("leaves out archived programs and deleted organizations", async () => {
    const env = await setup();
    const names = (
      await env.as("owner").query(api.programs.listForUser, {})
    ).map((p) => p.name);
    expect(names).not.toContain("Archived Cohort");
    expect(names).not.toContain("Ghost");
  });

  it("only covers organizations where the person is an owner or admin", async () => {
    const env = await setup();
    // admin of ámaxa, plain member of Naamal: ámaxa's programs only.
    const programs = await env.as("admin").query(api.programs.listForUser, {});
    expect(programs.map((p) => p.organization.name)).toEqual([
      "ámaxa",
      "ámaxa",
    ]);
  });

  it("shows nothing to a plain member or a team-only person", async () => {
    const env = await setup();
    expect(
      await env.as("plain_member").query(api.programs.listForUser, {}),
    ).toEqual([]);
    await env.t.run(async (ctx) => {
      const project = (await ctx.db.query("projects").collect())[0];
      if (project) {
        await ctx.db.insert("userToProject", {
          workspaceId: env.amaxa,
          userId: "coach",
          projectId: project._id,
          role: "coach",
        });
      }
    });
    expect(await env.as("coach").query(api.programs.listForUser, {})).toEqual(
      [],
    );
  });

  it("does not turn a super admin into an admin of every organization", async () => {
    const env = await setup();
    expect(await env.as("super").query(api.programs.listForUser, {})).toEqual(
      [],
    );
  });

  it("keeps each organization's programs to its own admins", async () => {
    const env = await setup();
    const programs = await env
      .as("naamal_admin")
      .query(api.programs.listForUser, {});
    expect(programs.map((p) => p.name)).toEqual(["AWS training"]);
  });
});

describe("programs.findByLegacySlug", () => {
  it("finds the program an old address now belongs to", async () => {
    const env = await setup();
    expect(
      await env
        .as("owner")
        .query(api.programs.findByLegacySlug, { slug: "team-orca" }),
    ).toEqual({ organizationSlug: "amaxa", programId: env.fall });
  });

  it("answers null for an address nobody used", async () => {
    const env = await setup();
    expect(
      await env
        .as("owner")
        .query(api.programs.findByLegacySlug, { slug: "never-existed" }),
    ).toBeNull();
  });

  it("only tells people who belong to that organization", async () => {
    const env = await setup();
    for (const subject of ["naamal_admin", "stranger"]) {
      expect(
        await env
          .as(subject)
          .query(api.programs.findByLegacySlug, { slug: "team-orca" }),
      ).toBeNull();
    }
  });

  it("works for a plain member and a super admin", async () => {
    const env = await setup();
    for (const subject of ["plain_member", "super"]) {
      expect(
        await env
          .as(subject)
          .query(api.programs.findByLegacySlug, { slug: "team-orca" }),
      ).toMatchObject({ organizationSlug: "amaxa" });
    }
  });

  it("does not point into an organization that has been deleted", async () => {
    const env = await setup();
    expect(
      await env
        .as("owner")
        .query(api.programs.findByLegacySlug, { slug: "ghost" }),
    ).toBeNull();
  });

  it("requires sign-in", async () => {
    const env = await setup();
    await expect(
      env.t.query(api.programs.findByLegacySlug, { slug: "team-orca" }),
    ).rejects.toThrow();
  });
});

describe("workspaces.listAll (the super admin's organizations)", () => {
  it("counts each organization's active programs", async () => {
    const env = await setup();
    const rows = await env.as("super").query(api.workspaces.listAll, {});
    expect(
      Object.fromEntries(rows.map((r) => [r.slug, r.programCount])),
    ).toEqual({ amaxa: 2, naamal: 1 });
  });

  it("is for super admins only", async () => {
    const env = await setup();
    await expect(
      env.as("owner").query(api.workspaces.listAll, {}),
    ).rejects.toThrow();
  });
});

describe("a deleted organization is inaccessible", () => {
  it("has no role for anyone, not even its old owner or a super admin", async () => {
    const env = await setup();
    for (const subject of ["owner", "super"]) {
      expect(
        await env
          .as(subject)
          .query(api.workspaceToUser.getUserRole, { slug: "old-record" }),
      ).toBeNull();
    }
  });

  it("still gives roles for live organizations", async () => {
    const env = await setup();
    expect(
      await env
        .as("owner")
        .query(api.workspaceToUser.getUserRole, { slug: "amaxa" }),
    ).toBe("owner");
    expect(
      await env
        .as("super")
        .query(api.workspaceToUser.getUserRole, { slug: "amaxa" }),
    ).toBe("owner");
    expect(
      await env
        .as("plain_member")
        .query(api.workspaceToUser.getUserRole, { slug: "amaxa" }),
    ).toBe("member");
  });
});

describe("programs that came from an old top-level record", () => {
  it("can be opened: programs.get returns the program with its old address", async () => {
    const env = await setup();
    const summary = await env
      .as("owner")
      .query(api.programs.get, { programId: env.fall });
    expect(summary.program.name).toBe("Fall Cohort");
    expect(summary.program.legacySlug).toBe("team-orca");
    expect(summary.teamCount).toBe(2);
  });

  it("can be listed: programs.listByWorkspace includes them", async () => {
    const env = await setup();
    const rows = await env
      .as("owner")
      .query(api.programs.listByWorkspace, { workspaceSlug: "amaxa" });
    expect(
      rows.map((r) => [r.program.name, r.program.legacySlug]).sort(),
    ).toEqual([
      ["Archived Cohort", undefined],
      ["Fall Cohort", "team-orca"],
      ["Undergraduate Research", "team-critical-chain-testing"],
    ]);
  });

  // convex-test does not enforce `returns` validators, but a real deployment
  // does (this broke the first migrated program). Check them explicitly.
  it("fits the validators the queries declare, so a real deployment accepts them", async () => {
    const env = await setup();
    const summary = await env
      .as("owner")
      .query(api.programs.get, { programId: env.fall });
    expect(validate(programSummaryValidator, summary)).toBe(true);

    const rows = await env
      .as("owner")
      .query(api.programs.listByWorkspace, { workspaceSlug: "amaxa" });
    for (const row of rows) {
      expect(validate(programSummaryValidator, row)).toBe(true);
    }
  });

  it("the program validator knows every field the table has", async () => {
    const env = await setup();
    const stored = await env.t.run((ctx) => ctx.db.get(env.fall));
    expect(stored?.legacySlug).toBe("team-orca");
    expect(validate(programDocValidator, stored)).toBe(true);
  });
});
