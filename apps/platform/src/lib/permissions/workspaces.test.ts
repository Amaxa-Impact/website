import { beforeEach, describe, expect, it, vi } from "vitest";

import { assertWorkspaceAdminAccess, redirectIfOldAddress } from "./workspaces";

const { fetchQuery, redirect } = vi.hoisted(() => ({
  fetchQuery: vi.fn(),
  // Next's redirect() throws to stop rendering; mirror that.
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT:${to}`);
  }),
}));

vi.mock("next/navigation", () => ({
  redirect,
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("convex/nextjs", () => ({ fetchQuery }));
vi.mock("../auth/dal", () => ({
  verifySession: () => Promise.resolve({ userId: "u1", accessToken: "token" }),
}));
vi.mock("@amaxa/backend/_generated/api", () => ({
  api: {
    programs: { findByLegacySlug: "programs.findByLegacySlug" },
    workspaceToUser: { getUserRole: "workspaceToUser.getUserRole" },
    auth: { getIsSiteAdmin: "auth.getIsSiteAdmin" },
  },
}));

beforeEach(() => {
  fetchQuery.mockReset();
  redirect.mockClear();
});

describe("redirectIfOldAddress", () => {
  it("sends an old program address to the program's page", async () => {
    fetchQuery.mockResolvedValue({
      organizationSlug: "amaxa",
      programId: "p1",
    });

    await expect(redirectIfOldAddress("team-orca")).rejects.toThrow(
      "REDIRECT:/amaxa/program/p1",
    );
    expect(fetchQuery).toHaveBeenCalledWith(
      "programs.findByLegacySlug",
      { slug: "team-orca" },
      { token: "token" },
    );
  });

  it("does nothing for an address that was never a program's", async () => {
    fetchQuery.mockResolvedValue(null);
    await expect(redirectIfOldAddress("nope")).resolves.toBeUndefined();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("does nothing, and does not throw, if the lookup itself fails", async () => {
    fetchQuery.mockRejectedValue(new Error("network"));
    await expect(redirectIfOldAddress("team-orca")).resolves.toBeUndefined();
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("assertWorkspaceAdminAccess", () => {
  it.each(["owner", "admin"])(
    "lets an organization %s through",
    async (role) => {
      fetchQuery.mockResolvedValue(role);
      await expect(
        assertWorkspaceAdminAccess("amaxa"),
      ).resolves.toBeUndefined();
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it.each(["member", null])(
    "sends %s back to the organization's page",
    async (role) => {
      fetchQuery.mockResolvedValue(role);
      await expect(assertWorkspaceAdminAccess("amaxa")).rejects.toThrow(
        "REDIRECT:/amaxa",
      );
    },
  );
});
