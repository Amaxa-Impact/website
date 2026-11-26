import type { FunctionReference } from "convex/server";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { MemberSessions } from "./member-sessions";

const { queries } = vi.hoisted(() => ({ queries: new Map<string, unknown>() }));
vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">) =>
    queries.get(getFunctionName(ref)),
}));

const SHARED = "mentorPortal/programSessions:sharedForTeam";
const projectId = "p1" as Id<"projects">;
const item = (n: number, body: string) => ({
  id: `s${n}`,
  number: n,
  title: `Session ${n}`,
  sharedContent: { body, fileUrl: null },
});

beforeEach(() => queries.clear());
afterEach(cleanup);

describe("a team member's sessions", () => {
  it("shows nothing while loading, and nothing when no session has anything for everyone", () => {
    const { container } = render(<MemberSessions projectId={projectId} />);
    expect(container.textContent).toBe("");
    cleanup();
    queries.set(SHARED, {
      labels: { session: "Session", sessions: "Sessions" },
      sessions: [],
    });
    const empty = render(<MemberSessions projectId={projectId} />);
    expect(empty.container.textContent).toBe("");
  });

  it("is headed with the program's own word, and lists the sessions in order", () => {
    queries.set(SHARED, {
      labels: { session: "Meeting", sessions: "Meetings" },
      sessions: [item(1, "Welcome"), item(3, "Wrap up")],
    });
    render(<MemberSessions projectId={projectId} />);
    expect(screen.getByRole("heading", { name: "Meetings" })).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      ["1Session 1", "3Session 3"],
    );
  });

  it("opens one session at a time to show what is shared", () => {
    queries.set(SHARED, {
      labels: { session: "Session", sessions: "Sessions" },
      sessions: [item(1, "Welcome text"), item(2, "Second text")],
    });
    render(<MemberSessions projectId={projectId} />);
    expect(screen.queryByText("Welcome text")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Session 1/ }));
    expect(screen.getByText("Welcome text")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Session 2/ }));
    expect(screen.queryByText("Welcome text")).toBeNull();
    expect(screen.getByText("Second text")).toBeTruthy();
  });
});
