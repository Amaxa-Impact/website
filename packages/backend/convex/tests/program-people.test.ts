import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";

import type { Id } from "../_generated/dataModel";
import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "./test.setup";
import { must } from "./training.helpers";

vi.stubEnv("NODE_ENV", "production");

const PP = api.programPeople;

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const org = await ctx.db.insert("workspaces", {
      name: "ámaxa",
      slug: "amaxa",
      createdBy: "org_admin",
      createdAt: 0,
    });
    const other = await ctx.db.insert("workspaces", {
      name: "Naamal",
      slug: "naamal",
      createdBy: "other_admin",
      createdAt: 0,
    });
    for (const [workspaceId, userId, role] of [
      [org, "org_admin", "owner"],
      [other, "other_admin", "owner"],
      [org, "maya_auth", "member"],
    ] as const) {
      await ctx.db.insert("workspaceToUser", { workspaceId, userId, role });
    }
    const user = (
      authId: string,
      email: string,
      firstName: string,
      lastName: string,
    ) =>
      ctx.db.insert("users", {
        authId,
        email,
        firstName,
        lastName,
        createdAt: 0,
        updatedAt: 0,
      });
    await user("org_admin", "admin@x.org", "Ada", "Admin");
    await user("maya_auth", "maya@x.org", "Maya", "Lee");
    await user("outsider_auth", "outsider@x.org", "Otto", "Outside");
    const program = (name: string, workspaceId = org) =>
      ctx.db.insert("programs", {
        workspaceId,
        name,
        status: "active",
        createdBy: "org_admin",
        createdAt: 0,
      });
    const programA = await program("Fall Cohort");
    const programB = await program("Undergraduate Research");
    const team = (name: string, programId: Id<"programs">) =>
      ctx.db.insert("projects", {
        name,
        description: "",
        workspaceId: org,
        programId,
      });
    const t1 = await team("Team 1", programA);
    const t2 = await team("Team 2", programA);
    const t3 = await team("Team 3", programB);
    return { org, programA, programB, t1, t2, t3 };
  });
  const as = (subject: string, email?: string) =>
    t.withIdentity({ subject, ...(email ? { email } : {}) });
  return { t, as, admin: as("org_admin", "admin@x.org"), ...ids };
}

type Env = Awaited<ReturnType<typeof setup>>;
const list = (env: Env, programId = env.programA) =>
  env.admin.query(PP.list, { programId });

