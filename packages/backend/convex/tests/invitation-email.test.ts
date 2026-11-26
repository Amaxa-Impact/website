import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";

import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "./test.setup";

vi.stubEnv("NODE_ENV", "production");

// Real sign-in tokens may not carry the email, so the server reads it from the
// user record saved at sign-in.
async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const workspaceId = await ctx.db.insert("workspaces", {
      name: "ámaxa",
      slug: "amaxa",
      createdBy: "admin",
      createdAt: 0,
    });
    await ctx.db.insert("workspaceToUser", {
      workspaceId,
      userId: "admin",
      role: "owner",
    });
    const invite = (email: string, token: string) =>
      ctx.db.insert("workspaceInvitations", {
        workspaceId,
        email,
        role: "member",
        status: "pending",
        token,
        invitedBy: "admin",
        createdAt: 0,
        expiresAt: Date.now() + 86_400_000,
      });
    const a = await invite("student@x.org", "tok-a");
    return { workspaceId, a };
  });
  const noEmail = t.withIdentity({ subject: "student_auth" });
  const saveUser = (email: string) =>
    t.run((ctx) =>
      ctx.db.insert("users", {
        authId: "student_auth",
        email,
        createdAt: 1,
        updatedAt: 1,
      }),
    );
  return { t, ...ids, noEmail, saveUser };
}

describe("workspace invitations when the login token has no email", () => {
  it("lists the person's pending invitations from their saved email", async () => {
    const { noEmail, saveUser } = await setup();
    await saveUser("Student@X.org");
    const pending = await noEmail.query(
      api.workspaceInvitations.listPendingForUser,
      {},
    );
    expect(pending.map((p) => p.email)).toEqual(["student@x.org"]);
  });

  it("accepts an invitation by its link", async () => {
    const { t, noEmail, saveUser, workspaceId } = await setup();
    await saveUser("student@x.org");
    const result = await noEmail.mutation(
      api.workspaceInvitations.acceptByToken,
      { token: "tok-a" },
    );
    expect(result).toMatchObject({ success: true, workspaceSlug: "amaxa" });
    const joined = await t.run((ctx) =>
      ctx.db
        .query("workspaceToUser")
        .withIndex("by_userId_and_workspaceId", (q) =>
          q.eq("userId", "student_auth").eq("workspaceId", workspaceId),
        )
        .unique(),
    );
    expect(joined?.role).toBe("member");
  });

  it("accepts an invitation by its id", async () => {
    const { noEmail, saveUser, a } = await setup();
    await saveUser("student@x.org");
    await noEmail.mutation(api.workspaceInvitations.acceptInvitation, {
      invitationId: a,
    });
  });

  it("refuses when the saved email is a different one", async () => {
    const { noEmail, saveUser, a } = await setup();
    await saveUser("someone-else@x.org");
    expect(
      await noEmail.mutation(api.workspaceInvitations.acceptByToken, {
        token: "tok-a",
      }),
    ).toMatchObject({ success: false });
    await expect(
      noEmail.mutation(api.workspaceInvitations.acceptInvitation, {
        invitationId: a,
      }),
    ).rejects.toThrow(/not for you/);
  });

  it("says the email was not found when there is nothing to check", async () => {
    const { noEmail, a } = await setup();
    expect(
      await noEmail.mutation(api.workspaceInvitations.acceptByToken, {
        token: "tok-a",
      }),
    ).toEqual({ success: false, error: "User email not found" });
    await expect(
      noEmail.mutation(api.workspaceInvitations.acceptInvitation, {
        invitationId: a,
      }),
    ).rejects.toThrow(/User email not found/);
  });

  it("still works when the token does carry the email", async () => {
    const { t } = await setup();
    const withEmail = t.withIdentity({
      subject: "student_auth",
      email: "student@x.org",
    });
    expect(
      await withEmail.mutation(api.workspaceInvitations.acceptByToken, {
        token: "tok-a",
      }),
    ).toMatchObject({ success: true });
  });
});
