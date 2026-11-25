import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "../_generated/dataModel";
import { api, internal } from "../_generated/api";
import { currentWeek } from "../mentorPortal/schedule";
import schema from "../schema";
import { modules } from "./test.setup";

// See ccpm-model.test.ts: without this every user is a site admin.
vi.stubEnv("NODE_ENV", "production");

const P = api.mentorPortal;
const blank = {
  objectives: "O",
  prompts: "P",
  resources: "R",
  postActivities: "A",
};
const TODAY = "2026-11-09";

async function setup() {
  const t = convexTest(schema, modules);
  const { projectId, otherProjectId, workspaceId, programId } = await t.run(
    async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", {
        name: "Org",
        slug: "org",
        createdBy: "lead",
        createdAt: 0,
      });
      const project = { description: "", workspaceId };
      // Training belongs to the team's program; the other team is in another.
      const program = (name: string) =>
        ctx.db.insert("programs", {
          workspaceId,
          name,
          status: "active",
          createdBy: "lead",
          createdAt: 0,
        });
      const programId = await program("Program");
      const otherProgramId = await program("Other program");
      const projectId = await ctx.db.insert("projects", {
        name: "Cohort",
        programId,
        ...project,
      });
      const otherProjectId = await ctx.db.insert("projects", {
        name: "Other",
        programId: otherProgramId,
        ...project,
      });
      // `lead` runs the mentoring for the team, which is an admin's job: admins
      // invite mentors and mentees and assign mentees to mentors.
      for (const userId of ["org_admin", "lead"]) {
        await ctx.db.insert("workspaceToUser", {
          workspaceId,
          userId,
          role: "admin",
        });
      }
      await ctx.db.insert("userToProject", {
        workspaceId,
        userId: "lead",
        projectId,
        role: "coach",
      });
      return { projectId, otherProjectId, workspaceId, programId };
    },
  );
  const as = (subject: string) =>
    t.withIdentity({ subject, email: `${subject}@x.org` });
  const lead = as("lead");
  // Training is edited in the Training Hub, by an organization admin.
  const orgAdmin = as("org_admin");

  const addMentor = async (
    name: string,
    type: "soft_skills" | "technical" | "both",
  ) => {
    const id = await lead.mutation(P.mentors.invite, {
      projectId,
      name,
      email: `${name}@x.org`,
      mentorType: type,
    });
    const token = await t.run(async (ctx) =>
      String((await ctx.db.get(id))?.inviteToken),
    );
    await as(name).mutation(P.mentors.acceptInvite, { token });
    return { id, api: as(name), token };
  };
  const addGuide = (track: "soft_skills" | "technical", n = 3) =>
    lead.mutation(P.guides.bulkCreate, {
      projectId,
      title: `${track} guide`,
      track,
      sessions: Array.from({ length: n }, (_, i) => ({
        title: `Topic ${i + 1}`,
        ...blank,
      })),
    });
  const addPeople = async (...names: string[]) => {
    await lead.mutation(P.participants.createMany, {
      projectId,
      people: names.map((firstName) => ({ firstName, lastInitial: "k" })),
    });
    const { participants } = await lead.query(P.participants.list, {
      projectId,
    });
    return names.map(
      (n) =>
        participants.find((p) => p.firstName === n)?._id as Id<"participants">,
    );
  };
  const sessionsOf = (mentorId: Id<"mentors">) =>
    t.run((ctx) =>
      ctx.db
        .query("mentorAssignmentSessions")
        .withIndex("by_mentor", (q) => q.eq("mentorId", mentorId))
        .collect(),
    );
  const baseLog = {
    projectId,
    date: TODAY,
    attendance: "held" as const,
    topics: "T",
    notes: "N",
    followUpNote: "",
    answers: [],
    openedAt: 1,
  };
  return {
    t,
    as,
    lead,
    orgAdmin,
    projectId,
    otherProjectId,
    workspaceId,
    programId,
    addMentor,
    addGuide,
    addPeople,
    sessionsOf,
    baseLog,
  };
}

beforeEach(() => vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) }));
afterEach(() => vi.useRealTimers());

describe("week and schedule", () => {
  it.each([
    ["2026-11-09", "2026-11-09", 1],
    ["2026-11-09", "2026-11-15", 1],
    ["2026-11-09", "2026-11-16", 2],
    ["2026-11-09", "2026-10-01", 1],
    ["2026-11-09", "2030-01-01", 15],
  ])("from %s on %s is week %i", (start, today, week) => {
    expect(currentWeek(start, today, 15)).toBe(week);
  });
});

