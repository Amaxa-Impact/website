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

import { CoachSessions } from "./coach-sessions";

const { queries, mutations } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutations: new Map<string, ReturnType<typeof vi.fn>>(),
}));

vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">) =>
    queries.get(getFunctionName(ref)),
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

const projectId = "p1" as Id<"projects">;
const MY = "mentorPortal/programSessions:mySessions";
const SUBMIT = "mentorPortal/programSessions:submitLog";

const questions = [
  { id: "went", label: "What went well?", kind: "long_text" },
  { id: "who", label: "Who spoke most?", kind: "short_text" },
  {
    id: "mood",
    label: "Mood",
    kind: "single_choice",
    options: ["good", "bad"],
  },
  { id: "energy", label: "Energy", kind: "scale" },
  { id: "concern", label: "Any concerns?", kind: "yes_no" },
  { id: "absent", label: "Who was absent?", kind: "members" },
  { id: "poor", label: "Who behaved poorly?", kind: "member" },
];
const teamMembers = [
  { userId: "u1", name: "Amira K" },
  { userId: "u2", name: "Ben T" },
  { userId: "u3", name: "Cleo R" },
];
const session = (n: number, over: Record<string, unknown> = {}) => ({
  id: `s${n}`,
  number: n,
  title: `Session ${n}`,
  coachContent: null,
  sharedContent: null,
  log: null,
  ...over,
});
const labels = { session: "Session", sessions: "Sessions" };
const data = (sessions: unknown[], over: Record<string, unknown> = {}) => ({
  labels,
  questions,
  teamMembers,
  sessions,
  ...over,
});

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
});
afterEach(cleanup);

const view = () => render(<CoachSessions projectId={projectId} />);
const open = (title: string) =>
  fireEvent.click(screen.getByRole("button", { name: new RegExp(title) }));
const choose = (label: string, option: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  const item = screen.getByRole("option", { name: option });
  fireEvent.mouseMove(item);
  fireEvent.keyDown(item, { key: "Enter" });
};

describe("a coach's sessions", () => {
  it("says when the program has no sessions, in the program's own word", () => {
    queries.set(
      MY,
      data([], { labels: { session: "Meeting", sessions: "Meetings" } }),
    );
    view();
    expect(
      screen.getByText("Your program has not set up its meetings yet."),
    ).toBeTruthy();
  });

  it("offers Submit session log, with a plus, where no log has been submitted", () => {
    queries.set(
      MY,
      data([
        session(1, {
          log: { answers: [], submittedAt: Date.UTC(2026, 10, 9) },
        }),
        session(2),
      ]),
    );
    view();
    const rows = screen.getAllByRole("listitem");
    const second = rows[1];
    if (!second) throw new Error("expected two rows");
    expect(rows[0]?.textContent).toContain("Log submitted");
    expect(rows[0]?.textContent).not.toContain("Submit session log");
    expect(rows[1]?.textContent).toContain("Submit session log");
    expect(rows[1]?.textContent).not.toContain("No note yet");
    // The plus icon sits with the prompt.
    expect(
      within(second).getByText("Submit session log").querySelector("svg"),
    ).not.toBeNull();
  });

  it("starts closed, and opens one session at a time", () => {
    queries.set(
      MY,
      data([
        session(1, { coachContent: { body: "COACH TEXT", fileUrl: null } }),
        session(2, { coachContent: { body: "SECOND", fileUrl: null } }),
      ]),
    );
    view();
    expect(screen.queryByText("COACH TEXT")).toBeNull();
    open("Session 1");
    expect(screen.getByText("COACH TEXT")).toBeTruthy();
    open("Session 2");
    expect(screen.queryByText("COACH TEXT")).toBeNull();
    expect(screen.getByText("SECOND")).toBeTruthy();
    open("Session 2");
    expect(screen.queryByText("SECOND")).toBeNull();
  });

  it("shows the coaches-only and shared parts under their own headings", () => {
    queries.set(
      MY,
      data([
        session(1, {
          coachContent: {
            body: "Facilitate gently",
            resources: [{ label: "Guide", url: "https://g.org" }],
            fileUrl: null,
          },
          sharedContent: {
            body: "# Welcome\n- bring a laptop",
            videoUrl: "https://v.org",
            fileUrl: "https://files/x",
            fileName: "plan.pdf",
          },
        }),
      ]),
    );
    view();
    open("Session 1");
    expect(screen.getByRole("heading", { name: "For coaches" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Shared with the team" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Welcome" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Guide/ }).getAttribute("href"),
    ).toBe("https://g.org");
    expect(
      screen.getByRole("link", { name: /Open plan.pdf/ }).getAttribute("href"),
    ).toBe("https://files/x");
  });

  it("says when a session has nothing in it yet", () => {
    queries.set(MY, data([session(1)]));
    view();
    open("Session 1");
    expect(
      screen.getByText("Nothing has been added to this session yet."),
    ).toBeTruthy();
  });
});

