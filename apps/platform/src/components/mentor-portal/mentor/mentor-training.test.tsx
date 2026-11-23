import type { FunctionReference } from "convex/server";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import type { PortalValue } from "../shared";
import { PortalContext } from "../shared";
import { ModuleView } from "./onboarding";
import { TrainingHome } from "./training-home";

const { queries, mutations } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutations: new Map<string, ReturnType<typeof vi.fn>>(),
}));

vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) =>
    args === "skip" ? undefined : queries.get(getFunctionName(ref)),
  useMutation: (ref: FunctionReference<"mutation">) => {
    const name = getFunctionName(ref);
    let fn = mutations.get(name);
    if (!fn) {
      fn = vi.fn().mockResolvedValue(null);
      mutations.set(name, fn);
    }
    return fn;
  },
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ moduleId: "mod1" }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const projectId = "p1" as Id<"projects">;
const base = "/org/team/p1/mentor-portal";
const portal: PortalValue = {
  projectId,
  base,
  isAdmin: false,
  mentor: {
    id: "m1" as Id<"mentors">,
    name: "Maya Lee",
    mentorType: "soft_skills",
    timezone: null,
    remindersOff: false,
  },
};

const CHECKLIST = "mentorPortal/onboarding:myChecklist";
const POLICIES = "mentorPortal/policies:myPolicies";
const READINESS = "mentorPortal/readiness:myReadiness";
const MODULE = "mentorPortal/onboarding:getModule";
const mutation = (name: string) => mutations.get(name);

const row = (over: Record<string, unknown> = {}) => ({
  id: "x",
  title: "Welcome",
  done: false,
  hasCheck: false,
  isRecording: false,
  kind: "self_paced",
  required: true,
  estimatedMinutes: null,
  dueDate: null,
  overdue: false,
  locked: false,
  blockedBy: null,
  startsAt: null,
  joinUrl: null,
  missing: [],
  homework: null,
  ...over,
});

const checklist = (
  modules: ReturnType<typeof row>[],
  over: Record<string, unknown> = {},
) => ({
  modules,
  done: modules.filter((m) => m.done).length,
  total: modules.length,
  requiredDone: modules.filter((m) => m.required && m.done).length,
  requiredTotal: modules.filter((m) => m.required).length,
  overdueCount: modules.filter((m) => m.overdue).length,
  nextUpId: null,
  nextUpTitle: null,
  programStart: null,
  daysToStart: null,
  ...over,
});

const readiness = {
  mentors: 1,
  behind: 0,
  items: [
    {
      key: "training",
      label: "Mentors trained",
      state: "pending",
      detail: "0 of 1 mentors finished the required sessions",
    },
    {
      key: "chain",
      label: "Critical chain built",
      state: "behind",
      detail: "Not built yet (needs 3 linked tasks)",
    },
    {
      key: "minutes",
      label: "Weekly minutes submitted",
      state: "pending",
      detail: "Starts when the program does",
    },
    {
      key: "contract",
      label: "Contract signed",
      state: "pending",
      detail: "Not marked as signed",
    },
  ],
};

beforeEach(() => {
  queries.clear();
  mutations.clear();
  queries.set(POLICIES, { policies: [], needsAcknowledgement: 0 });
  queries.set(READINESS, readiness);
});
afterEach(cleanup);

const parentOf = (element: HTMLElement) => {
  const parent = element.parentElement;
  if (!parent) throw new Error("no parent element");
  return parent;
};

const home = () => render(<TrainingHome base={base} projectId={projectId} />);

