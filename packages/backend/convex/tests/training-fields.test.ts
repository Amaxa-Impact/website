import { describe, expect, it } from "vitest";

import {
  cleanAssignment,
  cleanDue,
  cleanEstimatedMinutes,
  cleanLive,
  cleanPassMark,
  cleanQuiz,
  cleanResources,
  cleanSignOff,
} from "../mentorPortal/trainingFields";

const fails = (fn: () => unknown, message: RegExp) =>
  expect(fn).toThrowError(message);

describe("cleanLive", () => {
  const start = Date.UTC(2026, 8, 1, 17, 0);

  it("keeps a start time with an optional end, join link and place", () => {
    expect(
      cleanLive({
        startsAt: start,
        endsAt: start + 3_600_000,
        joinUrl: " https://zoom.us/j/1 ",
        location: " Room 4 ",
      }),
    ).toEqual({
      startsAt: start,
      endsAt: start + 3_600_000,
      joinUrl: "https://zoom.us/j/1",
      location: "Room 4",
    });
  });

  it("drops blank optional parts", () => {
    expect(cleanLive({ startsAt: start, joinUrl: "  ", location: "" })).toEqual(
      { startsAt: start },
    );
  });

  it("rejects an end before the start and a join link that is not a web address", () => {
    fails(
      () => cleanLive({ startsAt: start, endsAt: start - 1 }),
      /end.*after/i,
    );
    fails(() => cleanLive({ startsAt: start, joinUrl: "zoom" }), /join link/i);
  });
});

describe("cleanResources", () => {
  it("keeps labelled links and drops fully blank rows", () => {
    expect(
      cleanResources([
        { label: " Slides ", url: "https://figma.com/x " },
        { label: "", url: "" },
      ]),
    ).toEqual([{ label: "Slides", url: "https://figma.com/x" }]);
  });

  it("needs a label and a web address on every row that has anything", () => {
    fails(
      () => cleanResources([{ label: "", url: "https://a.org" }]),
      /label/i,
    );
    fails(() => cleanResources([{ label: "A", url: "" }]), /web address|link/i);
    fails(() => cleanResources([{ label: "A", url: "ftp://a" }]), /https/i);
  });

  it("has no resources when none are given", () => {
    expect(cleanResources(undefined)).toBeUndefined();
    expect(cleanResources([])).toBeUndefined();
  });

  it("limits how many", () => {
    const many = Array.from({ length: 21 }, (_, i) => ({
      label: `r${i}`,
      url: "https://a.org",
    }));
    fails(() => cleanResources(many), /up to 20/);
  });
});

describe("cleanDue", () => {
  it("keeps a real calendar date, or whole days from the start", () => {
    expect(cleanDue({ dueDate: "2026-09-14" })).toEqual({
      dueDate: "2026-09-14",
    });
    expect(cleanDue({ dueOffsetDays: -7 })).toEqual({ dueOffsetDays: -7 });
    expect(cleanDue({})).toEqual({});
  });

  it("rejects impossible dates and silly offsets", () => {
    fails(() => cleanDue({ dueDate: "2026-02-30" }), /date/i);
    fails(() => cleanDue({ dueDate: "next week" }), /date/i);
    fails(() => cleanDue({ dueOffsetDays: 1.5 }), /whole number/i);
    fails(() => cleanDue({ dueOffsetDays: 4000 }), /within/i);
  });

  it("keeps both when both are given (the fixed date wins when due dates are worked out)", () => {
    expect(cleanDue({ dueDate: "2026-09-14", dueOffsetDays: 3 })).toEqual({
      dueDate: "2026-09-14",
      dueOffsetDays: 3,
    });
  });
});

describe("cleanEstimatedMinutes", () => {
  it("is a whole number of minutes, or nothing", () => {
    expect(cleanEstimatedMinutes(25)).toBe(25);
    expect(cleanEstimatedMinutes(undefined)).toBeUndefined();
    fails(() => cleanEstimatedMinutes(0), /minutes/i);
    fails(() => cleanEstimatedMinutes(2.5), /minutes/i);
    fails(() => cleanEstimatedMinutes(10_000), /minutes/i);
  });
});

describe("cleanAssignment", () => {
  it("needs instructions", () => {
    expect(
      cleanAssignment({ instructions: " Draw your chain ", kind: "file" }),
    ).toEqual({ instructions: "Draw your chain", kind: "file" });
    expect(
      cleanAssignment({ instructions: "  ", kind: "text" }),
    ).toBeUndefined();
    expect(cleanAssignment(undefined)).toBeUndefined();
  });
});

