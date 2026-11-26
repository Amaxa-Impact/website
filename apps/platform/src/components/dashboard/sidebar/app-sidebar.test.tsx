import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { AppSidebar } from "./app-sidebar";

const { state } = vi.hoisted(() => ({
  state: {
    settings: {
      coachLabel: "Coach",
      memberLabel: "Member",
      mentorPortalEnabled: true,
      homeLabel: "Home",
      planLabel: "Project Plan",
      hubLabel: "Mentor Hub",
    },
    portalAccess: { isAdmin: true, mentor: null } as {
      isAdmin: boolean;
      mentor: unknown;
    } | null,
    userRole: "coach" as "coach" | "member" | null,
  },
}));

vi.mock("convex/react", () => ({ useQuery: () => state.portalAccess }));
vi.mock("@amaxa/backend/_generated/api", () => ({
  api: { mentorPortal: { mentors: { access: "mentors.access" } } },
}));
vi.mock("@/components/teams/use-team-settings", () => ({
  useTeamSettings: () => state.settings,
}));
vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({ workspace: { slug: "naamal" } }),
}));
vi.mock("../context", () => ({
  useDashboardContext: () => ({ userRole: state.userRole }),
}));
vi.mock("./nav-projects", () => ({
  NavProjects: ({
    projects,
    label,
  }: {
    projects: { name: string; url: string }[];
    label: string;
  }) => (
    <ul aria-label={label}>
      {projects.map((p) => (
        <li key={p.name}>
          <a href={p.url}>{p.name}</a>
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("./nav-user", () => ({ NavUser: () => null }));
vi.mock("@amaxa/ui/sidebar", () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  );
  return {
    Sidebar: Pass,
    SidebarContent: Pass,
    SidebarFooter: Pass,
    SidebarHeader: Pass,
    SidebarRail: () => null,
  };
});

const renderSidebar = () =>
  render(<AppSidebar projectId={"t1" as Id<"projects">} />);

beforeEach(() => {
  state.settings = {
    coachLabel: "Coach",
    memberLabel: "Member",
    mentorPortalEnabled: true,
    homeLabel: "Home",
    planLabel: "Project Plan",
    hubLabel: "Mentor Hub",
  };
  state.portalAccess = { isAdmin: false, mentor: { id: "m1" } };
  state.userRole = "coach";
});

const names = (group: string) =>
  within(screen.getByRole("list", { name: group }))
    .getAllByRole("link")
    .map((a) => a.textContent);

describe("team sidebar", () => {
  it("has Home, Project Plan and Mentor Hub for a mentor, and nothing else", () => {
    renderSidebar();
    expect(names("My team")).toEqual(["Home", "Project Plan", "Mentor Hub"]);
    expect(screen.queryByRole("list", { name: "Admin" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
    expect(screen.queryByRole("link", { name: "My tasks" })).toBeNull();
  });

  it("links to the team's pages under /team/", () => {
    renderSidebar();
    expect(
      screen.getByRole("link", { name: "Home" }).getAttribute("href"),
    ).toBe("/naamal/team/t1");
    expect(
      screen.getByRole("link", { name: "Project Plan" }).getAttribute("href"),
    ).toBe("/naamal/team/t1/tasks");
    expect(
      screen.getByRole("link", { name: "Mentor Hub" }).getAttribute("href"),
    ).toBe("/naamal/team/t1/mentor-portal");
  });

  it("has the logo at the top left, linking to the start page", () => {
    renderSidebar();
    const logo = screen.getByRole("link", { name: "ámaxa home" });
    expect(logo.getAttribute("href")).toBe("/");
    expect(logo.textContent).toContain("ámaxa");
    // It comes before the navigation.
    const nav = screen.getByRole("list", { name: "My team" });
    expect(
      logo.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("calls the group My team", () => {
    renderSidebar();
    expect(screen.getByRole("list", { name: "My team" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Team" })).toBeNull();
  });

  it("does not show the team's name", () => {
    const { container } = renderSidebar();
    expect(container.textContent).not.toContain("Orca");
  });

  it("a team member (not a mentor) has just Home and Project Plan", () => {
    state.portalAccess = { isAdmin: false, mentor: null };
    state.userRole = "member";
    renderSidebar();
    expect(names("My team")).toEqual(["Home", "Project Plan"]);
  });

  it("uses the program's own names", () => {
    state.settings = {
      ...state.settings,
      homeLabel: "Overview",
      planLabel: "Sprint Board",
      hubLabel: "Training",
    };
    renderSidebar();
    expect(names("My team")).toEqual(["Overview", "Sprint Board", "Training"]);
  });

  it("hides the Mentor Hub when the program switches the portal off", () => {
    state.settings = { ...state.settings, mentorPortalEnabled: false };
    renderSidebar();
    expect(names("My team")).toEqual(["Home", "Project Plan"]);
  });

  it("gives administrators their tools in a separate group, and no Mentor Hub unless they are a mentor", () => {
    state.portalAccess = { isAdmin: true, mentor: null };
    renderSidebar();
    expect(names("My team")).toEqual(["Home", "Project Plan"]);
    expect(names("Admin")).toEqual(["Mentoring", "Guided setup", "Settings"]);
    // People are managed in the program's Manage Users.
    expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
  });

  it("names the person's role in the program's words", () => {
    state.settings = {
      ...state.settings,
      coachLabel: "Trainer",
      memberLabel: "Trainee",
    };
    const { container } = renderSidebar();
    expect(container.textContent).toContain("Role: Trainer");

    state.userRole = "member";
    const second = renderSidebar();
    expect(second.container.textContent).toContain("Role: Trainee");
  });

  it("says None for someone with no role on the team", () => {
    state.userRole = null;
    const { container } = renderSidebar();
    expect(container.textContent).toContain("Role: None");
  });
});