describe("invites", () => {
  it("activates once, joins the project, and can't be reused", async () => {
    const { t, projectId, addMentor, as } = await setup();
    const { token, id } = await addMentor("maya", "soft_skills");
    const mentor = await t.run((ctx) => ctx.db.get(id));
    expect(mentor?.status).toBe("active");
    const access = await t.run((ctx) =>
      ctx.db
        .query("userToProject")
        .withIndex("by_userId_and_projectId", (q) =>
          q.eq("userId", "maya").eq("projectId", projectId),
        )
        .unique(),
    );
    // Mentors and coaches are one kind of person.
    expect(access?.role).toBe("coach");
    await expect(
      as("maya").mutation(P.mentors.acceptInvite, { token }),
    ).rejects.toThrow(/already been used/);
  });

  it("expires after 7 days, and resend issues a new link", async () => {
    const { t, lead, as, projectId } = await setup();
    const mentorId = await lead.mutation(P.mentors.invite, {
      projectId,
      name: "ali",
      email: "ali@x.org",
      mentorType: "both",
    });
    const tokenOf = () =>
      t.run(async (ctx) => String((await ctx.db.get(mentorId))?.inviteToken));
    const first = await tokenOf();
    vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
    await expect(
      as("ali").mutation(P.mentors.acceptInvite, { token: first }),
    ).rejects.toThrow(/expired/);
    await lead.mutation(P.mentors.resendInvite, { projectId, mentorId });
    const second = await tokenOf();
    expect(second).not.toBe(first);
    await as("ali").mutation(P.mentors.acceptInvite, { token: second });
  });

  it("refuses a different email", async () => {
    const { t, lead, as, projectId } = await setup();
    const mentorId = await lead.mutation(P.mentors.invite, {
      projectId,
      name: "ali",
      email: "ali@x.org",
      mentorType: "both",
    });
    const token = await t.run(async (ctx) =>
      String((await ctx.db.get(mentorId))?.inviteToken),
    );
    await expect(
      as("eve").mutation(P.mentors.acceptInvite, { token }),
    ).rejects.toThrow(/different email/);
  });

  describe("when the login token carries no email", () => {
    // Real sign-in tokens may not include the email, so it is read from the
    // saved user record instead.
    async function invited() {
      const env = await setup();
      const mentorId = await env.lead.mutation(P.mentors.invite, {
        projectId: env.projectId,
        name: "ali",
        email: "ali@x.org",
        mentorType: "both",
      });
      const token = await env.t.run(async (ctx) =>
        String((await ctx.db.get(mentorId))?.inviteToken),
      );
      const noEmail = env.t.withIdentity({ subject: "ali_auth" });
      const saveUser = (email: string) =>
        env.t.run((ctx) =>
          ctx.db.insert("users", {
            authId: "ali_auth",
            email,
            createdAt: 1,
            updatedAt: 1,
          }),
        );
      return { ...env, mentorId, token, noEmail, saveUser };
    }

    it("accepts when the saved user's email matches the invite", async () => {
      const { t, mentorId, token, noEmail, saveUser } = await invited();
      await saveUser("Ali@X.org");
      await noEmail.mutation(P.mentors.acceptInvite, { token });
      expect((await t.run((ctx) => ctx.db.get(mentorId)))?.status).toBe(
        "active",
      );
    });

    it("refuses when the saved user's email is different", async () => {
      const { token, noEmail, saveUser } = await invited();
      await saveUser("eve@x.org");
      await expect(
        noEmail.mutation(P.mentors.acceptInvite, { token }),
      ).rejects.toThrow(/different email/);
    });

    it("refuses when there is no email to check at all", async () => {
      const { token, noEmail } = await invited();
      await expect(
        noEmail.mutation(P.mentors.acceptInvite, { token }),
      ).rejects.toThrow(/different email/);
    });
  });

  it("removal takes away the access the invite gave", async () => {
    const { t, lead, projectId, addMentor } = await setup();
    const { id, api: maya } = await addMentor("maya", "soft_skills");
    await lead.mutation(P.mentors.remove, { projectId, mentorId: id });
    await expect(
      maya.query(P.onboarding.myChecklist, { projectId }),
    ).rejects.toThrow();
    const link = await t.run((ctx) =>
      ctx.db
        .query("userToProject")
        .withIndex("by_userId_and_projectId", (q) =>
          q.eq("userId", "maya").eq("projectId", projectId),
        )
        .unique(),
    );
    expect(link).toBeNull();
  });
});

