import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "../_generated/dataModel";
import type { Env } from "./training.helpers";
import { must, P, setup, TODAY } from "./training.helpers";

vi.stubEnv("NODE_ENV", "production");

beforeEach(() => vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) }));
afterEach(() => vi.useRealTimers());

const homework = { instructions: "Write", kind: "text" as const };

async function withHomework(env: Env) {
  const moduleId = await env.saveModule(env.programA, "Chain homework", {
    assignment: homework,
  });
  const maya = await env.addMentor("maya", env.t1);
  await maya.api.mutation(P.onboarding.submitHomework, {
    projectId: env.t1,
    moduleId,
    text: "My chain",
  });
  const [submission] = await env.orgAdmin.query(P.trainingAdmin.submissions, {
    programId: env.programA,
  });
  return { moduleId, maya, submission };
}

describe("reviewing homework", () => {
  it("lists what mentors submitted, with who, which team and which session", async () => {
    const env = await setup();
    const { submission } = await withHomework(env);
    expect(submission).toMatchObject({
      moduleTitle: "Chain homework",
      mentorName: "maya",
      teamName: "Team 1",
      status: "submitted",
      text: "My chain",
    });
  });

  it("waiting submissions come first, oldest first", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "H", {
      assignment: homework,
    });
    const a = await env.addMentor("ann", env.t1);
    const b = await env.addMentor("ben", env.t2);
    await a.api.mutation(P.onboarding.submitHomework, {
      projectId: env.t1,
      moduleId,
      text: "a",
    });
    vi.setSystemTime(Date.now() + 60_000);
    await b.api.mutation(P.onboarding.submitHomework, {
      projectId: env.t2,
      moduleId,
      text: "b",
    });
    const rows = await env.orgAdmin.query(P.trainingAdmin.submissions, {
      programId: env.programA,
    });
    expect(rows.map((r) => r.mentorName)).toEqual(["ann", "ben"]);
    await env.orgAdmin.mutation(P.trainingAdmin.reviewSubmission, {
      programId: env.programA,
      submissionId: rows[0].id,
      status: "reviewed",
    });
    expect(
      (
        await env.orgAdmin.query(P.trainingAdmin.submissions, {
          programId: env.programA,
        })
      ).map((r) => r.mentorName),
    ).toEqual(["ben", "ann"]);
  });

  it("feedback shows to the mentor, and asking for changes needs a reason", async () => {
    const env = await setup();
    const { maya, moduleId, submission } = await withHomework(env);
    await expect(
      env.orgAdmin.mutation(P.trainingAdmin.reviewSubmission, {
        programId: env.programA,
        submissionId: submission.id,
        status: "needs_changes",
      }),
    ).rejects.toThrow(/feedback/i);
    await env.orgAdmin.mutation(P.trainingAdmin.reviewSubmission, {
      programId: env.programA,
      submissionId: submission.id,
      status: "needs_changes",
      feedback: " Add the buffers ",
    });
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(view?.submission).toMatchObject({
      status: "needs_changes",
      feedback: "Add the buffers",
    });
  });

  it("needing changes reopens the homework on a session that is not finished", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "Both", {
      assignment: homework,
      signOffStatement: "ok",
    });
    const maya = await env.addMentor("maya", env.t1);
    await maya.api.mutation(P.onboarding.submitHomework, {
      projectId: env.t1,
      moduleId,
      text: "x",
    });
    const [row] = await env.orgAdmin.query(P.trainingAdmin.submissions, {
      programId: env.programA,
    });
    await env.orgAdmin.mutation(P.trainingAdmin.reviewSubmission, {
      programId: env.programA,
      submissionId: row.id,
      status: "needs_changes",
      feedback: "Redo",
    });
    await maya.api.mutation(P.onboarding.signOff, {
      projectId: env.t1,
      moduleId,
      typedName: "Maya",
    });
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(view?.completedAt).toBeNull();
    expect(view?.missing).toEqual(["submit the homework"]);
    // Resubmitting puts it back for review and finishes the session.
    await maya.api.mutation(P.onboarding.submitHomework, {
      projectId: env.t1,
      moduleId,
      text: "better",
    });
    expect(
      (
        await maya.api.query(P.onboarding.getModule, {
          projectId: env.t1,
          moduleId,
        })
      )?.completedAt,
    ).not.toBeNull();
  });

  it("changing your mind and approving it finishes a session that was waiting on the homework", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "Both", {
      assignment: homework,
      signOffStatement: "ok",
    });
    const maya = await env.addMentor("maya", env.t1);
    await maya.api.mutation(P.onboarding.submitHomework, {
      projectId: env.t1,
      moduleId,
      text: "x",
    });
    const [row] = await env.orgAdmin.query(P.trainingAdmin.submissions, {
      programId: env.programA,
    });
    const review = (status: "reviewed" | "needs_changes") =>
      env.orgAdmin.mutation(P.trainingAdmin.reviewSubmission, {
        programId: env.programA,
        submissionId: row.id,
        status,
        feedback: "f",
      });
    await review("needs_changes");
    await maya.api.mutation(P.onboarding.signOff, {
      projectId: env.t1,
      moduleId,
      typedName: "Maya",
    });
    const done = async () =>
      (
        await maya.api.query(P.onboarding.getModule, {
          projectId: env.t1,
          moduleId,
        })
      )?.completedAt;
    expect(await done()).toBeNull();
    await review("reviewed");
    expect(await done()).not.toBeNull();
  });

  it("is for organization admins of that program only", async () => {
    const env = await setup();
    const { maya, submission } = await withHomework(env);
    for (const who of [maya.api, env.as("lead"), env.as("other_admin")]) {
      await expect(
        who.query(P.trainingAdmin.submissions, { programId: env.programA }),
      ).rejects.toThrow();
      await expect(
        who.mutation(P.trainingAdmin.reviewSubmission, {
          programId: env.programA,
          submissionId: submission.id,
          status: "reviewed",
        }),
      ).rejects.toThrow();
    }
    // And a submission of another program cannot be reached through this one.
    await expect(
      env.orgAdmin.mutation(P.trainingAdmin.reviewSubmission, {
        programId: env.programB,
        submissionId: submission.id,
        status: "reviewed",
      }),
    ).rejects.toThrow(/not found/i);
  });

  it("a deleted session takes its submissions, check attempts, sign-offs, attendance and feedback with it", async () => {
    const env = await setup();
    const { moduleId, maya } = await withHomework(env);
    await maya.api.mutation(P.onboarding.submitFeedback, {
      projectId: env.t1,
      moduleId,
      rating: 4,
    });
    await env.t.run(async (ctx) => {
      const mentor = must(await ctx.db.query("mentors").first());
      await ctx.db.insert("mentorQuizAttempts", {
        projectId: env.t1,
        moduleId,
        mentorId: mentor._id,
        score: 1,
        total: 1,
        passed: true,
        missed: [],
        attemptedAt: 1,
      });
      await ctx.db.insert("mentorOnboardingSignoffs", {
        projectId: env.t1,
        moduleId,
        mentorId: mentor._id,
        typedName: "m",
        statement: "s",
        signedAt: 1,
      });
      await ctx.db.insert("mentorSessionAttendance", {
        projectId: env.t1,
        moduleId,
        mentorId: mentor._id,
        attended: true,
      });
    });
    await env.orgAdmin.mutation(P.trainingHub.deleteModule, {
      programId: env.programA,
      moduleId,
    });
    for (const table of [
      "mentorOnboardingSubmissions",
      "mentorQuizAttempts",
      "mentorOnboardingSignoffs",
      "mentorSessionAttendance",
      "mentorTrainingFeedback",
    ] as const) {
      expect(await env.t.run((ctx) => ctx.db.query(table).collect())).toEqual(
        [],
      );
    }
  });
});

