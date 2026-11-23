import { describe, expect, it } from "vitest";

import type { Doc } from "@amaxa/backend/_generated/dataModel";

import {
  emptyForm,
  formFromModule,
  formToArgs,
  fromLocalInput,
  toLocalInput,
} from "./training-form";

const module_ = (over: Record<string, unknown> = {}) =>
  ({
    _id: "m1",
    _creationTime: 1,
    title: "Session",
    order: 1,
    tracks: ["soft_skills"],
    ...over,
  }) as unknown as Doc<"mentorOnboardingModules">;

describe("local date-time inputs", () => {
  it("round-trips a time", () => {
    const ms = new Date(2026, 8, 20, 17, 30).getTime();
    expect(toLocalInput(ms)).toBe("2026-09-20T17:30");
    expect(fromLocalInput("2026-09-20T17:30")).toBe(ms);
  });

  it("empty or nonsense is no time", () => {
    expect(fromLocalInput("")).toBeUndefined();
    expect(fromLocalInput("soon")).toBeUndefined();
  });
});

describe("a new session form", () => {
  it("starts required, self-paced, with no deadline, check or homework", () => {
    const args = formToArgs({ ...emptyForm(), title: "Hi" });
    expect(args).toMatchObject({
      title: "Hi",
      kind: "self_paced",
      required: true,
      requiresPrevious: false,
      quiz: [],
      resources: [],
      policyIds: [],
    });
    expect(args).not.toHaveProperty("dueDate");
    expect(args).not.toHaveProperty("dueOffsetDays");
    expect(args).not.toHaveProperty("assignment");
    expect(args).not.toHaveProperty("signOffStatement");
    expect(args).not.toHaveProperty("live");
    expect(args).not.toHaveProperty("passMarkPercent");
    expect(args).not.toHaveProperty("estimatedMinutes");
  });
});

describe("a session coming back through the form", () => {
  it("keeps everything it had", () => {
    const start = new Date(2026, 8, 20, 17, 0).getTime();
    const stored = module_({
      kind: "live",
      live: { startsAt: start, joinUrl: "https://z.us/1", location: "HQ" },
      resources: [{ label: "Deck", url: "https://f.com/1" }],
      estimatedMinutes: 30,
      required: false,
      requiresPrevious: true,
      dueOffsetDays: -3,
      passMarkPercent: 80,
      assignment: { instructions: "Do it", kind: "link" },
      signOffStatement: "I agree",
      policyIds: ["p1"],
      quiz: [
        {
          question: "Q",
          options: ["a", "b", "c"],
          correctIndex: 0,
          type: "multi",
          correctIndexes: [0, 2],
          explanation: "because",
          scenario: "story",
        },
      ],
    });
    const args = formToArgs(formFromModule(stored));
    expect(args).toMatchObject({
      kind: "live",
      live: { startsAt: start, joinUrl: "https://z.us/1", location: "HQ" },
      resources: [{ label: "Deck", url: "https://f.com/1" }],
      estimatedMinutes: 30,
      required: false,
      requiresPrevious: true,
      dueOffsetDays: -3,
      passMarkPercent: 80,
      assignment: { instructions: "Do it", kind: "link" },
      signOffStatement: "I agree",
      policyIds: ["p1"],
      quiz: [
        {
          question: "Q",
          options: ["a", "b", "c"],
          type: "multi",
          correctIndexes: [0, 2],
          explanation: "because",
          scenario: "story",
        },
      ],
    });
  });

  it("an old session with none of the new fields opens as plain defaults", () => {
    const form = formFromModule(module_());
    expect(form).toMatchObject({
      kind: "self_paced",
      required: true,
      requiresPrevious: false,
      dueMode: "none",
      hasHomework: false,
      signOff: "",
      quiz: [],
    });
  });

  it("remembers whether the deadline was a date or days from the start", () => {
    expect(formFromModule(module_({ dueDate: "2026-09-01" })).dueMode).toBe(
      "date",
    );
    expect(formFromModule(module_({ dueOffsetDays: 0 })).dueMode).toBe(
      "offset",
    );
    expect(formFromModule(module_({ dueOffsetDays: 0 })).dueOffsetDays).toBe(
      "0",
    );
  });
});

describe("deadlines", () => {
  it("sends only the kind that is chosen, so switching clears the other", () => {
    const base = { ...emptyForm(), dueDate: "2026-09-01", dueOffsetDays: "5" };
    expect(formToArgs({ ...base, dueMode: "date" })).toMatchObject({
      dueDate: "2026-09-01",
    });
    expect(formToArgs({ ...base, dueMode: "date" })).not.toHaveProperty(
      "dueOffsetDays",
    );
    expect(formToArgs({ ...base, dueMode: "offset" })).toMatchObject({
      dueOffsetDays: 5,
    });
    expect(formToArgs({ ...base, dueMode: "offset" })).not.toHaveProperty(
      "dueDate",
    );
    expect(formToArgs({ ...base, dueMode: "none" })).not.toHaveProperty(
      "dueDate",
    );
  });

  it("zero days from the start is a real deadline", () => {
    expect(
      formToArgs({ ...emptyForm(), dueMode: "offset", dueOffsetDays: "0" }),
    ).toMatchObject({ dueOffsetDays: 0 });
  });
});

describe("live sessions", () => {
  it("sends live details only for a live session", () => {
    const form = {
      ...emptyForm(),
      startsAt: "2026-09-20T17:00",
      joinUrl: " https://z.us/1 ",
    };
    expect(formToArgs({ ...form, kind: "self_paced" })).not.toHaveProperty(
      "live",
    );
    expect(formToArgs({ ...form, kind: "live" })).toMatchObject({
      live: { joinUrl: " https://z.us/1 " },
    });
  });

  it("a live session with no start time sends no details, so the backend says a start time is needed", () => {
    expect(formToArgs({ ...emptyForm(), kind: "live" })).not.toHaveProperty(
      "live",
    );
  });
});

describe("questions", () => {
  const q = {
    question: "Q",
    scenario: "",
    type: "single" as const,
    options: "a\nb\nc",
    correct: 2,
    correctMulti: [0, 1],
    explanation: "",
  };

  it("single uses the chosen answer and sends no multi fields", () => {
    const [sent] = formToArgs({ ...emptyForm(), quiz: [q] }).quiz;
    expect(sent).toMatchObject({ correctIndex: 2, type: "single" });
    expect(sent).not.toHaveProperty("correctIndexes");
    expect(sent).not.toHaveProperty("explanation");
    expect(sent).not.toHaveProperty("scenario");
  });

  it("multi sends every ticked answer", () => {
    const [sent] = formToArgs({
      ...emptyForm(),
      quiz: [{ ...q, type: "multi" }],
    }).quiz;
    expect(sent).toMatchObject({ correctIndexes: [0, 1], correctIndex: 0 });
  });
});

describe("homework and sign-off", () => {
  it("are sent only when switched on and filled in", () => {
    expect(
      formToArgs({
        ...emptyForm(),
        hasHomework: true,
        homeworkInstructions: "Write",
        homeworkKind: "file",
        signOff: " I agree ",
      }),
    ).toMatchObject({
      assignment: { instructions: "Write", kind: "file" },
      signOffStatement: " I agree ",
    });
    expect(
      formToArgs({ ...emptyForm(), homeworkInstructions: "ignored" }),
    ).not.toHaveProperty("assignment");
  });
});
