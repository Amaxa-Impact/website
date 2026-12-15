import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OrganizationSidebar } from "./organization-sidebar";

const { state, queries } = vi.hoisted(() => ({
  state: {
    userRole: "admin" as "owner" | "admin" | "member",
    isSuperAdmin: false,
    programId: undefined as string | undefined,
    pathname: "/amaxa/program/p1",
  },
  queries: new Map<string, unknown>(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useParams: () => (state.programId ? { programId: state.programId } : {}),
}));
vi.mock("convex/react", () => ({
  useQuery: (key: string, args: unknown) =>
    args === "skip" ? undefined : queries.get(key),
}));
vi.mock("@amaxa/backend/_generated/api", () => ({
  api: {
    programs: { listTeams: "programs.listTeams" },
    projects: { listForUser: "projects.listForUser" },
  },
}));
vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({
    workspace: { id: "ws1", name: "ámaxa", slug: "amaxa" },
    userRole: state.userRole,
  }),
}));
vi.mock("~/lib/auth/auth-context", () => ({
  useAuthContext: () => ({ isAdmin: state.isSuperAdmin }),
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
    SidebarMenuButton: ({
      children,
      isActive,
    }: {
      children?: React.ReactNode;
      isActive?: boolean;
    }) => <div data-active={String(Boolean(isActive))}>{children}</div>,
    SidebarMenuItem: Pass,
    SidebarRail: () => null,
    SidebarSeparator: () => null,
  };
});

/** Whether the sidebar item with this label is highlighted as the current page. */
const isActive = (name: string) =>
  screen
    .getByRole("link", { name })
    .querySelector("[data-active]")
    ?.getAttribute("data-active") === "true";

const hrefOf = (name: string) =>
  screen.getByRole("link", { name }).getAttribute("href");

beforeEach(() => {
  state.userRole = "admin";
  state.isSuperAdmin = false;
  state.programId = "p1";
  state.pathname = "/amaxa/program/p1";
  queries.clear();
  queries.set("projects.listForUser", [
    { _id: "t9", name: "My team", workspaceId: "ws1", role: "coach" },
    { _id: "t8", name: "Elsewhere", workspaceId: "other", role: "coach" },
  ]);
});

describe("sidebar on a program's page", () => {
  it("keeps the back arrow and organization name at the top", () => {
    render(<OrganizationSidebar />);
    const back = screen.getByRole("link", { name: "Back to your programs" });
    expect(back.getAttribute("href")).toBe("/");
    expect(back.textContent).toContain("ámaxa");
  });

  it("has exactly Home, Program Setup, Users and Teams, with no group heading", () => {
    const { container } = render(<OrganizationSidebar />);
    const labels = screen
      .getAllByRole("link")
      .map((a) => a.textContent)
      .filter((label) => label !== "ámaxa");
    expect(labels).toEqual(["Home", "Program Setup", "Users", "Teams"]);
    expect(container.textContent).not.toContain("Program Setup Program");
    expect(screen.queryByText("Program")).toBeNull();
  });

  it("links each item to its page in the program", () => {
    render(<OrganizationSidebar />);
    expect(hrefOf("Home")).toBe("/amaxa/program/p1");
    expect(hrefOf("Program Setup")).toBe("/amaxa/program/p1/setup");
    expect(hrefOf("Users")).toBe("/amaxa/program/p1/users");
    expect(hrefOf("Teams")).toBe("/amaxa/program/p1/teams");
  });

  it.each([
    ["/amaxa/program/p1", "Home"],
    ["/amaxa/program/p1/setup/structure", "Program Setup"],
    ["/amaxa/program/p1/setup/training", "Program Setup"],
    ["/amaxa/program/p1/users", "Users"],
    ["/amaxa/program/p1/teams", "Teams"],
  ])("highlights only the page you are on (%s)", (path, label) => {
    state.pathname = path;
    render(<OrganizationSidebar />);
    expect(isActive(label)).toBe(true);
    for (const other of ["Home", "Program Setup", "Users", "Teams"]) {
      if (other !== label) expect(isActive(other)).toBe(false);
    }
  });

  it("does not list individual teams, or the organization's pages or Super admin", () => {
    state.isSuperAdmin = true;
    render(<OrganizationSidebar />);
    for (const name of [
      "Orca Fundraiser",
      "My team",
      "Your Programs",
      "People",
      "Settings",
      "All organizations",
    ]) {
      expect(screen.queryByRole("link", { name })).toBeNull();
    }
  });
});

describe("sidebar on the organization's own pages (admin)", () => {
  beforeEach(() => {
    state.programId = undefined;
    state.userRole = "admin";
    state.pathname = "/amaxa";
  });

  it("has Home, Your Programs, People and Settings, in that order", () => {
    render(<OrganizationSidebar />);
    expect(hrefOf("Home")).toBe("/amaxa");
    expect(hrefOf("Your Programs")).toBe("/amaxa/admin/programs");
    expect(hrefOf("People")).toBe("/amaxa/admin/users");
    expect(hrefOf("Settings")).toBe("/amaxa/admin/settings");
    const labels = screen.getAllByRole("link").map((a) => a.textContent);
    const home = labels.indexOf("Home");
    expect(labels.slice(home, home + 4)).toEqual([
      "Home",
      "Your Programs",
      "People",
      "Settings",
    ]);
  });

  it("has no Organization heading", () => {
    const { container } = render(<OrganizationSidebar />);
    expect(container.textContent).not.toContain("Organization");
  });

  it("has no Templates link, even for super admins", () => {
    state.isSuperAdmin = true;
    render(<OrganizationSidebar />);
    expect(screen.queryByRole("link", { name: "Templates" })).toBeNull();
  });

  it("has no Teams group", () => {
    const { container } = render(<OrganizationSidebar />);
    expect(container.textContent).not.toContain("Teams");
  });

  it.each([
    ["/amaxa", "Home"],
    ["/amaxa/admin/programs", "Your Programs"],
    ["/amaxa/admin/programs/p1", "Your Programs"],
    ["/amaxa/admin/settings", "Settings"],
  ])("highlights the page you are on (%s)", (path, label) => {
    state.pathname = path;
    render(<OrganizationSidebar />);
    expect(isActive(label)).toBe(true);
    for (const other of ["Home", "Your Programs", "Settings"]) {
      if (other !== label) expect(isActive(other)).toBe(false);
    }
  });

  it("shows super admins a Super admin group, and nobody else", () => {
    const { container, unmount } = render(<OrganizationSidebar />);
    expect(container.textContent).not.toContain("Super admin");
    unmount();

    state.isSuperAdmin = true;
    render(<OrganizationSidebar />);
    expect(screen.getByText("Super admin")).toBeTruthy();
    expect(hrefOf("All organizations")).toBe("/workspaces");
  });
});

describe("sidebar for people who are only on teams", () => {
  beforeEach(() => {
    state.programId = undefined;
    state.userRole = "member";
    state.pathname = "/amaxa";
  });

  it("has Home and Your Programs, and no Settings or admin links", () => {
    render(<OrganizationSidebar />);
    expect(hrefOf("Home")).toBe("/amaxa");
    expect(hrefOf("Your Programs")).toBe("/amaxa/programs");
    for (const name of ["Settings", "People", "Templates"]) {
      expect(screen.queryByRole("link", { name })).toBeNull();
    }
  });

  it("has no Training Hub outside a program", () => {
    render(<OrganizationSidebar />);
    expect(screen.queryByRole("link", { name: "Training Hub" })).toBeNull();
  });
});