describe("live session attendance", () => {
  const live = {
    kind: "live",
    live: { startsAt: Date.UTC(2026, 10, 8, 17, 0) },
  };

  it("lists every active mentor in the program with their team", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "Meeting", live);
    await env.addMentor("ann", env.t1);
    await env.addMentor("ben", env.t2);
    await env.addMentor("cat", env.t3); // other program
    const sheet = await env.orgAdmin.query(P.trainingAdmin.attendanceSheet, {
      programId: env.programA,
      moduleId,
    });
    expect(sheet.mentors.map((m) => [m.name, m.teamName, m.attended])).toEqual([
      ["ann", "Team 1", false],
      ["ben", "Team 2", false],
    ]);
  });

  it("marking a mentor present completes a session that only asked for attendance", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "Meeting", live);
    const ann = await env.addMentor("ann", env.t1);
    await env.orgAdmin.mutation(P.trainingAdmin.markAttendance, {
      programId: env.programA,
      moduleId,
      mentorId: ann.id,
      attended: true,
    });
    const view = await ann.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(view).toMatchObject({
      attendance: { attended: true },
    });
    expect(view?.completedAt).not.toBeNull();
    const sheet = await env.orgAdmin.query(P.trainingAdmin.attendanceSheet, {
      programId: env.programA,
      moduleId,
    });
    expect(sheet.mentors[0]?.attended).toBe(true);
  });

  it("can be undone, and keeps one record", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "Meeting", live);
    const ann = await env.addMentor("ann", env.t1);
    for (const attended of [true, false, true]) {
      await env.orgAdmin.mutation(P.trainingAdmin.markAttendance, {
        programId: env.programA,
        moduleId,
        mentorId: ann.id,
        attended,
      });
    }
    expect(
      await env.t.run((ctx) =>
        ctx.db.query("mentorSessionAttendance").collect(),
      ),
    ).toHaveLength(1);
  });

  it("only for live sessions, and mentors of the program", async () => {
    const env = await setup();
    const plain = await env.saveModule(env.programA, "Plain");
    const meeting = await env.saveModule(env.programA, "Meeting", live);
    const ann = await env.addMentor("ann", env.t1);
    const cat = await env.addMentor("cat", env.t3);
    await expect(
      env.orgAdmin.mutation(P.trainingAdmin.markAttendance, {
        programId: env.programA,
        moduleId: plain,
        mentorId: ann.id,
        attended: true,
      }),
    ).rejects.toThrow(/not a live session/i);
    await expect(
      env.orgAdmin.mutation(P.trainingAdmin.markAttendance, {
        programId: env.programA,
        moduleId: meeting,
        mentorId: cat.id,
        attended: true,
      }),
    ).rejects.toThrow(/not found/i);
  });

  it("a mentor cannot mark themselves present", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "Meeting", live);
    const ann = await env.addMentor("ann", env.t1);
    await expect(
      ann.api.mutation(P.trainingAdmin.markAttendance, {
        programId: env.programA,
        moduleId,
        mentorId: ann.id,
        attended: true,
      }),
    ).rejects.toThrow();
  });
});

