import { describe, expect, it } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import {
  contentToArgs,
  contentToForm,
  emptyContent,
  questionsToArgs,
  questionsToForm,
} from "./program-structure-form";

describe("a part of a session in the form", () => {
  it("nothing in it is an empty form, and an empty form sends nothing but blanks", () => {
    expect(contentToForm(undefined)).toEqual(emptyContent());
    expect(contentToArgs(emptyContent())).toEqual({
      body: "",
      videoUrl: "",
      linkUrl: "",
      resources: [],
    });
  });

  it("keeps everything it had, including the file", () => {
    const stored = {
      body: "Text",
      videoUrl: "https://v.org",
      linkUrl: "https://l.org",
      fileStorageId: "f1" as Id<"_storage">,
      fileName: "plan.pdf",
      resources: [{ label: "Deck", url: "https://d.org" }],
    };
    const form = contentToForm(stored);
    expect(form.file).toEqual({ id: "f1", name: "plan.pdf" });
    expect(contentToArgs(form)).toEqual(stored);
  });
});

describe("the note questions in the form", () => {
  it("round-trips, with choices one per line", () => {
    const stored = [
      { id: "a", label: "Notes", kind: "long_text" as const },
      {
        id: "b",
        label: "Mood",
        kind: "single_choice" as const,
        options: ["good", "bad"],
      },
    ];
    const form = questionsToForm(stored);
    expect(form[1]?.options).toBe("good\nbad");
    expect(questionsToArgs(form)).toEqual([
      { id: "a", label: "Notes", kind: "long_text" },
      {
        id: "b",
        label: "Mood",
        kind: "single_choice",
        options: ["good", "bad"],
      },
    ]);
  });

  it("sends options only for a choice question", () => {
    expect(
      questionsToArgs([
        { id: "a", label: "Q", kind: "scale", options: "x\ny" },
      ]),
    ).toEqual([{ id: "a", label: "Q", kind: "scale" }]);
  });

  it("no questions yet is an empty list", () => {
    expect(questionsToForm(undefined)).toEqual([]);
  });
});
