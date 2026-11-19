import { describe, expect, it, vi } from "vitest";

import OldProgramPage from "./page";

const { redirect } = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT:${to}`);
  }),
}));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("./client", () => ({ ProgramDetailClient: () => null }));

describe("the old admin address of a program", () => {
  it("redirects to the program's page", async () => {
    await expect(
      OldProgramPage({
        params: Promise.resolve({ workspace: "amaxa", programId: "p1" }),
      }),
    ).rejects.toThrow("REDIRECT:/amaxa/program/p1");
  });
});
