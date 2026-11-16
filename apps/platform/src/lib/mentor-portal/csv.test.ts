import { describe, expect, it } from "vitest";

import { guideTemplate, parseCsv, parseGuideCsv, toCsv } from "./csv";

describe("toCsv", () => {
  it("starts with a byte-order mark and quotes what needs it", () => {
    const out = toCsv([["a,b", 'say "hi"', "line\nbreak"]]);
    expect(out.charCodeAt(0)).toBe(0xfeff);
    expect(out.slice(1)).toBe('"a,b","say ""hi""","line\nbreak"');
  });

  it("neutralizes formulas", () => {
    expect(toCsv([["=SUM(A1)"]]).slice(1)).toBe("'=SUM(A1)");
  });

  it("round-trips non-English text", () => {
    const row = ["أميرة", "Tigrinya: ሰላም", "naïve, café"];
    expect(parseCsv(toCsv([row]))).toEqual([row]);
  });
});

describe("parseGuideCsv", () => {
  const header =
    "Session,Title,Objectives,Session prompts,Resources,Post-session activities";

  it("loads the template field by field", () => {
    const { sessions, errors } = parseGuideCsv(guideTemplate());
    expect(errors).toEqual([]);
    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toEqual({
      title: "Getting to know each other",
      objectives: "Build trust",
      prompts: "What brought you here?",
      resources: "https://example.org/guide",
      postActivities: "Share one goal",
    });
  });

  it("keeps 15 sessions with multi-line cells intact", () => {
    const body = Array.from(
      { length: 15 },
      (_, i) => `${i + 1},T${i + 1},"line 1\nline 2",P,R,A`,
    ).join("\n");
    const { sessions, errors } = parseGuideCsv(`${header}\n${body}`);
    expect(errors).toEqual([]);
    expect(sessions).toHaveLength(15);
    expect(sessions[14]?.objectives).toBe("line 1\nline 2");
  });

  it("lists bad rows by the number the spreadsheet shows", () => {
    const { errors } = parseGuideCsv(`${header}\n1,,O,P,R,A\n3,T,O,P,R,A`);
    expect(errors).toEqual([
      { row: 2, message: "Title is empty" },
      { row: 3, message: "Session number should be 2" },
    ]);
  });

  it("says which column is missing", () => {
    expect(parseGuideCsv("Session,Title\n1,T").errors[0]?.message).toMatch(
      /Objectives/,
    );
  });
});