describe("access between roles", () => {
  it("each mentor sees only their own mentees; other links are no access", async () => {
    const { lead, projectId, addMentor, addGuide, addPeople } = await setup();
    const a = await addMentor("maya", "soft_skills");
    const b = await addMentor("tomas", "soft_skills");
    const guideId = await addGuide("soft_skills");
    const [p1, p2, p3, p4] = await addPeople("Amira", "Bilal", "Dina", "Eman");
    await lead.mutation(P.assignments.create, {
      projectId,
      mentorId: a.id,
      guideId,
      participantIds: [p1, p2] as Id<"participants">[],
      startDate: TODAY,
      today: TODAY,
    });
    await lead.mutation(P.assignments.create, {
      projectId,
      mentorId: b.id,
      guideId,
      participantIds: [p3, p4] as Id<"participants">[],
      startDate: TODAY,
      today: TODAY,
    });
    const home = await a.api.query(P.assignments.myHome, {
      projectId,
      today: TODAY,
    });
    expect(home.assignments.map((x) => x.subject).sort()).toEqual([
      "Amira K.",
      "Bilal K.",
    ]);

    const theirs = (
      await b.api.query(P.assignments.myHome, { projectId, today: TODAY })
    ).sessions[0];
    expect(
      await a.api.query(P.assignments.view, {
        projectId,
        assignmentId: theirs.assignmentId,
        today: TODAY,
      }),
    ).toBeNull();
    expect(
      await a.api.query(P.logs.form, { projectId, sessionId: theirs.id }),
    ).toBeNull();
  });

  it("mentors and strangers can't reach admin functions", async () => {
    const { as, projectId, addMentor } = await setup();
    const { api: maya } = await addMentor("maya", "soft_skills");
    for (const user of [maya, as("stranger")]) {
      await expect(user.query(P.mentors.list, { projectId })).rejects.toThrow();
      await expect(
        user.query(P.participants.list, { projectId }),
      ).rejects.toThrow();
      await expect(
        user.query(P.logs.adminList, { projectId, today: TODAY }),
      ).rejects.toThrow();
      await expect(
        user.mutation(P.guides.create, {
          projectId,
          title: "x",
          track: "technical",
        }),
      ).rejects.toThrow();
    }
  });

  it("an admin can't use another project's records", async () => {
    const { t, lead, otherProjectId, addMentor, addGuide, workspaceId } =
      await setup();
    const { id } = await addMentor("maya", "soft_skills");
    const guideId = await addGuide("soft_skills");
    await t.run((ctx) =>
      ctx.db.insert("userToProject", {
        workspaceId,
        userId: "lead",
        projectId: otherProjectId,
        role: "coach",
      }),
    );
    await expect(
      lead.mutation(P.assignments.create, {
        projectId: otherProjectId,
        mentorId: id,
        guideId,
        participantIds: [],
        startDate: TODAY,
        today: TODAY,
      }),
    ).rejects.toThrow(/not found/);
    expect(
      await lead.query(P.guides.get, { projectId: otherProjectId, guideId }),
    ).toBeNull();
  });
});

