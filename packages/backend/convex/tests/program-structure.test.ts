import { describe, expect, it, vi } from "vitest";

import { api } from "../_generated/api";
import { must, P, setup } from "./training.helpers";

vi.stubEnv("NODE_ENV", "production");

const PS = api.programStructure;
const weekly = (weeks: number) => ({
  length: { value: weeks, unit: "weeks" as const },
  frequency: { value: 1, unit: "weeks" as const },
});

type Env = Awaited<ReturnType<typeof setup>>;
const get = (env: Env, programId = env.programA) =>
  env.orgAdmin.query(PS.get, { programId });
const save = (
  env: Env,
  extra: Record<string, unknown> = {},
  programId = env.programA,
) => env.orgAdmin.mutation(PS.save, { programId, ...weekly(12), ...extra });
const titles = async (env: Env) =>
  (await get(env)).sessions.map((s) => s.title);

describe("creating the sessions from length and frequency", () => {
  it("has nothing until the structure is set", async () => {
    const env = await setup();
    expect(await get(env)).toMatchObject({ structure: null, sessions: [] });
  });

  it("12 weeks meeting weekly makes sessions 1 to 12", async () => {
    const env = await setup();
    expect(await save(env)).toMatchObject({
      count: 12,
      created: 12,
      removed: 0,
    });
    const { sessions, structure } = await get(env);
    expect(sessions.map((s) => s.number)).toEqual(
      Array.from({ length: 12 }, (_, i) => i + 1),
    );
    expect(sessions[0]?.title).toBe("Session 1");
    expect(structure).toMatchObject({
      length: { value: 12, unit: "weeks" },
      frequency: { value: 1, unit: "weeks" },
    });
  });

  it("uses the program's own word for a session, in the names and the labels", async () => {
    const env = await setup();
    await save(env, {
      sessionLabel: " Meeting ",
      sessionsLabel: "Meetings",
      ...weekly(3),
    });
    expect(await titles(env)).toEqual(["Meeting 1", "Meeting 2", "Meeting 3"]);
    expect((await get(env)).structure).toMatchObject({
      sessionLabel: "Meeting",
      sessionsLabel: "Meetings",
    });
  });

  it("saving again changes nothing that is already there", async () => {
    const env = await setup();
    await save(env);
    expect(await save(env)).toMatchObject({ created: 0, removed: 0 });
  });

  it("a longer program adds sessions at the end and keeps the rest as they are", async () => {
    const env = await setup();
    await save(env, weekly(2));
    const [first] = (await get(env)).sessions;
    await env.orgAdmin.mutation(PS.saveSession, {
      programId: env.programA,
      sessionId: must(first)._id,
      title: "Welcome",
      sharedContent: { body: "Hello" },
    });
    expect(await save(env, weekly(4))).toMatchObject({
      created: 2,
      removed: 0,
    });
    const { sessions } = await get(env);
    expect(sessions.map((s) => s.title)).toEqual([
      "Welcome",
      "Session 2",
      "Session 3",
      "Session 4",
    ]);
    expect(sessions[0]?.sharedContent?.body).toBe("Hello");
  });

  it("a shorter program removes empty sessions from the end", async () => {
    const env = await setup();
    await save(env, weekly(5));
    expect(await save(env, weekly(3))).toMatchObject({
      created: 0,
      removed: 2,
    });
    expect((await get(env)).sessions).toHaveLength(3);
  });

  it("will not delete a session that has content unless told to", async () => {
    const env = await setup();
    await save(env, weekly(3));
    const last = (await get(env)).sessions.at(-1);
    await env.orgAdmin.mutation(PS.saveSession, {
      programId: env.programA,
      sessionId: must(last)._id,
      title: "Finale",
      coachContent: { body: "Plan the finale" },
    });
    const preview = await env.orgAdmin.query(PS.preview, {
      programId: env.programA,
      ...weekly(2),
    });
    expect(preview).toEqual({
      count: 2,
      creating: 0,
      removing: 1,
      removingWithContent: 1,
    });
    await expect(save(env, weekly(2))).rejects.toThrow(/have content/);
    expect((await get(env)).sessions).toHaveLength(3);
    expect(
      await save(env, { ...weekly(2), confirmRemoval: true }),
    ).toMatchObject({ removed: 1 });
    expect((await get(env)).sessions).toHaveLength(2);
  });

  it("also removes the logs of a deleted session", async () => {
    const env = await setup();
    await save(env, weekly(2));
    const maya = await env.addMentor("maya", env.t1);
    const last = (await get(env)).sessions.at(-1);
    await env.t.run((ctx) =>
      ctx.db.insert("programSessionLogs", {
        programId: env.programA,
        sessionId: must(last)._id,
        projectId: env.t1,
        mentorId: maya.id,
        answers: [],
        submittedBy: "x",
        submittedByName: "x",
        submittedAt: 0,
        updatedAt: 0,
      }),
    );
    await save(env, { ...weekly(1), confirmRemoval: true });
    expect(
      await env.t.run((ctx) => ctx.db.query("programSessionLogs").collect()),
    ).toEqual([]);
  });

  it("works out the count from mixed units, and rejects nonsense", async () => {
    const env = await setup();
    expect(
      await save(env, {
        length: { value: 3, unit: "months" },
        frequency: { value: 2, unit: "weeks" },
      }),
    ).toMatchObject({ count: 6 });
    await expect(
      save(env, { length: { value: 0, unit: "weeks" } }),
    ).rejects.toThrow(/Length/);
    await expect(
      save(env, { frequency: { value: 1.5, unit: "weeks" } }),
    ).rejects.toThrow(/often/);
  });

  it("each program has its own", async () => {
    const env = await setup();
    await save(env, weekly(2));
    await save(env, weekly(5), env.programB);
    expect((await get(env)).sessions).toHaveLength(2);
    expect((await get(env, env.programB)).sessions).toHaveLength(5);
  });
});