describe("how each session is doing", () => {
  it("counts finished mentors, ratings, anonymous comments, and the most-missed questions", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "Quiz session", {
      quiz: [
        { question: "Easy", options: ["a", "b"], correctIndex: 0 },
        { question: "Hard", options: ["a", "b"], correctIndex: 0 },
      ],
      passMarkPercent: 50,
    });
    const ann = await env.addMentor("ann", env.t1);
    const ben = await env.addMentor("ben", env.t2);
    await ann.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t1,
      moduleId,
      answers: [0, 1],
    });
    await ben.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t2,
      moduleId,
      answers: [1, 1],
    });
    await ann.api.mutation(P.onboarding.submitFeedback, {
      projectId: env.t1,
      moduleId,
      rating: 5,
      comment: "Great",
    });
    await ben.api.mutation(P.onboarding.submitFeedback, {
      projectId: env.t2,
      moduleId,
      rating: 2,
    });
    const [row] = await env.orgAdmin.query(P.trainingAdmin.insights, {
      programId: env.programA,
    });
    expect(row).toMatchObject({
      title: "Quiz session",
      mentors: 2,
      completed: 1,
      ratingAverage: 3.5,
      ratingCount: 2,
      attempts: 2,
      passRate: 0.5,
    });
    expect(row.comments).toEqual([{ rating: 5, comment: "Great" }]);
    expect(row.questions).toEqual([
      { number: 1, question: "Easy", missRate: 0.5 },
      { number: 2, question: "Hard", missRate: 1 },
    ]);
  });

  it("reports homework waiting for review and mentors who are overdue", async () => {
    const env = await setup();
    const moduleId = await env.saveModule(env.programA, "H", {
      assignment: homework,
      dueDate: "2026-11-08",
    });
    const ann = await env.addMentor("ann", env.t1);
    await env.addMentor("ben", env.t2);
    await ann.api.mutation(P.onboarding.submitHomework, {
      projectId: env.t1,
      moduleId,
      text: "x",
    });
    const [row] = await env.orgAdmin.query(P.trainingAdmin.insights, {
      programId: env.programA,
    });
    expect(row).toMatchObject({
      homeworkSubmitted: 1,
      homeworkAwaitingReview: 1,
      overdue: 1,
      completed: 1,
    });
  });

  it("is for organization admins", async () => {
    const env = await setup();
    await expect(
      env.as("lead").query(P.trainingAdmin.insights, {
        programId: env.programA,
      }),
    ).rejects.toThrow();
  });
});