describe("onboarding", () => {
  async function modulesSetup() {
    const ctx = await setup();
    const save = (
      title: string,
      tracks: ("soft_skills" | "technical")[],
      extra = {},
    ) =>
      ctx.orgAdmin.mutation(P.trainingHub.saveModule, {
        programId: ctx.programId,
        title,
        tracks,
        body: "text",
        ...extra,
      });
    return { ...ctx, save };
  }

  it("shows each type only its modules, and follows a type change", async () => {
    const { lead, projectId, addMentor, save } = await modulesSetup();
    await save("Soft", ["soft_skills"]);
    await save("Tech", ["technical"]);
    await save("Shared", ["soft_skills", "technical"]);
    const maya = await addMentor("maya", "soft_skills");
    const titles = async () =>
      (
        await maya.api.query(P.onboarding.myChecklist, { projectId })
      ).modules.map((m) => m.title);
    expect(await titles()).toEqual(["Soft", "Shared"]);
    await lead.mutation(P.mentors.update, {
      projectId,
      mentorId: maya.id,
      name: "maya",
      mentorType: "technical",
    });
    expect(await titles()).toEqual(["Tech", "Shared"]);
  });

  it("tracks progress for the admin, and retiring keeps history", async () => {
    const { t, lead, projectId, addMentor, save } = await modulesSetup();
    const m1 = await save("One", ["soft_skills"]);
    await save("Two", ["soft_skills"]);
    const maya = await addMentor("maya", "soft_skills");
    const tomas = await addMentor("tomas", "soft_skills");
    await maya.api.mutation(P.onboarding.markComplete, {
      projectId,
      moduleId: m1,
    });
    const status = async (name: string) =>
      (await lead.query(P.mentors.list, { projectId })).find(
        (m) => m.name === name,
      );
    expect(await status("maya")).toMatchObject({
      onboarding: "in_progress",
      done: 1,
      total: 2,
    });
    expect(await status("tomas")).toMatchObject({
      onboarding: "not_started",
      done: 0,
    });

    // Retired modules (from before Delete) stay only for those who finished them.
    await t.run((ctx) => ctx.db.patch(m1, { retiredAt: Date.now() }));
    const names = async (u: typeof maya) =>
      (await u.api.query(P.onboarding.myChecklist, { projectId })).modules.map(
        (m) => m.title,
      );
    expect(await names(maya)).toEqual(["One", "Two"]);
    expect(await names(tomas)).toEqual(["Two"]);
    expect(
      await tomas.api.query(P.onboarding.getModule, {
        projectId,
        moduleId: m1,
      }),
    ).toBeNull();
  });

  it("reorders", async () => {
    const { orgAdmin, programId, projectId, addMentor, save } =
      await modulesSetup();
    const a = await save("A", ["technical"]);
    const b = await save("B", ["technical"]);
    const maya = await addMentor("maya", "technical");
    await orgAdmin.mutation(P.trainingHub.reorderModules, {
      programId,
      moduleIds: [b, a],
    });
    const { modules: list } = await maya.api.query(P.onboarding.myChecklist, {
      projectId,
    });
    expect(list.map((m) => m.title)).toEqual(["B", "A"]);
  });

  it("a knowledge check hides answers, scores, and gates completion", async () => {
    const { lead, projectId, addMentor, save } = await modulesSetup();
    const moduleId = await save("Quiz", ["soft_skills"], {
      quiz: [
        { question: "Q1", options: ["a", "b"], correctIndex: 1 },
        { question: "Q2", options: ["a", "b"], correctIndex: 0 },
      ],
    });
    const maya = await addMentor("maya", "soft_skills");
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId,
      moduleId,
    });
    expect(JSON.stringify(view)).not.toContain("correctIndex");
    await expect(
      maya.api.mutation(P.onboarding.markComplete, { projectId, moduleId }),
    ).rejects.toThrow(/knowledge check/);
    expect(
      await maya.api.mutation(P.onboarding.submitCheck, {
        projectId,
        moduleId,
        answers: [1, 1],
      }),
    ).toMatchObject({ score: 1, total: 2 });
    const progress = await lead.query(P.onboarding.mentorProgress, {
      projectId,
      mentorId: maya.id,
    });
    expect(progress[0]).toMatchObject({ quizScore: 1, quizTotal: 2 });
  });

  describe("saving a knowledge check the way the editor sends it", () => {
    // The editor sends the answers box split on newlines, so a trailing Enter
    // or a blank line becomes an empty answer. That used to be rejected with
    // "Each question needs text, at least 2 answers and a correct answer".
    async function savedQuiz(
      quiz: { question: string; options: string[]; correctIndex: number }[],
    ) {
      const { orgAdmin, programId, save } = await modulesSetup();
      const moduleId = await save("Quiz", ["soft_skills"], { quiz });
      const stored = await orgAdmin.query(P.trainingHub.listModules, {
        programId,
      });
      return stored.find((m) => m._id === moduleId)?.quiz;
    }

    it("ignores a trailing blank line after the last answer", async () => {
      expect(
        await savedQuiz([
          {
            question: "What is the superpower?",
            options: [
              "1. It is faster",
              "2. It is simpler",
              "3. It is deps",
              "",
            ],
            correctIndex: 2,
          },
        ]),
      ).toEqual([
        {
          question: "What is the superpower?",
          options: ["1. It is faster", "2. It is simpler", "3. It is deps"],
          correctIndex: 2,
        },
      ]);
    });

    it("drops blank lines in the middle and keeps the right answer marked correct", async () => {
      expect(
        await savedQuiz([
          { question: "Q", options: ["a", "", "b", "", "c"], correctIndex: 4 },
        ]),
      ).toEqual([{ question: "Q", options: ["a", "b", "c"], correctIndex: 2 }]);
      expect(
        await savedQuiz([
          { question: "Q", options: ["", "a", "b"], correctIndex: 1 },
        ]),
      ).toEqual([{ question: "Q", options: ["a", "b"], correctIndex: 0 }]);
    });

    it("trims spaces around the question and each answer", async () => {
      expect(
        await savedQuiz([
          { question: "  Q  ", options: ["  a ", " b  "], correctIndex: 1 },
        ]),
      ).toEqual([{ question: "Q", options: ["a", "b"], correctIndex: 1 }]);
    });

    it("scores a check that was saved with blank lines against the right answer", async () => {
      const { projectId, addMentor, save } = await modulesSetup();
      const moduleId = await save("Quiz", ["soft_skills"], {
        quiz: [{ question: "Q", options: ["a", "", "b", ""], correctIndex: 2 }],
      });
      const maya = await addMentor("maya", "soft_skills");
      // After cleaning, "b" is answer number 1 (a is 0).
      expect(
        await maya.api.mutation(P.onboarding.submitCheck, {
          projectId,
          moduleId,
          answers: [1],
        }),
      ).toMatchObject({ score: 1, total: 1 });
    });

    it("says which question is wrong and why", async () => {
      const { save } = await modulesSetup();
      const bad = (quiz: Parameters<typeof savedQuiz>[0]) =>
        save("Quiz", ["soft_skills"], { quiz });
      const good = { question: "Fine", options: ["a", "b"], correctIndex: 0 };

      await expect(
        bad([good, { question: "  ", options: ["a", "b"], correctIndex: 0 }]),
      ).rejects.toThrow("Question 2 needs some text");
      await expect(
        bad([
          { question: "Q", options: ["only one", "", ""], correctIndex: 0 },
        ]),
      ).rejects.toThrow("Question 1 needs at least 2 answers");
      await expect(
        bad([
          good,
          good,
          { question: "Q", options: ["a", "b"], correctIndex: 5 },
        ]),
      ).rejects.toThrow("Question 3 needs a correct answer");
      // The marked answer is a blank line: there is nothing to be correct.
      await expect(
        bad([{ question: "Q", options: ["a", "", "b"], correctIndex: 1 }]),
      ).rejects.toThrow("Question 1 needs a correct answer");
    });

    it("still allows at most 5 questions", async () => {
      const { save } = await modulesSetup();
      const q = { question: "Q", options: ["a", "b"], correctIndex: 0 };
      await expect(
        save("Quiz", ["soft_skills"], {
          quiz: Array.from({ length: 6 }, () => q),
        }),
      ).rejects.toThrow(/up to 5 questions/);
      await expect(
        save("Quiz", ["soft_skills"], {
          quiz: Array.from({ length: 5 }, () => q),
        }),
      ).resolves.toBeDefined();
    });
  });

  it("refuses unsafe links", async () => {
    const { save } = await modulesSetup();
    await expect(
      save("Bad", ["technical"], { body: "", linkUrl: "javascript:alert(1)" }),
    ).rejects.toThrow(/https/);
  });
});

