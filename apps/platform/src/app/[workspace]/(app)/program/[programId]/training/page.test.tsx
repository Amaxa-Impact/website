import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import TrainingPage from "./page";

const { assertAdmin } = vi.hoisted(() => ({ assertAdmin: vi.fn() }));

vi.mock("@/lib/permissions/workspaces", () => ({
  assertWorkspaceAdminAccess: assertAdmin,
}));
vi.mock("@/components/training-hub/training-hub", () => ({
  TrainingHub: ({ programId }: { programId: string }) => (
    <div data-testid="hub">{programId}</div>
  ),
}));

beforeEach(() => {
  assertAdmin.mockReset();
  assertAdmin.mockResolvedValue(undefined);
});

describe("the Training Hub page", () => {
  it("shows the program's library to an organization admin", async () => {
    render(
      await TrainingPage({
        params: Promise.resolve({ workspace: "amaxa", programId: "p1" }),
      }),
    );
    expect(assertAdmin).toHaveBeenCalledWith("amaxa");
    expect(screen.getByTestId("hub").textContent).toBe("p1");
  });

  it("shows nothing to anyone who is not an admin: the gate sends them away", async () => {
    assertAdmin.mockRejectedValue(new Error("REDIRECT:/amaxa"));
    await expect(
      TrainingPage({
        params: Promise.resolve({ workspace: "amaxa", programId: "p1" }),
      }),
    ).rejects.toThrow("REDIRECT:/amaxa");
  });
});
