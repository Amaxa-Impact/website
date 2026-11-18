import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { UsersPageContent } from "./client";

const { queries, state } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  state: { isSiteAdmin: false, organizationRole: "member" },
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ projectId: "t1", workspace: "naamal" }),
}));
vi.mock("convex/react", () => ({
  useQuery: (key: string) => queries.get(key),
  useMutation: () => vi.fn().mockResolvedValue(null),
}));
vi.mock("@amaxa/backend/_generated/api", () => ({
  api: {
    projects: { canManage: "projects.canManage" },
    programs: { settingsForTeam: "programs.settingsForTeam" },
    users: { listAll: "users.listAll" },
    userToProjects: {
      listUsersForProject: "userToProjects.listUsersForProject",
      remove: "userToProjects.remove",
      updateRole: "userToProjects.updateRole",
    },
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@amaxa/ui/confirm-dialog", () => ({ confirmDialog: vi.fn() }));
vi.mock("@/components/dashboard/context", () => ({
  useDashboardContext: () => ({ userRole: "coach" }),
}));
vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({ userRole: state.organizationRole }),
}));
vi.mock("~/lib/auth/auth-context", () => ({
  useAuthContext: () => ({ isAdmin: state.isSiteAdmin }),
}));
vi.mock("@/components/teams/add-user-form", () => ({
  AddUserForm: ({ open }: { open: boolean }) =>
    open ? <div data-testid="add-form" /> : null,
}));

beforeEach(() => {
  queries.clear();
  state.isSiteAdmin = false;
  state.organizationRole = "member";
  queries.set("projects.canManage", true);
  queries.set("programs.settingsForTeam", {
    coachLabel: "Coach",
    memberLabel: "Member",
    mentorPortalEnabled: true,
  });
  queries.set("users.listAll", [{ id: "u1", email: "ada@example.com" }]);
  queries.set("userToProjects.listUsersForProject", [
    { _id: "a", userId: "u1", projectId: "t1", role: "coach" },
    { _id: "b", userId: "u2", projectId: "t1", role: "member" },
  ]);
});

describe("team People page", () => {
  it("lets a coach change roles and remove people, but not add anyone", () => {
    render(<UsersPageContent />);

    expect(screen.queryByRole("button", { name: "Add person" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(2);
    expect(screen.getAllByRole("combobox")).toHaveLength(2);
  });

  it("lets an organization admin add people", () => {
    state.organizationRole = "admin";
    render(<UsersPageContent />);

    fireEvent.click(screen.getByRole("button", { name: "Add person" }));
    expect(screen.getByTestId("add-form")).toBeTruthy();
  });

  it("lets an owner, and a site admin, add people", () => {
    state.organizationRole = "owner";
    const { unmount } = render(<UsersPageContent />);
    expect(screen.getByRole("button", { name: "Add person" })).toBeTruthy();
    unmount();

    state.organizationRole = "member";
    state.isSiteAdmin = true;
    render(<UsersPageContent />);
    expect(screen.getByRole("button", { name: "Add person" })).toBeTruthy();
  });

  it("shows no controls to someone who cannot manage the team", () => {
    queries.set("projects.canManage", false);
    render(<UsersPageContent />);

    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("uses the program's words for the roles", () => {
    queries.set("programs.settingsForTeam", {
      coachLabel: "Trainer",
      memberLabel: "Trainee",
      mentorPortalEnabled: true,
    });
    const { container } = render(<UsersPageContent />);

    // Text is split across elements, so look at the page's text as a whole.
    expect(container.textContent).toContain("Role: Trainer");
    expect(container.textContent).toContain("Role: Trainee");
    expect(container.textContent).toContain("Your role: Trainer");
    expect(screen.getAllByRole("option", { name: "Trainer" })).toHaveLength(2);
    expect(screen.getAllByRole("option", { name: "Trainee" })).toHaveLength(2);
    expect(screen.queryByText("Coach")).toBeNull();
  });

  it("says Coach and Member until the program has its own words", () => {
    queries.delete("programs.settingsForTeam");
    render(<UsersPageContent />);

    expect(screen.getAllByRole("option", { name: "Coach" })).toHaveLength(2);
    expect(screen.getAllByRole("option", { name: "Member" })).toHaveLength(2);
  });
});
