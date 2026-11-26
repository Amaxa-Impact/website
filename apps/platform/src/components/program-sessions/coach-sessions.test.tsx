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
const SAVE = "mentorPortal/programSessions:saveNote";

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
];
const session = (n: number, over: Record<string, unknown> = {}) => ({
  id: `s${n}`,
  number: n,
  title: `Session ${n}`,
  coachContent: null,
  sharedContent: null,
  note: null,
  ...over,
});
const labels = { session: "Session", sessions: "Sessions" };

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
});
afterEach(cleanup);

const view = () => render(<CoachSessions projectId={projectId} />);
const open = (title: string) =>
  fireEvent.click(screen.getByRole("button", { name: new RegExp(title) }));

describe("a coach's sessions", () => {
  it("says when the program has no sessions, in the program's own word", () => {
    queries.set(MY, {
      labels: { session: "Meeting", sessions: "Meetings" },
      questions: [],
      sessions: [],
    });
    view();
    expect(
      screen.getByText("Your program has not set up its meetings yet."),
    ).toBeTruthy();
  });

  it("lists every session in order, with whether a note has been written", () => {
    queries.set(MY, {
      labels,
      questions,
      sessions: [
        session(1, {
          note: {
            answers: [],
            savedByName: "Maya",
            savedAt: Date.UTC(2026, 10, 9),
          },
        }),
        session(2),
      ],
    });
    view();
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(rows[0]).toContain("Session 1");
    expect(rows[0]).toContain("Note saved");
    expect(rows[1]).toContain("No note yet");
  });

  it("starts closed, and opens one session at a time", () => {
    queries.set(MY, {
      labels,
      questions,
      sessions: [
        session(1, { coachContent: { body: "COACH TEXT", fileUrl: null } }),
        session(2, { coachContent: { body: "SECOND", fileUrl: null } }),
      ],
    });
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
    queries.set(MY, {
      labels,
      questions,
      sessions: [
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
      ],
    });
    view();
    open("Session 1");
    expect(screen.getByRole("heading", { name: "For coaches" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Shared with the team" }),
    ).toBeTruthy();
    expect(screen.getByText("Facilitate gently")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Welcome" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Guide/ }).getAttribute("href"),
    ).toBe("https://g.org");
    expect(
      screen
        .getByRole("link", { name: /Watch the video/ })
        .getAttribute("href"),
    ).toBe("https://v.org");
    expect(
      screen.getByRole("link", { name: /Open plan.pdf/ }).getAttribute("href"),
    ).toBe("https://files/x");
  });

  it("says when a session has nothing in it yet", () => {
    queries.set(MY, { labels, questions, sessions: [session(1)] });
    view();
    open("Session 1");
    expect(
      screen.getByText("Nothing has been added to this session yet."),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "For coaches" })).toBeNull();
  });
});

describe("the note for the team", () => {
  beforeEach(() => {
    queries.set(MY, { labels, questions, sessions: [session(1)] });
  });

  it("is a form of the admin's questions, each of the right kind", () => {
    view();
    open("Session 1");
    expect(screen.getByLabelText("What went well?").tagName).toBe("TEXTAREA");
    expect(screen.getByLabelText("Who spoke most?").tagName).toBe("INPUT");
    expect(screen.getByRole("button", { name: "good" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^[1-5]$/ })).toHaveLength(5);
  });

  it("saves the answers for this team and session", async () => {
    view();
    open("Session 1");
    fireEvent.change(screen.getByLabelText("What went well?"), {
      target: { value: "The intro landed" },
    });
    fireEvent.click(screen.getByRole("button", { name: "bad" }));
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    await waitFor(() => expect(mutations.get(SAVE)).toHaveBeenCalled());
    expect(mutations.get(SAVE)?.mock.calls[0]?.[0]).toEqual({
      projectId,
      sessionId: "s1",
      answers: [
        { questionId: "went", value: "The intro landed" },
        { questionId: "who", value: "" },
        { questionId: "mood", value: "bad" },
        { questionId: "energy", value: "4" },
      ],
    });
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

  it("opens with the team's saved note filled in, who wrote it, and offers to update", () => {
    queries.set(MY, {
      labels,
      questions,
      sessions: [
        session(1, {
          note: {
            answers: [
              {
                questionId: "went",
                label: "What went well?",
                value: "Earlier note",
              },
              { questionId: "mood", label: "Mood", value: "good" },
            ],
            savedByName: "Noor",
            savedAt: Date.UTC(2026, 10, 9),
          },
        }),
      ],
    });
    view();
    open("Session 1");
    expect(
      screen.getByLabelText<HTMLTextAreaElement>("What went well?").value,
    ).toBe("Earlier note");
    expect(
      screen.getByRole("button", { name: "good" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: "Update note" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Saved by Noor");
  });

  it("shows why a note was refused", async () => {
    mutations.set(SAVE, vi.fn().mockRejectedValue(new Error("nope")));
    view();
    open("Session 1");
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("says when the admin has not set any questions", () => {
    queries.set(MY, { labels, questions: [], sessions: [session(1)] });
    view();
    open("Session 1");
    expect(
      screen.getByText("No note questions have been set for this program yet."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save note" })).toBeNull();
  });
});