describe("what is in a session", () => {
  async function one(env: Env) {
    await save(env, weekly(2));
    return must((await get(env)).sessions[0]);
  }
  const edit = (env: Env, sessionId: unknown, extra: Record<string, unknown>) =>
    env.orgAdmin.mutation(PS.saveSession, {
      programId: env.programA,
      sessionId,
      title: "T",
      ...extra,
    } as never);

  it("keeps coach-only and shared content separately", async () => {
    const env = await setup();
    const s = await one(env);
    await edit(env, s._id, {
      title: " Kickoff ",
      coachContent: {
        body: " Facilitate the intro ",
        videoUrl: "https://youtu.be/a",
        resources: [{ label: " Guide ", url: "https://x.org/g " }],
      },
      sharedContent: { body: "Welcome!", linkUrl: "https://x.org/welcome" },
    });
    expect((await get(env)).sessions[0]).toMatchObject({
      title: "Kickoff",
      coachContent: {
        body: "Facilitate the intro",
        videoUrl: "https://youtu.be/a",
        resources: [{ label: "Guide", url: "https://x.org/g" }],
      },
      sharedContent: { body: "Welcome!", linkUrl: "https://x.org/welcome" },
    });
  });

  it("empty content is not stored, and clearing a part removes it", async () => {
    const env = await setup();
    const s = await one(env);
    await edit(env, s._id, {
      coachContent: { body: "x" },
      sharedContent: { body: "  ", resources: [] },
    });
    expect((await get(env)).sessions[0]?.sharedContent).toBeUndefined();
    await edit(env, s._id, {});
    expect((await get(env)).sessions[0]?.coachContent).toBeUndefined();
  });

  it("checks links and resources, and needs a title", async () => {
    const env = await setup();
    const s = await one(env);
    await expect(
      edit(env, s._id, { sharedContent: { videoUrl: "nope" } }),
    ).rejects.toThrow(/Video link/);
    await expect(
      edit(env, s._id, { sharedContent: { linkUrl: "ftp://x" } }),
    ).rejects.toThrow(/Web link/);
    await expect(
      edit(env, s._id, {
        coachContent: { resources: [{ label: "", url: "https://x.org" }] },
      }),
    ).rejects.toThrow(/label/);
    await expect(edit(env, s._id, { title: " " })).rejects.toThrow(/Title/);
  });

  it("never reaches a session of another program", async () => {
    const env = await setup();
    const s = await one(env);
    await expect(
      env.orgAdmin.mutation(PS.saveSession, {
        programId: env.programB,
        sessionId: s._id,
        title: "x",
      }),
    ).rejects.toThrow(/not found/i);
  });
});

