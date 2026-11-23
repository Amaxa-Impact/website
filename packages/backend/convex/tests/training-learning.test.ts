import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Env } from "./training.helpers";
import { P, setup, TODAY } from "./training.helpers";

vi.stubEnv("NODE_ENV", "production");

beforeEach(() => vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) }));
afterEach(() => vi.useRealTimers());

const quiz = [
  { question: "Q1", options: ["a", "b", "c"], correctIndex: 1 },
  {
    question: "Q2",
    type: "multi" as const,
    options: ["w", "x", "y", "z"],
    correctIndex: 0,
    correctIndexes: [0, 2],
    explanation: "w and y are the safe ones",
  },
  {
    question: "Q3",
    type: "order" as const,
    options: ["first", "second", "third"],
    correctIndex: 0,
  },
];
const RIGHT = [1, [0, 2], [0, 1, 2]];

async function withMentor(env: Env, extra: Record<string, unknown> = {}) {
  const moduleId = await env.saveModule(env.programA, "Session", extra);
  const maya = await env.addMentor("maya", env.t1);
  const call = <T>(fn: T, args: Record<string, unknown> = {}) =>
    [fn, { projectId: env.t1, ...args }] as const;
  return { moduleId, maya, call };
}

const checklist = (env: Env, maya: { api: Env["orgAdmin"] }) =>
  maya.api.query(P.onboarding.myChecklist, { projectId: env.t1 });

describe("the checklist", () => {
  it("tells the mentor what each session is and when it is due", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.patch(env.programA, { startDate: "2026-12-01" }),
    );
    await env.saveModule(env.programA, "Welcome", {
      estimatedMinutes: 20,
      dueOffsetDays: -3,
    });
    await env.saveModule(env.programA, "Extra", { required: false });
    await env.saveModule(env.programA, "Meeting", {
      kind: "live",
      live: {
        startsAt: Date.UTC(2026, 10, 30, 17, 0),
        joinUrl: "https://zoom.us/j/55",
      },
    });
    const maya = await env.addMentor("maya", env.t1);
    const list = await checklist(env, maya);
    expect(list.modules[0]).toMatchObject({
      title: "Welcome",
      estimatedMinutes: 20,
      required: true,
      dueDate: "2026-11-28",
      overdue: false,
      locked: false,
      done: false,
    });
    expect(list.modules[1]).toMatchObject({ required: false, dueDate: null });
    expect(list.modules[2]).toMatchObject({
      kind: "live",
      startsAt: Date.UTC(2026, 10, 30, 17, 0),
      joinUrl: "https://zoom.us/j/55",
    });
    expect(list.modules[0]?.joinUrl).toBeNull();
    expect(list).toMatchObject({ requiredTotal: 2, requiredDone: 0 });
  });

  it("flags a session overdue the day after it was due, until it is done", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, { dueDate: "2026-11-08" });
    expect((await checklist(env, maya)).modules[0]).toMatchObject({
      overdue: true,
    });
    await maya.api.mutation(P.onboarding.markComplete, {
      projectId: env.t1,
      moduleId,
    });
    expect((await checklist(env, maya)).modules[0]).toMatchObject({
      overdue: false,
      done: true,
    });
  });

  it("a relative deadline waits for a program start date", async () => {
    const env = await setup();
    const { maya } = await withMentor(env, { dueOffsetDays: -3 });
    expect((await checklist(env, maya)).modules[0]).toMatchObject({
      dueDate: null,
      overdue: false,
    });
  });

  it("points at the next required session that is not done and not locked", async () => {
    const env = await setup();
    const a = await env.saveModule(env.programA, "A");
    await env.saveModule(env.programA, "B", {
      requiresPrevious: true,
    });
    const maya = await env.addMentor("maya", env.t1);
    expect((await checklist(env, maya)).nextUpTitle).toBe("A");
    await maya.api.mutation(P.onboarding.markComplete, {
      projectId: env.t1,
      moduleId: a,
    });
    expect((await checklist(env, maya)).nextUpTitle).toBe("B");
  });
});

