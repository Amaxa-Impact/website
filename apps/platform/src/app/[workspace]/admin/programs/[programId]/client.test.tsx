import type { Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { ProgramDetailClient } from "./client";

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

vi.mock("@amaxa/backend/_generated/api", () => {
  const leaf = (group: string, names: string[]) =>
    Object.fromEntries(names.map((n) => [n, `${group}.${n}`]));
  return {
    api: {
      programs: leaf("programs", [
        "get",
        "listTeams",
        "listByWorkspace",
        "update",
        "create",
        "assignProject",
      ]),
      projects: leaf("projects", ["create", "createFromTemplate", "remove"]),
      users: leaf("users", ["listAll"]),
    },
  };
});

vi.mock("sonner", () => ({ toast }));
vi.mock("@amaxa/ui/confirm-dialog", () => ({ confirmDialog }));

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

// A plain stand-in for the select, so a choice is one click.
vi.mock("@amaxa/ui/select", async () => {
  const React = await import("react");
  const Ctx = React.createContext<(value: string | null) => void>(
    () => undefined,
  );
  return {
    Select: ({
      children,
      onValueChange,
    }: {
      children: React.ReactNode;
      onValueChange: (value: string | null) => void;
    }) => <Ctx.Provider value={onValueChange}>{children}</Ctx.Provider>,
    SelectTrigger: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    SelectValue: ({ children }: { children: React.ReactNode }) => (
      <span>{children}</span>
    ),
    SelectContent: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    SelectItem: ({
      children,
      value,
    }: {
      children: React.ReactNode;
      value: string;
    }) => {
      const choose = React.useContext(Ctx);
      return <button onClick={() => choose(value)}>{children}</button>;
    },
  };
});

// A plain stand-in for the person picker.
vi.mock("@/components/user-dropdown", () => ({
  getUserDisplayName: (user: { email?: string; id: string }) =>
    user.email ?? user.id,
  UserDropdown: ({
    users,
    onValueChange,
  }: {
    users: { id: string; email?: string }[];
    onValueChange: (id: string) => void;
  }) => (
    <div>
      {users.map((user) => (
        <button
          type="button"
          key={user.id}
          onClick={() => onValueChange(user.id)}
        >
          pick {user.email}
        </button>
      ))}
    </div>
  ),
}));

// The template picker and the people dialog have their own tests.
vi.mock("@/components/templates/template-selector", () => ({
  blankTemplateValue: "blank",
  TemplateSelector: ({ value }: { value: string }) => (
    <div data-testid="template">{value}</div>
  ),
}));
vi.mock("@/components/program-structure/program-structure", () => ({
  ProgramStructure: ({ programId }: { programId: string }) => (
    <section aria-label="structure">Program Structure for {programId}</section>
  ),
}));
vi.mock("../_components/team-people-dialog", () => ({
  TeamPeopleDialog: ({
    team,
    staffing,
    labels,
  }: {
    team: { name: string } | null;
    staffing?: { coachesNeeded: number };
    labels?: { coachLabel: string };
  }) =>
    team ? (
      <div data-testid="people-dialog">
        {team.name}:{staffing?.coachesNeeded}:{labels?.coachLabel}
      </div>
    ) : null,
}));

const programId = "p1" as Id<"programs">;

const summary = (
  program: Record<string, unknown> = {},
  settings: Record<string, unknown> = {},
) => ({
  program: {
    _id: programId,
    _creationTime: 1,
    workspaceId: "ws1",
    name: "AWS training",
    status: "active",
    createdBy: "u",
    createdAt: 1,
    ...program,
  },
  resolvedSettings: settings,
  teamCount: 2,
});

const team = (over: Record<string, unknown> = {}) => ({
  projectId: "t1" as Id<"projects">,
  name: "Team Orca",
  description: "Fundraiser",
  coachCount: 1,
  memberCount: 3,
  staffing: { coachesNeeded: 0, membersNeeded: 0, complete: true },
  people: [],
  ...over,
});

const renderPage = () =>
  render(<ProgramDetailClient workspaceSlug="naamal" programId={programId} />);

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
  queries.set("users.listAll", [{ id: "u1", email: "ada@example.com" }]);
  queries.set(
    "programs.get",
    summary({ description: "Spring cohort" }, { coachLabel: "Trainer" }),
  );
  queries.set("programs.listTeams", [team()]);
  queries.set("programs.listByWorkspace", [
    { program: summary().program, resolvedSettings: {}, teamCount: 1 },
    {
      program: summary({ _id: "p2", name: "University" }).program,
      resolvedSettings: {},
      teamCount: 0,
    },
    {
      program: summary({ _id: "p3", name: "Old", status: "archived" }).program,
      resolvedSettings: {},
      teamCount: 0,
    },
  ]);
});

