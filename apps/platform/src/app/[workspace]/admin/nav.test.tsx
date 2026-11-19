import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OrganizationNav } from "./nav";

const { state } = vi.hoisted(() => ({
  state: { pathname: "/team-orca/admin/teams", isSiteAdmin: false },
}));

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({
    workspace: { id: "ws1", name: "Program: Fall Cohort", slug: "team-orca" },
  }),
}));
vi.mock("~/lib/auth/auth-context", () => ({
  useAuthContext: () => ({ isAdmin: state.isSiteAdmin }),
}));

beforeEach(() => {
  state.pathname = "/team-orca/admin/teams";
  state.isSiteAdmin = false;
});

describe("admin tab bar", () => {
  it("has Teams, Templates, People and Settings, in that order", () => {
    render(<OrganizationNav />);
    const tabs = screen
      .getAllByRole("link")
      .map((a) => [a.textContent, a.getAttribute("href")]);

    expect(tabs).toEqual([
      ["Back", "/team-orca"],
      ["Teams", "/team-orca/admin/teams"],
      ["Templates", "/team-orca/admin/templates"],
      ["People", "/team-orca/admin/users"],
      ["Settings", "/team-orca/admin/settings"],
    ]);
  });

  it("has no Programs or Users tab any more", () => {
    const { container } = render(<OrganizationNav />);
    expect(container.textContent).not.toContain("Programs");
    expect(container.textContent).not.toContain("Users");
  });

  it.each([
    ["/team-orca/admin/teams", "Teams"],
    ["/team-orca/admin/programs", "Teams"],
    ["/team-orca/admin/programs/abc", "Teams"],
    ["/team-orca/admin/templates", "Templates"],
    ["/team-orca/admin/users", "People"],
    ["/team-orca/admin/settings", "Settings"],
  ])("highlights the right tab on %s", (pathname, label) => {
    state.pathname = pathname;
    render(<OrganizationNav />);
    const active = screen
      .getAllByRole("link")
      .filter((a) => a.className.includes("border-primary"));
    expect(active.map((a) => a.textContent)).toEqual([label]);
  });

  it("sends a super admin back to the list of organizations", () => {
    state.isSiteAdmin = true;
    render(<OrganizationNav />);
    expect(
      screen.getByRole("link", { name: "Back" }).getAttribute("href"),
    ).toBe("/workspaces");
  });
});
