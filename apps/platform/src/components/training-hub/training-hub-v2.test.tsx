import type { Mock } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
const called = (key: string) => mutations.get(key);
const lastCall = (key: string) =>
  called(key)?.mock.calls.at(-1)?.[0] as Record<string, unknown>;

const session = (
  id: string,
  title: string,
  over: Record<string, unknown> = {},
) => ({
  _id: id,
  _creationTime: 1,
  programId,
  title,
  order: 1,
  tracks: ["soft_skills"],
  body: "text",
  ...over,
});

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
  queries.set("hub.listModules", [session("m1", "Welcome")]);
  queries.set("policies.listPolicies", []);
});

/** Picks an option in a dropdown: open it, hover the option, press Enter. */
const choose = (label: string, option: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  const item = screen.getByRole("option", { name: option });
  fireEvent.mouseMove(item);
  fireEvent.keyDown(item, { key: "Enter" });
};

const openTab = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("tab", { name }));

describe("the tabs", () => {
  it("opens on Sessions, and shows how much homework is waiting", () => {
    queries.set("admin.submissions", [
      { id: "s1", status: "submitted" },
      { id: "s2", status: "reviewed" },
    ]);
    render(<TrainingHub programId={programId} />);
    expect(
      screen
        .getByRole("tab", { name: "Sessions" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByRole("tab", { name: "Homework (1)" })).toBeTruthy();
    expect(screen.getByText("Welcome")).toBeTruthy();
  });

  it("moves between the sections", () => {
    queries.set("admin.submissions", []);
    queries.set("admin.insights", []);
    queries.set("admin.readiness", []);
    render(<TrainingHub programId={programId} />);
    openTab("Homework");
    expect(
      screen.getByText("No homework has been submitted yet."),
    ).toBeTruthy();
    openTab("Policies");
    expect(screen.getByText("No policies yet.")).toBeTruthy();
    openTab("Insights");
    expect(screen.getByText("No sessions to report on yet.")).toBeTruthy();
    openTab("Readiness");
    expect(screen.getByText("No teams in this program yet.")).toBeTruthy();
    openTab("Sessions");
    expect(screen.getByText("Welcome")).toBeTruthy();
  });
});

describe("the session list", () => {
  it("summarises what each session asks of mentors", () => {
    queries.set("hub.listModules", [
      session("m1", "Meeting 1", {
        kind: "live",
        live: { startsAt: new Date(2026, 8, 20, 17, 0).getTime() },
        required: false,
        estimatedMinutes: 45,
        dueOffsetDays: -7,
        assignment: { instructions: "x", kind: "text" },
        quiz: [{ question: "Q", options: ["a", "b"], correctIndex: 0 }],
      }),
    ]);
    render(<TrainingHub programId={programId} />);
    const line = screen.getByText(/Optional/);
    expect(line.textContent).toContain("Live");
    expect(line.textContent).toContain("45 min");
    expect(line.textContent).toContain("Due 7 days before start");
    expect(line.textContent).toContain("Homework");
    expect(line.textContent).toContain("Knowledge check");
  });

  it("a fixed due date is shown as a date", () => {
    queries.set("hub.listModules", [
      session("m1", "A", { dueDate: "2026-09-01" }),
    ]);
    render(<TrainingHub programId={programId} />);
    expect(screen.getByText(/Due 2026-09-01/)).toBeTruthy();
  });

  it("only live sessions have an attendance sheet", () => {
    queries.set("hub.listModules", [
      session("m1", "Plain"),
      session("m2", "Call", { kind: "live", live: { startsAt: 1 } }),
    ]);
    render(<TrainingHub programId={programId} />);
    expect(screen.getAllByRole("button", { name: "Attendance" })).toHaveLength(
      1,
    );
  });
});

describe("attendance", () => {
  it("ticks a mentor as attending", async () => {
    queries.set("hub.listModules", [
      session("m2", "Call", { kind: "live", live: { startsAt: 1 } }),
    ]);
    queries.set("admin.attendanceSheet", {
      title: "Call",
      startsAt: 1,
      mentors: [
        {
          mentorId: "a",
          name: "Ann",
          teamName: "Team 1",
          attended: false,
          watchedRecording: false,
        },
        {
          mentorId: "b",
          name: "Ben",
          teamName: "Team 2",
          attended: true,
          watchedRecording: false,
        },
      ],
    });
    render(<TrainingHub programId={programId} />);
    fireEvent.click(screen.getByRole("button", { name: "Attendance" }));
    expect(screen.getByLabelText<HTMLInputElement>(/Ben/).checked).toBe(true);
    fireEvent.click(screen.getByLabelText(/Ann/));
    await waitFor(() =>
      expect(called("admin.markAttendance")).toHaveBeenCalledWith({
        programId,
        moduleId: "m2",
        mentorId: "a",
        attended: true,
      }),
    );
  });
});

describe("the session form", () => {
  const open = () => {
    render(<TrainingHub programId={programId} />);
    fireEvent.click(screen.getByRole("button", { name: "Add session" }));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "New one" },
    });
  };

  it("hides live details until the session is live", () => {
    open();
    expect(screen.queryByLabelText("Join link")).toBeNull();
    choose("Type of session", "Live session");
    expect(screen.getByLabelText("Join link")).toBeTruthy();
    expect(screen.getByLabelText("Starts")).toBeTruthy();
  });

  it("asks for homework instructions only when the session has homework", () => {
    open();
    expect(screen.queryByLabelText("Instructions")).toBeNull();
    fireEvent.click(screen.getByLabelText("This session has homework"));
    expect(screen.getByLabelText("Instructions")).toBeTruthy();
  });

  it("saves homework, a sign-off, resources and a deadline with the session", async () => {
    open();
    fireEvent.click(screen.getByLabelText("This session has homework"));
    fireEvent.change(screen.getByLabelText("Instructions"), {
      target: { value: "Draw it" },
    });
    fireEvent.change(screen.getByLabelText(/Statement to sign/), {
      target: { value: "I agree" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add a resource" }));
    fireEvent.change(screen.getByLabelText("Resource 1 label"), {
      target: { value: "Slides" },
    });
    fireEvent.change(screen.getByLabelText("Resource 1 link"), {
      target: { value: "https://f.com/x" },
    });
    fireEvent.change(screen.getByLabelText("Takes about (minutes)"), {
      target: { value: "25" },
    });
    fireEvent.click(screen.getByLabelText("Required"));
    fireEvent.click(screen.getByRole("button", { name: "Save session" }));

    await waitFor(() => expect(called("hub.saveModule")).toHaveBeenCalled());
    expect(lastCall("hub.saveModule")).toMatchObject({
      programId,
      title: "New one",
      assignment: { instructions: "Draw it", kind: "text" },
      signOffStatement: "I agree",
      resources: [{ label: "Slides", url: "https://f.com/x" }],
      estimatedMinutes: 25,
      required: false,
    });
  });

  it("offers a deadline as a date or as days from the start", async () => {
    open();
    choose("Deadline", "Days from program start");
    fireEvent.change(screen.getByLabelText("Days from program start"), {
      target: { value: "-7" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save session" }));
    await waitFor(() => expect(called("hub.saveModule")).toHaveBeenCalled());
    expect(lastCall("hub.saveModule")).toMatchObject({ dueOffsetDays: -7 });
    expect(lastCall("hub.saveModule")).not.toHaveProperty("dueDate");
  });

  it("builds a multiple-answer question with an explanation and a pass mark", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Add a question" }));
    choose("Kind of question 1", "Several correct answers");
    fireEvent.change(screen.getByLabelText("Question 1"), {
      target: { value: "Which?" },
    });
    fireEvent.change(screen.getByLabelText(/Answers for question 1/), {
      target: { value: "a\nb\nc" },
    });
    fireEvent.click(screen.getByLabelText("a"));
    fireEvent.click(screen.getByLabelText("c"));
    fireEvent.change(screen.getByLabelText(/Explanation for question 1/), {
      target: { value: "because" },
    });
    fireEvent.change(screen.getByLabelText(/Pass mark/), {
      target: { value: "80" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save session" }));
    await waitFor(() => expect(called("hub.saveModule")).toHaveBeenCalled());
    expect(lastCall("hub.saveModule")).toMatchObject({
      passMarkPercent: 80,
      quiz: [
        {
          question: "Which?",
          type: "multi",
          options: ["a", "b", "c"],
          correctIndexes: [0, 2],
          explanation: "because",
        },
      ],
    });
  });

  it("lists the program's policies to attach", async () => {
    queries.set("policies.listPolicies", [
      {
        _id: "pol1",
        title: "Safeguarding",
        body: "b",
        version: 1,
        acknowledged: 0,
        mentors: 0,
      },
    ]);
    open();
    fireEvent.click(screen.getByLabelText("Safeguarding"));
    fireEvent.click(screen.getByRole("button", { name: "Save session" }));
    await waitFor(() => expect(called("hub.saveModule")).toHaveBeenCalled());
    expect(lastCall("hub.saveModule")).toMatchObject({ policyIds: ["pol1"] });
  });

  it("an existing session opens with everything it had", () => {
    queries.set("hub.listModules", [
      session("m1", "Full", {
        kind: "live",
        live: {
          startsAt: new Date(2026, 8, 20, 17, 0).getTime(),
          joinUrl: "https://z.us/1",
        },
        assignment: { instructions: "Do it", kind: "link" },
        signOffStatement: "I agree",
        passMarkPercent: 70,
        quiz: [{ question: "Q", options: ["a", "b"], correctIndex: 1 }],
        resources: [{ label: "Deck", url: "https://f.com/1" }],
      }),
    ]);
    render(<TrainingHub programId={programId} />);
    fireEvent.click(screen.getByRole("button", { name: "Full" }));
    expect(screen.getByLabelText<HTMLInputElement>("Join link").value).toBe(
      "https://z.us/1",
    );
    expect(screen.getByLabelText<HTMLInputElement>("Starts").value).toBe(
      "2026-09-20T17:00",
    );
    expect(
      screen.getByLabelText<HTMLTextAreaElement>("Instructions").value,
    ).toBe("Do it");
    expect(
      screen.getByLabelText<HTMLTextAreaElement>(/Statement to sign/).value,
    ).toBe("I agree");
    expect(
      screen.getByLabelText<HTMLInputElement>("Resource 1 label").value,
    ).toBe("Deck");
    expect(screen.getByLabelText<HTMLInputElement>(/Pass mark/).value).toBe(
      "70",
    );
  });
});

describe("policies", () => {
  const policy = {
    _id: "pol1",
    title: "Safeguarding",
    body: "Original text",
    version: 2,
    acknowledged: 3,
    mentors: 5,
  };

  it("shows who has acknowledged the current version", () => {
    queries.set("policies.listPolicies", [policy]);
    render(<TrainingHub programId={programId} />);
    openTab("Policies");
    expect(screen.getByText("Safeguarding")).toBeTruthy();
    expect(screen.getByText(/3 of 5 mentors have acknowledged/)).toBeTruthy();
    expect(screen.getByText("Version 2")).toBeTruthy();
  });

  it("creates a policy", async () => {
    render(<TrainingHub programId={programId} />);
    openTab("Policies");
    fireEvent.click(screen.getByRole("button", { name: "Add policy" }));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Data" },
    });
    fireEvent.change(screen.getByLabelText("Text"), {
      target: { value: "Keep it safe" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save policy" }));
    await waitFor(() =>
      expect(called("policies.savePolicy")).toHaveBeenCalledWith({
        programId,
        title: "Data",
        body: "Keep it safe",
      }),
    );
  });

  it("asks what changed, and warns that everyone is asked again, only when the text changes", async () => {
    queries.set("policies.listPolicies", [policy]);
    render(<TrainingHub programId={programId} />);
    openTab("Policies");
    fireEvent.click(screen.getByRole("button", { name: "Safeguarding" }));
    expect(screen.queryByLabelText(/What changed/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Text"), {
      target: { value: "New text" },
    });
    expect(
      screen.getByText(/asks every mentor to acknowledge this policy again/),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/What changed/), {
      target: { value: "Added a rule" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save policy" }));
    await waitFor(() =>
      expect(called("policies.savePolicy")).toHaveBeenCalledWith({
        programId,
        policyId: "pol1",
        title: "Safeguarding",
        body: "New text",
        changeNote: "Added a rule",
      }),
    );
  });

  it("asks before deleting", async () => {
    queries.set("policies.listPolicies", [policy]);
    render(<TrainingHub programId={programId} />);
    openTab("Policies");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(confirmDialog).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
    expect(called("policies.deletePolicy")).not.toHaveBeenCalled();
    const [{ onConfirm }] = confirmDialog.mock.calls[0] as [
      { onConfirm: () => Promise<void> },
    ];
    await onConfirm();
    expect(called("policies.deletePolicy")).toHaveBeenCalledWith({
      programId,
      policyId: "pol1",
    });
  });
});

describe("homework review", () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: "s1",
    moduleId: "m1",
    moduleTitle: "Chain homework",
    mentorName: "Maya",
    teamName: "Team 1",
    kind: "text",
    text: "My chain is A then B",
    url: null,
    fileName: null,
    fileUrl: null,
    status: "submitted",
    feedback: null,
    submittedAt: 1,
    reviewedAt: null,
    ...over,
  });

  it("shows the work with who handed it in", () => {
    queries.set("admin.submissions", [row()]);
    render(<TrainingHub programId={programId} />);
    openTab(/Homework/);
    expect(screen.getByText("My chain is A then B")).toBeTruthy();
    expect(screen.getByText(/Team 1 · Chain homework/)).toBeTruthy();
    expect(screen.getByText("Waiting for review")).toBeTruthy();
  });

  it("approves, optionally with feedback", async () => {
    queries.set("admin.submissions", [row()]);
    render(<TrainingHub programId={programId} />);
    openTab(/Homework/);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(called("admin.reviewSubmission")).toHaveBeenCalledWith({
        programId,
        submissionId: "s1",
        status: "reviewed",
      }),
    );
  });

  it("asks for changes with the feedback written", async () => {
    queries.set("admin.submissions", [row()]);
    render(<TrainingHub programId={programId} />);
    openTab(/Homework/);
    fireEvent.change(screen.getByLabelText("Feedback for Maya"), {
      target: { value: "Add buffers" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ask for changes" }));
    await waitFor(() =>
      expect(called("admin.reviewSubmission")).toHaveBeenCalledWith({
        programId,
        submissionId: "s1",
        status: "needs_changes",
        feedback: "Add buffers",
      }),
    );
  });

  it("links a file or a link submission", () => {
    queries.set("admin.submissions", [
      row({ text: null, fileUrl: "https://files/x", fileName: "chain.pdf" }),
      row({ id: "s2", text: null, url: "https://docs.google.com/d/1" }),
    ]);
    render(<TrainingHub programId={programId} />);
    openTab(/Homework/);
    expect(
      screen.getByRole("link", { name: "chain.pdf" }).getAttribute("href"),
    ).toBe("https://files/x");
    expect(
      screen.getByRole("link", { name: "https://docs.google.com/d/1" }),
    ).toBeTruthy();
  });
});

describe("insights", () => {
  it("reports finished, rating, pass rate, most missed questions and comments", () => {
    queries.set("admin.insights", [
      {
        moduleId: "m1",
        title: "Quiz session",
        mentors: 4,
        completed: 3,
        overdue: 1,
        ratingAverage: 4.5,
        ratingCount: 2,
        comments: [{ rating: 5, comment: "Great" }],
        attempts: 6,
        passRate: 0.5,
        questions: [
          { number: 1, question: "Easy one", missRate: 0 },
          { number: 2, question: "Hard one", missRate: 0.75 },
        ],
        homeworkSubmitted: 3,
        homeworkAwaitingReview: 2,
      },
    ]);
    render(<TrainingHub programId={programId} />);
    openTab("Insights");
    expect(screen.getByText("3 of 4 mentors")).toBeTruthy();
    expect(screen.getByText("1 mentors")).toBeTruthy();
    expect(screen.getByText("4.5 out of 5 (2)")).toBeTruthy();
    expect(screen.getByText("50% of 6 tries")).toBeTruthy();
    expect(screen.getByText("Hard one (75% missed)")).toBeTruthy();
    expect(screen.queryByText(/Easy one/)).toBeNull();
    expect(screen.getByText("5/5: Great")).toBeTruthy();
    expect(screen.getByText(/3 handed in, 2 waiting for review/)).toBeTruthy();
  });
});

describe("readiness", () => {
  const team = (name: string, states: string[], behind: number) => ({
    projectId: `${name}-id`,
    teamName: name,
    mentors: 2,
    behind,
    items: [
      {
        key: "training",
        label: "Mentors trained",
        state: states[0],
        detail: "1 of 2 mentors finished the required sessions",
      },
      {
        key: "chain",
        label: "Critical chain built",
        state: states[1],
        detail: "Not built yet (needs 3 linked tasks)",
      },
      {
        key: "minutes",
        label: "Weekly minutes submitted",
        state: states[2],
        detail: "x",
      },
      {
        key: "contract",
        label: "Contract signed",
        state: states[3],
        detail: "Not marked as signed",
      },
    ],
  });

  it("says how many teams are behind and shows each check", () => {
    queries.set("admin.readiness", [
      team("Team 1", ["done", "behind", "pending", "pending"], 1),
      team("Team 2", ["done", "done", "done", "done"], 0),
    ]);
    render(<TrainingHub programId={programId} />);
    openTab("Readiness");
    expect(screen.getByText("1 of 2 teams is behind.")).toBeTruthy();
    expect(screen.getAllByText("Behind")).toHaveLength(1);
    expect(screen.getAllByText("Done").length).toBe(5);
  });

  it("says when no team is behind", () => {
    queries.set("admin.readiness", [
      team("Team 2", ["done", "done", "done", "done"], 0),
    ]);
    render(<TrainingHub programId={programId} />);
    openTab("Readiness");
    expect(screen.getByText("No team is behind.")).toBeTruthy();
  });

  it("marks a contract signed, and unmarks it", async () => {
    queries.set("admin.readiness", [
      team("Team 1", ["pending", "pending", "pending", "pending"], 0),
      team("Team 2", ["pending", "pending", "pending", "done"], 0),
    ]);
    render(<TrainingHub programId={programId} />);
    openTab("Readiness");
    fireEvent.click(
      screen.getByRole("button", { name: "Mark Team 1 contract as signed" }),
    );
    await waitFor(() =>
      expect(called("admin.setMilestone")).toHaveBeenCalledWith({
        programId,
        projectId: "Team 1-id",
        key: "contract_signed",
        done: true,
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Unmark Team 2 contract as signed" }),
    );
    await waitFor(() =>
      expect(called("admin.setMilestone")).toHaveBeenLastCalledWith({
        programId,
        projectId: "Team 2-id",
        key: "contract_signed",
        done: false,
      }),
    );
    expect(
      within(document.body).queryAllByRole("button", {
        name: /contract as signed/,
      }),
    ).toHaveLength(2);
  });
});
