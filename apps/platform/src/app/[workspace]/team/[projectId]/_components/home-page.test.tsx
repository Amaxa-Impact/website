import type { FunctionReference } from "convex/server";
import { cleanup, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HomePage } from "./home-page";

const { queries } = vi.hoisted(() => ({ queries: new Map<string, unknown>() }));

vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">) =>
    queries.get(getFunctionName(ref)),
  usePreloadedQuery: () => ({
    allTasks: [],
    userTasks: [],
    totalAll: 0,
    totalUser: 0,
  }),
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ workspace: "amaxa" }),
}));
vi.mock("@/components/dashboard/context", () => ({
  useDashboardContext: () => ({ project: { id: "p1", name: "Team 1" } }),
}));
vi.mock("@/components/dashboard/task-status-chart", () => ({
  TaskStatusChart: ({ title }: { title: string }) => <div>chart {title}</div>,
}));
vi.mock("@/components/dashboard/tasks-table", () => ({
  TasksTable: () => <div>tasks table</div>,
}));
vi.mock("@/components/program-sessions/member-sessions", () => ({
  MemberSessions: () => <div>member sessions</div>,
}));
vi.mock("@/components/mentor-portal/mentor/support", () => ({
  Support: () => <div>support section</div>,
}));
vi.mock("@/components/mentor-portal/mentor/training-home", () => ({
  TrainingHome: ({ base, projectId }: { base: string; projectId: string }) => (
    <div>
      training hub {projectId} {base}
    </div>
  ),
}));

const ACCESS = "mentorPortal/mentors:access";
const render_ = () => render(<HomePage statusCountsPrefetched={{} as never} />);

beforeEach(() => queries.clear());
afterEach(cleanup);

describe("the team's Home", () => {
  it("shows neither the dashboard nor the hub while it finds out who is looking", () => {
    render_();
    expect(screen.queryByText("Team dashboard")).toBeNull();
    expect(screen.queryByText(/training hub/)).toBeNull();
  });

  it("is the training hub for a mentor before the program starts", () => {
    queries.set(ACCESS, {
      isAdmin: false,
      mentor: { id: "m1" },
      trainingFirst: true,
    });
    render_();
    expect(
      screen.getByText("training hub p1 /amaxa/team/p1/mentor-portal"),
    ).toBeTruthy();
    expect(screen.queryByText("Team dashboard")).toBeNull();
    expect(screen.queryByText("tasks table")).toBeNull();
  });

  it("is the team dashboard once the program has started", () => {
    queries.set(ACCESS, {
      isAdmin: false,
      mentor: { id: "m1" },
      trainingFirst: false,
    });
    render_();
    expect(screen.getByText("Team dashboard")).toBeTruthy();
    expect(screen.getByText("tasks table")).toBeTruthy();
    expect(screen.queryByText(/training hub/)).toBeNull();
  });

  it("shows a mentor their support (check-ins and channels) under the dashboard, once training is done", () => {
    queries.set(ACCESS, {
      isAdmin: false,
      mentor: { id: "m1", timezone: null },
      trainingFirst: false,
    });
    render_();
    expect(screen.getByText("tasks table")).toBeTruthy();
    expect(screen.getByText("support section")).toBeTruthy();
  });

  it("shows team members the program's shared sessions, and coaches not (they have them in the Mentor Hub)", () => {
    queries.set(ACCESS, { isAdmin: false, mentor: null, trainingFirst: false });
    render_();
    expect(screen.getByText("member sessions")).toBeTruthy();
    cleanup();
    queries.set(ACCESS, {
      isAdmin: false,
      mentor: { id: "m1", timezone: null },
      trainingFirst: false,
    });
    render_();
    expect(screen.queryByText("member sessions")).toBeNull();
  });

  it("does not show support to people who are not mentors", () => {
    queries.set(ACCESS, { isAdmin: false, mentor: null, trainingFirst: false });
    render_();
    expect(screen.queryByText("support section")).toBeNull();
  });

  it("does not show support while the training hub is Home", () => {
    queries.set(ACCESS, {
      isAdmin: false,
      mentor: { id: "m1", timezone: null },
      trainingFirst: true,
    });
    render_();
    expect(screen.queryByText("support section")).toBeNull();
  });

  it("is always the dashboard for staff", () => {
    queries.set(ACCESS, { isAdmin: true, mentor: null, trainingFirst: false });
    render_();
    expect(screen.getByText("Team dashboard")).toBeTruthy();
  });

  it("is the dashboard for a team member who is not a mentor, and when access is unknown", () => {
    queries.set(ACCESS, { isAdmin: false, mentor: null, trainingFirst: false });
    render_();
    expect(screen.getByText("Team dashboard")).toBeTruthy();
    cleanup();
    queries.set(ACCESS, null);
    render_();
    expect(screen.getByText("Team dashboard")).toBeTruthy();
  });
});
