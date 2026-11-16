import type { FunctionReference } from "convex/server";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import type { PortalValue } from "../shared";
import { mondayOf } from "../admin/logs";
import { parsePeople } from "../admin/people";
import { PortalContext } from "../shared";
import { PortalHome } from "./home";
import { SessionLog } from "./session-log";
import { formatInZone } from "./support";

const { queries, submitMock, pushMock } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  submitMock: vi.fn(),
  pushMock: vi.fn(),
}));

vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) =>
    args === "skip" ? undefined : queries.get(getFunctionName(ref)),
  useMutation: () => submitMock,
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ sessionId: "s1" }),
  useRouter: () => ({ push: pushMock, replace: pushMock }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const portal: PortalValue = {
  projectId: "p1" as Id<"projects">,
  base: "/org/project/p1/mentor-portal",
  isAdmin: false,
  mentor: {
    id: "m1" as Id<"mentors">,
    name: "Maya Lee",
    mentorType: "soft_skills",
    timezone: null,
    remindersOff: false,
  },
};

const renderIn = (ui: React.ReactNode, value = portal) =>
  render(<PortalContext.Provider value={value}>{ui}</PortalContext.Provider>);

function fieldValue(label: string): string {
  const field = screen.getByLabelText(label);
  if (!(field instanceof HTMLTextAreaElement))
    throw new Error("not a textarea");
  return field.value;
}

const form = (overrides = {}) => ({
  assignmentId: "a1",
  subject: { kind: "individual", name: "Amira K.", members: [] },
  guideTitle: "Soft skills",
  sessionNumber: 3,
  scheduledDate: "2026-11-02",
  suggestedTopics: "Active listening",
  questions: [],
  log: null,
  followUpNote: "",
  followUpResolved: false,
  ...overrides,
});

beforeEach(() => {
  queries.clear();
  submitMock.mockReset().mockResolvedValue("log1");
  pushMock.mockReset();
  window.localStorage.clear();
});
afterEach(cleanup);

describe("mentor home", () => {
  const session = {
    id: "s1",
    assignmentId: "a1",
    subject: "Amira K.",
    guideTitle: "Soft skills",
    sessionNumber: 2,
    date: "2026-11-09",
    logged: false,
    overdue: false,
  };

  it("leads with unfinished onboarding", () => {
    queries.set("mentorPortal/assignments:myHome", {
      sessions: [session],
      assignments: [],
    });
    queries.set("mentorPortal/onboarding:myChecklist", {
      modules: [
        { id: "x", title: "Welcome", done: true },
        { id: "y", title: "Listening", done: false },
      ],
      done: 1,
      total: 2,
    });
    renderIn(<PortalHome />);
    expect(screen.getByText("1 of 2 modules done")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Continue: Listening" }),
    ).toBeTruthy();
  });

  it("then shows this week and what isn't logged", () => {
    queries.set("mentorPortal/assignments:myHome", {
      sessions: [
        session,
        { ...session, id: "s0", sessionNumber: 1, overdue: true },
      ],
      assignments: [],
    });
    queries.set("mentorPortal/onboarding:myChecklist", {
      modules: [],
      done: 0,
      total: 0,
    });
    renderIn(<PortalHome />);
    expect(screen.queryByText(/Finish your onboarding/)).toBeNull();
    expect(screen.getByText("Not logged yet")).toBeTruthy();
    expect(screen.getByText("This week")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Log session" })).toHaveLength(
      2,
    );
  });

  it("sends staff who aren't mentors to the sessions view", () => {
    renderIn(<PortalHome />, { ...portal, mentor: null, isAdmin: true });
    expect(pushMock).toHaveBeenCalledWith(
      "/org/project/p1/mentor-portal/admin/logs",
    );
  });
});

describe("session log", () => {
  const load = (overrides = {}) => {
    queries.set("mentorPortal/logs:form", form(overrides));
    renderIn(<SessionLog />);
  };

  it("pre-fills the guide's topic and asks for attendance", () => {
    load();
    expect(fieldValue("Topics covered")).toBe("Active listening");
    fireEvent.click(screen.getByRole("button", { name: "Submit log" }));
    expect(screen.getByRole("alert").textContent).toMatch(
      /held, missed or rescheduled/,
    );
    expect(submitMock).not.toHaveBeenCalled();
  });

  it("submits and clears the saved draft", async () => {
    load();
    fireEvent.click(screen.getByLabelText("Held"));
    fireEvent.click(screen.getByRole("button", { name: "Submit log" }));
    await waitFor(() => expect(pushMock).toHaveBeenCalled());
    expect(submitMock).toHaveBeenCalledWith(
      expect.objectContaining({
        attendance: "held",
        topics: "Active listening",
        followUpNote: "",
        sessionId: "s1",
      }),
    );
    expect(window.localStorage.getItem("mentor-log-draft:s1")).toBeNull();
  });

  it("keeps what was typed when the save fails", async () => {
    submitMock.mockRejectedValue(new Error("network"));
    load();
    fireEvent.click(screen.getByLabelText("Held"));
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Long notes" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit log" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toMatch(
        /kept on this device/,
      ),
    );
    cleanup();
    load();
    expect(fieldValue("Notes")).toBe("Long notes");
  });

  it("records who attended a group session", async () => {
    load({
      subject: {
        kind: "group",
        name: "Team Nile",
        members: [
          { id: "p1", label: "Dina H." },
          { id: "p2", label: "Eman T." },
        ],
      },
    });
    fireEvent.click(screen.getByLabelText("Held"));
    fireEvent.click(screen.getByLabelText("Eman T."));
    fireEvent.click(screen.getByRole("button", { name: "Submit log" }));
    await waitFor(() => expect(submitMock).toHaveBeenCalled());
    expect(submitMock.mock.calls[0]?.[0]).toMatchObject({
      memberAttendance: [
        { participantId: "p1", present: true },
        { participantId: "p2", present: false },
      ],
    });
  });

  it("needs a note when flagging", () => {
    load();
    fireEvent.click(screen.getByLabelText("Held"));
    fireEvent.click(screen.getByLabelText("Flag for staff follow-up"));
    fireEvent.click(screen.getByRole("button", { name: "Submit log" }));
    expect(screen.getByRole("alert").textContent).toMatch(/follow up on/);
  });

  it("is read-only after the edit window", () => {
    load({
      log: {
        date: "2026-11-02",
        attendance: "held",
        memberAttendance: [],
        topics: "T",
        notes: "N",
        answers: [],
        canEdit: false,
      },
    });
    expect(screen.queryByRole("button", { name: /Save changes/ })).toBeNull();
    expect(screen.getByText(/edited for 7 days/)).toBeTruthy();
  });

  it("says no access for someone else's session", () => {
    queries.set("mentorPortal/logs:form", null);
    renderIn(<SessionLog />);
    expect(screen.getByText(/don't have access/)).toBeTruthy();
  });
});

describe("helpers", () => {
  it.each([
    ["America/New_York", "9:00"],
    ["Asia/Dubai", "6:00"],
    ["Africa/Nairobi", "5:00"],
  ])("shows a check-in in %s", (zone, time) => {
    expect(formatInZone(Date.UTC(2026, 11, 1, 14, 0), zone)).toContain(time);
  });

  it("finds the Monday of a week", () => {
    expect(mondayOf("2026-11-09")).toBe("2026-11-09");
    expect(mondayOf("2026-11-15")).toBe("2026-11-09");
    expect(mondayOf("2026-11-16")).toBe("2026-11-16");
  });

  it("reads pasted mentees and rejects full surnames", () => {
    expect(parsePeople("Amira, K, Cohort 3\nBilal, S.").people).toEqual([
      { firstName: "Amira", lastInitial: "K", cohort: "Cohort 3" },
      { firstName: "Bilal", lastInitial: "S." },
    ]);
    expect(parsePeople("Amira, Khan").bad).toEqual(["Amira, Khan"]);
  });
});