describe("the training hub", () => {
  it("says when nothing has been published", () => {
    queries.set(CHECKLIST, checklist([]));
    home();
    expect(
      screen.getByText("No training has been published yet."),
    ).toBeTruthy();
  });

  it("counts down to the program start", () => {
    queries.set(CHECKLIST, checklist([row()], { daysToStart: 15 }));
    home();
    expect(screen.getByText(/starts in 15 days/)).toBeTruthy();
    cleanup();
    queries.set(CHECKLIST, checklist([row()], { daysToStart: 1 }));
    home();
    expect(screen.getByText(/starts in 1 day\./)).toBeTruthy();
  });

  it("shows required progress and what to do next", () => {
    queries.set(
      CHECKLIST,
      checklist(
        [
          row({ id: "a", title: "Done one", done: true }),
          row({ id: "b", title: "Listening" }),
        ],
        { nextUpId: "b", nextUpTitle: "Listening" },
      ),
    );
    home();
    expect(screen.getByText("1 of 2 required sessions done")).toBeTruthy();
    expect(screen.getByText("Next up:")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Continue" }).getAttribute("href"),
    ).toBe(`${base}/onboarding/b`);
  });

  it("warns how many sessions are overdue, and tags them", () => {
    queries.set(
      CHECKLIST,
      checklist([row({ dueDate: "2026-11-01", overdue: true })]),
    );
    home();
    expect(screen.getByRole("alert").textContent).toContain(
      "1 session is overdue.",
    );
    expect(screen.getByText("Overdue")).toBeTruthy();
    expect(screen.getByText(/was due/)).toBeTruthy();
  });

  it("shows the next live session with its join link, not one that has passed or is done", () => {
    const soon = Date.now() + 86_400_000;
    queries.set(
      CHECKLIST,
      checklist([
        row({
          id: "past",
          title: "Old call",
          kind: "live",
          startsAt: Date.now() - 86_400_000,
          joinUrl: "https://zoom.us/old",
        }),
        row({
          id: "done",
          title: "Done call",
          kind: "live",
          startsAt: soon,
          done: true,
          joinUrl: "https://zoom.us/done",
        }),
        row({
          id: "next",
          title: "Meeting 1",
          kind: "live",
          startsAt: soon,
          joinUrl: "https://zoom.us/j/1",
        }),
      ]),
    );
    home();
    const section = parentOf(screen.getByText("Next live session:"));
    expect(section.textContent).toContain("Meeting 1");
    expect(
      screen.getByRole("link", { name: "Join link" }).getAttribute("href"),
    ).toBe("https://zoom.us/j/1");
    expect(screen.getAllByRole("link", { name: "Join link" })).toHaveLength(1);
  });

  it("groups sessions as required and optional", () => {
    queries.set(
      CHECKLIST,
      checklist([
        row({ id: "a", title: "Must do" }),
        row({ id: "b", title: "Nice to have", required: false }),
      ]),
    );
    home();
    const required = parentOf(
      screen.getByRole("heading", {
        name: "Required",
      }),
    );
    const optional = parentOf(
      screen.getByRole("heading", {
        name: "Optional",
      }),
    );
    expect(within(required).getByText("Must do")).toBeTruthy();
    expect(within(optional).getByText("Nice to have")).toBeTruthy();
  });

  it("links open sessions, and shows a locked one without a link, saying why", () => {
    queries.set(
      CHECKLIST,
      checklist([
        row({ id: "a", title: "First" }),
        row({ id: "b", title: "Second", locked: true, blockedBy: "First" }),
      ]),
    );
    home();
    expect(
      screen.getByRole("link", { name: /First/ }).getAttribute("href"),
    ).toBe(`${base}/onboarding/a`);
    expect(screen.queryByRole("link", { name: /Second/ })).toBeNull();
    expect(screen.getByText(/Locked: finish "First" first/)).toBeTruthy();
  });

  it("says what is still to do on a session, and the state of homework", () => {
    queries.set(
      CHECKLIST,
      checklist([
        row({
          missing: ["submit the homework", "sign off"],
          homework: "needs_changes",
          estimatedMinutes: 20,
        }),
      ]),
    );
    home();
    expect(
      screen.getByText(/To do: submit the homework, sign off/),
    ).toBeTruthy();
    expect(screen.getByText("Changes asked for on your homework")).toBeTruthy();
    expect(screen.getByText("About 20 min")).toBeTruthy();
  });

  it("shows a finished session as done with nothing left to do", () => {
    queries.set(CHECKLIST, checklist([row({ done: true, missing: [] })]));
    home();
    expect(screen.getByLabelText("Done")).toBeTruthy();
    expect(screen.queryByText(/To do:/)).toBeNull();
  });
});

