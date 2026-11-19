import type { Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { TeamsClient } from "./client";

const { queries, mutations, toast, confirmDialog } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutations: new Map<string, Mock>(),
  toast: { success: vi.fn(), error: vi.fn() },
  confirmDialog: vi.fn(),
}));

vi.mock("convex/react", () => ({
  useQuery: (key: string) => queries.get(key),
  useMutation: (key: string) => {
    let fn = mutations.get(key);
    if (!fn) {
      fn = vi.fn().mockResolvedValue(null);
      mutations.set(key, fn);
    }
    return fn;
  },
}));
vi.mock("@amaxa/backend/_generated/api", () => ({
  api: {
    programs: { listAllTeams: "programs.listAllTeams" },
    projects: {
      create: "projects.create",
      createFromTemplate: "projects.createFromTemplate",
      remove: "projects.remove",
    },
    users: { listAll: "users.listAll" },
  },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@amaxa/ui/confirm-dialog", () => ({ confirmDialog }));
vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({
    workspace: { id: "ws1", name: "Program: Fall Cohort", slug: "team-orca" },
  }),
}));
vi.mock("@amaxa/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownMenuTrigger: () => null,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownMenuItem: ({
    children,
    onClick,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
  }) => <button onClick={onClick}>{children}</button>,
}));
vi.mock("@/components/templates/template-selector", () => ({
  blankTemplateValue: "blank",
  TemplateSelector: ({ value }: { value: string }) => (
    <div data-testid="template">{value}</div>
  ),
}));
vi.mock("@/components/user-dropdown", () => ({
  getUserDisplayName: (user: { email?: string; id: string }) =>
    user.email ?? user.id,
  UserDropdown: () => <div />,
}));
vi.mock("../programs/_components/team-people-dialog", () => ({
  TeamPeopleDialog: ({
    team,
    staffing,
  }: {
    team: { name: string } | null;
    staffing?: { coachesNeeded: number };
  }) =>
    team ? (
      <div data-testid="people-dialog">
        {team.name}:{staffing?.coachesNeeded}
      </div>
    ) : null,
}));

const team = (over: Record<string, unknown> = {}) => ({
  projectId: "t1" as Id<"projects">,
  name: "Orca Fundraiser",
  description: "Raise money",
  coachCount: 1,
  memberCount: 3,
  staffing: { coachesNeeded: 0, membersNeeded: 0, complete: true },
  people: [],
  ...over,
});

const renderPage = () => render(<TeamsClient workspaceSlug="team-orca" />);

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
  queries.set("programs.listAllTeams", [team()]);
  queries.set("users.listAll", []);
});

describe("Teams page", () => {
  it("lists the program's teams with coach and member counts", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "Teams" })).toBeTruthy();
    expect(screen.getByText("The teams in Program: Fall Cohort.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Orca Fundraiser" });
    expect(link.getAttribute("href")).toBe("/team-orca/team/t1");
    const row = link.closest("tr");
    expect(row?.textContent).toContain("1");
    expect(row?.textContent).toContain("3");
  });

  it("shows a loading state, then an empty one", () => {
    queries.delete("programs.listAllTeams");
    const { unmount } = renderPage();
    expect(screen.getByText("Loading teams...")).toBeTruthy();
    unmount();

    queries.set("programs.listAllTeams", []);
    renderPage();
    expect(screen.getByText(/No teams yet/)).toBeTruthy();
  });

  it("flags only the teams that are short of people", () => {
    queries.set("programs.listAllTeams", [
      team(),
      team({
        projectId: "t2",
        name: "Thin team",
        staffing: { coachesNeeded: 1, membersNeeded: 2, complete: false },
      }),
    ]);
    renderPage();

    const badge = screen.getByText("Needs a coach and 2 members");
    expect(badge.closest("tr")?.textContent).toContain("Thin team");
    expect(screen.getAllByText(/^Needs /)).toHaveLength(1);
    // A complete team gets no badge at all, not even an empty one.
    const complete = screen
      .getByRole("link", { name: "Orca Fundraiser" })
      .closest("tr");
    expect(complete?.querySelector('[class*="text-destructive"]')).toBeNull();
  });

  it("creates a team without naming an inner program", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: /New team/ }));
    fireEvent.change(screen.getByLabelText("Team name"), {
      target: { value: " Team Narwhal " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));

    await waitFor(() =>
      expect(mutations.get("projects.create")).toHaveBeenCalledWith({
        workspaceSlug: "team-orca",
        programId: undefined,
        name: "Team Narwhal",
        description: "",
        coachUserIds: undefined,
      }),
    );
  });

  it("opens the people dialog for the chosen team, with what it needs", () => {
    queries.set("programs.listAllTeams", [
      team(),
      team({
        projectId: "t2",
        name: "Thin team",
        staffing: { coachesNeeded: 1, membersNeeded: 0, complete: false },
      }),
    ]);
    renderPage();

    const manage = screen.getAllByRole("button", { name: "Manage people" });
    const second = manage[1];
    if (!second) throw new Error("expected two teams");
    fireEvent.click(second);
    expect(screen.getByTestId("people-dialog").textContent).toBe("Thin team:1");
  });

  it("deletes a team only after confirming", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(mutations.get("projects.remove")).not.toHaveBeenCalled();
    expect(confirmDialog).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Delete team", variant: "destructive" }),
    );

    const [{ onConfirm }] = confirmDialog.mock.calls[0] as [
      { onConfirm: () => Promise<void> },
    ];
    await onConfirm();
    expect(mutations.get("projects.remove")).toHaveBeenCalledWith({
      projectId: "t1",
      workspaceSlug: "team-orca",
    });
  });

  it("has no program level: no program names, no move, no program settings", () => {
    const { container } = renderPage();
    expect(
      screen.queryByRole("button", { name: "Move to another program" }),
    ).toBeNull();
    expect(container.textContent).not.toContain("Programs");
  });
});
