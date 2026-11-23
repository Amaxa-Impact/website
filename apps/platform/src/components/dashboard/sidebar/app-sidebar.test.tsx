import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { AppSidebar } from "./app-sidebar";

const { state } = vi.hoisted(() => ({
  state: {
    settings: {
      coachLabel: "Coach",
      memberLabel: "Member",
      mentorPortalEnabled: true,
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
  }: {
    projects: { name: string; url: string }[];
  }) => (
    <ul>
      {projects.map((p) => (
        <li key={p.name}>
          <a href={p.url}>{p.name}</a>
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("./nav-user", () => ({ NavUser: () => null }));
vi.mock("./team-switcher", () => ({ TeamDisplay: () => null }));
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
  };
  state.portalAccess = { isAdmin: true, mentor: null };
  state.userRole = "coach";
});

describe("team sidebar", () => {
  it("links to the team's pages under /team/", () => {
    renderSidebar();
    expect(
      screen.getByRole("link", { name: "Tasks" }).getAttribute("href"),
    ).toBe("/naamal/team/t1/tasks");
    expect(screen.getByRole("link", { name: "Mentor portal" })).toBeTruthy();
  });

  it("hides the mentor portal when the program switches it off", () => {
    state.settings.mentorPortalEnabled = false;
    renderSidebar();
    expect(screen.queryByRole("link", { name: "Mentor portal" })).toBeNull();
    expect(screen.getByRole("link", { name: "Tasks" })).toBeTruthy();
  });

  it("still needs portal access to show the mentor portal", () => {
    state.portalAccess = { isAdmin: false, mentor: null };
    renderSidebar();
    expect(screen.queryByRole("link", { name: "Mentor portal" })).toBeNull();
  });

  it("shows a mentor the portal when the program has it on", () => {
    state.portalAccess = { isAdmin: false, mentor: { id: "m1" } };
    renderSidebar();
    expect(screen.getByRole("link", { name: "Mentor portal" })).toBeTruthy();
  });

  it("calls Home the Training Hub for a mentor whose Home is their training", () => {
    state.portalAccess = {
      isAdmin: false,
      mentor: { id: "m1" },
      trainingFirst: true,
    } as typeof state.portalAccess;
    renderSidebar();
    expect(screen.getByRole("link", { name: "Training Hub" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Home" })).toBeNull();
  });

  it("keeps calling it Home otherwise", () => {
    state.portalAccess = {
      isAdmin: false,
      mentor: { id: "m1" },
      trainingFirst: false,
    } as typeof state.portalAccess;
    renderSidebar();
    expect(screen.getByRole("link", { name: "Home" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Training Hub" })).toBeNull();
  });

  it("names the person's role in the program's words", () => {
    state.settings = {
      coachLabel: "Trainer",
      memberLabel: "Trainee",
      mentorPortalEnabled: true,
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
