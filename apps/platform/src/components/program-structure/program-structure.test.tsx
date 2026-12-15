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

import { ProgramStructure } from "./program-structure";

const { queries, mutations, confirmDialog } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutations: new Map<string, ReturnType<typeof vi.fn>>(),
  confirmDialog: vi.fn(),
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
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@amaxa/ui/confirm-dialog", () => ({ confirmDialog }));

const programId = "pA" as Id<"programs">;
const GET = "programStructure:get";
const PREVIEW = "programStructure:preview";
const SAVE = "programStructure:save";
const SAVE_SESSION = "programStructure:saveSession";
const SAVE_QUESTIONS = "programStructure:saveLogQuestions";

const session = (n: number, over: Record<string, unknown> = {}) => ({
  logCount: 0,
  _id: `s${n}`,
  _creationTime: 1,
  programId,
  number: n,
  title: `Session ${n}`,
  updatedAt: 1,
  ...over,
});
const structure = (over: Record<string, unknown> = {}) => ({
  length: { value: 12, unit: "weeks" },
  frequency: { value: 1, unit: "weeks" },
  sessionLabel: "Session",
  sessionsLabel: "Sessions",
  ...over,
});

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
  queries.set(GET, { structure: null, sessions: [] });
  queries.set(PREVIEW, {
    count: 12,
    creating: 12,
    removing: 0,
    removingWithContent: 0,
  });
});
afterEach(cleanup);

const choose = (label: string, option: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  const item = screen.getByRole("option", { name: option });
  fireEvent.mouseMove(item);
  fireEvent.keyDown(item, { key: "Enter" });
};
const view = () =>
  render(
    <>
      <ProgramStructure part="structure" programId={programId} />
      <ProgramStructure part="sessions" programId={programId} />
    </>,
  );
const change = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("setting the length and frequency", () => {
  it("starts from 12 weeks, every week, and says how many sessions that makes", () => {
    view();
    expect(
      screen.getByRole("heading", { name: "Program Structure" }),
    ).toBeTruthy();
    expect(
      screen.getByLabelText<HTMLInputElement>("Length of program").value,
    ).toBe("12");
    expect(screen.getByRole("status").textContent).toBe(
      "That makes 12 sessions.",
    );
  });

  it("creates the sessions with the chosen length and frequency", async () => {
    view();
    change("Length of program", "3");
    choose("Length of program unit", "months");
    change("How often it meets", "2");
    choose("How often it meets unit", "weeks");
    fireEvent.click(screen.getByRole("button", { name: "Create sessions" }));
    await waitFor(() =>
      expect(mutations.get(SAVE)).toHaveBeenCalledWith({
        programId,
        length: { value: 3, unit: "months" },
        frequency: { value: 2, unit: "weeks" },
        sessionLabel: "Session",
        sessionsLabel: "Sessions",
      }),
    );
  });

  it("uses the program's own word for a session", async () => {
    view();
    change("One session is called", "Meeting");
    change("Many are called", "Meetings");
    expect(
      screen.getByRole("button", { name: "Create meetings" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create meetings" }));
    await waitFor(() =>
      expect(mutations.get(SAVE)).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionLabel: "Meeting",
          sessionsLabel: "Meetings",
        }),
      ),
    );
  });

  it("refuses numbers that are not whole and positive", () => {
    view();
    change("Length of program", "0");
    expect(screen.getByRole("status").textContent).toMatch(/whole numbers/);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Create sessions" })
        .disabled,
    ).toBe(true);
    change("Length of program", "2.5");
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Create sessions" })
        .disabled,
    ).toBe(true);
  });

  it("starts from what is saved, and says Update", () => {
    queries.set(GET, {
      structure: structure({
        length: { value: 6, unit: "weeks" },
        frequency: { value: 2, unit: "weeks" },
      }),
      sessions: [session(1), session(2), session(3)],
    });
    view();
    expect(
      screen.getByLabelText<HTMLInputElement>("Length of program").value,
    ).toBe("6");
    expect(
      screen.getByLabelText<HTMLInputElement>("How often it meets").value,
    ).toBe("2");
    expect(
      screen.getByRole("button", { name: "Update sessions" }),
    ).toBeTruthy();
  });

  it("warns what will be removed, and asks first when that includes content", async () => {
    queries.set(GET, {
      structure: structure(),
      sessions: [session(1), session(2), session(3)],
    });
    queries.set(PREVIEW, {
      count: 2,
      creating: 0,
      removing: 1,
      removingWithContent: 1,
    });
    view();
    expect(screen.getByRole("status").textContent).toBe(
      "That makes 2 sessions, removing 1 (1 with content).",
    );
    fireEvent.click(screen.getByRole("button", { name: "Update sessions" }));
    expect(confirmDialog).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
    expect(mutations.get(SAVE)).not.toHaveBeenCalled();
    const [{ onConfirm }] = confirmDialog.mock.calls[0] as [
      { onConfirm: () => void },
    ];
    onConfirm();
    await waitFor(() =>
      expect(mutations.get(SAVE)).toHaveBeenCalledWith(
        expect.objectContaining({ confirmRemoval: true }),
      ),
    );
  });

  it("removing only empty sessions needs no confirmation", async () => {
    queries.set(GET, {
      structure: structure(),
      sessions: [session(1), session(2)],
    });
    queries.set(PREVIEW, {
      count: 1,
      creating: 0,
      removing: 1,
      removingWithContent: 0,
    });
    view();
    fireEvent.click(screen.getByRole("button", { name: "Update sessions" }));
    expect(confirmDialog).not.toHaveBeenCalled();
    await waitFor(() => expect(mutations.get(SAVE)).toHaveBeenCalled());
    expect(mutations.get(SAVE)?.mock.calls[0]?.[0]).not.toHaveProperty(
      "confirmRemoval",
    );
  });
});

