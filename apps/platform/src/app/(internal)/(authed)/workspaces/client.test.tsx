import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WorkspacesPageClient } from "./client";

const { push, rows } = vi.hoisted(() => ({
  push: vi.fn(),
  rows: { current: [] as unknown[] },
}));

vi.mock("next/navigation", () => {
  const router = { push };
  return { useRouter: () => router };
});
vi.mock("convex/react", () => ({
  usePreloadedQuery: () => rows.current,
  useMutation: () => vi.fn(),
}));
vi.mock("@amaxa/backend/_generated/api", () => ({
  api: {
    workspaces: { listAll: "workspaces.listAll", create: "workspaces.create" },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const org = (
  slug: string,
  name: string,
  programCount: number,
  userCount = 1,
) => ({
  _id: slug,
  _creationTime: 1,
  name,
  slug,
  createdBy: "u",
  createdAt: 1_700_000_000_000,
  userCount,
  programCount,
});

const renderPage = () =>
  render(<WorkspacesPageClient preloadedWorkspaces={{} as never} />);

beforeEach(() => {
  push.mockClear();
  rows.current = [org("amaxa", "ámaxa", 2, 3), org("naamal", "Naamal", 1)];
});

describe("the super admin's list of organizations", () => {
  it("lists each organization with its program count", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "Organizations" })).toBeTruthy();
    const headers = screen
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(headers).toEqual(["Name", "Slug", "Programs", "Users", "Created"]);

    const amaxa = screen.getByText("ámaxa").closest("tr");
    const naamal = screen.getByText("Naamal").closest("tr");
    const cells = (row: HTMLElement | null) =>
      Array.from(row?.querySelectorAll("td") ?? []).map((c) => c.textContent);
    expect(cells(amaxa).slice(0, 4)).toEqual(["ámaxa", "amaxa", "2", "3"]);
    expect(cells(naamal).slice(0, 4)).toEqual(["Naamal", "naamal", "1", "1"]);
  });

  it("opens the organization (its programs), not its settings, when a row is clicked", () => {
    renderPage();
    const row = screen.getByText("Naamal").closest("tr");
    if (!row) throw new Error("no row");
    fireEvent.click(row);
    expect(push).toHaveBeenCalledWith("/naamal");
  });

  it("offers Create organization", () => {
    renderPage();
    expect(
      screen.getByRole("button", { name: /Create organization/ }),
    ).toBeTruthy();
  });

  it("explains an empty list", () => {
    rows.current = [];
    renderPage();
    expect(screen.getByText("No organizations yet")).toBeTruthy();
  });
});