describe("order of sessions", () => {
  it("locks a session until the one before it is done", async () => {
    const env = await setup();
    const first = await env.saveModule(env.programA, "First");
    const second = await env.saveModule(env.programA, "Second", {
      requiresPrevious: true,
      body: "secret text",
    });
    const maya = await env.addMentor("maya", env.t1);
    expect((await checklist(env, maya)).modules.map((m) => m.locked)).toEqual([
      false,
      true,
    ]);
    const locked = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId: second,
    });
    expect(locked).toMatchObject({ locked: true, title: "Second" });
    expect(JSON.stringify(locked)).not.toContain("secret text");
    await expect(
      maya.api.mutation(P.onboarding.markComplete, {
        projectId: env.t1,
        moduleId: second,
      }),
    ).rejects.toThrow(/finish .* first/i);

    await maya.api.mutation(P.onboarding.markComplete, {
      projectId: env.t1,
      moduleId: first,
    });
    expect((await checklist(env, maya)).modules.map((m) => m.locked)).toEqual([
      false,
      false,
    ]);
    expect(
      (
        await maya.api.query(P.onboarding.getModule, {
          projectId: env.t1,
          moduleId: second,
        })
      )?.body,
    ).toBe("secret text");
  });

  it("an optional earlier session does not hold the next one back", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "Optional", { required: false });
    await env.saveModule(env.programA, "Next", { requiresPrevious: true });
    const maya = await env.addMentor("maya", env.t1);
    expect((await checklist(env, maya)).modules[1]?.locked).toBe(false);
  });
});

describe("knowledge checks", () => {
  it("scores single, multiple-select and ordering questions", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, { quiz });
    const result = await maya.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t1,
      moduleId,
      answers: RIGHT,
    });
    expect(result).toMatchObject({ score: 3, total: 3, passed: true });
    const wrong = await maya.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t1,
      moduleId,
      answers: [0, [0], [2, 1, 0]],
    });
    expect(wrong).toMatchObject({ score: 0, total: 3 });
  });

  it("with no pass mark, one submission completes the session, as it always did", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, { quiz });
    await maya.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t1,
      moduleId,
      answers: [0, [0], [2, 1, 0]],
    });
    expect((await checklist(env, maya)).modules[0]).toMatchObject({
      done: true,
    });
  });

  it("with a pass mark, a failed try does not complete it and a retry can", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, {
      quiz,
      passMarkPercent: 100,
    });
    const first = await maya.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t1,
      moduleId,
      answers: [1, [0, 2], [2, 1, 0]],
    });
    expect(first).toMatchObject({ score: 2, passed: false, completed: false });
    expect((await checklist(env, maya)).modules[0]?.done).toBe(false);
    await expect(
      maya.api.mutation(P.onboarding.markComplete, {
        projectId: env.t1,
        moduleId,
      }),
    ).rejects.toThrow(/knowledge check/i);

    const second = await maya.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t1,
      moduleId,
      answers: RIGHT,
    });
    expect(second).toMatchObject({ passed: true, completed: true });
    expect((await checklist(env, maya)).modules[0]?.done).toBe(true);
  });

  it("explains every answer, but only reveals the right answers once passed", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, {
      quiz,
      passMarkPercent: 100,
    });
    const failed = await maya.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t1,
      moduleId,
      answers: [0, [0], [2, 1, 0]],
    });
    expect(failed.results.map((r) => r.correct)).toEqual([false, false, false]);
    expect(failed.results[1]?.explanation).toBe("w and y are the safe ones");
    expect(failed.answerKey).toBeUndefined();
    expect(JSON.stringify(failed)).not.toContain("correctIndex");
    const passed = await maya.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t1,
      moduleId,
      answers: RIGHT,
    });
    expect(passed.answerKey).toEqual(RIGHT);
  });

  it("keeps every try, which questions were missed, and the best score", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, {
      quiz,
      passMarkPercent: 100,
    });
    for (const answers of [
      [0, [0, 2], [0, 1, 2]],
      [1, [0, 2], [0, 1, 2]],
    ]) {
      await maya.api.mutation(P.onboarding.submitCheck, {
        projectId: env.t1,
        moduleId,
        answers,
      });
    }
    const attempts = await env.t.run((ctx) =>
      ctx.db.query("mentorQuizAttempts").collect(),
    );
    expect(attempts.map((a) => [a.score, a.missed, a.passed])).toEqual([
      [2, [0], false],
      [3, [], true],
    ]);
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(view).toMatchObject({ quizScore: 3, quizTotal: 3, attempts: 2 });
  });

  it("asks for an answer to every question", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, { quiz });
    await expect(
      maya.api.mutation(P.onboarding.submitCheck, {
        projectId: env.t1,
        moduleId,
        answers: [1],
      }),
    ).rejects.toThrow(/answer every question/i);
  });

  it("never sends the answers before the mentor submits, and shuffles an ordering question", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, { quiz });
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(JSON.stringify(view?.quiz)).not.toContain("correct");
    const order = view?.quiz[2];
    expect(order?.type).toBe("order");
    expect(order?.optionIndexes).not.toEqual([0, 1, 2]);
    expect([...(order?.optionIndexes ?? [])].sort()).toEqual([0, 1, 2]);
    // The texts line up with the indexes.
    expect(order?.options).toEqual(
      order?.optionIndexes.map((i) => ["first", "second", "third"][i]),
    );
    expect(view?.quiz[1]?.type).toBe("multi");
  });
});