describe("policies on the hub", () => {
  it("asks again for a policy that changed, with what changed", async () => {
    queries.set(CHECKLIST, checklist([row()]));
    queries.set(POLICIES, {
      needsAcknowledgement: 1,
      policies: [
        {
          id: "pol1",
          title: "Safeguarding",
          body: "Never be alone with a mentee.",
          version: 2,
          changeNote: "Meet in public",
          acknowledgedVersion: 1,
          needsAcknowledgement: true,
          sessions: ["Rules"],
        },
        {
          id: "pol2",
          title: "Already done",
          body: "x",
          version: 1,
          changeNote: null,
          acknowledgedVersion: 1,
          needsAcknowledgement: false,
          sessions: [],
        },
      ],
    });
    home();
    expect(screen.getByRole("status").textContent).toContain(
      "This policy changed: Meet in public",
    );
    expect(screen.getByText("Never be alone with a mentee.")).toBeTruthy();
    expect(screen.queryByText("Already done")).toBeNull();
    fireEvent.change(screen.getByLabelText("Type your name to acknowledge"), {
      target: { value: "Maya Lee" },
    });
    fireEvent.click(screen.getByRole("button", { name: "I acknowledge" }));
    await waitFor(() =>
      expect(
        mutation("mentorPortal/policies:acknowledge"),
      ).toHaveBeenCalledWith({
        projectId,
        policyId: "pol1",
        typedName: "Maya Lee",
      }),
    );
  });

  it("a first-time policy is not described as changed", () => {
    queries.set(CHECKLIST, checklist([row()]));
    queries.set(POLICIES, {
      needsAcknowledgement: 1,
      policies: [
        {
          id: "pol1",
          title: "Data",
          body: "b",
          version: 1,
          changeNote: null,
          acknowledgedVersion: null,
          needsAcknowledgement: true,
          sessions: [],
        },
      ],
    });
    home();
    expect(screen.queryByText(/This policy changed/)).toBeNull();
    expect(screen.getByText("Policies to acknowledge")).toBeTruthy();
  });

  it("shows no policy section when there is nothing to acknowledge", () => {
    queries.set(CHECKLIST, checklist([row()]));
    home();
    expect(screen.queryByText("Policies to acknowledge")).toBeNull();
  });
});

describe("team readiness on the hub", () => {
  it("shows the team's checks, and lets a mentor mark the contract signed", async () => {
    queries.set(CHECKLIST, checklist([row()]));
    home();
    expect(screen.getByText("Is your team ready?")).toBeTruthy();
    expect(screen.getByText("Critical chain built")).toBeTruthy();
    expect(screen.getByText("Behind")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Mark contract as signed" }),
    );
    await waitFor(() =>
      expect(
        mutation("mentorPortal/readiness:markContractSigned"),
      ).toHaveBeenCalledWith({
        projectId,
        done: true,
      }),
    );
  });

  it("offers to unmark a contract that is signed", async () => {
    queries.set(CHECKLIST, checklist([row()]));
    queries.set(READINESS, {
      ...readiness,
      items: readiness.items.map((i) =>
        i.key === "contract" ? { ...i, state: "done" } : i,
      ),
    });
    home();
    fireEvent.click(
      screen.getByRole("button", { name: "Unmark contract as signed" }),
    );
    await waitFor(() =>
      expect(
        mutation("mentorPortal/readiness:markContractSigned"),
      ).toHaveBeenCalledWith({
        projectId,
        done: false,
      }),
    );
  });
});

// ---------------------------------------------------------------------------

const view = (over: Record<string, unknown> = {}) => ({
  id: "mod1",
  title: "Meeting 1",
  locked: false,
  blockedBy: null,
  kind: "self_paced",
  required: true,
  estimatedMinutes: null,
  dueDate: null,
  overdue: false,
  missing: [],
  body: null,
  videoUrl: null,
  isRecording: false,
  linkUrl: null,
  fileName: null,
  fileUrl: null,
  resources: [],
  live: null,
  quiz: [],
  passMarkPercent: null,
  attempts: 0,
  assignment: null,
  submission: null,
  policies: [],
  signOffStatement: null,
  signedOff: null,
  attendance: { attended: false, watchedRecording: false },
  feedback: null,
  completedAt: null,
  quizScore: null,
  quizTotal: null,
  ...over,
});

