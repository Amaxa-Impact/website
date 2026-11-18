import { describe, expect, it } from "vitest";

import {
  describeStaffing,
  formatIsoDate,
  formatProgramDates,
  movablePrograms,
  pluralize,
  validateProgramForm,
} from "./programs";

const blank = { name: "", description: "", startDate: "", endDate: "" };

describe("validateProgramForm", () => {
  it("needs a name", () => {
    expect(validateProgramForm({ ...blank, name: "   " })).toEqual({
      ok: false,
      errors: { name: "A program needs a name" },
    });
  });

  it("trims and drops blank optional fields", () => {
    expect(
      validateProgramForm({
        ...blank,
        name: "  AWS training ",
        description: " ",
      }),
    ).toEqual({ ok: true, value: { name: "AWS training" } });
  });

  it("keeps the fields that were filled in", () => {
    expect(
      validateProgramForm({
        name: "Cohort 1",
        description: " Spring ",
        startDate: "2026-01-05",
        endDate: "2026-03-20",
      }),
    ).toEqual({
      ok: true,
      value: {
        name: "Cohort 1",
        description: "Spring",
        startDate: "2026-01-05",
        endDate: "2026-03-20",
      },
    });
  });

  it("rejects an end date before the start date", () => {
    const result = validateProgramForm({
      ...blank,
      name: "x",
      startDate: "2026-03-20",
      endDate: "2026-01-05",
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.endDate).toMatch(/before the start/);
  });

  it("allows the same day, and a single date", () => {
    expect(
      validateProgramForm({
        ...blank,
        name: "x",
        startDate: "2026-03-20",
        endDate: "2026-03-20",
      }).ok,
    ).toBe(true);
    expect(
      validateProgramForm({ ...blank, name: "x", endDate: "2026-03-20" }).ok,
    ).toBe(true);
  });

  it("reports every problem at once", () => {
    const result = validateProgramForm({
      name: "",
      description: "",
      startDate: "2026-03-20",
      endDate: "2026-01-05",
    });
    expect(!result.ok && Object.keys(result.errors).sort()).toEqual([
      "endDate",
      "name",
    ]);
  });
});

describe("pluralize", () => {
  it("handles one, none and many", () => {
    expect(pluralize(1, "team")).toBe("1 team");
    expect(pluralize(0, "team")).toBe("0 teams");
    expect(pluralize(12, "team")).toBe("12 teams");
  });
});

describe("dates", () => {
  it("formats a calendar date without time-zone drift", () => {
    expect(formatIsoDate("2026-03-09")).toBe("9 Mar 2026");
    expect(formatIsoDate("2026-12-31")).toBe("31 Dec 2026");
  });

  it("returns what it cannot read", () => {
    expect(formatIsoDate("soon")).toBe("soon");
  });

  it("describes the range a program runs", () => {
    expect(formatProgramDates("2026-01-05", "2026-03-20")).toBe(
      "5 Jan 2026 to 20 Mar 2026",
    );
    expect(formatProgramDates("2026-01-05", undefined)).toBe(
      "Starts 5 Jan 2026",
    );
    expect(formatProgramDates(undefined, "2026-03-20")).toBe(
      "Ends 20 Mar 2026",
    );
    expect(formatProgramDates(undefined, undefined)).toBe("");
  });
});

describe("movablePrograms", () => {
  const programs = [
    { _id: "a", status: "active" as const },
    { _id: "b", status: "active" as const },
    { _id: "c", status: "archived" as const },
  ];

  it("offers other active programs only", () => {
    expect(movablePrograms(programs, "a").map((p) => p._id)).toEqual(["b"]);
  });

  it("offers nothing when there is no other active program", () => {
    expect(movablePrograms(programs.slice(0, 1), "a")).toEqual([]);
    expect(movablePrograms([{ _id: "c", status: "archived" }], "x")).toEqual(
      [],
    );
  });
});

describe("describeStaffing", () => {
  it("is null for a complete team", () => {
    expect(describeStaffing({ coachesNeeded: 0, membersNeeded: 0 })).toBeNull();
  });

  it("says what is missing", () => {
    expect(describeStaffing({ coachesNeeded: 1, membersNeeded: 0 })).toBe(
      "Needs a coach",
    );
    expect(describeStaffing({ coachesNeeded: 0, membersNeeded: 1 })).toBe(
      "Needs 1 member",
    );
    expect(describeStaffing({ coachesNeeded: 0, membersNeeded: 2 })).toBe(
      "Needs 2 members",
    );
    expect(describeStaffing({ coachesNeeded: 1, membersNeeded: 2 })).toBe(
      "Needs a coach and 2 members",
    );
  });
});
