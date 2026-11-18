import type { Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { TeamPeopleDialog } from "./team-people-dialog";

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
    userToProjects: {
      listUsersForProject: "userToProjects.listUsersForProject",
      updateRole: "userToProjects.updateRole",
      remove: "userToProjects.remove",
    },
    users: { listAll: "users.listAll" },
  },
}));

vi.mock("sonner", () => ({ toast }));
vi.mock("@amaxa/ui/confirm-dialog", () => ({ confirmDialog }));
vi.mock("@/components/teams/add-user-form", () => ({
  AddUserForm: ({
    open,
    existingUserIds,
  }: {
    open: boolean;
    existingUserIds: string[];
  }) =>
    open ? <div data-testid="add-form">{existingUserIds.join(",")}</div> : null,
}));

const team = { projectId: "t1" as Id<"projects">, name: "Team Orca" };

const person = (userId: string, role: "coach" | "member") => ({
  _id: `utp_${userId}`,
  userId,
  projectId: team.projectId,
  role,
});

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
  queries.set("userToProjects.listUsersForProject", [
    person("u1", "coach"),
    person("u2", "member"),
    person("u3", "member"),
  ]);
  queries.set("users.listAll", [
    { id: "u1", email: "ada@example.com" },
    { id: "u2", email: "bo@example.com" },
  ]);
});

const open = (
  staffing?: { coachesNeeded: number; membersNeeded: number },
  labels?: { coachLabel: string; memberLabel: string },
) =>
  render(
    <TeamPeopleDialog
      workspaceSlug="naamal"
      team={team}
      staffing={staffing}
      labels={labels}
      onClose={vi.fn()}
    />,
  );

describe("TeamPeopleDialog", () => {
  it("renders nothing without a team", () => {
    render(
      <TeamPeopleDialog workspaceSlug="naamal" team={null} onClose={vi.fn()} />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names the people and counts coaches and members", () => {
    open();
    expect(screen.getByText("People on Team Orca")).toBeTruthy();
    expect(screen.getByText("1 coach and 2 members.")).toBeTruthy();
    expect(screen.getByText("ada@example.com")).toBeTruthy();
    expect(screen.getByText("bo@example.com")).toBeTruthy();
    // A person with no profile yet falls back to their id.
    expect(screen.getByText("u3")).toBeTruthy();
  });

  it("changes a role", async () => {
    open();
    fireEvent.change(screen.getByLabelText("Role of bo@example.com"), {
      target: { value: "coach" },
    });
    await waitFor(() =>
      expect(mutations.get("userToProjects.updateRole")).toHaveBeenCalledWith({
        userId: "u2",
        projectId: "t1",
        role: "coach",
      }),
    );
  });

  it("reports a role change that is refused", async () => {
    mutations.set(
      "userToProjects.updateRole",
      vi.fn().mockRejectedValue(new Error("Not allowed")),
    );
    open();
    fireEvent.change(screen.getByLabelText("Role of ada@example.com"), {
      target: { value: "member" },
    });
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Could not change the role: Not allowed",
      ),
    );
  });

  it("removes someone only after confirming", async () => {
    open();
    const removes = screen.getAllByRole("button", { name: "Remove" });
    const second = removes[1];
    if (!second) throw new Error("expected a second Remove button");
    fireEvent.click(second);

    expect(mutations.get("userToProjects.remove")).not.toHaveBeenCalled();
    const [{ description, onConfirm }] = confirmDialog.mock.calls[0] as [
      { description: string; onConfirm: () => Promise<void> },
    ];
    expect(description).toContain("bo@example.com");
    await onConfirm();
    expect(mutations.get("userToProjects.remove")).toHaveBeenCalledWith({
      userId: "u2",
      projectId: "t1",
    });
  });

  it("opens the add form, hiding people who are already on the team", () => {
    open();
    expect(screen.queryByTestId("add-form")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add person" }));
    expect(screen.getByTestId("add-form").textContent).toBe("u1,u2,u3");
  });

  it("says what the team still needs", () => {
    open({ coachesNeeded: 1, membersNeeded: 2 });
    expect(screen.getByText("Needs a coach and 2 members.")).toBeTruthy();
  });

  it("says nothing extra for a complete team", () => {
    open({ coachesNeeded: 0, membersNeeded: 0 });
    expect(screen.queryByText(/^Needs /)).toBeNull();
  });

  it("locks the only coach: they cannot be demoted or removed", () => {
    open();
    const role = screen.getByLabelText<HTMLSelectElement>(
      "Role of ada@example.com",
    );
    expect(role.disabled).toBe(true);
    expect(role.title).toMatch(/at least one coach/);
    const removes = screen.getAllByRole<HTMLButtonElement>("button", {
      name: "Remove",
    });
    expect(removes.map((b) => b.disabled)).toEqual([true, false, false]);
  });

  it("frees a coach once the team has another", () => {
    queries.set("userToProjects.listUsersForProject", [
      person("u1", "coach"),
      person("u2", "coach"),
      person("u3", "member"),
    ]);
    open();
    expect(
      screen.getByLabelText<HTMLSelectElement>("Role of ada@example.com")
        .disabled,
    ).toBe(false);
    expect(
      screen
        .getAllByRole<HTMLButtonElement>("button", { name: "Remove" })
        .map((b) => b.disabled),
    ).toEqual([false, false, false]);
  });

  it("uses the program's words in the role menus", () => {
    open(undefined, { coachLabel: "Trainer", memberLabel: "Trainee" });
    expect(screen.getAllByRole("option", { name: "Trainer" })).toHaveLength(3);
    expect(screen.getAllByRole("option", { name: "Trainee" })).toHaveLength(3);
    expect(screen.queryByRole("option", { name: "Coach" })).toBeNull();
  });

  it("says so when the team is empty", () => {
    queries.set("userToProjects.listUsersForProject", []);
    open();
    expect(screen.getByText("No one is on this team yet.")).toBeTruthy();
    expect(screen.getByText("0 coaches and 0 members.")).toBeTruthy();
  });
});