describe("the questions in the post-session log", () => {
  it("are set by the admin and cleaned", async () => {
    const env = await setup();
    await save(env, weekly(1));
    await env.orgAdmin.mutation(PS.saveLogQuestions, {
      programId: env.programA,
      questions: [
        { id: "a", label: " What went well? ", kind: "long_text" },
        {
          id: "b",
          label: "Mood",
          kind: "single_choice",
          options: ["good", "bad"],
        },
      ],
    });
    expect((await get(env)).structure?.logQuestions).toEqual([
      { id: "a", label: "What went well?", kind: "long_text" },
      {
        id: "b",
        label: "Mood",
        kind: "single_choice",
        options: ["good", "bad"],
      },
    ]);
  });

  it("need the structure to exist first, and valid questions", async () => {
    const env = await setup();
    await expect(
      env.orgAdmin.mutation(PS.saveLogQuestions, {
        programId: env.programA,
        questions: [],
      }),
    ).rejects.toThrow(/length and how often/i);
    await save(env, weekly(1));
    await expect(
      env.orgAdmin.mutation(PS.saveLogQuestions, {
        programId: env.programA,
        questions: [
          { id: "a", label: "Q", kind: "single_choice", options: ["x"] },
        ],
      }),
    ).rejects.toThrow(/at least 2 options/);
  });

  it("keeps the questions when length or frequency change", async () => {
    const env = await setup();
    await save(env, weekly(2));
    await env.orgAdmin.mutation(PS.saveLogQuestions, {
      programId: env.programA,
      questions: [{ id: "a", label: "Notes", kind: "long_text" }],
    });
    await save(env, weekly(4));
    expect((await get(env)).structure?.logQuestions).toHaveLength(1);
  });
});

describe("who may set the structure", () => {
  it("only organization admins of the program", async () => {
    const env = await setup();
    await save(env);
    const maya = await env.addMentor("maya", env.t1);
    for (const who of [maya.api, env.as("lead"), env.as("other_admin")]) {
      await expect(
        who.query(PS.get, { programId: env.programA }),
      ).rejects.toThrow();
      await expect(
        who.mutation(PS.save, { programId: env.programA, ...weekly(3) }),
      ).rejects.toThrow();
    }
  });

  it("returns an upload URL to an admin", async () => {
    const env = await setup();
    expect(
      typeof (await env.orgAdmin.mutation(PS.generateUploadUrl, {
        programId: env.programA,
      })),
    ).toBe("string");
  });
});

// Coaches and members reading what the admin wrote, and coaches submitting logs.
const PSS = P.programSessions;

async function prepared(env: Env) {
  await save(env, weekly(3));
  const sessions = (await get(env)).sessions;
  await env.orgAdmin.mutation(PS.saveSession, {
    programId: env.programA,
    sessionId: must(sessions[0])._id,
    title: "Kickoff",
    coachContent: { body: "COACH SECRET" },
    sharedContent: { body: "Everyone sees this" },
  });
  await env.orgAdmin.mutation(PS.saveSession, {
    programId: env.programA,
    sessionId: must(sessions[1])._id,
    title: "Coach prep only",
    coachContent: { body: "COACH ONLY TWO" },
  });
  await env.orgAdmin.mutation(PS.saveLogQuestions, {
    programId: env.programA,
    questions: [
      { id: "went", label: "What went well?", kind: "long_text" },
      {
        id: "mood",
        label: "Mood",
        kind: "single_choice",
        options: ["good", "bad"],
      },
      { id: "energy", label: "Energy", kind: "scale" },
    ],
  });
  return (await get(env)).sessions;
}

