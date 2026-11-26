import { cleanup, render, screen } from "@testing-library/react";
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
  queries.set("programs.listTeams", [
    { projectId: "t1", name: "Orca Fundraiser" },
    { projectId: "t2", name: "Bake Sale Fundraiser" },
  ]);
  queries.set("projects.listForUser", [
    { _id: "t9", name: "My team", workspaceId: "ws1", role: "coach" },
    { _id: "t8", name: "Elsewhere", workspaceId: "other", role: "coach" },
  ]);
});

describe("sidebar on a program's page", () => {
  it("starts with a back arrow to the list of programs, not a name", () => {
    const { container } = render(<OrganizationSidebar />);

    const back = screen.getByRole("link", { name: "Back to your programs" });
    expect(back.getAttribute("href")).toBe("/");
    expect(back.textContent).toBe("");
    expect(container.textContent).not.toContain("ámaxa");
  });

  it("labels the home group Program, with Home beneath it", () => {
    render(<OrganizationSidebar />);
    expect(screen.getByText("Program")).toBeTruthy();
    expect(hrefOf("Home")).toBe("/amaxa/program/p1");
  });

  it("has a Training Hub for the program, right under Home", () => {
    render(<OrganizationSidebar />);
    expect(hrefOf("Training Hub")).toBe("/amaxa/program/p1/training");
    const labels = screen.getAllByRole("link").map((a) => a.textContent);
    expect(labels.indexOf("Training Hub")).toBe(labels.indexOf("Home") + 1);
  });

  it("highlights Home on the program's page, and the Training Hub on its own", () => {
    render(<OrganizationSidebar />);
    expect(isActive("Home")).toBe(true);
    expect(isActive("Training Hub")).toBe(false);
  });

  it("highlights only the Training Hub when you are on it", () => {
    state.pathname = "/amaxa/program/p1/training";
    render(<OrganizationSidebar />);
    expect(isActive("Training Hub")).toBe(true);
    expect(isActive("Home")).toBe(false);
  });

  it("lists this program's teams, not the person's other teams", () => {
    render(<OrganizationSidebar />);
    expect(hrefOf("Orca Fundraiser")).toBe("/amaxa/team/t1");
    expect(hrefOf("Bake Sale Fundraiser")).toBe("/amaxa/team/t2");
    expect(screen.queryByRole("link", { name: "My team" })).toBeNull();
  });

  it("has Manage Users in the program, after the Training Hub", () => {
    render(<OrganizationSidebar />);
    expect(hrefOf("Manage Users")).toBe("/amaxa/program/p1/users");
    const labels = screen.getAllByRole("link").map((a) => a.textContent);
    expect(labels.indexOf("Manage Users")).toBe(
      labels.indexOf("Training Hub") + 1,
    );
  });

  it("highlights Manage Users when you are on it", () => {
    state.pathname = "/amaxa/program/p1/users";
    render(<OrganizationSidebar />);
    expect(isActive("Manage Users")).toBe(true);
    expect(isActive("Home")).toBe(false);
  });

  it("no longer has the organization's pages or Super admin here: they live on the admin home", () => {
    state.isSuperAdmin = true;
    const { container } = render(<OrganizationSidebar />);
    expect(container.textContent).not.toContain("Super admin");
    expect(container.textContent).not.toContain("Organization");
    for (const name of [
      "All programs",
      "People",
      "Templates",
      "Settings",
      "All organizations",
      "Applications",
    ]) {
      expect(screen.queryByRole("link", { name })).toBeNull();
    }
  });

  it("says No teams for an empty program", () => {
    queries.set("programs.listTeams", []);
    render(<OrganizationSidebar />);
    expect(screen.getByText("No teams")).toBeTruthy();
  });
});

describe("sidebar on the admin home (the organization's own pages)", () => {
  beforeEach(() => {
    state.programId = undefined;
    state.userRole = "admin";
    state.pathname = "/amaxa/admin/programs";
  });

  it("has Programs, People, Templates and Settings under Organization", () => {
    render(<OrganizationSidebar />);
    expect(screen.getByText("Organization")).toBeTruthy();
    expect(hrefOf("Programs")).toBe("/amaxa/admin/programs");
    expect(hrefOf("People")).toBe("/amaxa/admin/users");
    expect(hrefOf("Templates")).toBe("/amaxa/admin/templates");
    expect(hrefOf("Settings")).toBe("/amaxa/admin/settings");
  });

  it("has no Teams group or Home here", () => {
    const { container } = render(<OrganizationSidebar />);
    expect(container.textContent).not.toContain("Teams");
    expect(screen.queryByRole("link", { name: "Home" })).toBeNull();
  });

  it.each([
    ["/amaxa/admin/programs", "Programs"],
    ["/amaxa/admin/programs/p1", "Programs"],
    ["/amaxa/admin/users", "People"],
    ["/amaxa/admin/templates/t1", "Templates"],
    ["/amaxa/admin/settings", "Settings"],
  ])("highlights the page you are on (%s)", (path, label) => {
    state.pathname = path;
    render(<OrganizationSidebar />);
    expect(isActive(label)).toBe(true);
    for (const other of ["Programs", "People", "Templates", "Settings"]) {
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
    expect(hrefOf("Applications")).toBe("/applications");
  });

  it("the back arrow goes to the organizations list for super admins, and to the programs for everyone else", () => {
    render(<OrganizationSidebar />);
    expect(
      screen
        .getByRole("link", { name: "Back to your programs" })
        .getAttribute("href"),
    ).toBe("/");
    cleanup();
    state.isSuperAdmin = true;
    render(<OrganizationSidebar />);
    expect(
      screen
        .getByRole("link", { name: "Back to your programs" })
        .getAttribute("href"),
    ).toBe("/workspaces");
  });
});

describe("sidebar on an organization's page (for people who are only on teams)", () => {
  beforeEach(() => {
    state.programId = undefined;
    state.userRole = "member";
    state.pathname = "/amaxa";
  });

  it("labels the group Organization and lists only the person's own teams", () => {
    render(<OrganizationSidebar />);
    expect(screen.getByText("Organization")).toBeTruthy();
    expect(hrefOf("Home")).toBe("/amaxa");
    expect(hrefOf("My team")).toBe("/amaxa/team/t9");
    expect(screen.queryByRole("link", { name: "Elsewhere" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Orca Fundraiser" })).toBeNull();
  });

  it("has no Training Hub outside a program", () => {
    render(<OrganizationSidebar />);
    expect(screen.queryByRole("link", { name: "Training Hub" })).toBeNull();
  });

  it("still starts with the back arrow", () => {
    render(<OrganizationSidebar />);
    expect(
      screen
        .getByRole("link", { name: "Back to your programs" })
        .getAttribute("href"),
    ).toBe("/");
  });
});
