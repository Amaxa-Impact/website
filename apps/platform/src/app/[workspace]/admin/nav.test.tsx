import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OrganizationNav } from "./nav";

const { state } = vi.hoisted(() => ({
  state: { pathname: "/amaxa/admin/programs", isSiteAdmin: false },
}));

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({
    workspace: { id: "ws1", name: "ámaxa", slug: "amaxa" },
  }),
}));
vi.mock("~/lib/auth/auth-context", () => ({
  useAuthContext: () => ({ isAdmin: state.isSiteAdmin }),
}));

beforeEach(() => {
  state.pathname = "/amaxa/admin/programs";
  state.isSiteAdmin = false;
});

describe("admin tab bar", () => {
  it("has Programs, Templates, People and Settings, in that order", () => {
    render(<OrganizationNav />);
    const tabs = screen
      .getAllByRole("link")
      .map((a) => [a.textContent, a.getAttribute("href")]);

    expect(tabs).toEqual([
      ["Back", "/"],
      ["Programs", "/amaxa/admin/programs"],
      ["Templates", "/amaxa/admin/templates"],
      ["People", "/amaxa/admin/users"],
      ["Settings", "/amaxa/admin/settings"],
    ]);
  });

  it("names the organization, not a program", () => {
    const { container } = render(<OrganizationNav />);
    expect(container.textContent).toContain("ámaxa");
    expect(container.textContent).not.toContain("Users");
    expect(container.textContent).not.toContain("Teams");
  });

  it.each([
    ["/amaxa/admin/programs", "Programs"],
    ["/amaxa/admin/teams", "Programs"],
    ["/amaxa/admin/templates", "Templates"],
    ["/amaxa/admin/users", "People"],
    ["/amaxa/admin/settings", "Settings"],
  ])("highlights the right tab on %s", (pathname, label) => {
    state.pathname = pathname;
    render(<OrganizationNav />);
    const active = screen
      .getAllByRole("link")
      .filter((a) => a.className.includes("border-primary"));
    expect(active.map((a) => a.textContent)).toEqual([label]);
  });

  it("sends an organization admin back to their programs, not to a page that would send them straight back", () => {
    render(<OrganizationNav />);
    expect(
      screen.getByRole("link", { name: "Back" }).getAttribute("href"),
    ).toBe("/");
  });

  it("sends a super admin back to the list of organizations", () => {
    state.isSiteAdmin = true;
    render(<OrganizationNav />);
    expect(
      screen.getByRole("link", { name: "Back" }).getAttribute("href"),
    ).toBe("/workspaces");
  });
});
