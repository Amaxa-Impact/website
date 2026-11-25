import { describe, expect, it, vi } from "vitest";

import { internal } from "../_generated/api";
import { P, setup } from "./training.helpers";

vi.stubEnv("NODE_ENV", "production");

const roleOf = (
  env: Awaited<ReturnType<typeof setup>>,
  userId: string,
  projectId: typeof env.t1,
) =>
  env.t.run(
    async (ctx) =>
      (
        await ctx.db
          .query("userToProject")
          .withIndex("by_userId_and_projectId", (q) =>
            q.eq("userId", userId).eq("projectId", projectId),
          )
          .unique()
      )?.role,
  );

async function withOldMentors() {
  const env = await setup();
  const maya = await env.addMentor("maya", env.t1);
  const noor = await env.addMentor("noor", env.t2);
  // Before mentors were coaches, joining gave the member role.
  await env.t.run(async (ctx) => {
    for (const [userId, projectId] of [
      ["maya", env.t1],
      ["noor", env.t2],
    ] as const) {
      const link = await ctx.db
        .query("userToProject")
        .withIndex("by_userId_and_projectId", (q) =>
          q.eq("userId", userId).eq("projectId", projectId),
        )
        .unique();
      if (link) await ctx.db.patch(link._id, { role: "member" });
    }
  });
  return { env, maya, noor };
}

describe("migrations:mentorsToCoaches", () => {
  it("writes nothing on a dry run, and reports the count", async () => {
    const { env } = await withOldMentors();
    const result = await env.t.mutation(internal.migrations.mentorsToCoaches, {
      dryRun: true,
    });
    expect(result).toEqual({ dryRun: true, promoted: 2 });
    expect(await roleOf(env, "maya", env.t1)).toBe("member");
  });

  it("makes active mentors coaches of their team", async () => {
    const { env } = await withOldMentors();
    await env.t.mutation(internal.migrations.mentorsToCoaches, {});
    expect(await roleOf(env, "maya", env.t1)).toBe("coach");
    expect(await roleOf(env, "noor", env.t2)).toBe("coach");
  });

  it("is safe to run again", async () => {
    const { env } = await withOldMentors();
    await env.t.mutation(internal.migrations.mentorsToCoaches, {});
    expect(
      await env.t.mutation(internal.migrations.mentorsToCoaches, {}),
    ).toEqual({ dryRun: false, promoted: 0 });
  });

  it("leaves removed and invited mentors, and other team members, alone", async () => {
    const { env, noor } = await withOldMentors();
    await env.orgAdmin.mutation(P.mentors.remove, {
      projectId: env.t2,
      mentorId: noor.id,
    });
    await env.orgAdmin.mutation(P.mentors.invite, {
      projectId: env.t1,
      name: "pending",
      email: "pending@x.org",
      mentorType: "both",
    });
    await env.t.run((ctx) =>
      ctx.db.insert("userToProject", {
        workspaceId: env.org,
        userId: "student",
        projectId: env.t1,
        role: "member",
      }),
    );
    const result = await env.t.mutation(
      internal.migrations.mentorsToCoaches,
      {},
    );
    expect(result.promoted).toBe(1);
    expect(await roleOf(env, "student", env.t1)).toBe("member");
  });
});