describe("inviting people to a program", () => {
  it("invites a new email, who lands in the program's pool when they join", async () => {
    const env = await setup();
    const result = await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: " New@X.org ", role: "member" }],
    });
    expect(result).toMatchObject({
      invited: 1,
      added: 0,
      alreadyIn: 0,
      invalid: [],
    });
    const [invitation] = await env.t.run((ctx) =>
      ctx.db.query("workspaceInvitations").collect(),
    );
    expect(invitation).toMatchObject({
      email: "new@x.org",
      role: "member",
      status: "pending",
      placements: [{ programId: env.programA, role: "member" }],
    });
    // Shown in the list as invited.
    expect(await list(env)).toMatchObject([
      { email: "new@x.org", status: "invited", role: "member", teamId: null },
    ]);
  });

  it("joining applies the placement: the pool, or straight onto a team", async () => {
    const env = await setup();
    await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [
        { email: "pool@x.org", role: "member" },
        { email: "team@x.org", role: "member", teamId: env.t1 },
        {
          email: "coach@x.org",
          role: "coach",
          teamId: env.t2,
          mentorType: "technical",
        },
      ],
    });
    for (const [subject, email] of [
      ["pool_auth", "pool@x.org"],
      ["team_auth", "team@x.org"],
      ["coach_auth", "coach@x.org"],
    ]) {
      await env.t.run((ctx) =>
        ctx.db.insert("users", {
          authId: subject,
          email,
          createdAt: 0,
          updatedAt: 0,
        }),
      );
      const token = await env.t.run(
        async (ctx) =>
          (await ctx.db.query("workspaceInvitations").collect()).find(
            (i) => i.email === email,
          )?.token,
      );
      await env.as(subject).mutation(api.workspaceInvitations.acceptByToken, {
        token: must(token),
      });
    }
    const people = await list(env);
    const by = (email: string) => people.find((p) => p.email === email);
    expect(by("pool@x.org")).toMatchObject({
      status: "active",
      role: "member",
      teamId: null,
    });
    expect(by("team@x.org")).toMatchObject({
      role: "member",
      teamId: env.t1,
      teamName: "Team 1",
    });
    expect(by("coach@x.org")).toMatchObject({
      role: "coach",
      teamId: env.t2,
      mentorType: "technical",
    });
    // A coach on a team is a mentor on it, and a member has a mentee record.
    const mentors = await env.t.run((ctx) => ctx.db.query("mentors").collect());
    expect(mentors).toMatchObject([
      {
        userId: "coach_auth",
        status: "active",
        mentorType: "technical",
        projectId: env.t2,
      },
    ]);
    const participants = await env.t.run((ctx) =>
      ctx.db.query("participants").collect(),
    );
    expect(participants).toMatchObject([
      { userId: "team_auth", projectId: env.t1 },
    ]);
  });

  it("adds someone who already has an account in the organization straight away", async () => {
    const env = await setup();
    const result = await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: "maya@x.org", role: "coach", teamId: env.t1 }],
    });
    expect(result).toMatchObject({ invited: 0, added: 1 });
    expect(
      await env.t.run((ctx) => ctx.db.query("workspaceInvitations").collect()),
    ).toEqual([]);
    expect(await list(env)).toMatchObject([
      {
        email: "maya@x.org",
        name: "Maya Lee",
        role: "coach",
        teamName: "Team 1",
        mentorType: "both",
      },
    ]);
  });

  it("invites someone with an account elsewhere to the organization first", async () => {
    const env = await setup();
    const result = await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: "outsider@x.org", role: "member" }],
    });
    expect(result).toMatchObject({ invited: 1, added: 0 });
  });

  it("a second program for the same email is added to the same invitation", async () => {
    const env = await setup();
    await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: "x@x.org", role: "member" }],
    });
    const second = await env.admin.mutation(PP.invite, {
      programId: env.programB,
      people: [{ email: "x@x.org", role: "coach" }],
    });
    expect(second).toMatchObject({ invited: 1 });
    const invitations = await env.t.run((ctx) =>
      ctx.db.query("workspaceInvitations").collect(),
    );
    expect(invitations).toHaveLength(1);
    expect(must(invitations[0]).placements).toHaveLength(2);
  });

  it("does not repeat someone already in the program with that invitation", async () => {
    const env = await setup();
    const people = [{ email: "x@x.org", role: "member" as const }];
    await env.admin.mutation(PP.invite, { programId: env.programA, people });
    expect(
      await env.admin.mutation(PP.invite, { programId: env.programA, people }),
    ).toMatchObject({
      invited: 0,
      alreadyIn: 1,
    });
    await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: "maya@x.org", role: "member" }],
    });
    expect(
      await env.admin.mutation(PP.invite, {
        programId: env.programA,
        people: [{ email: "maya@x.org", role: "member" }],
      }),
    ).toMatchObject({ added: 0, alreadyIn: 1 });
  });

  it("handles a bulk list: duplicates collapse, bad emails are reported, defaults apply", async () => {
    const env = await setup();
    const result = await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [
        { email: "a@x.org", role: "member" },
        { email: "A@x.org", role: "member" },
        { email: "not an email", role: "member" },
        { email: "b@x.org", role: "coach" },
      ],
    });
    expect(result).toEqual({
      invited: 2,
      added: 0,
      alreadyIn: 0,
      invalid: ["not an email"],
    });
    expect(
      (await list(env)).find((p) => p.email === "b@x.org")?.mentorType,
    ).toBe("both");
  });

  it("ten members for one program and ten coaches for another, in two calls", async () => {
    const env = await setup();
    const emails = (prefix: string) =>
      Array.from({ length: 10 }, (_, i) => `${prefix}${i}@x.org`);
    await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: emails("m").map((email) => ({ email, role: "member" as const })),
    });
    await env.admin.mutation(PP.invite, {
      programId: env.programB,
      people: emails("c").map((email) => ({ email, role: "coach" as const })),
    });
    expect(await list(env)).toHaveLength(10);
    expect(
      (await list(env, env.programB)).every((p) => p.role === "coach"),
    ).toBe(true);
  });

  it("needs a real list, not too long, and a team of this program", async () => {
    const env = await setup();
    await expect(
      env.admin.mutation(PP.invite, { programId: env.programA, people: [] }),
    ).rejects.toThrow(/at least one/i);
    await expect(
      env.admin.mutation(PP.invite, {
        programId: env.programA,
        people: Array.from({ length: 501 }, (_, i) => ({
          email: `p${i}@x.org`,
          role: "member" as const,
        })),
      }),
    ).rejects.toThrow(/500/);
    await expect(
      env.admin.mutation(PP.invite, {
        programId: env.programA,
        people: [{ email: "z@x.org", role: "member", teamId: env.t3 }],
      }),
    ).rejects.toThrow(/team/i);
  });

  it("is for the program's organization admins only", async () => {
    const env = await setup();
    const call = (who: ReturnType<Env["as"]>) =>
      who.mutation(PP.invite, {
        programId: env.programA,
        people: [{ email: "z@x.org", role: "member" }],
      });
    await expect(call(env.as("maya_auth", "maya@x.org"))).rejects.toThrow();
    await expect(call(env.as("other_admin"))).rejects.toThrow();
    await expect(
      env.as("maya_auth").query(PP.list, { programId: env.programA }),
    ).rejects.toThrow();
  });
});

