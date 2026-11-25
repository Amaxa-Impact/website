import type { Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { ProgramSettingsDialog } from "./program-settings-dialog";

const { mutations, toast } = vi.hoisted(() => ({
  mutations: new Map<string, Mock>(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("convex/react", () => ({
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
  api: { programs: { update: "programs.update" } },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/templates/template-selector", () => ({
  blankTemplateValue: "blank",
  TemplateSelector: ({
    value,
    onValueChange,
  }: {
    value: string;
    onValueChange: (value: string) => void;
  }) => (
    <div>
      <span data-testid="template">{value}</span>
      <button type="button" onClick={() => onValueChange("tmpl9")}>
        choose template
      </button>
      <button type="button" onClick={() => onValueChange("blank")}>
        choose blank
      </button>
    </div>
  ),
}));

const programId = "p1" as Id<"programs">;
const defaults = {
  bufferMethod: "half" as const,
  safeRatio: 1.5,
  mentorPortalEnabled: true,
  coachLabel: "Coach",
  memberLabel: "Member",
  homeLabel: "Home",
  planLabel: "Project Plan",
  hubLabel: "Mentor Hub",
};

const renderDialog = (settings: Record<string, unknown> = {}) => {
  const onOpenChange = vi.fn();
  render(
    <ProgramSettingsDialog
      workspaceSlug="naamal"
      programId={programId}
      settings={{ ...defaults, ...settings }}
      open
      onOpenChange={onOpenChange}
    />,
  );
  return onOpenChange;
};

const update = () => mutations.get("programs.update");

beforeEach(() => {
  mutations.clear();
  vi.clearAllMocks();
});

describe("ProgramSettingsDialog", () => {
  it("starts from the program's current settings", () => {
    renderDialog({
      bufferMethod: "rss",
      safeRatio: 2,
      mentorPortalEnabled: false,
      coachLabel: "Trainer",
      memberLabel: "Trainee",
      defaultTemplateId: "tmpl1",
    });

    expect(
      screen.getByLabelText<HTMLSelectElement>("Buffer method").value,
    ).toBe("rss");
    expect(screen.getByLabelText<HTMLInputElement>("Safe ratio").value).toBe(
      "2",
    );
    expect(
      screen.getByLabelText<HTMLInputElement>("Coach is called").value,
    ).toBe("Trainer");
    expect(
      screen.getByLabelText<HTMLInputElement>("Member is called").value,
    ).toBe("Trainee");
    expect(screen.getByRole<HTMLInputElement>("checkbox").checked).toBe(false);
    expect(screen.getByTestId("template").textContent).toBe("tmpl1");
  });

  it("saving without changes stores nothing, so the program keeps following the defaults", async () => {
    const onOpenChange = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() =>
      expect(update()).toHaveBeenCalledWith({
        programId,
        settings: { defaultTemplateId: undefined },
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Settings saved");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("stores the changes, and only those", async () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Buffer method"), {
      target: { value: "rss" },
    });
    fireEvent.change(screen.getByLabelText("Safe ratio"), {
      target: { value: "2.5" },
    });
    fireEvent.change(screen.getByLabelText("Coach is called"), {
      target: { value: "Trainer" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "choose template" }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() =>
      expect(update()).toHaveBeenCalledWith({
        programId,
        settings: {
          bufferMethod: "rss",
          safeRatio: 2.5,
          mentorPortalEnabled: false,
          coachLabel: "Trainer",
          defaultTemplateId: "tmpl9",
        },
      }),
    );
  });

  it("renames the sidebar items", async () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Project Plan is called"), {
      target: { value: "Sprint Board" },
    });
    fireEvent.change(screen.getByLabelText("Mentor Hub is called"), {
      target: { value: "Training" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() =>
      expect(update()).toHaveBeenCalledWith({
        programId,
        settings: { planLabel: "Sprint Board", hubLabel: "Training" },
      }),
    );
  });

  it("clears the default template when Blank is chosen", async () => {
    renderDialog({ defaultTemplateId: "tmpl1" });
    fireEvent.click(screen.getByRole("button", { name: "choose blank" }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() =>
      expect(update()).toHaveBeenCalledWith({
        programId,
        settings: { defaultTemplateId: undefined },
      }),
    );
  });

  it("explains a bad safe ratio and does not save", async () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Safe ratio"), {
      target: { value: "0.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText(/safe ratio must be a number/)).toBeTruthy();
    expect(update()).not.toHaveBeenCalled();
  });

  it("explains labels that are too long", async () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Member is called"), {
      target: { value: "x".repeat(31) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText(/30 characters or fewer/)).toBeTruthy();
    expect(update()).not.toHaveBeenCalled();
  });

  it("resets everything to the defaults", async () => {
    const onOpenChange = renderDialog({ safeRatio: 3, coachLabel: "Trainer" });
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));

    await waitFor(() =>
      expect(update()).toHaveBeenCalledWith({
        programId,
        settings: { defaultTemplateId: undefined },
      }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("reports a failed save and stays open", async () => {
    mutations.set(
      "programs.update",
      vi.fn().mockRejectedValue(new Error("Nope")),
    );
    const onOpenChange = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nope"));
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
