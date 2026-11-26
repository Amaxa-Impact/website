import { describe, expect, it } from "vitest";

import {
  cleanNoteAnswers,
  cleanNoteQuestions,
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

describe("cleanNoteQuestions", () => {
  it("trims, and keeps options only for a choice", () => {
    expect(
      cleanNoteQuestions([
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

  it("needs text, a choice with two options, and distinct ids", () => {
    expect(() =>
      cleanNoteQuestions([{ id: "a", label: " ", kind: "short_text" }]),
    ).toThrow(/some text/);
    expect(() =>
      cleanNoteQuestions([
        { id: "a", label: "Q", kind: "single_choice", options: ["x"] },
      ]),
    ).toThrow(/at least 2 options/);
    expect(() =>
      cleanNoteQuestions([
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
    expect(cleanNoteQuestions(many(20))).toHaveLength(20);
    expect(() => cleanNoteQuestions(many(21))).toThrow(/up to 20/);
  });
});

describe("cleanNoteAnswers", () => {
  const questions = [
    { id: "t", label: "Notes", kind: "long_text" as const },
    {
      id: "c",
      label: "Mood",
      kind: "single_choice" as const,
      options: ["good", "bad"],
    },
    { id: "s", label: "Energy", kind: "scale" as const },
  ];

  it("keeps the question's text with each answer, trims, and skips blanks and unknown questions", () => {
    expect(
      cleanNoteAnswers(questions, [
        { questionId: "t", value: "  it went well " },
        { questionId: "c", value: "" },
        { questionId: "s", value: "4" },
        { questionId: "gone", value: "x" },
      ]),
    ).toEqual([
      { questionId: "t", label: "Notes", value: "it went well" },
      { questionId: "s", label: "Energy", value: "4" },
    ]);
  });

  it("only accepts a listed option, and 1 to 5", () => {
    expect(() =>
      cleanNoteAnswers(questions, [{ questionId: "c", value: "meh" }]),
    ).toThrow(/Choose an option/);
    expect(() =>
      cleanNoteAnswers(questions, [{ questionId: "s", value: "6" }]),
    ).toThrow(/1 to 5/);
    expect(() =>
      cleanNoteAnswers(questions, [{ questionId: "s", value: "0" }]),
    ).toThrow(/1 to 5/);
  });

  it("refuses an absurdly long answer", () => {
    expect(() =>
      cleanNoteAnswers(questions, [
        { questionId: "t", value: "x".repeat(5001) },
      ]),
    ).toThrow(/too long/);
  });
});
