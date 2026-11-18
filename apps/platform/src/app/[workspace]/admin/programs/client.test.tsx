import type { Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { ProgramsClient } from "./client";

const { queries, mutations, toast } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutations: new Map<string, Mock>(),
  toast: { success: vi.fn(), error: vi.fn() },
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
        "listByWorkspace",
        "create",
        "update",
        "remove",
      ]),
    },
  };
});

vi.mock("sonner", () => ({ toast }));

vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({
    workspace: { id: "ws1", name: "Naamal", slug: "naamal" },
  }),
}));

// Render menus open so items can be clicked without pointer-event plumbing.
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

const confirmDialog = vi.hoisted(() => vi.fn());
vi.mock("@amaxa/ui/confirm-dialog", () => ({ confirmDialog }));

const program = (over: Record<string, unknown> = {}) => ({
  _id: "p1" as Id<"programs">,
  _creationTime: 1,
  workspaceId: "ws1" as Id<"workspaces">,
  name: "AWS training",
  status: "active",
  createdBy: "u",
  createdAt: 1,
  ...over,
});

const row = (
  over: Record<string, unknown> = {},
  teamCount = 2,
  incompleteTeamCount = 0,
) => ({
  program: program(over),
  resolvedSettings: {},
  teamCount,
  incompleteTeamCount,
});

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
});

describe("ProgramsClient", () => {
  it("lists programs with team counts, dates and badges", () => {
    queries.set("programs.listByWorkspace", [
      row(
        {
          startDate: "2026-01-05",
          endDate: "2026-03-20",
          description: "Spring",
        },
        2,
      ),
      row({ _id: "p2", name: "Default program", isDefault: true }, 1),
      row({ _id: "p3", name: "Old cohort", status: "archived" }, 0),
    ]);
    render(<ProgramsClient workspaceSlug="naamal" />);

    expect(
      screen.getByRole("link", { name: "AWS training" }).getAttribute("href"),
    ).toBe("/naamal/admin/programs/p1");
    expect(screen.getByText("2 teams")).toBeTruthy();
    expect(screen.getByText("1 team")).toBeTruthy();
    expect(screen.getByText("5 Jan 2026 to 20 Mar 2026")).toBeTruthy();
    expect(screen.getByText("Default")).toBeTruthy();
    expect(screen.getByText("Archived")).toBeTruthy();
  });

  it("flags programs that have incomplete teams", () => {
    queries.set("programs.listByWorkspace", [
      row({}, 3, 2),
      row({ _id: "p2", name: "Complete one" }, 2, 0),
    ]);
    render(<ProgramsClient workspaceSlug="naamal" />);

    expect(screen.getByText("2 incomplete")).toBeTruthy();
    expect(screen.queryByText("0 incomplete")).toBeNull();
    expect(screen.getAllByText(/incomplete/)).toHaveLength(1);
  });

  it("shows a loading state, then an empty state", () => {
    const { rerender } = render(<ProgramsClient workspaceSlug="naamal" />);
    expect(screen.getByText("Loading programs...")).toBeTruthy();

    queries.set("programs.listByWorkspace", []);
    rerender(<ProgramsClient workspaceSlug="naamal" />);
    expect(screen.getByText(/No programs yet/)).toBeTruthy();
  });

  it("refuses to create a program without a name", async () => {
    queries.set("programs.listByWorkspace", []);
    render(<ProgramsClient workspaceSlug="naamal" />);

    fireEvent.click(screen.getByRole("button", { name: /New program/ }));
    fireEvent.click(screen.getByRole("button", { name: "Create program" }));

    expect(await screen.findByText("A program needs a name")).toBeTruthy();
    expect(mutations.get("programs.create")).not.toHaveBeenCalled();
  });

  it("creates a program, and the next New program starts empty", async () => {
    queries.set("programs.listByWorkspace", []);
    render(<ProgramsClient workspaceSlug="naamal" />);

    fireEvent.click(screen.getByRole("button", { name: /New program/ }));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "  High school cohort " },
    });
    fireEvent.change(screen.getByLabelText("Starts"), {
      target: { value: "2026-09-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create program" }));

    await waitFor(() =>
      expect(mutations.get("programs.create")).toHaveBeenCalledWith({
        workspaceSlug: "naamal",
        name: "High school cohort",
        description: undefined,
        startDate: "2026-09-01",
        endDate: undefined,
      }),
    );
    await waitFor(() => expect(screen.queryByLabelText("Name")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: /New program/ }));
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("");
    expect(screen.getByLabelText<HTMLInputElement>("Starts").value).toBe("");
  });

  it("explains an end date before the start date", async () => {
    queries.set("programs.listByWorkspace", []);
    render(<ProgramsClient workspaceSlug="naamal" />);

    fireEvent.click(screen.getByRole("button", { name: /New program/ }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "X" } });
    fireEvent.change(screen.getByLabelText("Starts"), {
      target: { value: "2026-03-20" },
    });
    fireEvent.change(screen.getByLabelText("Ends"), {
      target: { value: "2026-01-05" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create program" }));

    expect(await screen.findByText(/end date can't be before/)).toBeTruthy();
    expect(mutations.get("programs.create")).not.toHaveBeenCalled();
  });

  it("edits a program, clearing fields that were emptied", async () => {
    queries.set("programs.listByWorkspace", [
      row({ description: "Spring", startDate: "2026-01-05" }, 1),
    ]);
    render(<ProgramsClient workspaceSlug="naamal" />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe(
      "AWS training",
    );
    fireEvent.change(screen.getByLabelText("Starts"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(mutations.get("programs.update")).toHaveBeenCalledWith({
        programId: "p1",
        name: "AWS training",
        description: "Spring",
        startDate: null,
        endDate: null,
      }),
    );
  });

  it("archives an active program and restores an archived one", async () => {
    queries.set("programs.listByWorkspace", [
      row({}, 1),
      row({ _id: "p2", name: "Old", status: "archived" }, 1),
    ]);
    render(<ProgramsClient workspaceSlug="naamal" />);

    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));

    await waitFor(() => {
      const update = mutations.get("programs.update");
      expect(update).toHaveBeenCalledWith({
        programId: "p1",
        status: "archived",
      });
      expect(update).toHaveBeenCalledWith({
        programId: "p2",
        status: "active",
      });
    });
  });

  it("only offers Delete for a program with no teams", () => {
    queries.set("programs.listByWorkspace", [
      row({}, 3),
      row({ _id: "p2", name: "Empty" }, 0),
    ]);
    render(<ProgramsClient workspaceSlug="naamal" />);

    const deletes = screen.getAllByRole("button", { name: "Delete" });
    expect(deletes).toHaveLength(1);
    const [firstDelete] = deletes;
    if (!firstDelete) throw new Error("no delete button");
    fireEvent.click(firstDelete);
    expect(confirmDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Delete program",
        variant: "destructive",
      }),
    );
  });
});
