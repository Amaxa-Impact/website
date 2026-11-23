import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Env } from "./training.helpers";
import { P, setup, TODAY } from "./training.helpers";

vi.stubEnv("NODE_ENV", "production");

beforeEach(() => vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) }));
afterEach(() => vi.useRealTimers());

const savePolicy = (
  env: Env,
  extra: Record<string, unknown> = {},
  who = env.orgAdmin,
) =>
  who.mutation(P.policies.savePolicy, {
    programId: env.programA,
    title: "Safeguarding",
    body: "Never be alone with a mentee.",
    ...extra,
  });

const listPolicies = (env: Env, programId = env.programA) =>
  env.orgAdmin.query(P.policies.listPolicies, { programId });

describe("the policy library", () => {
  it("is written by an organization admin and starts at version 1", async () => {
    const env = await setup();
    await savePolicy(env);
    const [policy] = await listPolicies(env);
    expect(policy).toMatchObject({
      title: "Safeguarding",
      version: 1,
      acknowledged: 0,
    });
  });

  it("changing the text bumps the version and keeps the note about what changed", async () => {
    const env = await setup();
    const id = await savePolicy(env);
    await savePolicy(env, {
      policyId: id,
      body: "Never be alone with a mentee. Meet in public.",
      changeNote: "Added: meet in public",
    });
    expect((await listPolicies(env))[0]).toMatchObject({
      version: 2,
      changeNote: "Added: meet in public",
    });
  });

  it("changing only the title does not ask everyone again", async () => {
    const env = await setup();
    const id = await savePolicy(env);
    await savePolicy(env, { policyId: id, title: "Child safeguarding" });
    expect((await listPolicies(env))[0]).toMatchObject({
      title: "Child safeguarding",
      version: 1,
    });
  });

  it("needs a title and text", async () => {
    const env = await setup();
    await expect(savePolicy(env, { title: " " })).rejects.toThrow(/title/i);
    await expect(savePolicy(env, { body: " " })).rejects.toThrow(/text/i);
  });

  it("is not for mentors, coaches or other organizations", async () => {
    const env = await setup();
    const maya = await env.addMentor("maya", env.t1);
    await expect(savePolicy(env, {}, maya.api)).rejects.toThrow();
    await expect(savePolicy(env, {}, env.as("lead"))).rejects.toThrow();
    await expect(savePolicy(env, {}, env.as("other_admin"))).rejects.toThrow();
    await expect(
      maya.api.query(P.policies.listPolicies, { programId: env.programA }),
    ).rejects.toThrow();
  });

  it("never touches another program's policy", async () => {
    const env = await setup();
    const id = await savePolicy(env);
    await expect(
      env.orgAdmin.mutation(P.policies.savePolicy, {
        programId: env.programB,
        policyId: id,
        title: "Hijack",
        body: "x",
      }),
    ).rejects.toThrow(/not found/i);
    expect(await listPolicies(env, env.programB)).toEqual([]);
  });
});

async function sessionWithPolicy(env: Env) {
  const policyId = await savePolicy(env);
  const moduleId = await env.saveModule(env.programA, "Rules", {
    policyIds: [policyId],
  });
  const maya = await env.addMentor("maya", env.t1);
  return { policyId, moduleId, maya };
}

describe("acknowledging a policy", () => {
  it("a session with a policy is done once the mentor acknowledges it", async () => {
    const env = await setup();
    const { policyId, moduleId, maya } = await sessionWithPolicy(env);
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(view?.policies).toMatchObject([
      {
        id: policyId,
        title: "Safeguarding",
        body: "Never be alone with a mentee.",
        acknowledged: false,
      },
    ]);
    await expect(
      maya.api.mutation(P.onboarding.markComplete, {
        projectId: env.t1,
        moduleId,
      }),
    ).rejects.toThrow(/acknowledge the Safeguarding policy/);

    await maya.api.mutation(P.policies.acknowledge, {
      projectId: env.t1,
      policyId,
      typedName: " Maya Lee ",
    });
    const after = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(after?.completedAt).not.toBeNull();
    expect(after?.policies[0]?.acknowledged).toBe(true);
    const [ack] = await env.t.run((ctx) =>
      ctx.db.query("mentorPolicyAcks").collect(),
    );
    expect(ack).toMatchObject({
      typedName: "Maya Lee",
      version: 1,
      acknowledgedAt: Date.now(),
    });
  });

  it("needs a name", async () => {
    const env = await setup();
    const { policyId, maya } = await sessionWithPolicy(env);
    await expect(
      maya.api.mutation(P.policies.acknowledge, {
        projectId: env.t1,
        policyId,
        typedName: "  ",
      }),
    ).rejects.toThrow(/name/i);
  });

  it("a session that needs a check as well waits for the check", async () => {
    const env = await setup();
    const policyId = await savePolicy(env);
    const moduleId = await env.saveModule(env.programA, "Both", {
      policyIds: [policyId],
      quiz: [{ question: "Q", options: ["a", "b"], correctIndex: 0 }],
      passMarkPercent: 100,
    });
    const maya = await env.addMentor("maya", env.t1);
    await maya.api.mutation(P.policies.acknowledge, {
      projectId: env.t1,
      policyId,
      typedName: "Maya",
    });
    const view = () =>
      maya.api.query(P.onboarding.getModule, {
        projectId: env.t1,
        moduleId,
      });
    expect((await view())?.completedAt).toBeNull();
    await maya.api.mutation(P.onboarding.submitCheck, {
      projectId: env.t1,
      moduleId,
      answers: [0],
    });
    expect((await view())?.completedAt).not.toBeNull();
  });

  it("only policies attached to a session the mentor can see", async () => {
    const env = await setup();
    const loose = await savePolicy(env, { title: "Unattached" });
    const maya = await env.addMentor("maya", env.t1);
    await expect(
      maya.api.mutation(P.policies.acknowledge, {
        projectId: env.t1,
        policyId: loose,
        typedName: "Maya",
      }),
    ).rejects.toThrow(/not found/i);
    // And never one from another program.
    const other = await env.orgAdmin.mutation(P.policies.savePolicy, {
      programId: env.programB,
      title: "B only",
      body: "x",
    });
    await expect(
      maya.api.mutation(P.policies.acknowledge, {
        projectId: env.t1,
        policyId: other,
        typedName: "Maya",
      }),
    ).rejects.toThrow(/not found/i);
  });

  it("acknowledging twice keeps one record", async () => {
    const env = await setup();
    const { policyId, maya } = await sessionWithPolicy(env);
    for (let i = 0; i < 2; i++) {
      await maya.api.mutation(P.policies.acknowledge, {
        projectId: env.t1,
        policyId,
        typedName: "Maya",
      });
    }
    expect(
      await env.t.run((ctx) => ctx.db.query("mentorPolicyAcks").collect()),
    ).toHaveLength(1);
  });
});

