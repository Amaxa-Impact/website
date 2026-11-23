import { describe, expect, it } from "vitest";

import { parseBlocks, parseInline } from "./rich-text";

describe("parseInline", () => {
  it("leaves plain text alone", () => {
    expect(parseInline("hello there")).toEqual([
      { type: "text", text: "hello there" },
    ]);
  });

  it("finds bold text", () => {
    expect(parseInline("a **b** c")).toEqual([
      { type: "text", text: "a " },
      { type: "bold", text: "b" },
      { type: "text", text: " c" },
    ]);
  });

  it("links bare web addresses without taking trailing punctuation", () => {
    expect(parseInline("see https://a.org/x, then")).toEqual([
      { type: "text", text: "see " },
      { type: "link", text: "https://a.org/x", href: "https://a.org/x" },
      { type: "text", text: ", then" },
    ]);
  });

  it("links [text](address)", () => {
    expect(parseInline("open [the deck](https://figma.com/d) now")).toEqual([
      { type: "text", text: "open " },
      { type: "link", text: "the deck", href: "https://figma.com/d" },
      { type: "text", text: " now" },
    ]);
  });

  it("only links http and https", () => {
    expect(parseInline("[x](javascript:alert(1))")).toEqual([
      { type: "text", text: "[x](javascript:alert(1))" },
    ]);
  });

  it("an unmatched ** stays as typed", () => {
    expect(parseInline("2 ** 3")).toEqual([{ type: "text", text: "2 ** 3" }]);
  });
});

describe("parseBlocks", () => {
  it("makes paragraphs of consecutive lines, split at blank lines", () => {
    expect(parseBlocks("one\ntwo\n\nthree")).toEqual([
      { type: "paragraph", lines: ["one", "two"] },
      { type: "paragraph", lines: ["three"] },
    ]);
  });

  it("makes headings of # and ##", () => {
    expect(parseBlocks("# Big\n## Small\ntext")).toEqual([
      { type: "heading", level: 1, text: "Big" },
      { type: "heading", level: 2, text: "Small" },
      { type: "paragraph", lines: ["text"] },
    ]);
  });

  it("groups bullet lines, with - or *", () => {
    expect(parseBlocks("- a\n* b\n- c")).toEqual([
      { type: "list", ordered: false, items: ["a", "b", "c"] },
    ]);
  });

  it("groups numbered lines", () => {
    expect(parseBlocks("1. first\n2. second")).toEqual([
      { type: "list", ordered: true, items: ["first", "second"] },
    ]);
  });

  it("makes checklists of [ ] and [x]", () => {
    expect(parseBlocks("[ ] one\n[x] two\n[X] three")).toEqual([
      {
        type: "checklist",
        items: [
          { checked: false, text: "one" },
          { checked: true, text: "two" },
          { checked: true, text: "three" },
        ],
      },
    ]);
  });

  it("a bullet list and a paragraph stay separate", () => {
    expect(parseBlocks("intro\n- a\n- b\noutro")).toEqual([
      { type: "paragraph", lines: ["intro"] },
      { type: "list", ordered: false, items: ["a", "b"] },
      { type: "paragraph", lines: ["outro"] },
    ]);
  });

  it("a # with no space is just text, not a heading", () => {
    expect(parseBlocks("#hashtag")).toEqual([
      { type: "paragraph", lines: ["#hashtag"] },
    ]);
  });

  it("handles Windows line endings and surrounding blank space", () => {
    expect(parseBlocks("\r\n# T\r\n\r\ntext\r\n")).toEqual([
      { type: "heading", level: 1, text: "T" },
      { type: "paragraph", lines: ["text"] },
    ]);
  });

  it("nothing in, nothing out", () => {
    expect(parseBlocks("")).toEqual([]);
    expect(parseBlocks("  \n \n")).toEqual([]);
  });
});
