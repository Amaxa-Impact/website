import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Env } from "./training.helpers";
import { internal } from "../_generated/api";
import { P, setup, TODAY } from "./training.helpers";

vi.stubEnv("NODE_ENV", "production");

beforeEach(() => vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) }));
afterEach(() => vi.useRealTimers());

const run = (env: Env) =>
  env.t.mutation(internal.mentorPortal.trainingReminders.sendDue, {});

const sent = (env: Env) =>
  env.t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter(
        (f) =>
          f.name.includes("sendTrainingReminder") && f.state.kind === "pending",
      )
      .map(
        (f) =>
          f.args[0] as { to: string; items: { title: string; kind: string }[] },
      ),
  );

describe("training reminders", () => {
  it("one email per mentor listing what is due soon, overdue or live tomorrow", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Due soon", { dueDate: "2026-11-10" });
    await env.saveModule(env.programA, "Overdue", { dueDate: "2026-11-01" });
    await env.saveModule(env.programA, "Meeting", {
      kind: "live",
      live: { startsAt: Date.now() + 3_600_000 * 5 },
    });
    await env.saveModule(env.programA, "Far off", { dueDate: "2026-12-30" });
    await env.addMentor("maya", env.t1);
    await run(env);
    const emails = await sent(env);
    expect(emails).toHaveLength(1);
    expect(emails[0]?.to).toBe("maya@x.org");
    expect(emails[0]?.items.map((i) => [i.title, i.kind]).sort()).toEqual([
      ["Due soon", "due_soon"],
      ["Meeting", "live_soon"],
      ["Overdue", "overdue"],
    ]);
  });

  it("says each thing once, even if it runs again", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Due soon", { dueDate: "2026-11-10" });
    await env.addMentor("maya", env.t1);
    await run(env);
    await run(env);
    expect(await sent(env)).toHaveLength(1);
  });

  it("a session that becomes overdue later is a new reminder", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Due soon", { dueDate: "2026-11-10" });
    await env.addMentor("maya", env.t1);
    await run(env);
    vi.setSystemTime(new Date("2026-11-11T12:00:00Z"));
    await run(env);
    const emails = await sent(env);
    expect(emails).toHaveLength(2);
    expect(emails[1]?.items[0]?.kind).toBe("overdue");
  });

  it("does not remind about finished sessions", async () => {
    const env = await setup();
    const id = await env.saveModule(env.programA, "Done", {
      dueDate: "2026-11-01",
    });
    const maya = await env.addMentor("maya", env.t1);
    await maya.api.mutation(P.onboarding.markComplete, {
      projectId: env.t1,
      moduleId: id,
    });
    await run(env);
    expect(await sent(env)).toEqual([]);
  });

  it("respects a mentor who turned reminders off, and mentors who are not active", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Overdue", { dueDate: "2026-11-01" });
    const maya = await env.addMentor("maya", env.t1);
    const noor = await env.addMentor("noor", env.t2);
    await env.t.run(async (ctx) => {
      await ctx.db.patch(maya.id, { remindersOff: true });
      await ctx.db.patch(noor.id, { status: "removed" });
    });
    await run(env);
    expect(await sent(env)).toEqual([]);
  });

  it("only reminds about the mentor's own program, and tracks they cover", async () => {
    const env = await setup();
    await env.saveModule(env.programB, "Other program", {
      dueDate: "2026-11-01",
    });
    await env.saveModule(env.programA, "Technical only", {
      dueDate: "2026-11-01",
      tracks: ["technical"],
    });
    await env.addMentor("maya", env.t1, "soft_skills");
    await run(env);
    expect(await sent(env)).toEqual([]);
  });

  it("an optional session's deadline is never chased", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Optional", {
      dueDate: "2026-11-01",
      required: false,
    });
    await env.addMentor("maya", env.t1);
    await run(env);
    expect(await sent(env)).toEqual([]);
  });
});
