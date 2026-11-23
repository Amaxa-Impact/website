import { beforeEach, describe, expect, it, vi } from "vitest";

import OldTrainingPage from "./page";

const { fetchQuery, redirect } = vi.hoisted(() => ({
  fetchQuery: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT:${to}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("convex/nextjs", () => ({ fetchQuery }));
vi.mock("@/lib/auth/dal", () => ({
  verifySession: () => Promise.resolve({ accessToken: "token" }),
}));
vi.mock("@amaxa/backend/_generated/api", () => ({
  api: { projects: { get: "projects.get" } },
}));

const visit = () =>
  OldTrainingPage({
    params: Promise.resolve({ workspace: "amaxa", projectId: "t1" }),
  });

beforeEach(() => {
  fetchQuery.mockReset();
  redirect.mockClear();
});

describe("the old Training address inside a team's mentor portal", () => {
  it("sends admins to the program's Training Hub", async () => {
    fetchQuery.mockResolvedValue({ programId: "p1" });
    await expect(visit()).rejects.toThrow(
      "REDIRECT:/amaxa/program/p1/training",
    );
    expect(fetchQuery).toHaveBeenCalledWith(
      "projects.get",
      { projectId: "t1" },
      { token: "token" },
    );
  });

  it("sends people to the portal when the team has no program", async () => {
    fetchQuery.mockResolvedValue({ name: "Team" });
    await expect(visit()).rejects.toThrow(
      "REDIRECT:/amaxa/team/t1/mentor-portal",
    );
  });

  it("sends people to the portal when the team cannot be read", async () => {
    fetchQuery.mockRejectedValue(new Error("no access"));
    await expect(visit()).rejects.toThrow(
      "REDIRECT:/amaxa/team/t1/mentor-portal",
    );
  });
});
