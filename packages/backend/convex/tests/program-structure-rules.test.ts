import { describe, expect, it } from "vitest";

import {
  cleanLogAnswers,
  cleanLogQuestions,
  MAX_SESSIONS,
  sessionCount,
} from "../programStructureRules";

const span = (value: number, unit: "days" | "weeks" | "months") => ({
  value,
  unit,
});

describe("sessionCount", () => {
  it("divides the length by how often it meets", () => {
    expect(sessionCount(span(12, "weeks"), span(1, "weeks"))).toBe(12);
    expect(sessionCount(span(6, "weeks"), span(2, "weeks"))).toBe(3);
    expect(sessionCount(span(90, "days"), span(7, "days"))).toBe(12);
    expect(sessionCount(span(30, "days"), span(1, "days"))).toBe(30);
  });

  it("mixes units: a month is 30 days and a week is 7", () => {
    expect(sessionCount(span(3, "months"), span(1, "weeks"))).toBe(12);
    expect(sessionCount(span(3, "months"), span(1, "months"))).toBe(3);
    expect(sessionCount(span(8, "weeks"), span(14, "days"))).toBe(4);
  });

  it("rounds down, and is never fewer than one", () => {
    expect(sessionCount(span(10, "days"), span(3, "days"))).toBe(3);
    expect(sessionCount(span(1, "weeks"), span(1, "months"))).toBe(1);
  });

  it("is capped", () => {
    expect(sessionCount(span(5000, "days"), span(1, "days"))).toBe(
      MAX_SESSIONS,
    );
  });

  it("needs whole numbers of 1 or more", () => {
    for (const bad of [0, -1, 1.5, 100_000]) {
      expect(() => sessionCount(span(bad, "weeks"), span(1, "weeks"))).toThrow(
        /Length/,
      );
      expect(() => sessionCount(span(4, "weeks"), span(bad, "weeks"))).toThrow(
        /often/,
      );
    }
  });
});

describe("cleanLogQuestions", () => {
  it("trims, and keeps options only for a choice", () => {
    expect(
      cleanLogQuestions([
        {
          id: "a",
          label: " What went well? ",
          kind: "long_text",
          options: ["x"],
        },
        {
          id: "b",
          label: "Mood",
          kind: "single_choice",
          options: [" good ", "", "bad"],
        },
        { id: "c", label: "Energy", kind: "scale" },
      ]),
    ).toEqual([
      { id: "a", label: "What went well?", kind: "long_text" },
      {
        id: "b",
        label: "Mood",
        kind: "single_choice",
        options: ["good", "bad"],
      },
      { id: "c", label: "Energy", kind: "scale" },
    ]);
  });

  it("knows yes/no and the two team-member kinds, which take no options", () => {
    expect(
      cleanLogQuestions([
        { id: "a", label: "Any concerns?", kind: "yes_no", options: ["x"] },
        { id: "b", label: "Who was absent?", kind: "members", options: ["x"] },
        { id: "c", label: "Who behaved poorly?", kind: "member" },
      ]),
    ).toEqual([
      { id: "a", label: "Any concerns?", kind: "yes_no" },
      { id: "b", label: "Who was absent?", kind: "members" },
      { id: "c", label: "Who behaved poorly?", kind: "member" },
    ]);
  });

  it("needs text, a choice with two options, and distinct ids", () => {
    expect(() =>
      cleanLogQuestions([{ id: "a", label: " ", kind: "short_text" }]),
    ).toThrow(/some text/);
    expect(() =>
      cleanLogQuestions([
        { id: "a", label: "Q", kind: "single_choice", options: ["x"] },
      ]),
    ).toThrow(/at least 2 options/);
    expect(() =>
      cleanLogQuestions([
        { id: "a", label: "Q", kind: "short_text" },
        { id: "a", label: "R", kind: "short_text" },
      ]),
    ).toThrow(/ids/);
  });

  it("allows up to 20", () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `q${i}`,
        label: "Q",
        kind: "short_text" as const,
      }));
    expect(cleanLogQuestions(many(20))).toHaveLength(20);
    expect(() => cleanLogQuestions(many(21))).toThrow(/up to 20/);
  });
});

describe("cleanLogAnswers", () => {
  const questions = [
    { id: "t", label: "Notes", kind: "long_text" as const },
    {
      id: "c",
      label: "Mood",
      kind: "single_choice" as const,
      options: ["good", "bad"],
    },
    { id: "s", label: "Energy", kind: "scale" as const },
    { id: "y", label: "Any concerns?", kind: "yes_no" as const },
    { id: "m1", label: "Behaved poorly", kind: "member" as const },
    { id: "ms", label: "Absent", kind: "members" as const },
  ];
  const team = [
    { userId: "u1", name: "Amira K" },
    { userId: "u2", name: "Ben T" },
    { userId: "u3", name: "Cleo R" },
  ];

  it("keeps the question's text with each answer, trims, and skips blanks and unknown questions", () => {
    expect(
      cleanLogAnswers(
        questions,
        [
          { questionId: "t", value: "  it went well " },
          { questionId: "c", value: "" },
          { questionId: "s", value: "4" },
          { questionId: "y", value: "No" },
          { questionId: "gone", value: "x" },
        ],
        team,
      ),
    ).toEqual([
      { questionId: "t", label: "Notes", value: "it went well" },
      { questionId: "s", label: "Energy", value: "4" },
      { questionId: "y", label: "Any concerns?", value: "No" },
    ]);
  });

  it("team-member answers keep who was chosen, and their names to read", () => {
    expect(
      cleanLogAnswers(
        questions,
        [
          { questionId: "ms", userIds: ["u1", "u3", "u1"] },
          { questionId: "m1", userIds: ["u2"] },
        ],
        team,
      ),
    ).toEqual([
      {
        questionId: "m1",
        label: "Behaved poorly",
        value: "Ben T",
        userIds: ["u2"],
      },
      {
        questionId: "ms",
        label: "Absent",
        value: "Amira K, Cleo R",
        userIds: ["u1", "u3"],
      },
    ]);
  });

  it("no one chosen is no answer", () => {
    expect(
      cleanLogAnswers(questions, [{ questionId: "ms", userIds: [] }], team),
    ).toEqual([]);
  });

  it("only people on the team can be chosen, and only one for a single-person question", () => {
    expect(() =>
      cleanLogAnswers(
        questions,
        [{ questionId: "ms", userIds: ["stranger"] }],
        team,
      ),
    ).toThrow(/not on your team/);
    expect(() =>
      cleanLogAnswers(
        questions,
        [{ questionId: "m1", userIds: ["u1", "u2"] }],
        team,
      ),
    ).toThrow(/Choose one person/);
  });

  it("a typed name in place of a choice is ignored", () => {
    expect(
      cleanLogAnswers(questions, [{ questionId: "ms", value: "Amira" }], team),
    ).toEqual([]);
  });

  it("only accepts a listed option, 1 to 5, and Yes or No", () => {
    expect(() =>
      cleanLogAnswers(questions, [{ questionId: "c", value: "meh" }], team),
    ).toThrow(/Choose an option/);
    expect(() =>
      cleanLogAnswers(questions, [{ questionId: "s", value: "6" }], team),
    ).toThrow(/1 to 5/);
    expect(() =>
      cleanLogAnswers(questions, [{ questionId: "y", value: "maybe" }], team),
    ).toThrow(/Yes or No/);
  });

  it("refuses an absurdly long answer", () => {
    expect(() =>
      cleanLogAnswers(
        questions,
        [{ questionId: "t", value: "x".repeat(5001) }],
        team,
      ),
    ).toThrow(/too long/);
  });
});