describe("a policy that changes", () => {
  it("asks the mentor again, without undoing the session they finished", async () => {
    const env = await setup();
    const { policyId, moduleId, maya } = await sessionWithPolicy(env);
    await maya.api.mutation(P.policies.acknowledge, {
      projectId: env.t1,
      policyId,
      typedName: "Maya",
    });
    const mine = () =>
      maya.api.query(P.policies.myPolicies, { projectId: env.t1 });
    expect((await mine()).needsAcknowledgement).toBe(0);

    await savePolicy(env, {
      policyId,
      body: "Changed rules.",
      changeNote: "Everything",
    });
    const after = await mine();
    expect(after.needsAcknowledgement).toBe(1);
    expect(after.policies[0]).toMatchObject({
      title: "Safeguarding",
      version: 2,
      acknowledgedVersion: 1,
      needsAcknowledgement: true,
      changeNote: "Everything",
    });
    // The finished session stays finished.
    expect(
      (
        await maya.api.query(P.onboarding.getModule, {
          projectId: env.t1,
          moduleId,
        })
      )?.completedAt,
    ).not.toBeNull();

    await maya.api.mutation(P.policies.acknowledge, {
      projectId: env.t1,
      policyId,
      typedName: "Maya",
    });
    expect((await mine()).needsAcknowledgement).toBe(0);
    expect((await listPolicies(env))[0]).toMatchObject({ acknowledged: 1 });
  });

  it("an unfinished session asks for the new version", async () => {
    const env = await setup();
    const policyId = await savePolicy(env);
    const moduleId = await env.saveModule(env.programA, "Both", {
      policyIds: [policyId],
      quiz: [{ question: "Q", options: ["a", "b"], correctIndex: 0 }],
    });
    const maya = await env.addMentor("maya", env.t1);
    await maya.api.mutation(P.policies.acknowledge, {
      projectId: env.t1,
      policyId,
      typedName: "Maya",
    });
    await savePolicy(env, { policyId, body: "Changed rules." });
    const view = await maya.api.query(P.onboarding.getModule, {
      projectId: env.t1,
      moduleId,
    });
    expect(view?.missing).toContain("acknowledge the Safeguarding policy");
    expect(view?.policies[0]?.acknowledged).toBe(false);
  });

  it("the admin sees how many of the program's mentors have the current version", async () => {
    const env = await setup();
    const { policyId, maya } = await sessionWithPolicy(env);
    await env.addMentor("noor", env.t2);
    await env.addMentor("omar", env.t3);
    await maya.api.mutation(P.policies.acknowledge, {
      projectId: env.t1,
      policyId,
      typedName: "Maya",
    });
    expect((await listPolicies(env))[0]).toMatchObject({
      acknowledged: 1,
      mentors: 2,
    });
    await savePolicy(env, { policyId, body: "new" });
    expect((await listPolicies(env))[0]).toMatchObject({ acknowledged: 0 });
  });
});

describe("deleting a policy", () => {
  it("removes it, its acknowledgements, and the requirement on sessions", async () => {
    const env = await setup();
    const { policyId, moduleId, maya } = await sessionWithPolicy(env);
    await maya.api.mutation(P.policies.acknowledge, {
      projectId: env.t1,
      policyId,
      typedName: "Maya",
    });
    await env.orgAdmin.mutation(P.policies.deletePolicy, {
      programId: env.programA,
      policyId,
    });
    expect(await listPolicies(env)).toEqual([]);
    expect(
      await env.t.run((ctx) => ctx.db.query("mentorPolicyAcks").collect()),
    ).toEqual([]);
    expect((await env.t.run((ctx) => ctx.db.get(moduleId)))?.policyIds).toEqual(
      [],
    );
  });

  it("is for the program's admin only, and not twice", async () => {
    const env = await setup();
    const { policyId, maya } = await sessionWithPolicy(env);
    await expect(
      maya.api.mutation(P.policies.deletePolicy, {
        programId: env.programA,
        policyId,
      }),
    ).rejects.toThrow();
    await env.orgAdmin.mutation(P.policies.deletePolicy, {
      programId: env.programA,
      policyId,
    });
    await expect(
      env.orgAdmin.mutation(P.policies.deletePolicy, {
        programId: env.programA,
        policyId,
      }),
    ).rejects.toThrow(/not found/i);
  });
});
