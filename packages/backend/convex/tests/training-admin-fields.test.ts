import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { P, setup, TODAY } from "./training.helpers";

vi.stubEnv("NODE_ENV", "production");

beforeEach(() => vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) }));
afterEach(() => vi.useRealTimers());

const START = Date.UTC(2026, 8, 20, 17, 0);

describe("saving the new session fields", () => {
  it("stores a live session, resources, time, deadline, order, homework, sign-off and pass mark", async () => {
    const env = await setup();
    const id = await env.saveModule(env.programA, "Meeting 1", {
      kind: "live",
      live: { startsAt: START, joinUrl: "https://zoom.us/j/9", location: "HQ" },
      resources: [{ label: "Slides", url: "https://figma.com/deck" }],
      estimatedMinutes: 45,
      required: false,
      dueOffsetDays: -3,
      requiresPrevious: true,
      assignment: { instructions: "Draw your chain", kind: "file" },
      signOffStatement: "I will attend every meeting",
      quiz: [{ question: "Q", options: ["a", "b"], correctIndex: 0 }],
      passMarkPercent: 80,
    });
    const stored = await env.t.run((ctx) => ctx.db.get(id));
    expect(stored).toMatchObject({
      kind: "live",
      live: { startsAt: START, joinUrl: "https://zoom.us/j/9", location: "HQ" },
      resources: [{ label: "Slides", url: "https://figma.com/deck" }],
      estimatedMinutes: 45,
      required: false,
      dueOffsetDays: -3,
      requiresPrevious: true,
      assignment: { instructions: "Draw your chain", kind: "file" },
      signOffStatement: "I will attend every meeting",
      passMarkPercent: 80,
    });
    expect(stored?.updatedAt).toBe(Date.now());
  });

  it("a live session needs a start time, and a self-paced one keeps no live details", async () => {
    const env = await setup();
    await expect(
      env.saveModule(env.programA, "Live without time", { kind: "live" }),
    ).rejects.toThrow(/start/i);
    const id = await env.saveModule(env.programA, "Self paced", {
      kind: "self_paced",
      live: { startsAt: START },
    });
    expect((await env.t.run((ctx) => ctx.db.get(id)))?.live).toBeUndefined();
  });

  it("a live session may be only a time and a link, with no text of its own", async () => {
    const env = await setup();
    const id = await env.saveModule(env.programA, "Call", {
      body: undefined,
      kind: "live",
      live: { startsAt: START, joinUrl: "https://zoom.us/j/9" },
    });
    expect(id).toBeTruthy();
  });

  it("rejects a bad join link or a bad deadline without saving anything", async () => {
    const env = await setup();
    await expect(
      env.saveModule(env.programA, "Bad", {
        kind: "live",
        live: { startsAt: START, joinUrl: "zoom" },
      }),
    ).rejects.toThrow(/join link/i);
    await expect(
      env.saveModule(env.programA, "Bad", { dueDate: "2026-02-31" }),
    ).rejects.toThrow(/date/i);
    expect(
      await env.orgAdmin.query(P.trainingHub.listModules, {
        programId: env.programA,
      }),
    ).toEqual([]);
  });

  it("editing replaces the fields, so clearing one removes it", async () => {
    const env = await setup();
    const id = await env.saveModule(env.programA, "S", {
      estimatedMinutes: 10,
      signOffStatement: "ok",
    });
    await env.saveModule(env.programA, "S", { moduleId: id });
    const stored = await env.t.run((ctx) => ctx.db.get(id));
    expect(stored?.estimatedMinutes).toBeUndefined();
    expect(stored?.signOffStatement).toBeUndefined();
  });

  it("a pass mark is dropped when there is no knowledge check", async () => {
    const env = await setup();
    const id = await env.saveModule(env.programA, "S", {
      passMarkPercent: 80,
    });
    expect(
      (await env.t.run((ctx) => ctx.db.get(id)))?.passMarkPercent,
    ).toBeUndefined();
  });

  it("only attaches policies that belong to the same program", async () => {
    const env = await setup();
    const own = await env.t.run((ctx) =>
      ctx.db.insert("trainingPolicies", {
        programId: env.programA,
        title: "Safeguarding",
        body: "b",
        version: 1,
        updatedAt: Date.now(),
      }),
    );
    const foreign = await env.t.run((ctx) =>
      ctx.db.insert("trainingPolicies", {
        programId: env.programB,
        title: "Other",
        body: "b",
        version: 1,
        updatedAt: Date.now(),
      }),
    );
    const id = await env.saveModule(env.programA, "S", { policyIds: [own] });
    expect((await env.t.run((ctx) => ctx.db.get(id)))?.policyIds).toEqual([
      own,
    ]);
    await expect(
      env.saveModule(env.programA, "S2", { policyIds: [foreign] }),
    ).rejects.toThrow(/policy not found/i);
  });

  it("stores the richer knowledge-check questions", async () => {
    const env = await setup();
    const id = await env.saveModule(env.programA, "Quiz", {
      quiz: [
        {
          question: "What now?",
          scenario: "A mentee misses twice",
          type: "multi",
          options: ["a", "b", "c"],
          correctIndex: 0,
          correctIndexes: [0, 2],
          explanation: "Check in, then escalate",
        },
      ],
    });
    expect((await env.t.run((ctx) => ctx.db.get(id)))?.quiz?.[0]).toMatchObject(
      {
        type: "multi",
        correctIndexes: [0, 2],
        scenario: "A mentee misses twice",
        explanation: "Check in, then escalate",
      },
    );
  });
});