describe("homework", () => {
  it("is submitted as text, and a session that asks only for homework then completes", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, {
      assignment: { instructions: "Describe your chain", kind: "text" },
    });
    await expect(
      maya.api.mutation(P.onboarding.markComplete, {
        projectId: env.t1,
        moduleId,
      }),
    ).rejects.toThrow(/submit the homework/i);
    await maya.api.mutation(P.onboarding.submitHomework, {
      projectId: env.t1,
      moduleId,
      text: "  My chain is A then B ",
    });
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(view?.assignment).toMatchObject({
      instructions: "Describe your chain",
      kind: "text",
    });
    expect(view?.submission).toMatchObject({
      text: "My chain is A then B",
      status: "submitted",
    });
    expect(view?.completedAt).not.toBeNull();
  });

  it("must match what the assignment asks for", async () => {
    const env = await setup();
    const link = await env.saveModule(env.programA, "Link", {
      assignment: { instructions: "Share a link", kind: "link" },
    });
    const text = await env.saveModule(env.programA, "Text", {
      assignment: { instructions: "Write", kind: "text" },
    });
    const file = await env.saveModule(env.programA, "File", {
      assignment: { instructions: "Upload", kind: "file" },
    });
    const maya = await env.addMentor("maya", env.t1);
    const submit = (moduleId: typeof link, args: Record<string, unknown>) =>
      maya.api.mutation(P.onboarding.submitHomework, {
        projectId: env.t1,
        moduleId,
        ...args,
      });
    await expect(submit(link, { url: "not a link" })).rejects.toThrow(
      /web address|https/i,
    );
    await expect(submit(link, {})).rejects.toThrow(/link/i);
    await expect(submit(text, { text: "   " })).rejects.toThrow(/write/i);
    await expect(submit(file, {})).rejects.toThrow(/file/i);
    await submit(link, { url: "https://docs.google.com/d/1" });
  });

  it("cannot be submitted to a session with no homework", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env);
    await expect(
      maya.api.mutation(P.onboarding.submitHomework, {
        projectId: env.t1,
        moduleId,
        text: "x",
      }),
    ).rejects.toThrow(/no homework/i);
  });

  it("a second submission replaces the first and goes back for review", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, {
      assignment: { instructions: "Write", kind: "text" },
    });
    for (const text of ["one", "two"]) {
      await maya.api.mutation(P.onboarding.submitHomework, {
        projectId: env.t1,
        moduleId,
        text,
      });
    }
    const rows = await env.t.run((ctx) =>
      ctx.db.query("mentorOnboardingSubmissions").collect(),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ text: "two", status: "submitted" });
  });
});

describe("sign-offs", () => {
  it("records the typed name and the statement, and counts as done", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, {
      signOffStatement: "I will attend every meeting",
    });
    await expect(
      maya.api.mutation(P.onboarding.signOff, {
        projectId: env.t1,
        moduleId,
        typedName: "  ",
      }),
    ).rejects.toThrow(/name/i);
    await maya.api.mutation(P.onboarding.signOff, {
      projectId: env.t1,
      moduleId,
      typedName: " Maya Lee ",
    });
    const rows = await env.t.run((ctx) =>
      ctx.db.query("mentorOnboardingSignoffs").collect(),
    );
    expect(rows[0]).toMatchObject({
      typedName: "Maya Lee",
      statement: "I will attend every meeting",
      signedAt: Date.now(),
    });
    expect((await checklist(env, maya)).modules[0]?.done).toBe(true);
  });

  it("is refused where there is nothing to sign", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env);
    await expect(
      maya.api.mutation(P.onboarding.signOff, {
        projectId: env.t1,
        moduleId,
        typedName: "Maya",
      }),
    ).rejects.toThrow(/nothing to sign/i);
  });

  it("signing twice keeps one record", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, {
      signOffStatement: "ok",
    });
    for (let i = 0; i < 2; i++) {
      await maya.api.mutation(P.onboarding.signOff, {
        projectId: env.t1,
        moduleId,
        typedName: "Maya",
      });
    }
    expect(
      await env.t.run((ctx) =>
        ctx.db.query("mentorOnboardingSignoffs").collect(),
      ),
    ).toHaveLength(1);
  });
});