describe("a coach's list of sessions", () => {
  it("has every session with both the coach and the shared content, and the questions", async () => {
    const env = await setup();
    await prepared(env);
    const maya = await env.addMentor("maya", env.t1);
    const view = await maya.api.query(PSS.mySessions, { projectId: env.t1 });
    expect(view.sessions.map((s) => s.title)).toEqual([
      "Kickoff",
      "Coach prep only",
      "Session 3",
    ]);
    expect(view.sessions[0]).toMatchObject({
      coachContent: { body: "COACH SECRET" },
      sharedContent: { body: "Everyone sees this" },
      log: null,
    });
    expect(view.questions.map((q) => q.id)).toEqual(["went", "mood", "energy"]);
    expect(view.labels).toEqual({ session: "Session", sessions: "Sessions" });
  });

  it("is empty for a team whose program has no structure, and for a team with no program", async () => {
    const env = await setup();
    const a = await env.addMentor("maya", env.t1);
    expect(
      (await a.api.query(PSS.mySessions, { projectId: env.t1 })).sessions,
    ).toEqual([]);
    const loose = await env.addMentor("lou", env.loose);
    expect(
      (await loose.api.query(PSS.mySessions, { projectId: env.loose }))
        .sessions,
    ).toEqual([]);
  });

  it("is for the team's mentors only, and shows only their own program", async () => {
    const env = await setup();
    await prepared(env);
    await expect(
      env.as("stranger").query(PSS.mySessions, { projectId: env.t1 }),
    ).rejects.toThrow();
    const omar = await env.addMentor("omar", env.t3);
    expect(
      (await omar.api.query(PSS.mySessions, { projectId: env.t3 })).sessions,
    ).toEqual([]);
    await expect(
      omar.api.query(PSS.mySessions, { projectId: env.t1 }),
    ).rejects.toThrow();
  });

  it("gives a file's address", async () => {
    const env = await setup();
    await save(env, weekly(1));
    const storageId = await env.t.run((ctx) =>
      ctx.storage.store(new Blob(["x"])),
    );
    const s = must((await get(env)).sessions[0]);
    await env.orgAdmin.mutation(PS.saveSession, {
      programId: env.programA,
      sessionId: s._id,
      title: "T",
      sharedContent: { fileStorageId: storageId, fileName: "plan.pdf" },
    });
    const maya = await env.addMentor("maya", env.t1);
    const view = await maya.api.query(PSS.mySessions, { projectId: env.t1 });
    const shared = view.sessions[0]?.sharedContent;
    expect(shared?.fileName).toBe("plan.pdf");
    expect(shared?.fileUrl).toContain("http");
  });
});

describe("what team members see", () => {
  it("is only the shared content, and the coach content never leaves the server", async () => {
    const env = await setup();
    await prepared(env);
    await env.t.run((ctx) =>
      ctx.db.insert("userToProject", {
        workspaceId: env.org,
        userId: "student",
        projectId: env.t1,
        role: "member",
      }),
    );
    const view = await env
      .as("student")
      .query(PSS.sharedForTeam, { projectId: env.t1 });
    expect(JSON.stringify(view)).not.toContain("COACH");
    expect(view.sessions.map((s) => s.title)).toEqual(["Kickoff"]);
    expect(view.sessions[0]?.sharedContent).toMatchObject({
      body: "Everyone sees this",
    });
  });

  it("lists only the sessions that have something shared", async () => {
    const env = await setup();
    await prepared(env);
    await env.t.run((ctx) =>
      ctx.db.insert("userToProject", {
        workspaceId: env.org,
        userId: "student",
        projectId: env.t1,
        role: "member",
      }),
    );
    const view = await env
      .as("student")
      .query(PSS.sharedForTeam, { projectId: env.t1 });
    expect(view.sessions).toHaveLength(1);
  });

  it("is for people on that team, not others", async () => {
    const env = await setup();
    await prepared(env);
    await expect(
      env.as("stranger").query(PSS.sharedForTeam, { projectId: env.t1 }),
    ).rejects.toThrow();
  });
});