describe("assignments", () => {
  it("needs a matching guide, allows one mentor per track, and schedules weekly", async () => {
    const { lead, projectId, addMentor, addGuide, addPeople, sessionsOf } =
      await setup();
    const soft = await addMentor("maya", "soft_skills");
    const tech = await addMentor("tomas", "technical");
    const softGuide = await addGuide("soft_skills", 15);
    const techGuide = await addGuide("technical");
    const [p] = await addPeople("Amira");
    const base = {
      projectId,
      participantIds: [p],
      startDate: TODAY,
      today: TODAY,
    };

    await expect(
      lead.mutation(P.assignments.create, {
        ...base,
        mentorId: soft.id,
        guideId: techGuide,
      }),
    ).rejects.toThrow(/match/);
    await lead.mutation(P.assignments.create, {
      ...base,
      mentorId: soft.id,
      guideId: softGuide,
    });
    await expect(
      lead.mutation(P.assignments.create, {
        ...base,
        mentorId: soft.id,
        guideId: softGuide,
      }),
    ).rejects.toThrow(/already has/);
    await lead.mutation(P.assignments.create, {
      ...base,
      mentorId: tech.id,
      guideId: techGuide,
    });

    const rows = await sessionsOf(soft.id);
    expect(rows).toHaveLength(15);
    expect(rows.find((r) => r.sessionNumber === 2)?.date).toBe("2026-11-16");
  });

  it("a mentor can move their own session date; ending keeps logs", async () => {
    const {
      lead,
      projectId,
      addMentor,
      addGuide,
      addPeople,
      sessionsOf,
      baseLog,
    } = await setup();
    const maya = await addMentor("maya", "soft_skills");
    const guideId = await addGuide("soft_skills");
    const [p] = await addPeople("Amira");
    await lead.mutation(P.assignments.create, {
      projectId,
      mentorId: maya.id,
      guideId,
      participantIds: [p],
      startDate: TODAY,
      today: TODAY,
    });
    const [first] = await sessionsOf(maya.id);
    await maya.api.mutation(P.assignments.moveSession, {
      projectId,
      sessionId: first._id,
      date: "2026-11-10",
    });
    await maya.api.mutation(P.logs.submit, {
      ...baseLog,
      sessionId: first._id,
    });
    await lead.mutation(P.assignments.end, {
      projectId,
      assignmentId: first.assignmentId,
    });

    const home = await maya.api.query(P.assignments.myHome, {
      projectId,
      today: TODAY,
    });
    expect(home.assignments).toHaveLength(0);
    const rows = await lead.query(P.logs.adminList, {
      projectId,
      today: TODAY,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.state).toBe("held");
  });

  it("adding a guide session extends existing schedules", async () => {
    const { lead, projectId, addMentor, addGuide, addPeople, sessionsOf } =
      await setup();
    const maya = await addMentor("maya", "soft_skills");
    const guideId = await addGuide("soft_skills", 2);
    const [p] = await addPeople("Amira");
    await lead.mutation(P.assignments.create, {
      projectId,
      mentorId: maya.id,
      guideId,
      participantIds: [p],
      startDate: TODAY,
      today: TODAY,
    });
    await lead.mutation(P.guides.saveSession, {
      projectId,
      guideId,
      title: "New",
      ...blank,
    });
    expect((await sessionsOf(maya.id)).map((r) => r.date)).toContain(
      "2026-11-23",
    );
  });
});

describe("logs", () => {
  async function logSetup() {
    const ctx = await setup();
    const maya = await ctx.addMentor("maya", "soft_skills");
    const guideId = await ctx.addGuide("soft_skills");
    const [p] = await ctx.addPeople("Amira");
    await ctx.lead.mutation(P.assignments.create, {
      projectId: ctx.projectId,
      mentorId: maya.id,
      guideId,
      participantIds: [p],
      startDate: "2026-11-02",
      today: "2026-11-02",
    });
    const rows = await ctx.sessionsOf(maya.id);
    const first = rows.find((r) => r.sessionNumber === 1);
    if (!first) throw new Error("no session");
    return {
      ...ctx,
      maya,
      guideId,
      first,
      participantId: p,
    };
  }

  it("records the guide version, and a retry doesn't duplicate", async () => {
    const { t, lead, projectId, maya, guideId, first, baseLog } =
      await logSetup();
    await lead.mutation(P.guides.saveSession, {
      projectId,
      guideId,
      sessionNumber: 1,
      title: "Edited",
      ...blank,
    });
    const submit = { ...baseLog, sessionId: first._id };
    const a = await maya.api.mutation(P.logs.submit, submit);
    const b = await maya.api.mutation(P.logs.submit, submit);
    expect(a).toBe(b);
    const log = await t.run((ctx) => ctx.db.get(a));
    expect(log).toMatchObject({ guideVersion: 2, sessionNumber: 1 });
  });

  it("can be edited for 7 days only", async () => {
    const { maya, first, baseLog } = await logSetup();
    const submit = { ...baseLog, sessionId: first._id };
    await maya.api.mutation(P.logs.submit, submit);
    vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
    await maya.api.mutation(P.logs.submit, { ...submit, notes: "edit" });
    vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
    await expect(
      maya.api.mutation(P.logs.submit, { ...submit, notes: "late" }),
    ).rejects.toThrow(/7 days/);
  });

  it("filters combine, and unlogged sessions are told apart", async () => {
    const { lead, projectId, maya, first, baseLog, sessionsOf } =
      await logSetup();
    await maya.api.mutation(P.logs.submit, {
      ...baseLog,
      sessionId: first._id,
      followUpNote: "Needs support",
    });
    const list = (extra = {}) =>
      lead.query(P.logs.adminList, {
        projectId,
        today: "2026-11-20",
        ...extra,
      });
    const all = await list();
    expect(all.map((r) => r.state).sort()).toEqual([
      "held",
      "unlogged",
      "unlogged",
    ]);
    expect(await list({ state: "unlogged" })).toHaveLength(2);
    expect(await list({ flagged: true })).toHaveLength(1);
    expect(await list({ flagged: true, state: "unlogged" })).toHaveLength(0);
    expect(
      await list({ weekStart: "2026-11-09", mentorId: maya.id }),
    ).toHaveLength(1);
    expect((await sessionsOf(maya.id)).length).toBe(3);
  });

  it("flags stay open until resolved, then keep who resolved them", async () => {
    const { t, lead, projectId, maya, first, baseLog } = await logSetup();
    await t.run((ctx) =>
      ctx.db.insert("users", {
        authId: "lead",
        email: "lead@x.org",
        firstName: "Lee",
        createdAt: 0,
        updatedAt: 0,
      }),
    );
    await maya.api.mutation(P.logs.submit, {
      ...baseLog,
      sessionId: first._id,
      followUpNote: "Needs support",
    });
    const [flag] = await lead.query(P.logs.followUps, { projectId });
    expect(flag.resolvedAt).toBeNull();
    await lead.mutation(P.logs.resolveFollowUp, {
      projectId,
      followUpId: flag.id,
    });
    const [after] = await lead.query(P.logs.followUps, { projectId });
    expect(after).toMatchObject({ resolvedBy: "Lee" });
    expect(after.resolvedAt).not.toBeNull();
  });

  it("group logs keep only real members, and optional answers are validated", async () => {
    const {
      lead,
      projectId,
      addMentor,
      addGuide,
      addPeople,
      sessionsOf,
      baseLog,
      t,
    } = await setup();
    const tomas = await addMentor("tomas", "technical");
    const guideId = await addGuide("technical");
    const [a, b, outsider] = await addPeople("Amira", "Bilal", "Dina");
    const groupId = await lead.mutation(P.participants.createGroup, {
      projectId,
      name: "Team Nile",
      memberIds: [a, b],
    });
    await lead.mutation(P.assignments.create, {
      projectId,
      mentorId: tomas.id,
      guideId,
      participantIds: [],
      groupId,
      startDate: TODAY,
      today: TODAY,
    });
    await lead.mutation(P.settings.saveQuestions, {
      projectId,
      questions: [{ id: "q1", label: "Energy?", kind: "scale" }],
    });
    const [row] = await sessionsOf(tomas.id);
    await expect(
      tomas.api.mutation(P.logs.submit, {
        ...baseLog,
        sessionId: row._id,
        answers: [{ questionId: "q1", value: "9" }],
      }),
    ).rejects.toThrow(/1 to 5/);
    const logId = await tomas.api.mutation(P.logs.submit, {
      ...baseLog,
      sessionId: row._id,
      answers: [{ questionId: "q1", value: "4" }],
      memberAttendance: [
        { participantId: a, present: true },
        { participantId: outsider, present: false },
      ],
    });
    const log = await t.run((ctx) => ctx.db.get(logId));
    expect(log?.memberAttendance).toHaveLength(1);
    expect(log?.answers[0]).toMatchObject({ label: "Energy?", value: "4" });
  });

  it("mentor-facing data has first name and initial only", async () => {
    const { projectId, addMentor, addGuide, addPeople, lead } = await setup();
    const maya = await addMentor("maya", "soft_skills");
    const guideId = await addGuide("soft_skills");
    await expect(
      lead.mutation(P.participants.createMany, {
        projectId,
        people: [{ firstName: "Amira", lastInitial: "Khan" }],
      }),
    ).rejects.toThrow(/single letter/);
    const [p] = await addPeople("Amira");
    await lead.mutation(P.assignments.create, {
      projectId,
      mentorId: maya.id,
      guideId,
      participantIds: [p],
      startDate: TODAY,
      today: TODAY,
    });
    const home = await maya.api.query(P.assignments.myHome, {
      projectId,
      today: TODAY,
    });
    expect(home.sessions[0]?.subject).toBe("Amira K.");
  });
});

describe("reminders", () => {
  async function due() {
    const ctx = await setup();
    const maya = await ctx.addMentor("maya", "soft_skills");
    const guideId = await ctx.addGuide("soft_skills", 1);
    const [p] = await ctx.addPeople("Amira");
    await ctx.lead.mutation(P.assignments.create, {
      projectId: ctx.projectId,
      mentorId: maya.id,
      guideId,
      participantIds: [p],
      startDate: TODAY,
      today: TODAY,
    });
    const pending = () =>
      ctx.t.run(async (c) =>
        (await c.db.system.query("_scheduled_functions").collect()).filter(
          (f) => f.name.includes("sendReminder") && f.state.kind === "pending",
        ),
      );
    return { ...ctx, maya, pending };
  }

  it("waits 24 hours, sends once", async () => {
    const { t, pending } = await due();
    vi.setSystemTime(new Date("2026-11-10T12:00:00Z"));
    await t.mutation(internal.mentorPortal.reminders.sendDue, {});
    expect(await pending()).toHaveLength(0);
    vi.setSystemTime(new Date("2026-11-11T00:30:00Z"));
    await t.mutation(internal.mentorPortal.reminders.sendDue, {});
    expect(await pending()).toHaveLength(1);
    await t.mutation(internal.mentorPortal.reminders.sendDue, {});
    expect(await pending()).toHaveLength(1);
  });

  it("skips logged sessions and mentors who opted out", async () => {
    const { t, maya, pending, sessionsOf, baseLog } = await due();
    const [row] = await sessionsOf(maya.id);
    await maya.api.mutation(P.logs.submit, { ...baseLog, sessionId: row._id });
    vi.setSystemTime(new Date("2026-11-12T00:30:00Z"));
    await t.mutation(internal.mentorPortal.reminders.sendDue, {});
    expect(await pending()).toHaveLength(0);

    const other = await due();
    await other.maya.api.mutation(P.mentors.updateMyPreferences, {
      projectId: other.projectId,
      timezone: "UTC",
      remindersOff: true,
    });
    await other.t.mutation(internal.mentorPortal.reminders.sendDue, {});
    expect(await other.pending()).toHaveLength(0);
  });
});

describe("check-ins", () => {
  it("hides cancelled and past ones", async () => {
    const { lead, projectId, addMentor } = await setup();
    const maya = await addMentor("maya", "soft_skills");
    const now = Date.now();
    const base = { projectId, joinUrl: "https://zoom.us/j/1" };
    const keep = await lead.mutation(P.checkIns.create, {
      ...base,
      title: "Keep",
      startsAt: now + 1000,
    });
    const gone = await lead.mutation(P.checkIns.create, {
      ...base,
      title: "Gone",
      startsAt: now + 2000,
    });
    await lead.mutation(P.checkIns.create, {
      ...base,
      title: "Past",
      startsAt: now - 1000,
    });
    await lead.mutation(P.checkIns.cancel, { projectId, checkInId: gone });
    const { checkIns } = await maya.api.query(P.checkIns.support, {
      projectId,
      after: now,
    });
    expect(checkIns.map((c) => c.id)).toEqual([keep]);
  });
});

describe("audit", () => {
  it("records who changed a guide", async () => {
    const { lead, projectId, addGuide } = await setup();
    await addGuide("technical");
    const events = await lead.query(P.logs.history, { projectId });
    expect(events[0]).toMatchObject({ entity: "guide" });
    expect(events[0]?.summary).toContain("Imported");
  });
});

describe("demo data", () => {
  it("builds a usable portal in its own project", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", {
        name: "Org",
        slug: "org",
        createdBy: "owner",
        createdAt: 0,
      });
      await ctx.db.insert("workspaceToUser", {
        workspaceId,
        userId: "owner",
        role: "owner",
      });
      await ctx.db.insert("users", {
        authId: "owner",
        email: "owner@x.org",
        firstName: "Olu",
        createdAt: 0,
        updatedAt: 0,
      });
    });
    const { projectId } = await t.mutation(internal.mentorPortal.demo.seed, {
      workspaceSlug: "org",
      ownerEmail: "owner@x.org",
    });
    const owner = t.withIdentity({ subject: "owner" });
    const home = await owner.query(P.assignments.myHome, {
      projectId,
      today: TODAY,
    });
    expect(home.assignments).toHaveLength(2);
    const rows = await owner.query(P.logs.adminList, {
      projectId,
      today: TODAY,
    });
    expect(rows.some((r) => r.followUpOpen)).toBe(true);
    await expect(
      t.mutation(internal.mentorPortal.demo.seed, {
        workspaceSlug: "org",
        ownerEmail: "owner@x.org",
      }),
    ).rejects.toThrow(/already exists/);
  });
});