describe("the post-session log", () => {
  beforeEach(() => queries.set(MY, data([session(1)])));

  it("is headed Post-session log and says it goes to the program admin", () => {
    view();
    open("Session 1");
    expect(
      screen.getByRole("heading", { name: "Post-session log" }),
    ).toBeTruthy();
    expect(screen.getByText(/For the program admin to review/)).toBeTruthy();
    expect(screen.queryByText(/Your note for your team/)).toBeNull();
  });

  it("has the admin's questions, each of the right kind", () => {
    view();
    open("Session 1");
    expect(screen.getByLabelText("What went well?").tagName).toBe("TEXTAREA");
    expect(screen.getByLabelText("Who spoke most?").tagName).toBe("INPUT");
    expect(screen.getByRole("button", { name: "good" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^[1-5]$/ })).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Yes" })).toBeTruthy();
    expect(
      screen.getByRole("combobox", { name: "Who was absent?" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("combobox", { name: "Who behaved poorly?" }),
    ).toBeTruthy();
  });

  it("chooses team members from a dropdown of the team, not by typing", () => {
    view();
    open("Session 1");
    fireEvent.click(screen.getByRole("combobox", { name: "Who was absent?" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Amira K",
      "Ben T",
      "Cleo R",
    ]);
    expect(
      screen.queryByRole("textbox", { name: "Who was absent?" }),
    ).toBeNull();
  });

  it("flags several people, who can be removed, and one person from a single-choice dropdown", async () => {
    view();
    open("Session 1");
    choose("Who was absent?", "Amira K");
    choose("Who was absent?", "Cleo R");
    expect(
      within(
        screen.getByRole("list", { name: "Chosen for Who was absent?" }),
      ).getAllByRole("listitem"),
    ).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Remove Amira K" }));
    // A person already chosen is not offered again.
    fireEvent.click(screen.getByRole("combobox", { name: "Who was absent?" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Amira K",
      "Ben T",
    ]);
    fireEvent.keyDown(screen.getByRole("option", { name: "Ben T" }), {
      key: "Escape",
    });
    choose("Who behaved poorly?", "Ben T");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit log" }));
    await waitFor(() => expect(mutations.get(SUBMIT)).toHaveBeenCalled());
    const args = mutations.get(SUBMIT)?.mock.calls[0]?.[0] as {
      answers: { questionId: string; value?: string; userIds?: string[] }[];
    };
    expect(
      args.answers.find((a) => a.questionId === "absent")?.userIds,
    ).toEqual(["u3"]);
    expect(args.answers.find((a) => a.questionId === "poor")?.userIds).toEqual([
      "u2",
    ]);
    expect(args.answers.find((a) => a.questionId === "concern")?.value).toBe(
      "Yes",
    );
  });

  it("a single-person question holds one person: choosing another replaces them, and No one clears it", async () => {
    view();
    open("Session 1");
    choose("Who behaved poorly?", "Ben T");
    choose("Who behaved poorly?", "Cleo R");
    fireEvent.click(screen.getByRole("button", { name: "Submit log" }));
    await waitFor(() => expect(mutations.get(SUBMIT)).toHaveBeenCalledTimes(1));
    const first = mutations.get(SUBMIT)?.mock.calls[0]?.[0] as {
      answers: { questionId: string; userIds?: string[] }[];
    };
    expect(first.answers.find((a) => a.questionId === "poor")?.userIds).toEqual(
      ["u3"],
    );
    choose("Who behaved poorly?", "No one");
    fireEvent.click(screen.getByRole("button", { name: "Submit log" }));
    await waitFor(() => expect(mutations.get(SUBMIT)).toHaveBeenCalledTimes(2));
    const second = mutations.get(SUBMIT)?.mock.calls[1]?.[0] as {
      answers: { questionId: string; userIds?: string[] }[];
    };
    expect(
      second.answers.find((a) => a.questionId === "poor")?.userIds,
    ).toEqual([]);
  });

  it("sends text answers for this session", async () => {
    view();
    open("Session 1");
    fireEvent.change(screen.getByLabelText("What went well?"), {
      target: { value: "The intro landed" },
    });
    fireEvent.click(screen.getByRole("button", { name: "bad" }));
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit log" }));
    await waitFor(() => expect(mutations.get(SUBMIT)).toHaveBeenCalled());
    const call = mutations.get(SUBMIT)?.mock.calls[0]?.[0] as {
      projectId: string;
      sessionId: string;
      answers: { questionId: string; value?: string }[];
    };
    expect(call.projectId).toBe("p1");
    expect(call.sessionId).toBe("s1");
    expect(call.answers.find((a) => a.questionId === "went")?.value).toBe(
      "The intro landed",
    );
    expect(call.answers.find((a) => a.questionId === "mood")?.value).toBe(
      "bad",
    );
    expect(call.answers.find((a) => a.questionId === "energy")?.value).toBe(
      "4",
    );
  });

  it("a chosen option can be unchosen", () => {
    view();
    open("Session 1");
    const good = screen.getByRole("button", { name: "good" });
    fireEvent.click(good);
    expect(good.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(good);
    expect(good.getAttribute("aria-pressed")).toBe("false");
  });

  it("opens a submitted log filled in, and offers to update it", () => {
    queries.set(
      MY,
      data([
        session(1, {
          log: {
            answers: [
              {
                questionId: "went",
                label: "What went well?",
                value: "Earlier",
              },
              {
                questionId: "absent",
                label: "Who was absent?",
                value: "Ben T",
                userIds: ["u2"],
              },
            ],
            submittedAt: Date.UTC(2026, 10, 9),
          },
        }),
      ]),
    );
    view();
    open("Session 1");
    expect(
      screen.getByLabelText<HTMLTextAreaElement>("What went well?").value,
    ).toBe("Earlier");
    expect(
      within(
        screen.getByRole("list", { name: "Chosen for Who was absent?" }),
      ).getByText("Ben T"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Update log" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Submitted on");
  });

  it("says when there is no one on the team yet to choose", () => {
    queries.set(MY, data([session(1)], { teamMembers: [] }));
    view();
    open("Session 1");
    expect(
      screen.getAllByText("There are no team members to choose from yet."),
    ).toHaveLength(2);
  });

  it("shows why a log was refused", async () => {
    mutations.set(SUBMIT, vi.fn().mockRejectedValue(new Error("nope")));
    view();
    open("Session 1");
    fireEvent.click(screen.getByRole("button", { name: "Submit log" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("says when the admin has not set any questions", () => {
    queries.set(MY, data([session(1)], { questions: [] }));
    view();
    open("Session 1");
    expect(
      screen.getByText("The program admin has not set the log questions yet."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Submit log" })).toBeNull();
  });
});