async function withMaya(env: Env) {
  await env.admin.mutation(PP.invite, {
    programId: env.programA,
    people: [{ email: "maya@x.org", role: "member" }],
  });
}

describe("managing a program's people", () => {
  it("puts a pool member on a team, moves them, and takes them off", async () => {
    const env = await setup();
    await withMaya(env);
    const update = (args: Record<string, unknown>) =>
      env.admin.mutation(PP.update, {
        programId: env.programA,
        userId: "maya_auth",
        ...args,
      });
    await update({ teamId: env.t1 });
    expect((await list(env))[0]).toMatchObject({
      teamId: env.t1,
      teamName: "Team 1",
    });
    await update({ teamId: env.t2 });
    expect((await list(env))[0]).toMatchObject({ teamId: env.t2 });
    // Only one team in the program at a time.
    expect(
      await env.t.run((ctx) => ctx.db.query("userToProject").collect()),
    ).toMatchObject([
      { userId: "maya_auth", projectId: env.t2, role: "member" },
    ]);
    await update({ teamId: null });
    expect((await list(env))[0]).toMatchObject({ teamId: null });
    expect(
      await env.t.run((ctx) => ctx.db.query("userToProject").collect()),
    ).toEqual([]);
  });

  it("a member's mentee record is created once, and a coach's mentor record follows the team", async () => {
    const env = await setup();
    await withMaya(env);
    const update = (args: Record<string, unknown>) =>
      env.admin.mutation(PP.update, {
        programId: env.programA,
        userId: "maya_auth",
        ...args,
      });
    await update({ teamId: env.t1 });
    await update({ teamId: env.t1 });
    const participants = await env.t.run((ctx) =>
      ctx.db.query("participants").collect(),
    );
    expect(participants).toMatchObject([
      { firstName: "Maya", lastInitial: "L", userId: "maya_auth" },
    ]);

    await update({ role: "coach" });
    let mentors = await env.t.run((ctx) => ctx.db.query("mentors").collect());
    expect(mentors).toMatchObject([
      { status: "active", projectId: env.t1, userId: "maya_auth" },
    ]);
    await update({ teamId: env.t2 });
    mentors = await env.t.run((ctx) => ctx.db.query("mentors").collect());
    expect(mentors.filter((m) => m.status === "active")).toMatchObject([
      { projectId: env.t2 },
    ]);
    expect(mentors.filter((m) => m.status === "removed")).toHaveLength(1);
    await update({ role: "member" });
    expect(
      (await env.t.run((ctx) => ctx.db.query("mentors").collect())).every(
        (m) => m.status === "removed",
      ),
    ).toBe(true);
    expect((await list(env))[0]).toMatchObject({
      role: "member",
      teamId: env.t2,
    });
  });

  it("changes a coach's mentor type", async () => {
    const env = await setup();
    await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: "maya@x.org", role: "coach", teamId: env.t1 }],
    });
    await env.admin.mutation(PP.update, {
      programId: env.programA,
      userId: "maya_auth",
      mentorType: "soft_skills",
    });
    expect((await list(env))[0]).toMatchObject({ mentorType: "soft_skills" });
    expect(
      await env.t.run((ctx) => ctx.db.query("mentors").collect()),
    ).toMatchObject([{ mentorType: "soft_skills" }]);
  });

  it("shows people already on the program's teams, and lets them be managed", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.insert("userToProject", {
        workspaceId: env.org,
        userId: "maya_auth",
        projectId: env.t1,
        role: "coach",
      }),
    );
    expect(await list(env)).toMatchObject([
      {
        email: "maya@x.org",
        role: "coach",
        teamName: "Team 1",
        status: "active",
      },
    ]);
    await env.admin.mutation(PP.update, {
      programId: env.programA,
      userId: "maya_auth",
      mentorType: "technical",
    });
    expect((await list(env))[0]).toMatchObject({ mentorType: "technical" });
  });

  it("removes someone from the program without removing them from the organization", async () => {
    const env = await setup();
    await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: "maya@x.org", role: "coach", teamId: env.t1 }],
    });
    await env.admin.mutation(PP.remove, {
      programId: env.programA,
      userId: "maya_auth",
    });
    expect(await list(env)).toEqual([]);
    expect(
      await env.t.run((ctx) => ctx.db.query("userToProject").collect()),
    ).toEqual([]);
    expect(
      (await env.t.run((ctx) => ctx.db.query("mentors").collect())).every(
        (m) => m.status === "removed",
      ),
    ).toBe(true);
    expect(
      (
        await env.t.run((ctx) => ctx.db.query("workspaceToUser").collect())
      ).some((m) => m.userId === "maya_auth"),
    ).toBe(true);
  });

  it("cancels a pending invitation for this program, keeping any others", async () => {
    const env = await setup();
    await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: "x@x.org", role: "member" }],
    });
    await env.admin.mutation(PP.invite, {
      programId: env.programB,
      people: [{ email: "x@x.org", role: "member" }],
    });
    const row = must((await list(env))[0]);
    await env.admin.mutation(PP.cancelInvite, {
      programId: env.programA,
      invitationId: must(row.invitationId),
    });
    expect(await list(env)).toEqual([]);
    expect(await list(env, env.programB)).toHaveLength(1);
    const [inv] = await env.t.run((ctx) =>
      ctx.db.query("workspaceInvitations").collect(),
    );
    expect(must(inv).status).toBe("pending");
  });

  it("cancelling the only placement revokes the invitation", async () => {
    const env = await setup();
    await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: "x@x.org", role: "member" }],
    });
    const row = must((await list(env))[0]);
    await env.admin.mutation(PP.cancelInvite, {
      programId: env.programA,
      invitationId: must(row.invitationId),
    });
    const [inv] = await env.t.run((ctx) =>
      ctx.db.query("workspaceInvitations").collect(),
    );
    expect(must(inv).status).toBe("revoked");
  });

  it("never reaches across programs or organizations", async () => {
    const env = await setup();
    await withMaya(env);
    await expect(
      env.admin.mutation(PP.update, {
        programId: env.programA,
        userId: "maya_auth",
        teamId: env.t3,
      }),
    ).rejects.toThrow(/team/i);
    await expect(
      env.admin.mutation(PP.update, {
        programId: env.programB,
        userId: "maya_auth",
        role: "coach",
      }),
    ).rejects.toThrow(/not in this program/i);
  });
});

