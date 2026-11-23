import type { Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { TrainingHub } from "./training-hub";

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
    mentorPortal: {
      trainingHub: {
        listModules: "hub.listModules",
        saveModule: "hub.saveModule",
        reorderModules: "hub.reorderModules",
        deleteModule: "hub.deleteModule",
        generateUploadUrl: "hub.generateUploadUrl",
      },
      policies: {
        listPolicies: "policies.listPolicies",
        savePolicy: "policies.savePolicy",
        deletePolicy: "policies.deletePolicy",
      },
      trainingAdmin: {
        submissions: "admin.submissions",
        reviewSubmission: "admin.reviewSubmission",
        attendanceSheet: "admin.attendanceSheet",
        markAttendance: "admin.markAttendance",
        insights: "admin.insights",
        readiness: "admin.readiness",
        setMilestone: "admin.setMilestone",
      },
    },
  },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@amaxa/ui/confirm-dialog", () => ({ confirmDialog }));

const programId = "p1" as Id<"programs">;
const module_ = (
  id: string,
  title: string,
  over: Record<string, unknown> = {},
) => ({
  _id: id,
  _creationTime: 1,
  programId,
  title,
  order: 1,
  tracks: ["soft_skills", "technical"],
  body: "text",
  ...over,
});

const called = (key: string) => mutations.get(key);

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
  queries.set("hub.listModules", [
    module_("m1", "Welcome", { order: 1 }),
    module_("m2", "Safety", { order: 2, tracks: ["technical"] }),
  ]);
});

