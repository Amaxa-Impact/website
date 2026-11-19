import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OrganizationSidebar } from "./organization-sidebar";

const { state } = vi.hoisted(() => ({
  state: {
    userRole: "admin" as "owner" | "admin" | "member",
    isSiteAdmin: false,
  },
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/team-orca" }));
vi.mock("convex/react", () => ({
  useQuery: () => [
    { _id: "t1", name: "Orca Fundraiser", workspaceId: "ws1", role: "coach" },
  ],
}));
vi.mock("@amaxa/backend/_generated/api", () => ({
  api: { projects: { listForUser: "projects.listForUser" } },
}));
vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({
    workspace: { id: "ws1", name: "Program: Fall Cohort", slug: "team-orca" },
    userRole: state.userRole,
  }),
}));
vi.mock("~/lib/auth/auth-context", () => ({
  useAuthContext: () => ({ isAdmin: state.isSiteAdmin }),
}));
vi.mock("@/components/dashboard/sidebar/nav-user", () => ({
  NavUser: () => null,
}));
vi.mock("@amaxa/ui/sidebar", () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  );
  return {
    Sidebar: Pass,
    SidebarContent: Pass,
    SidebarFooter: Pass,
    SidebarGroup: Pass,
    SidebarGroupLabel: Pass,
    SidebarHeader: Pass,
    SidebarMenu: Pass,
    SidebarMenuButton: Pass,
    SidebarMenuItem: Pass,
    SidebarRail: () => null,
    SidebarSeparator: () => null,
  };
});

beforeEach(() => {
  state.userRole = "admin";
  state.isSiteAdmin = false;
});

describe("sidebar on a program's home page", () => {
  it("starts with a back arrow to the list of programs, not the program's name", () => {
    const { container } = render(<OrganizationSidebar />);

    const back = screen.getByRole("link", { name: "Back to your programs" });
    expect(back.getAttribute("href")).toBe("/");
    expect(back.textContent).toBe("");
    expect(container.textContent).not.toContain("Program: Fall Cohort");
    expect(container.textContent).not.toContain("All organizations");
  });

  it("labels the home group Program, with Home beneath it", () => {
    const { container } = render(<OrganizationSidebar />);

    expect(container.textContent).toContain("Program");
    expect(container.textContent).not.toMatch(/^Organization(?!\s*admin)/);
    expect(
      screen.getByRole("link", { name: "Home" }).getAttribute("href"),
    ).toBe("/team-orca");
  });

  it("still lists the program's teams under Teams", () => {
    render(<OrganizationSidebar />);
    expect(
      screen
        .getByRole("link", { name: "Orca Fundraiser" })
        .getAttribute("href"),
    ).toBe("/team-orca/team/t1");
  });

  it("sends admins to the Teams page, and People, under the program admin heading", () => {
    const { container } = render(<OrganizationSidebar />);

    expect(container.textContent).toContain("Program admin");
    expect(container.textContent).not.toContain("Organization admin");
    expect(
      screen.getByRole("link", { name: "Teams" }).getAttribute("href"),
    ).toBe("/team-orca/admin/teams");
    expect(
      screen.getByRole("link", { name: "People" }).getAttribute("href"),
    ).toBe("/team-orca/admin/users");
  });

  it("shows no admin links to someone who is not an admin", () => {
    state.userRole = "member";
    const { container } = render(<OrganizationSidebar />);
    expect(container.textContent).not.toContain("Program admin");
    expect(screen.queryByRole("link", { name: "People" })).toBeNull();
  });
});