describe("the post-session log a coach submits", () => {
  const answers = [
    { questionId: "went", value: "  The intro landed " },
    { questionId: "mood", value: "good" },
    { questionId: "energy", value: "4" },
  ];

  async function withTeam(env: Env) {
    const sessions = await prepared(env);
    await env.orgAdmin.mutation(PS.saveLogQuestions, {
      programId: env.programA,
      questions: [
        { id: "went", label: "What went well?", kind: "long_text" },
        {
          id: "mood",
          label: "Mood",
          kind: "single_choice",
          options: ["good", "bad"],
        },
        { id: "energy", label: "Energy", kind: "scale" },
        { id: "concern", label: "Any concerns?", kind: "yes_no" },
        { id: "absent", label: "Who was absent?", kind: "members" },
        { id: "poor", label: "Who behaved poorly?", kind: "member" },
      ],
    });
    for (const [userId, firstName] of [
      ["amira", "Amira"],
      ["ben", "Ben"],
    ]) {
      await env.t.run(async (ctx) => {
        await ctx.db.insert("users", {
          authId: userId,
          email: `${userId}@x.org`,
          firstName,
          lastName: "Test",
          createdAt: 0,
          updatedAt: 0,
        });
        await ctx.db.insert("userToProject", {
          workspaceId: env.org,
          userId,
          projectId: env.t1,
          role: "member",
        });
      });
    }
    return sessions;
  }

  it("lists the team's members for the coach to choose from, never other people", async () => {
    const env = await setup();
    await withTeam(env);
    const maya = await env.addMentor("maya", env.t1);
    const view = await maya.api.query(PSS.mySessions, { projectId: env.t1 });
    expect(view.teamMembers).toEqual([
      { userId: "amira", name: "Amira Test" },
      { userId: "ben", name: "Ben Test" },
    ]);
    expect(view.questions.map((q) => q.kind)).toEqual([
      "long_text",
      "single_choice",
      "scale",
      "yes_no",
      "members",
      "member",
    ]);
  });

  it("is submitted for a session, and shows as submitted", async () => {
    const env = await setup();
    const sessions = await withTeam(env);
    const maya = await env.addMentor("maya", env.t1);
    await maya.api.mutation(PSS.submitLog, {
      projectId: env.t1,
      sessionId: must(sessions[0])._id,
      answers,
    });
    const view = await maya.api.query(PSS.mySessions, { projectId: env.t1 });
    expect(view.sessions[0]?.log).toMatchObject({
      answers: [
        {
          questionId: "went",
          label: "What went well?",
          value: "The intro landed",
        },
        { questionId: "mood", value: "good" },
        { questionId: "energy", value: "4" },
      ],
    });
    expect(view.sessions[1]?.log).toBeNull();
  });

  it("flags specific team members by choosing them, and records who", async () => {
    const env = await setup();
    const sessions = await withTeam(env);
    const maya = await env.addMentor("maya", env.t1);
    await maya.api.mutation(PSS.submitLog, {
      projectId: env.t1,
      sessionId: must(sessions[0])._id,
      answers: [
        { questionId: "concern", value: "Yes" },
        { questionId: "absent", userIds: ["amira", "ben"] },
        { questionId: "poor", userIds: ["ben"] },
      ],
    });
    const logs = await env.orgAdmin.query(PS.logs, {
      programId: env.programA,
      sessionId: must(sessions[0])._id,
    });
    expect(logs[0]?.answers).toEqual([
      { questionId: "concern", label: "Any concerns?", value: "Yes" },
      {
        questionId: "absent",
        label: "Who was absent?",
        value: "Amira Test, Ben Test",
        userIds: ["amira", "ben"],
      },
      {
        questionId: "poor",
        label: "Who behaved poorly?",
        value: "Ben Test",
        userIds: ["ben"],
      },
    ]);
  });

  it("only people on the coach's own team can be chosen", async () => {
    const env = await setup();
    const sessions = await withTeam(env);
    const maya = await env.addMentor("maya", env.t1);
    await env.t.run((ctx) =>
      ctx.db.insert("userToProject", {
        workspaceId: env.org,
        userId: "elsewhere",
        projectId: env.t2,
        role: "member",
      }),
    );
    await expect(
      maya.api.mutation(PSS.submitLog, {
        projectId: env.t1,
        sessionId: must(sessions[0])._id,
        answers: [{ questionId: "absent", userIds: ["elsewhere"] }],
      }),
    ).rejects.toThrow(/not on your team/);
    // A coach of the team is not a student to flag either.
    await expect(
      maya.api.mutation(PSS.submitLog, {
        projectId: env.t1,
        sessionId: must(sessions[0])._id,
        answers: [{ questionId: "absent", userIds: ["maya"] }],
      }),
    ).rejects.toThrow(/not on your team/);
  });

  it("each coach submits their own, and one coach submitting again updates theirs", async () => {
    const env = await setup();
    const sessions = await withTeam(env);
    const maya = await env.addMentor("maya", env.t1);
    const noor = await env.addMentor("noor", env.t1);
    const sessionId = must(sessions[0])._id;
    await maya.api.mutation(PSS.submitLog, {
      projectId: env.t1,
      sessionId,
      answers,
    });
    await maya.api.mutation(PSS.submitLog, {
      projectId: env.t1,
      sessionId,
      answers: [{ questionId: "went", value: "Updated" }],
    });
    expect(
      await env.t.run((ctx) => ctx.db.query("programSessionLogs").collect()),
    ).toHaveLength(1);
    expect(
      (await noor.api.query(PSS.mySessions, { projectId: env.t1 })).sessions[0]
        ?.log,
    ).toBeNull();
    await noor.api.mutation(PSS.submitLog, {
      projectId: env.t1,
      sessionId,
      answers,
    });
    expect(
      await env.t.run((ctx) => ctx.db.query("programSessionLogs").collect()),
    ).toHaveLength(2);
  });

  it("validates the answers", async () => {
    const env = await setup();
    const sessions = await withTeam(env);
    const maya = await env.addMentor("maya", env.t1);
    await expect(
      maya.api.mutation(PSS.submitLog, {
        projectId: env.t1,
        sessionId: must(sessions[0])._id,
        answers: [{ questionId: "mood", value: "meh" }],
      }),
    ).rejects.toThrow(/Choose an option/);
  });

  it("another team's coaches have their own", async () => {
    const env = await setup();
    const sessions = await withTeam(env);
    const maya = await env.addMentor("maya", env.t1);
    const noor = await env.addMentor("noor", env.t2);
    await maya.api.mutation(PSS.submitLog, {
      projectId: env.t1,
      sessionId: must(sessions[0])._id,
      answers,
    });
    expect(
      (await noor.api.query(PSS.mySessions, { projectId: env.t2 })).sessions[0]
        ?.log,
    ).toBeNull();
    expect(
      (await noor.api.query(PSS.mySessions, { projectId: env.t2 })).teamMembers,
    ).toEqual([]);
  });

  it("only for sessions of the coach's own program, and only by its coaches", async () => {
    const env = await setup();
    const sessions = await withTeam(env);
    const omar = await env.addMentor("omar", env.t3);
    await expect(
      omar.api.mutation(PSS.submitLog, {
        projectId: env.t3,
        sessionId: must(sessions[0])._id,
        answers,
      }),
    ).rejects.toThrow(/not found/i);
    await expect(
      env.as("amira").mutation(PSS.submitLog, {
        projectId: env.t1,
        sessionId: must(sessions[0])._id,
        answers,
      }),
    ).rejects.toThrow();
  });

  it("the admin reviews every coach's log for a session, with the team and who submitted it", async () => {
    const env = await setup();
    const sessions = await withTeam(env);
    const maya = await env.addMentor("maya", env.t1);
    const noor = await env.addMentor("noor", env.t2);
    const sessionId = must(sessions[0])._id;
    await maya.api.mutation(PSS.submitLog, {
      projectId: env.t1,
      sessionId,
      answers,
    });
    await noor.api.mutation(PSS.submitLog, {
      projectId: env.t2,
      sessionId,
      answers: [{ questionId: "concern", value: "No" }],
    });
    const logs = await env.orgAdmin.query(PS.logs, {
      programId: env.programA,
      sessionId,
    });
    expect(logs.map((l) => [l.teamName, l.submittedByName])).toEqual([
      ["Team 1", "maya"],
      ["Team 2", "noor"],
    ]);
    // And counts them in the session list.
    expect((await get(env)).sessions[0]).toMatchObject({ logCount: 2 });
    expect((await get(env)).sessions[1]).toMatchObject({ logCount: 0 });
  });

  it("only admins can read the logs", async () => {
    const env = await setup();
    const sessions = await withTeam(env);
    const maya = await env.addMentor("maya", env.t1);
    await expect(
      maya.api.query(PS.logs, {
        programId: env.programA,
        sessionId: must(sessions[0])._id,
      }),
    ).rejects.toThrow();
  });
});