const session = (over: Record<string, unknown> = {}) => {
  queries.set(MODULE, view(over));
  return render(
    <PortalContext.Provider value={portal}>
      <ModuleView />
    </PortalContext.Provider>,
  );
};

describe("a session", () => {
  it("a locked one shows only why", () => {
    session({ locked: true, blockedBy: "Welcome", body: "secret" });
    expect(screen.getByText(/Finish "Welcome" first/)).toBeTruthy();
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.queryByRole("button", { name: "Mark complete" })).toBeNull();
  });

  it("goes back to the training page", () => {
    session();
    expect(
      screen
        .getByRole("link", { name: "Back to your training" })
        .getAttribute("href"),
    ).toBe(`${base}/onboarding`);
  });

  it("shows formatted text, resources and the time estimate and deadline", () => {
    session({
      body: "# Before you start\n- read the guide\n[ ] bring a laptop",
      resources: [{ label: "Slides", url: "https://figma.com/deck" }],
      estimatedMinutes: 45,
      required: false,
      dueDate: "2026-12-01",
    });
    expect(
      screen.getByRole("heading", { name: "Before you start" }),
    ).toBeTruthy();
    expect(screen.getByText("read the guide")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Slides/ }).getAttribute("href"),
    ).toBe("https://figma.com/deck");
    expect(screen.getByText("About 45 min")).toBeTruthy();
    expect(screen.getByText("Optional")).toBeTruthy();
    expect(screen.getByText(/Due/)).toBeTruthy();
  });

  it("a live session shows when and where, and the join link", () => {
    session({
      kind: "live",
      live: {
        startsAt: new Date(2026, 8, 20, 17, 0).getTime(),
        joinUrl: "https://zoom.us/j/9",
        location: "HQ, room 4",
      },
    });
    expect(screen.getByText("Live session")).toBeTruthy();
    expect(screen.getByText("HQ, room 4")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Join the session/ })
        .getAttribute("href"),
    ).toBe("https://zoom.us/j/9");
  });

  it("offers the recording to someone who missed the live session, and records that they watched", async () => {
    session({
      kind: "live",
      live: { startsAt: 1 },
      videoUrl: "https://youtu.be/abc",
      isRecording: true,
    });
    fireEvent.click(
      screen.getByRole("button", { name: "I watched the recording" }),
    );
    await waitFor(() =>
      expect(
        mutation("mentorPortal/onboarding:markRecordingWatched"),
      ).toHaveBeenCalledWith({
        projectId,
        moduleId: "mod1",
      }),
    );
  });

  it("does not offer the recording to someone marked as attending", () => {
    session({
      kind: "live",
      live: { startsAt: 1 },
      videoUrl: "https://youtu.be/abc",
      isRecording: true,
      attendance: { attended: true, watchedRecording: false },
    });
    expect(screen.getByText("You were marked as attending")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "I watched the recording" }),
    ).toBeNull();
  });

  it("a plain session is finished with Mark complete", async () => {
    session();
    fireEvent.click(screen.getByRole("button", { name: "Mark complete" }));
    await waitFor(() =>
      expect(
        mutation("mentorPortal/onboarding:markComplete"),
      ).toHaveBeenCalledWith({
        projectId,
        moduleId: "mod1",
      }),
    );
  });

  it("lists what is left, and hides Mark complete until it is done", () => {
    session({ missing: ["submit the homework", "sign off"] });
    expect(screen.getByText("To finish this session:")).toBeTruthy();
    expect(screen.getByText("sign off")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark complete" })).toBeNull();
  });

  it("a finished session says Completed", () => {
    session({ completedAt: 5 });
    expect(screen.getByText("Completed")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark complete" })).toBeNull();
  });
});