describe("cleanSignOff", () => {
  it("trims, and blank means none", () => {
    expect(cleanSignOff(" I have read it ")).toBe("I have read it");
    expect(cleanSignOff("  ")).toBeUndefined();
    expect(cleanSignOff(undefined)).toBeUndefined();
  });
});

describe("cleanPassMark", () => {
  it("is 1 to 100 and only with a knowledge check", () => {
    expect(cleanPassMark(80, true)).toBe(80);
    expect(cleanPassMark(80, false)).toBeUndefined();
    expect(cleanPassMark(undefined, true)).toBeUndefined();
    fails(() => cleanPassMark(0, true), /pass mark/i);
    fails(() => cleanPassMark(101, true), /pass mark/i);
    fails(() => cleanPassMark(70.5, true), /pass mark/i);
  });
});

describe("cleanQuiz", () => {
  it("keeps the original cleanup: trims, drops blank answers, follows the correct one", () => {
    expect(
      cleanQuiz([
        { question: " Q ", options: ["a", "", "b"], correctIndex: 2 },
      ]),
    ).toEqual([{ question: "Q", options: ["a", "b"], correctIndex: 1 }]);
  });

  it("still needs 2 answers, a correct one, text, and at most 5 questions", () => {
    fails(
      () => cleanQuiz([{ question: "Q", options: ["a"], correctIndex: 0 }]),
      /Question 1 needs at least 2 answers/,
    );
    fails(
      () =>
        cleanQuiz([{ question: "Q", options: ["a", "b"], correctIndex: 5 }]),
      /Question 1 needs a correct answer/,
    );
    fails(
      () =>
        cleanQuiz([{ question: " ", options: ["a", "b"], correctIndex: 0 }]),
      /Question 1 needs some text/,
    );
    const q = { question: "Q", options: ["a", "b"], correctIndex: 0 };
    fails(
      () => cleanQuiz(Array.from({ length: 6 }, () => q)),
      /up to 5 questions/,
    );
  });

  it("multi-select keeps every correct answer through blank removal", () => {
    expect(
      cleanQuiz([
        {
          question: "Q",
          type: "multi",
          options: ["a", "", "b", "c"],
          correctIndex: 0,
          correctIndexes: [3, 0],
        },
      ]),
    ).toEqual([
      {
        question: "Q",
        type: "multi",
        options: ["a", "b", "c"],
        correctIndex: 0,
        correctIndexes: [0, 2],
      },
    ]);
  });

  it("multi-select needs at least two correct answers and not all of them", () => {
    const base = { question: "Q", type: "multi" as const, correctIndex: 0 };
    fails(
      () =>
        cleanQuiz([{ ...base, options: ["a", "b", "c"], correctIndexes: [1] }]),
      /Question 1 needs at least 2 correct answers/,
    );
    fails(
      () =>
        cleanQuiz([
          { ...base, options: ["a", "b", "c"], correctIndexes: [0, 1, 2] },
        ]),
      /not all/i,
    );
  });

  it("an ordering question lists the items in the right order, and needs 2 to 6", () => {
    expect(
      cleanQuiz([
        {
          question: "Put in order",
          type: "order",
          options: ["first", " second ", "", "third"],
          correctIndex: 0,
        },
      ]),
    ).toEqual([
      {
        question: "Put in order",
        type: "order",
        options: ["first", "second", "third"],
        correctIndex: 0,
        correctOrder: [0, 1, 2],
      },
    ]);
    fails(
      () =>
        cleanQuiz([
          {
            question: "Q",
            type: "order",
            options: Array.from({ length: 7 }, () => "x"),
            correctIndex: 0,
          },
        ]),
      /up to 6 items/,
    );
  });

  it("keeps an explanation and a scenario, trimmed, and drops them when blank", () => {
    const q = cleanQuiz([
      {
        question: "Q",
        options: ["a", "b"],
        correctIndex: 0,
        explanation: " Because ",
        scenario: "  ",
      },
    ])?.[0];
    expect(q).toEqual({
      question: "Q",
      options: ["a", "b"],
      correctIndex: 0,
      explanation: "Because",
    });
  });

  it("a single question never keeps leftover multi or order fields", () => {
    const q = cleanQuiz([
      {
        question: "Q",
        type: "single",
        options: ["a", "b"],
        correctIndex: 1,
        correctIndexes: [0, 1],
        correctOrder: [1, 0],
      },
    ])?.[0];
    expect(q).toEqual({
      question: "Q",
      type: "single",
      options: ["a", "b"],
      correctIndex: 1,
    });
  });

  it("no questions means no check", () => {
    expect(cleanQuiz(undefined)).toBeUndefined();
    expect(cleanQuiz([])).toBeUndefined();
  });
});