describe("live sessions and recordings", () => {
  const live = {
    kind: "live",
    live: { startsAt: Date.UTC(2026, 10, 8, 17, 0) },
  };

  it("is not complete just because the mentor opened it", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, live);
    await expect(
      maya.api.mutation(P.onboarding.markComplete, {
        projectId: env.t1,
        moduleId,
      }),
    ).rejects.toThrow(/attend the live session/i);
  });

  it("watching the recording counts, when there is one", async () => {
    const env = await setup();
    const withRecording = await withMentor(env, {
      ...live,
      videoUrl: "https://youtu.be/abc",
      isRecording: true,
    });
    await withRecording.maya.api.mutation(P.onboarding.markRecordingWatched, {
      projectId: env.t1,
      moduleId: withRecording.moduleId,
    });
    expect((await checklist(env, withRecording.maya)).modules[0]?.done).toBe(
      true,
    );
  });

  it("refuses a recording that does not exist", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, live);
    await expect(
      maya.api.mutation(P.onboarding.markRecordingWatched, {
        projectId: env.t1,
        moduleId,
      }),
    ).rejects.toThrow(/no recording/i);
  });
});

describe("everything a session asks for", () => {
  it("completes only once the check, homework and sign-off are all done", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, {
      quiz,
      passMarkPercent: 100,
      assignment: { instructions: "Write", kind: "text" },
      signOffStatement: "ok",
    });
    const state = async () => (await checklist(env, maya)).modules[0]?.missing;
    expect(await state()).toHaveLength(3);
    await maya.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t1,
      moduleId,
      answers: RIGHT,
    });
    expect(await state()).toEqual(["submit the homework", "sign off"]);
    await maya.api.mutation(P.onboarding.submitHomework, {
      projectId: env.t1,
      moduleId,
      text: "done",
    });
    expect((await checklist(env, maya)).modules[0]?.done).toBe(false);
    await maya.api.mutation(P.onboarding.signOff, {
      projectId: env.t1,
      moduleId,
      typedName: "Maya",
    });
    expect((await checklist(env, maya)).modules[0]).toMatchObject({
      done: true,
      missing: [],
    });
  });
});

describe("feedback on a session", () => {
  it("keeps one rating and comment per mentor, which they can change", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env);
    await maya.api.mutation(P.onboarding.submitFeedback, {
      projectId: env.t1,
      moduleId,
      rating: 4,
      comment: " Clear ",
    });
    await maya.api.mutation(P.onboarding.submitFeedback, {
      projectId: env.t1,
      moduleId,
      rating: 2,
    });
    const rows = await env.t.run((ctx) =>
      ctx.db.query("mentorTrainingFeedback").collect(),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ rating: 2 });
    expect(rows[0]?.comment).toBeUndefined();
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(view?.feedback).toEqual({ rating: 2, comment: null });
  });

  it("is a whole number from 1 to 5", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env);
    for (const rating of [0, 6, 2.5]) {
      await expect(
        maya.api.mutation(P.onboarding.submitFeedback, {
          projectId: env.t1,
          moduleId,
          rating,
        }),
      ).rejects.toThrow(/1 to 5/);
    }
  });
});

describe("what a mentor sees of a session", () => {
  it("includes the live details, resources, homework and sign-off wording", async () => {
    const env = await setup();
    const { maya, moduleId } = await withMentor(env, {
      kind: "live",
      live: { startsAt: 1_900_000_000_000, joinUrl: "https://zoom.us/j/1" },
      resources: [{ label: "Slides", url: "https://figma.com/x" }],
      estimatedMinutes: 30,
      signOffStatement: "I agree",
      passMarkPercent: 80,
      quiz,
      assignment: { instructions: "Do it", kind: "link" },
    });
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(view).toMatchObject({
      kind: "live",
      live: { startsAt: 1_900_000_000_000, joinUrl: "https://zoom.us/j/1" },
      resources: [{ label: "Slides", url: "https://figma.com/x" }],
      estimatedMinutes: 30,
      signOffStatement: "I agree",
      passMarkPercent: 80,
      locked: false,
      required: true,
    });
    expect(Array.isArray(view?.missing)).toBe(true);
  });

  it("is only for mentors of that team, and never for another program's session", async () => {
    const env = await setup();
    const { moduleId } = await withMentor(env, { body: "x" });
    const other = await env.addMentor("omar", env.t3);
    await expect(
      other.api.query(P.onboarding.getModule, {
        projectId: env.t3,
        moduleId,
      }),
    ).resolves.toBeNull();
    await expect(
      other.api.mutation(P.onboarding.submitFeedback, {
        projectId: env.t3,
        moduleId,
        rating: 5,
      }),
    ).rejects.toThrow(/not found/i);
  });
});