describe("Training Hub", () => {
  it("shows a loading state, then the program's modules", () => {
    queries.delete("hub.listModules");
    const { container, unmount } = render(
      <TrainingHub programId={programId} />,
    );
    expect(
      container.querySelector('[data-slot="skeleton"], .animate-pulse'),
    ).not.toBeNull();
    unmount();

    queries.set("hub.listModules", [module_("m1", "Welcome")]);
    render(<TrainingHub programId={programId} />);
    expect(screen.getByRole("heading", { name: "Training Hub" })).toBeTruthy();
    expect(screen.getByText("Welcome")).toBeTruthy();
    expect(
      screen.getByText(/Shared by every team in this program/),
    ).toBeTruthy();
  });

  it("says when there are no modules yet", () => {
    queries.set("hub.listModules", []);
    render(<TrainingHub programId={programId} />);
    expect(screen.getByText("No sessions yet.")).toBeTruthy();
  });

  it("lists each module with who it is for, and marks retired ones", () => {
    queries.set("hub.listModules", [
      module_("m1", "Welcome"),
      module_("m2", "Old one", { retiredAt: 5, tracks: ["technical"] }),
    ]);
    render(<TrainingHub programId={programId} />);
    expect(screen.getByText("Soft skills, Technical")).toBeTruthy();
    expect(screen.getByText("Retired")).toBeTruthy();
  });

  it("reorders within the program", async () => {
    render(<TrainingHub programId={programId} />);
    fireEvent.click(screen.getByRole("button", { name: "Move Safety up" }));
    await waitFor(() =>
      expect(called("hub.reorderModules")).toHaveBeenCalledWith({
        programId,
        moduleIds: ["m2", "m1"],
      }),
    );
  });

  it("can't move the first module up or the last one down", () => {
    render(<TrainingHub programId={programId} />);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Move Welcome up" })
        .disabled,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>("button", {
        name: "Move Safety down",
      }).disabled,
    ).toBe(true);
  });

  it("asks before deleting, and says it cannot be undone", () => {
    render(<TrainingHub programId={programId} />);
    const [firstDelete] = screen.getAllByRole("button", { name: "Delete" });
    if (!firstDelete) throw new Error("no Delete button");
    fireEvent.click(firstDelete);

    expect(confirmDialog).toHaveBeenCalledTimes(1);
    expect(confirmDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        description:
          "Are you sure you want to delete this session? This cannot be reversed.",
        confirmText: "Delete",
        cancelText: "Cancel",
        variant: "destructive",
      }),
    );
    // Nothing is deleted until the person confirms.
    expect(called("hub.deleteModule")).not.toHaveBeenCalled();
  });

  it("deletes the module for good once confirmed, in this program", async () => {
    render(<TrainingHub programId={programId} />);
    // Welcome is the first row, Safety the second.
    const deletes = screen.getAllByRole("button", { name: "Delete" });
    const second = deletes[1];
    if (!second) throw new Error("expected two Delete buttons");
    fireEvent.click(second);

    const [{ onConfirm }] = confirmDialog.mock.calls[0] as [
      { onConfirm: () => Promise<void> },
    ];
    await onConfirm();
    expect(called("hub.deleteModule")).toHaveBeenCalledWith({
      programId,
      moduleId: "m2",
    });
  });

  it("reports a delete that is refused", async () => {
    mutations.set(
      "hub.deleteModule",
      vi.fn().mockRejectedValue(new Error("Module not found")),
    );
    render(<TrainingHub programId={programId} />);
    const [firstDelete] = screen.getAllByRole("button", { name: "Delete" });
    if (!firstDelete) throw new Error("no Delete button");
    fireEvent.click(firstDelete);
    const [{ onConfirm }] = confirmDialog.mock.calls[0] as [
      { onConfirm: () => Promise<void> },
    ];
    await onConfirm();
    expect(toast.error).toHaveBeenCalled();
  });

  it("no longer has Retire or Restore: Delete is the only way to remove a module", () => {
    queries.set("hub.listModules", [
      module_("m1", "Welcome"),
      module_("m2", "Old one", { retiredAt: 5 }),
    ]);
    render(<TrainingHub programId={programId} />);

    expect(screen.queryByRole("button", { name: "Retire" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
    // An old retired module can still be deleted.
    expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(2);
  });

  it("saves a new module to the program", async () => {
    render(<TrainingHub programId={programId} />);

    fireEvent.click(screen.getByRole("button", { name: "Add session" }));
    expect(screen.getByText("New session")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Mentoring basics" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save session" }));

    await waitFor(() =>
      expect(called("hub.saveModule")).toHaveBeenCalledWith(
        expect.objectContaining({ programId, title: "Mentoring basics" }),
      ),
    );
    // A new module is not an edit of an existing one.
    expect(called("hub.saveModule")?.mock.calls[0]?.[0]).not.toHaveProperty(
      "moduleId",
    );
  });

  it("opens a module for editing when its title is clicked, like the Edit button", () => {
    render(<TrainingHub programId={programId} />);

    fireEvent.click(screen.getByRole("button", { name: "Safety" }));
    expect(screen.getByText("Edit session")).toBeTruthy();
    // The second module's own values, not the first's.
    expect(screen.getByLabelText<HTMLInputElement>("Title").value).toBe(
      "Safety",
    );
  });

  it("does not list a module again below its own edit form", () => {
    render(<TrainingHub programId={programId} />);
    fireEvent.click(screen.getByRole("button", { name: "Welcome" }));

    // The form is open for Welcome, so Welcome's row is gone from the list...
    expect(screen.getByText("Edit session")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Welcome" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Move Welcome up" }),
    ).toBeNull();
    // ...while the other modules stay.
    expect(screen.getByRole("button", { name: "Safety" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(1);
  });

  it("brings the module back into the list when the edit is cancelled", () => {
    render(<TrainingHub programId={programId} />);
    fireEvent.click(screen.getByRole("button", { name: "Welcome" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Edit session")).toBeNull();
    expect(screen.getByRole("button", { name: "Welcome" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(2);
  });

  it("keeps every module listed while adding a new one", () => {
    render(<TrainingHub programId={programId} />);
    fireEvent.click(screen.getByRole("button", { name: "Add session" }));

    expect(screen.getByText("New session")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Welcome" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Safety" })).toBeTruthy();
  });

  it("makes each module's title its own edit link", () => {
    render(<TrainingHub programId={programId} />);
    expect(screen.getByRole("button", { name: "Welcome" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Safety" })).toBeTruthy();
  });

  it("edits an existing module of this program", async () => {
    render(<TrainingHub programId={programId} />);

    const [firstEdit] = screen.getAllByRole("button", { name: "Edit" });
    if (!firstEdit) throw new Error("no Edit button");
    fireEvent.click(firstEdit);
    expect(screen.getByText("Edit session")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Title").value).toBe(
      "Welcome",
    );
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Welcome, edited" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save session" }));

    await waitFor(() =>
      expect(called("hub.saveModule")).toHaveBeenCalledWith(
        expect.objectContaining({
          programId,
          moduleId: "m1",
          title: "Welcome, edited",
        }),
      ),
    );
  });

  it("shows the reason when a save is refused", async () => {
    mutations.set(
      "hub.saveModule",
      vi.fn().mockRejectedValue(new Error("Question 1 needs some text")),
    );
    render(<TrainingHub programId={programId} />);
    fireEvent.click(screen.getByRole("button", { name: "Add session" }));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "X" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save session" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });
});