async function addChain(env: Env, projectId: Id<"projects">) {
  await env.t.run(async (ctx) => {
    const ids: Id<"tasks">[] = [];
    for (const label of ["a", "b", "c"]) {
      ids.push(await ctx.db.insert("tasks", { projectId, label }));
    }
    await ctx.db.insert("edges", {
      projectId,
      source: ids[0],
      target: ids[1],
      type: "default",
    });
    await ctx.db.insert("edges", {
      projectId,
      source: ids[1],
      target: ids[2],
      type: "default",
    });
  });
}

async function addMinutes(env: Env, projectId: Id<"projects">, date: string) {
  await env.t.run(async (ctx) => {
    const mentor = must(await ctx.db.query("mentors").first());
    const guideId = await ctx.db.insert("mentorGuides", {
      projectId,
      title: "g",
      track: "soft_skills",
      version: 1,
    });
    const assignmentId = await ctx.db.insert("mentorAssignments", {
      projectId,
      mentorId: mentor._id,
      guideId,
      track: "soft_skills",
      startDate: date,
    });
    const assignmentSessionId = await ctx.db.insert(
      "mentorAssignmentSessions",
      {
        projectId,
        assignmentId,
        mentorId: mentor._id,
        sessionNumber: 1,
        date,
        needsReminder: false,
      },
    );
    await ctx.db.insert("mentorSessionLogs", {
      projectId,
      assignmentId,
      assignmentSessionId,
      mentorId: mentor._id,
      sessionNumber: 1,
      guideId,
      guideVersion: 1,
      date,
      attendance: "held",
      topics: "t",
      notes: "n",
      answers: [],
      openedAt: 1,
      submittedAt: 1,
      updatedAt: 1,
    });
  });
}

const item = (
  rows: {
    projectId: Id<"projects">;
    items: { key: string; state: string }[];
  }[],
  projectId: Id<"projects">,
  key: string,
) =>
  rows.find((r) => r.projectId === projectId)?.items.find((i) => i.key === key);