describe("the list of sessions", () => {
  beforeEach(() => {
    queries.set(GET, {
      structure: structure(),
      sessions: [
        session(1, {
          title: "Kickoff",
          coachContent: { body: "prep" },
          sharedContent: { body: "hello" },
        }),
        session(2, { coachContent: { body: "only coaches" } }),
        session(3),
      ],
    });
    queries.set("programStructure:logs", []);
  });

  it("lists every session in order, saying what each holds", () => {
    view();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items[0]).toContain("Kickoff");
    expect(items[0]).toContain("Coaches: has content");
    expect(items[0]).toContain("Everyone: has content");
    expect(items[1]).toContain("Coaches: has content");
    expect(items[1]).toContain("Everyone: empty");
    expect(items[2]).toContain("Coaches: empty");
  });

  it("says how many coach logs each session has", () => {
    queries.set(GET, {
      structure: structure(),
      sessions: [session(1, { logCount: 3 }), session(2)],
    });
    view();
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(rows[0]).toContain("Logs: 3");
    expect(rows[1]).toContain("Logs: 0");
  });

  it("opens a session with the coaches-only and everyone parts apart", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Kickoff" }));
    expect(screen.getByText("Edit session 1")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Coaches only" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Visible to everyone" }),
    ).toBeTruthy();
    expect(screen.getAllByLabelText("Text")).toHaveLength(2);
    expect(
      screen.getAllByLabelText<HTMLTextAreaElement>("Text").map((t) => t.value),
    ).toEqual(["prep", "hello"]);
    // The open session is not listed twice.
    expect(screen.queryByRole("button", { name: "Kickoff" })).toBeNull();
  });

  it("saves the two parts separately", async () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Kickoff" }));
    const [coachText, sharedText] = screen.getAllByLabelText("Text");
    if (!coachText || !sharedText) throw new Error("missing fields");
    fireEvent.change(coachText, { target: { value: "new coach prep" } });
    fireEvent.change(sharedText, { target: { value: "new for all" } });
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Welcome" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mutations.get(SAVE_SESSION)).toHaveBeenCalled());
    expect(mutations.get(SAVE_SESSION)?.mock.calls[0]?.[0]).toMatchObject({
      programId,
      sessionId: "s1",
      title: "Welcome",
      coachContent: { body: "new coach prep" },
      sharedContent: { body: "new for all" },
    });
  });

  it("adds a resource to one part only", async () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Kickoff" }));
    const addShared = screen
      .getAllByRole("button", { name: "Add a resource" })
      .at(1);
    if (!addShared) throw new Error("no second Add a resource button");
    fireEvent.click(addShared);
    fireEvent.change(screen.getByLabelText("shared resource 1 label"), {
      target: { value: "Deck" },
    });
    fireEvent.change(screen.getByLabelText("shared resource 1 link"), {
      target: { value: "https://f.com/d" },
    });
    expect(screen.queryByLabelText("coach resource 1 label")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mutations.get(SAVE_SESSION)).toHaveBeenCalled());
    const args = mutations.get(SAVE_SESSION)?.mock.calls[0]?.[0] as {
      coachContent: { resources: unknown[] };
      sharedContent: { resources: unknown[] };
    };
    expect(args.coachContent.resources).toEqual([]);
    expect(args.sharedContent.resources).toEqual([
      { label: "Deck", url: "https://f.com/d" },
    ]);
  });

  it("shows each coach's log on the session", () => {
    queries.set("programStructure:logs", [
      {
        teamName: "Orca Fundraiser",
        projectId: "t1",
        submittedByName: "Maya",
        submittedAt: 1,
        answers: [
          { questionId: "q", label: "What went well?", value: "The intro" },
          {
            questionId: "a",
            label: "Who was absent?",
            value: "Amira K, Ben T",
            userIds: ["u1", "u2"],
          },
        ],
      },
    ]);
    view();
    fireEvent.click(screen.getByRole("button", { name: "Kickoff" }));
    expect(screen.getByText("Logs from coaches")).toBeTruthy();
    expect(screen.getByText("Amira K, Ben T")).toBeTruthy();
    expect(screen.getByText("The intro")).toBeTruthy();
    expect(screen.getByText("What went well?")).toBeTruthy();
  });

  it("closes the editor on Cancel", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Kickoff" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Edit session 1")).toBeNull();
    expect(screen.getByRole("button", { name: "Kickoff" })).toBeTruthy();
  });
});

