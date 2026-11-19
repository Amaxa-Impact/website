import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProgramPage from "./page";

const { assertAdmin } = vi.hoisted(() => ({ assertAdmin: vi.fn() }));

vi.mock("@/lib/permissions/workspaces", () => ({
  assertWorkspaceAdminAccess: assertAdmin,
}));
vi.mock("@/app/[workspace]/admin/programs/[programId]/client", () => ({
  ProgramDetailClient: ({
    workspaceSlug,
    programId,
  }: {
    workspaceSlug: string;
    programId: string;
  }) => (
    <div data-testid="program">
      {workspaceSlug}/{programId}
    </div>
  ),
}));

beforeEach(() => {
  assertAdmin.mockReset();
  assertAdmin.mockResolvedValue(undefined);
});

describe("a program's page", () => {
  it("shows the program to an organization admin", async () => {
    render(
      await ProgramPage({
        params: Promise.resolve({ workspace: "amaxa", programId: "p1" }),
      }),
    );
    expect(assertAdmin).toHaveBeenCalledWith("amaxa");
    expect(screen.getByTestId("program").textContent).toBe("amaxa/p1");
  });

  it("shows nothing to anyone who is not an admin: the gate sends them away", async () => {
    assertAdmin.mockRejectedValue(new Error("REDIRECT:/amaxa"));
    await expect(
      ProgramPage({
        params: Promise.resolve({ workspace: "amaxa", programId: "p1" }),
      }),
    ).rejects.toThrow("REDIRECT:/amaxa");
  });
});