describe("ProgramDetailClient", () => {
  it("has the Program Structure section under the list of teams", () => {
    renderPage();
    const structure = screen.getByText(/Program Structure for/);
    const teamRow = screen.getByRole("link", { name: "Team Orca" });
    expect(
      teamRow.compareDocumentPosition(structure) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows the program and its teams with coach and member counts", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "AWS training" })).toBeTruthy();
    expect(screen.getByText(/Spring cohort/)).toBeTruthy();
    const link = screen.getByRole("link", { name: "Team Orca" });
    expect(link.getAttribute("href")).toBe("/naamal/team/t1");
    const row = link.closest("tr");
    expect(row?.textContent).toContain("1");
    expect(row?.textContent).toContain("3");
    expect(
      screen.getByRole("link", { name: /All programs/ }).getAttribute("href"),
    ).toBe("/naamal/admin/programs");
  });

  it("waits for the program, and for its teams", () => {
    queries.delete("programs.get");
    const { unmount } = renderPage();
    expect(screen.getByText("Loading...")).toBeTruthy();
    unmount();

    queries.set("programs.get", summary());
    queries.delete("programs.listTeams");
    renderPage();
    expect(screen.getByText("Loading teams...")).toBeTruthy();
  });

  it("explains an empty program", () => {
    queries.set("programs.listTeams", []);
    renderPage();
    expect(screen.getByText(/No teams yet/)).toBeTruthy();
  });

  it("creates a team inside this program", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: /New team/ }));
    fireEvent.change(screen.getByLabelText("Team name"), {
      target: { value: " Team Narwhal " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));

    await waitFor(() =>
      expect(mutations.get("projects.create")).toHaveBeenCalledWith({
        workspaceSlug: "naamal",
        programId,
        name: "Team Narwhal",
        description: "",
        coachUserIds: undefined,
      }),
    );
    expect(mutations.get("projects.createFromTemplate")).not.toHaveBeenCalled();
  });

  it("can start the team with a coach", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: /New team/ }));
    fireEvent.change(screen.getByLabelText("Team name"), {
      target: { value: "Team Narwhal" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "pick ada@example.com" }),
    );
    expect(
      screen.getByText("ada@example.com will coach this team."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));

    await waitFor(() =>
      expect(mutations.get("projects.create")).toHaveBeenCalledWith(
        expect.objectContaining({ coachUserIds: ["u1"] }),
      ),
    );
  });

  it("explains that coaches and members can be added later", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /New team/ }));
    expect(screen.getByText(/at least one coach and two members/)).toBeTruthy();
  });

  it("opens the program's settings", () => {
    renderPage();
    expect(screen.queryByText("Program settings")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByText("Program settings")).toBeTruthy();
  });

  it("flags a team that is short of people, and says what it needs", () => {
    queries.set("programs.listTeams", [
      team(),
      team({
        projectId: "t2",
        name: "Thin team",
        staffing: { coachesNeeded: 1, membersNeeded: 1, complete: false },
      }),
    ]);
    renderPage();

    const badge = screen.getByText("Needs a coach and 1 member");
    expect(badge.closest("tr")?.textContent).toContain("Thin team");
    expect(screen.getAllByText(/^Needs /)).toHaveLength(1);
    // A complete team gets no badge at all, not even an empty one.
    const complete = screen
      .getByRole("link", { name: "Team Orca" })
      .closest("tr");
    expect(complete?.querySelector('[class*="text-destructive"]')).toBeNull();
  });

  it("hands the team's staffing to the people dialog", () => {
    queries.set("programs.listTeams", [
      team({
        staffing: { coachesNeeded: 1, membersNeeded: 0, complete: false },
      }),
    ]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Manage people" }));
    expect(screen.getByTestId("people-dialog").textContent).toBe(
      "Team Orca:1:Trainer",
    );
  });

  it("starts from the program's default template", async () => {
    queries.set("programs.get", summary({}, { defaultTemplateId: "tmpl1" }));
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: /New team/ }));
    expect(screen.getByTestId("template").textContent).toBe("tmpl1");
    fireEvent.change(screen.getByLabelText("Team name"), {
      target: { value: "Team Narwhal" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "pick ada@example.com" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));

    await waitFor(() =>
      expect(mutations.get("projects.createFromTemplate")).toHaveBeenCalledWith(
        expect.objectContaining({
          programId,
          templateId: "tmpl1",
          name: "Team Narwhal",
          coachUserIds: ["u1"],
        }),
      ),
    );
    expect(mutations.get("projects.create")).not.toHaveBeenCalled();
  });

  it("will not create a team without a name", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /New team/ }));
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));
    expect(toast.error).toHaveBeenCalledWith("A team needs a name");
    expect(mutations.get("projects.create")).not.toHaveBeenCalled();
  });

  it("does not offer new teams in an archived program", () => {
    queries.set("programs.get", summary({ status: "archived" }));
    renderPage();
    expect(screen.queryByRole("button", { name: /New team/ })).toBeNull();
    expect(screen.getAllByText("Archived").length).toBeGreaterThan(0);
  });

  it("opens the people dialog for the chosen team", () => {
    queries.set("programs.listTeams", [
      team(),
      team({ projectId: "t2", name: "Team Narwhal" }),
    ]);
    renderPage();

    const manage = screen.getAllByRole("button", { name: "Manage people" });
    const narwhal = manage[1];
    if (!narwhal) throw new Error("expected two teams");
    fireEvent.click(narwhal);
    expect(screen.getByTestId("people-dialog").textContent).toBe(
      "Team Narwhal:0:Trainer",
    );
  });

  it("opens the move dialog with nothing chosen yet", () => {
    renderPage();

    fireEvent.click(
      screen.getByRole("button", { name: "Move to another program" }),
    );
    expect(screen.getByText("Choose a program")).toBeTruthy();
    const move = screen.getByRole("button", { name: "Move team" });
    expect((move as HTMLButtonElement).disabled).toBe(true);
  });

  it("moves a team to the program that was chosen", async () => {
    renderPage();

    fireEvent.click(
      screen.getByRole("button", { name: "Move to another program" }),
    );
    // Only other, active programs are offered.
    expect(screen.queryByRole("button", { name: "AWS training" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Old" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "University" }));
    fireEvent.click(screen.getByRole("button", { name: "Move team" }));

    await waitFor(() =>
      expect(mutations.get("programs.assignProject")).toHaveBeenCalledWith({
        projectId: "t1",
        programId: "p2",
      }),
    );
    expect(toast.success).toHaveBeenCalledWith('Moved "Team Orca"');
  });

  it("says so when there is no other program to move to", () => {
    queries.set("programs.listByWorkspace", [
      { program: summary().program, resolvedSettings: {}, teamCount: 1 },
    ]);
    renderPage();

    fireEvent.click(
      screen.getByRole("button", { name: "Move to another program" }),
    );
    expect(screen.getByText(/no other active program/)).toBeTruthy();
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
      workspaceSlug: "naamal",
    });
  });
});
