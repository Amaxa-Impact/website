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
  it("a mentor sees the Training Hub before the program starts", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.patch(env.programA, { startDate: "2026-12-01" }),
    );
    const maya = await env.addMentor("maya", env.t1);
    expect(await access(maya.api, env.t1)).toMatchObject({
      trainingFirst: true,
    });
  });

  it("a program with no start date yet counts as before the start", async () => {
    const env = await setup();
    const maya = await env.addMentor("maya", env.t1);
    expect(await access(maya.api, env.t1)).toMatchObject({
      trainingFirst: true,
    });
  });

  it("on the start date the team dashboard takes over", async () => {
    const env = await setup();
    const maya = await env.addMentor("maya", env.t1);
    for (const [startDate, expected] of [
      ["2026-11-10", true],
      [TODAY, false],
      ["2026-10-01", false],
    ] as const) {
      await env.t.run((ctx) => ctx.db.patch(env.programA, { startDate }));
      expect(await access(maya.api, env.t1)).toMatchObject({
        trainingFirst: expected,
      });
    }
  });

  it("admins and coaches always see the dashboard, even if they are mentors too", async () => {
    const env = await setup();
    // `lead` coaches team 1; make them a mentor there as well.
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
      isAdmin: true,
      trainingFirst: false,
    });
    expect(await access(env.orgAdmin, env.t1)).toMatchObject({
      trainingFirst: false,
    });
  });

  it("a team that is not in a program has no training hub to start from", async () => {
    const env = await setup();
    const maya = await env.addMentor("maya", env.loose);
    expect(await access(maya.api, env.loose)).toMatchObject({
      trainingFirst: false,
    });
  });

  it("someone who is not a mentor on the team is not sent to training", async () => {
    const env = await setup();
    await env.addMentor("maya", env.t1);
    expect(await access(env.as("stranger"), env.t1)).toMatchObject({
      mentor: null,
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