describe("everyone in the organization", () => {
  it("lists every user with their programs and teams, and pending invitations", async () => {
    const env = await setup();
    await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: "maya@x.org", role: "coach", teamId: env.t1 }],
    });
    await env.admin.mutation(PP.invite, {
      programId: env.programB,
      people: [
        { email: "maya@x.org", role: "member" },
        { email: "new@x.org", role: "member" },
      ],
    });
    const people = await env.admin.query(PP.listOrganization, {
      workspaceSlug: "amaxa",
    });
    const maya = people.find((p) => p.email === "maya@x.org");
    expect(maya).toMatchObject({
      name: "Maya Lee",
      orgRole: "member",
      status: "active",
    });
    expect(
      maya?.programs.map((p) => [p.programName, p.role, p.teamName]),
    ).toEqual([
      ["Fall Cohort", "coach", "Team 1"],
      ["Undergraduate Research", "member", null],
    ]);
    expect(people.find((p) => p.email === "new@x.org")).toMatchObject({
      status: "invited",
      programs: [{ programName: "Undergraduate Research" }],
    });
    expect(people.find((p) => p.email === "admin@x.org")).toMatchObject({
      orgRole: "owner",
      programs: [],
    });
  });

  it("joining by invitation id (not the link) applies the placement too", async () => {
    const env = await setup();
    await env.admin.mutation(PP.invite, {
      programId: env.programA,
      people: [{ email: "byid@x.org", role: "member", teamId: env.t1 }],
    });
    await env.t.run((ctx) =>
      ctx.db.insert("users", {
        authId: "byid_auth",
        email: "byid@x.org",
        createdAt: 0,
        updatedAt: 0,
      }),
    );
    const invitation = must(
      (
        await env.t.run((ctx) => ctx.db.query("workspaceInvitations").collect())
      )[0],
    );
    await env
      .as("byid_auth", "byid@x.org")
      .mutation(api.workspaceInvitations.acceptInvitation, {
        invitationId: invitation._id,
      });
    expect((await list(env))[0]).toMatchObject({ teamId: env.t1 });
  });

  it("offers the active programs with their words for coach and member, and their teams", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.patch(env.programB, {
        settings: { coachLabel: "Trainer", memberLabel: "Trainee" },
      }),
    );
    const archived = await env.t.run((ctx) =>
      ctx.db.insert("programs", {
        workspaceId: env.org,
        name: "Old",
        status: "archived",
        createdBy: "org_admin",
        createdAt: 0,
      }),
    );
    expect(archived).toBeTruthy();
    const options = await env.admin.query(PP.programOptions, {
      workspaceSlug: "amaxa",
    });
    expect(options.map((o) => o.name)).toEqual([
      "Fall Cohort",
      "Undergraduate Research",
    ]);
    expect(options[0]).toMatchObject({
      coachLabel: "Coach",
      memberLabel: "Member",
    });
    expect(options[0]?.teams.map((t) => t.name)).toEqual(["Team 1", "Team 2"]);
    expect(options[1]).toMatchObject({
      coachLabel: "Trainer",
      memberLabel: "Trainee",
    });
  });

  it("is for organization admins of that organization", async () => {
    const env = await setup();
    await expect(
      env
        .as("maya_auth")
        .query(PP.listOrganization, { workspaceSlug: "amaxa" }),
    ).rejects.toThrow();
    await expect(
      env
        .as("other_admin")
        .query(PP.listOrganization, { workspaceSlug: "amaxa" }),
    ).rejects.toThrow();
  });
});
