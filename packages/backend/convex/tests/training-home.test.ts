import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Env } from "./training.helpers";
import { P, setup, TODAY } from "./training.helpers";

vi.stubEnv("NODE_ENV", "production");

beforeEach(() => vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) }));
afterEach(() => vi.useRealTimers());

const access = (
  who: { query: Env["orgAdmin"]["query"] },
  projectId: Env["t1"],
) => who.query(P.mentors.access, { projectId });

describe("what a person sees as the team's Home", () => {
  it("a mentor sees the Training Hub while required training is unfinished", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Welcome");
    const maya = await env.addMentor("maya", env.t1);
    expect(await access(maya.api, env.t1)).toMatchObject({
      trainingFirst: true,
    });
  });

  it("the program's start date makes no difference", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Welcome");
    const maya = await env.addMentor("maya", env.t1);
    for (const startDate of ["2026-12-01", "2026-10-01"]) {
      await env.t.run((ctx) => ctx.db.patch(env.programA, { startDate }));
      expect(await access(maya.api, env.t1)).toMatchObject({
        trainingFirst: true,
      });
    }
  });

  it("the dashboard takes over once every required session is done", async () => {
    const env = await setup();
    const a = await env.saveModule(env.programA, "A");
    const b = await env.saveModule(env.programA, "B");
    await env.saveModule(env.programA, "Optional", { required: false });
    const maya = await env.addMentor("maya", env.t1);
    const finish = (moduleId: typeof a) =>
      maya.api.mutation(P.onboarding.markComplete, {
        projectId: env.t1,
        moduleId,
      });
    await finish(a);
    expect(await access(maya.api, env.t1)).toMatchObject({
      trainingFirst: true,
    });
    await finish(b);
    expect(await access(maya.api, env.t1)).toMatchObject({
      trainingFirst: false,
    });
  });

  it("a mentor with no training to do goes straight to the dashboard", async () => {
    const env = await setup();
    const maya = await env.addMentor("maya", env.t1);
    expect(await access(maya.api, env.t1)).toMatchObject({
      trainingFirst: false,
    });
    await env.saveModule(env.programA, "Optional", { required: false });
    expect(await access(maya.api, env.t1)).toMatchObject({
      trainingFirst: false,
    });
  });

  it("only sessions for the mentor's own track count", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Technical only", {
      tracks: ["technical"],
    });
    const maya = await env.addMentor("maya", env.t1, "soft_skills");
    expect(await access(maya.api, env.t1)).toMatchObject({
      trainingFirst: false,
    });
  });

  it("admins always see the dashboard, even if they are mentors too", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Welcome");
    const token = await env.orgAdmin.mutation(P.mentors.invite, {
      projectId: env.t1,
      name: "Admin",
      email: "org_admin@x.org",
      mentorType: "both",
    });
    const invite = await env.t.run(async (ctx) =>
      String((await ctx.db.get(token))?.inviteToken),
    );
    await env.orgAdmin.mutation(P.mentors.acceptInvite, { token: invite });
    expect(await access(env.orgAdmin, env.t1)).toMatchObject({
      isAdmin: true,
      trainingFirst: false,
    });
  });

  it("a team coach is not a mentoring admin: coaches are mentors", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Welcome");
    // `lead` coaches team 1 (a team role) but is not an organization admin.
    const token = await env.orgAdmin.mutation(P.mentors.invite, {
      projectId: env.t1,
      name: "Lead",
      email: "lead@x.org",
      mentorType: "both",
    });
    const invite = await env.t.run(async (ctx) =>
      String((await ctx.db.get(token))?.inviteToken),
    );
    await env.as("lead").mutation(P.mentors.acceptInvite, { token: invite });
    expect(await access(env.as("lead"), env.t1)).toMatchObject({
      isAdmin: false,
      trainingFirst: true,
    });
    await expect(
      env.as("lead").mutation(P.mentors.invite, {
        projectId: env.t1,
        name: "Friend",
        email: "friend@x.org",
        mentorType: "both",
      }),
    ).rejects.toThrow(/Only mentoring admins/);
  });

  it("a team that is not in a program still follows its own training", async () => {
    const env = await setup();
    const maya = await env.addMentor("maya", env.loose);
    expect(await access(maya.api, env.loose)).toMatchObject({
      trainingFirst: false,
    });
  });

  it("someone who is not a mentor on the team is not sent to training", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Welcome");
    await env.addMentor("maya", env.t1);
    expect(await access(env.as("stranger"), env.t1)).toMatchObject({
      mentor: null,
      trainingFirst: false,
    });
  });
});

describe("the checklist's program start", () => {
  it("says when the program starts and how many days away it is", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.patch(env.programA, { startDate: "2026-11-24" }),
    );
    const maya = await env.addMentor("maya", env.t1);
    expect(
      await maya.api.query(P.onboarding.myChecklist, { projectId: env.t1 }),
    ).toMatchObject({ programStart: "2026-11-24", daysToStart: 15 });
  });

  it("has no countdown once started, or when no date is set", async () => {
    const env = await setup();
    const maya = await env.addMentor("maya", env.t1);
    expect(
      await maya.api.query(P.onboarding.myChecklist, { projectId: env.t1 }),
    ).toMatchObject({ programStart: null, daysToStart: null });
    await env.t.run((ctx) =>
      ctx.db.patch(env.programA, { startDate: "2026-11-01" }),
    );
    expect(
      await maya.api.query(P.onboarding.myChecklist, { projectId: env.t1 }),
    ).toMatchObject({ programStart: "2026-11-01", daysToStart: null });
  });
});