describe("team readiness", () => {
  const readiness = (env: Env) =>
    env.orgAdmin.query(P.trainingAdmin.readiness, { programId: env.programA });

  it("lists each team of the program with four checks, none done at first", async () => {
    const env = await setup();
    await env.addMentor("ann", env.t1);
    const rows = await readiness(env);
    expect(rows.map((r) => r.teamName)).toEqual(["Team 1", "Team 2"]);
    expect(rows[0].items.map((i) => i.key)).toEqual([
      "training",
      "chain",
      "minutes",
      "contract",
    ]);
    expect(rows[0].items.every((i) => i.state === "pending")).toBe(true);
  });

  it("training is done when every active mentor has finished the required sessions", async () => {
    const env = await setup();
    const a = await env.saveModule(env.programA, "A");
    await env.saveModule(env.programA, "Optional", { required: false });
    const ann = await env.addMentor("ann", env.t1);
    expect(item(await readiness(env), env.t1, "training")?.state).toBe(
      "pending",
    );
    await ann.api.mutation(P.onboarding.markComplete, {
      projectId: env.t1,
      moduleId: a,
    });
    expect(item(await readiness(env), env.t1, "training")?.state).toBe("done");
  });

  it("training is behind when a required session is overdue for someone", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "A", { dueDate: "2026-11-08" });
    await env.addMentor("ann", env.t1);
    expect(item(await readiness(env), env.t1, "training")?.state).toBe(
      "behind",
    );
  });

  it("a team with no mentors has no training to be done", async () => {
    const env = await setup();
    await env.saveModule(env.programA, "A");
    expect(item(await readiness(env), env.t2, "training")?.state).toBe(
      "pending",
    );
  });

  it("the chain is done once tasks are linked, and behind two weeks after the start without one", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.patch(env.programA, { startDate: "2026-10-20" }),
    );
    expect(item(await readiness(env), env.t1, "chain")?.state).toBe("behind");
    await addChain(env, env.t1);
    expect(item(await readiness(env), env.t1, "chain")?.state).toBe("done");
    expect(item(await readiness(env), env.t2, "chain")?.state).toBe("behind");
  });

  it("tasks that are not linked into a chain do not count", async () => {
    const env = await setup();
    await env.t.run(async (ctx) => {
      for (const label of ["a", "b", "c"]) {
        await ctx.db.insert("tasks", { projectId: env.t1, label });
      }
    });
    expect(item(await readiness(env), env.t1, "chain")?.state).not.toBe("done");
  });

  it("the chain is not behind before the two weeks are up", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.patch(env.programA, { startDate: "2026-11-01" }),
    );
    expect(item(await readiness(env), env.t1, "chain")?.state).toBe("pending");
  });

  it("minutes are done with a log in the last 7 days, and behind a week into the program without one", async () => {
    const env = await setup();
    await env.addMentor("ann", env.t1);
    await env.t.run((ctx) =>
      ctx.db.patch(env.programA, { startDate: "2026-10-20" }),
    );
    expect(item(await readiness(env), env.t1, "minutes")?.state).toBe("behind");
    await addMinutes(env, env.t1, "2026-11-05");
    expect(item(await readiness(env), env.t1, "minutes")?.state).toBe("done");
  });

  it("minutes are not asked for before the program starts", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.patch(env.programA, { startDate: "2026-12-01" }),
    );
    expect(item(await readiness(env), env.t1, "minutes")?.state).toBe(
      "pending",
    );
  });

  it("the contract is marked by an admin, and can be unmarked", async () => {
    const env = await setup();
    const set = (done: boolean) =>
      env.orgAdmin.mutation(P.trainingAdmin.setMilestone, {
        programId: env.programA,
        projectId: env.t1,
        key: "contract_signed",
        done,
      });
    await set(true);
    await set(true);
    expect(item(await readiness(env), env.t1, "contract")?.state).toBe("done");
    expect(
      await env.t.run((ctx) => ctx.db.query("teamMilestones").collect()),
    ).toHaveLength(1);
    await set(false);
    expect(item(await readiness(env), env.t1, "contract")?.state).toBe(
      "pending",
    );
  });

  it("the contract is behind once the program has started without it", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.patch(env.programA, { startDate: "2026-11-01" }),
    );
    expect(item(await readiness(env), env.t1, "contract")?.state).toBe(
      "behind",
    );
  });

  it("only knows the contract milestone, and only for teams of the program", async () => {
    const env = await setup();
    await expect(
      env.orgAdmin.mutation(P.trainingAdmin.setMilestone, {
        programId: env.programA,
        projectId: env.t1,
        key: "something_else",
        done: true,
      }),
    ).rejects.toThrow(/milestone/i);
    await expect(
      env.orgAdmin.mutation(P.trainingAdmin.setMilestone, {
        programId: env.programA,
        projectId: env.t3,
        key: "contract_signed",
        done: true,
      }),
    ).rejects.toThrow(/not found/i);
  });

  it("counts how many checks a team is behind on", async () => {
    const env = await setup();
    await env.t.run((ctx) =>
      ctx.db.patch(env.programA, { startDate: "2026-10-20" }),
    );
    await env.addMentor("ann", env.t1);
    const rows = await readiness(env);
    expect(rows.find((r) => r.projectId === env.t1)?.behind).toBe(3);
    await addChain(env, env.t1);
    expect(
      (await readiness(env)).find((r) => r.projectId === env.t1)?.behind,
    ).toBe(2);
  });

  it("is for organization admins", async () => {
    const env = await setup();
    await expect(
      env.as("lead").query(P.trainingAdmin.readiness, {
        programId: env.programA,
      }),
    ).rejects.toThrow();
  });
});

describe("a mentor's own team readiness", () => {
  it("shows their team's checks, and lets them mark the contract signed", async () => {
    const env = await setup();
    const maya = await env.addMentor("maya", env.t1);
    const mine = () =>
      maya.api.query(P.readiness.myReadiness, { projectId: env.t1 });
    expect((await mine()).items.map((i) => i.state)).toEqual([
      "pending",
      "pending",
      "pending",
      "pending",
    ]);
    await maya.api.mutation(P.readiness.markContractSigned, {
      projectId: env.t1,
      done: true,
    });
    expect((await mine()).items.find((i) => i.key === "contract")?.state).toBe(
      "done",
    );
    // Another team is unaffected.
    expect(
      (
        await env.orgAdmin.query(P.trainingAdmin.readiness, {
          programId: env.programA,
        })
      ).find((r) => r.projectId === env.t2)?.items[3]?.state,
    ).toBe("pending");
  });

  it("is only for the team's own mentors", async () => {
    const env = await setup();
    const omar = await env.addMentor("omar", env.t3);
    await expect(
      omar.api.query(P.readiness.myReadiness, { projectId: env.t1 }),
    ).rejects.toThrow();
    await expect(
      omar.api.mutation(P.readiness.markContractSigned, {
        projectId: env.t1,
        done: true,
      }),
    ).rejects.toThrow();
  });
});