describe("policies in a session", () => {
  const policy = (over: Record<string, unknown> = {}) => ({
    id: "pol1",
    title: "Safeguarding",
    body: "Never be alone with a mentee.",
    version: 1,
    changeNote: null,
    acknowledged: false,
    ...over,
  });

  it("acknowledges by typing the name", async () => {
    session({
      policies: [policy()],
      missing: ["acknowledge the Safeguarding policy"],
    });
    fireEvent.change(
      screen.getByLabelText("Type your name to acknowledge Safeguarding"),
      { target: { value: "Maya" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "I acknowledge" }));
    await waitFor(() =>
      expect(
        mutation("mentorPortal/policies:acknowledge"),
      ).toHaveBeenCalledWith({
        projectId,
        policyId: "pol1",
        typedName: "Maya",
      }),
    );
  });

  it("shows an acknowledged policy as acknowledged, and a changed one with what changed", () => {
    session({
      policies: [
        policy({ acknowledged: true }),
        policy({ id: "pol2", title: "Data", changeNote: "New retention rule" }),
      ],
    });
    expect(screen.getByText("Acknowledged")).toBeTruthy();
    expect(
      screen.getByText("This policy changed: New retention rule"),
    ).toBeTruthy();
  });
});

describe("a knowledge check", () => {
  const quiz = [
    {
      question: "Pick one",
      scenario: null,
      type: "single",
      options: ["a", "b", "c"],
      optionIndexes: [0, 1, 2],
    },
    {
      question: "Pick all that apply",
      scenario: "A mentee misses twice",
      type: "multi",
      options: ["w", "x", "y"],
      optionIndexes: [0, 1, 2],
    },
    {
      question: "Order these",
      scenario: null,
      type: "order",
      options: ["third", "first", "second"],
      optionIndexes: [2, 0, 1],
    },
  ];

  it("shows the scenario, and the right kind of control for each question", () => {
    session({ quiz });
    expect(screen.getByText("A mentee misses twice")).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByText("Choose every answer that applies.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Move third up" })).toBeTruthy();
  });

  it("needs the first two answered; the order question always has an answer", () => {
    session({ quiz });
    const submit = screen.getByRole<HTMLButtonElement>("button", {
      name: "Submit answers",
    });
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("b"));
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("w"));
    expect(submit.disabled).toBe(false);
  });

  it("sends the chosen answers, with the order as arranged", async () => {
    session({ quiz });
    fireEvent.click(screen.getByLabelText("b"));
    fireEvent.click(screen.getByLabelText("w"));
    fireEvent.click(screen.getByLabelText("y"));
    // The shuffled order starts [2,0,1]; move "first" (original 0) to the top.
    fireEvent.click(screen.getByRole("button", { name: "Move first up" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit answers" }));
    await waitFor(() =>
      expect(
        mutation("mentorPortal/onboarding:submitCheck"),
      ).toHaveBeenCalledWith({
        projectId,
        moduleId: "mod1",
        answers: [1, [0, 2], [0, 2, 1]],
      }),
    );
  });

  it("shows how each answer went with its explanation, the score, and lets them try again", async () => {
    mutations.set(
      "mentorPortal/onboarding:submitCheck",
      vi.fn().mockResolvedValue({
        score: 1,
        total: 3,
        passed: false,
        completed: false,
        results: [
          { correct: true },
          { correct: false, explanation: "w and y are safe" },
          { correct: false },
        ],
      }),
    );
    session({ quiz, passMarkPercent: 80 });
    fireEvent.click(screen.getByLabelText("a"));
    fireEvent.click(screen.getByLabelText("w"));
    fireEvent.click(screen.getByRole("button", { name: "Submit answers" }));
    expect(await screen.findByText(/You scored 1 out of 3/)).toBeTruthy();
    expect(screen.getByText(/Not passed yet \(80% needed\)/)).toBeTruthy();
    expect(screen.getByText("w and y are safe")).toBeTruthy();
    expect(screen.getAllByText("Not quite")).toHaveLength(2);
    expect(screen.getByText("Correct")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit again" })).toBeTruthy();
  });

  it("reveals the right answers only once passed", async () => {
    mutations.set(
      "mentorPortal/onboarding:submitCheck",
      vi.fn().mockResolvedValue({
        score: 2,
        total: 3,
        passed: true,
        completed: true,
        results: [{ correct: true }, { correct: true }, { correct: false }],
        answerKey: [1, [0, 2], [0, 1, 2]],
      }),
    );
    session({ quiz });
    fireEvent.click(screen.getByLabelText("b"));
    fireEvent.click(screen.getByLabelText("w"));
    fireEvent.click(screen.getByRole("button", { name: "Submit answers" }));
    expect(
      await screen.findByText(/You scored 2 out of 3\. Passed\./),
    ).toBeTruthy();
    expect(screen.getByText("first → second → third")).toBeTruthy();
  });

  it("shows the best score so far before another try", () => {
    session({ quiz, quizScore: 2, quizTotal: 3 });
    expect(screen.getByText("Your best score: 2 out of 3")).toBeTruthy();
  });
});

describe("homework", () => {
  it("a written answer is handed in", async () => {
    session({
      assignment: { instructions: "Describe your chain", kind: "text" },
    });
    expect(screen.getByText("Describe your chain")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Your answer"), {
      target: { value: "A then B" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Hand in" }));
    await waitFor(() =>
      expect(
        mutation("mentorPortal/onboarding:submitHomework"),
      ).toHaveBeenCalledWith({
        projectId,
        moduleId: "mod1",
        text: "A then B",
      }),
    );
  });

  it("a link is handed in", async () => {
    session({ assignment: { instructions: "Share it", kind: "link" } });
    fireEvent.change(screen.getByLabelText("Link to your work"), {
      target: { value: "https://docs.google.com/d/1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Hand in" }));
    await waitFor(() =>
      expect(
        mutation("mentorPortal/onboarding:submitHomework"),
      ).toHaveBeenCalledWith({
        projectId,
        moduleId: "mod1",
        url: "https://docs.google.com/d/1",
      }),
    );
  });

  it("shows what was handed in, the reviewer's feedback, and offers to hand in again", () => {
    session({
      assignment: { instructions: "Write", kind: "text" },
      submission: {
        text: "First try",
        url: null,
        fileName: null,
        fileUrl: null,
        status: "needs_changes",
        feedback: "Add the buffers",
        submittedAt: 1,
      },
    });
    expect(screen.getByText("Changes asked for")).toBeTruthy();
    expect(screen.getByText("Add the buffers")).toBeTruthy();
    expect(
      screen.getByLabelText<HTMLTextAreaElement>("Your answer").value,
    ).toBe("First try");
    expect(screen.getByRole("button", { name: "Hand in again" })).toBeTruthy();
  });

  it("shows nothing when the session has no homework", () => {
    session();
    expect(screen.queryByText("Homework")).toBeNull();
  });
});

describe("sign-off", () => {
  it("is signed by typing the name", async () => {
    session({ signOffStatement: "I will attend every meeting" });
    expect(screen.getByText("I will attend every meeting")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Type your name to sign"), {
      target: { value: "Maya Lee" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign" }));
    await waitFor(() =>
      expect(mutation("mentorPortal/onboarding:signOff")).toHaveBeenCalledWith({
        projectId,
        moduleId: "mod1",
        typedName: "Maya Lee",
      }),
    );
  });

  it("shows who signed once it is signed", () => {
    session({
      signOffStatement: "I agree",
      signedOff: { typedName: "Maya Lee", signedAt: Date.UTC(2026, 10, 9) },
    });
    expect(screen.getByText(/Signed by Maya Lee/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign" })).toBeNull();
  });
});

describe("feedback on a session", () => {
  it("sends a rating and a comment", async () => {
    session();
    fireEvent.click(screen.getByRole("button", { name: "4 out of 5" }));
    fireEvent.change(screen.getByLabelText("Comment (optional)"), {
      target: { value: "Clear" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    await waitFor(() =>
      expect(
        mutation("mentorPortal/onboarding:submitFeedback"),
      ).toHaveBeenCalledWith({
        projectId,
        moduleId: "mod1",
        rating: 4,
        comment: "Clear",
      }),
    );
  });

  it("needs a rating first", () => {
    session();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Send feedback" })
        .disabled,
    ).toBe(true);
  });

  it("shows earlier feedback and offers to update it", () => {
    session({ feedback: { rating: 3, comment: "ok" } });
    expect(
      screen.getByRole("button", { name: "Update feedback" }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: "3 out of 5" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });
});
