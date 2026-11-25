import { cleanup, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProjectPlan } from "./project-plan";

const { state } = vi.hoisted(() => ({
  state: { view: null as string | null, role: "coach" as string | null },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/team/t1/tasks",
  useSearchParams: () => ({ get: () => state.view }),
}));
vi.mock("./context", () => ({
  useDashboardContext: () => ({ project: { id: "t1" }, userRole: state.role }),
}));
vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({ workspace: { slug: "org" } }),
}));
vi.mock("./my-tasks/my-tasks", () => ({
  MyTasks: () => <div>my tasks page</div>,
}));
vi.mock("./tasks-flow/tasks-flow-content", () => ({
  TasksFlowContent: () => <div>team plan page</div>,
}));

beforeEach(() => {
  state.view = null;
  state.role = "coach";
});

describe("the project plan", () => {
  it("opens on the whole team's plan", () => {
    render(<ProjectPlan />);
    expect(screen.getByText("team plan page")).toBeTruthy();
    expect(screen.queryByText("my tasks page")).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "All tasks" })
        .getAttribute("aria-current"),
    ).toBe("page");
  });

  it("switches to just the person's own tasks", () => {
    state.view = "mine";
    render(<ProjectPlan />);
    expect(screen.getByText("my tasks page")).toBeTruthy();
    expect(screen.queryByText("team plan page")).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "My tasks" })
        .getAttribute("aria-current"),
    ).toBe("page");
  });

  it("the switch links keep you on the page, changing only the view", () => {
    render(<ProjectPlan />);
    expect(
      screen.getByRole("link", { name: "All tasks" }).getAttribute("href"),
    ).toBe("/org/team/t1/tasks");
    expect(
      screen.getByRole("link", { name: "My tasks" }).getAttribute("href"),
    ).toBe("/org/team/t1/tasks?view=mine");
  });

  it("treats any other view value as the whole plan", () => {
    state.view = "bogus";
    render(<ProjectPlan />);
    expect(screen.getByText("team plan page")).toBeTruthy();
  });

  it("coaches (mentors) can reach Guided setup from here, members cannot", () => {
    render(<ProjectPlan />);
    expect(
      screen.getByRole("link", { name: "Guided setup" }).getAttribute("href"),
    ).toBe("/org/team/t1/setup");
    cleanup();
    state.role = "member";
    render(<ProjectPlan />);
    expect(screen.queryByRole("link", { name: "Guided setup" })).toBeNull();
  });
});