describe("the questions in the post-session log", () => {
  beforeEach(() => {
    queries.set(GET, {
      structure: structure({
        logQuestions: [
          { id: "a", label: "What went well?", kind: "long_text" },
        ],
      }),
      sessions: [session(1)],
    });
  });

  it("starts from the saved questions", () => {
    view();
    expect(
      screen.getByLabelText<HTMLInputElement>("Log question 1").value,
    ).toBe("What went well?");
  });

  it("adds a choice question and saves it with its options", async () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Add a question" }));
    change("Log question 2", "Mood");
    choose("Kind of log question 2", "Choose one");
    change("Choices for log question 2, one per line", "good\nbad");
    fireEvent.click(screen.getByRole("button", { name: "Save questions" }));
    await waitFor(() =>
      expect(mutations.get(SAVE_QUESTIONS)).toHaveBeenCalled(),
    );
    const args = mutations.get(SAVE_QUESTIONS)?.mock.calls[0]?.[0] as {
      questions: { label: string; kind: string; options?: string[] }[];
    };
    expect(args.questions.map((q) => [q.label, q.kind])).toEqual([
      ["What went well?", "long_text"],
      ["Mood", "single_choice"],
    ]);
    expect(args.questions[1]?.options).toEqual(["good", "bad"]);
  });

  it("removes a question", async () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Remove question" }));
    fireEvent.click(screen.getByRole("button", { name: "Save questions" }));
    await waitFor(() =>
      expect(mutations.get(SAVE_QUESTIONS)).toHaveBeenCalledWith({
        programId,
        questions: [],
      }),
    );
  });

  it("offers team-member questions, so coaches choose people instead of typing names", async () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Add a question" }));
    change("Log question 2", "Who was absent?");
    choose("Kind of log question 2", "Team members (pick several)");
    fireEvent.click(screen.getByRole("button", { name: "Add a question" }));
    change("Log question 3", "Who needs support?");
    choose("Kind of log question 3", "Team member (pick one)");
    fireEvent.click(screen.getByRole("button", { name: "Save questions" }));
    await waitFor(() =>
      expect(mutations.get(SAVE_QUESTIONS)).toHaveBeenCalled(),
    );
    const args = mutations.get(SAVE_QUESTIONS)?.mock.calls[0]?.[0] as {
      questions: { label: string; kind: string }[];
    };
    expect(args.questions.map((q) => [q.label, q.kind])).toEqual([
      ["What went well?", "long_text"],
      ["Who was absent?", "members"],
      ["Who needs support?", "member"],
    ]);
  });

  it("has a yes or no kind for flags", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Add a question" }));
    fireEvent.click(
      screen.getByRole("combobox", { name: "Kind of log question 2" }),
    );
    expect(screen.getByRole("option", { name: "Yes or no" })).toBeTruthy();
  });

  it("is not offered before the sessions exist", () => {
    queries.set(GET, { structure: null, sessions: [] });
    view();
    expect(screen.queryByText("Post-session log")).toBeNull();
  });
});
