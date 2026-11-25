import { describe, expect, it } from "vitest";

import {
  describeStaffing,
  formatIsoDate,
  formatProgramDates,
  movablePrograms,
  pluralize,
  roleLabel,
  settingsToForm,
  validateProgramForm,
  validateSettingsForm,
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

describe("program settings form", () => {
  const defaults = {
    bufferMethod: "half" as const,
    safeRatio: 1.5,
    mentorPortalEnabled: true,
    coachLabel: "Coach",
    memberLabel: "Member",
    homeLabel: "Home",
    planLabel: "Project Plan",
    hubLabel: "Mentor Hub",
  };

  it("starts from the program's resolved settings", () => {
    expect(
      settingsToForm({ ...defaults, safeRatio: 2, defaultTemplateId: "t1" }),
    ).toEqual({
      bufferMethod: "half",
      safeRatio: "2",
      mentorPortalEnabled: true,
      coachLabel: "Coach",
      memberLabel: "Member",
      homeLabel: "Home",
      planLabel: "Project Plan",
      hubLabel: "Mentor Hub",
      defaultTemplateId: "t1",
    });
    expect(settingsToForm(defaults).defaultTemplateId).toBe("");
  });

  it("stores nothing when nothing differs from the defaults", () => {
    expect(validateSettingsForm(settingsToForm(defaults))).toEqual({
      ok: true,
      value: {},
    });
  });

  it("stores only what was changed", () => {
    const form = {
      ...settingsToForm(defaults),
      bufferMethod: "rss" as const,
      safeRatio: "2.5",
      mentorPortalEnabled: false,
      coachLabel: " Trainer ",
      memberLabel: "Trainee",
      defaultTemplateId: "t1",
    };
    expect(validateSettingsForm(form)).toEqual({
      ok: true,
      value: {
        bufferMethod: "rss",
        safeRatio: 2.5,
        mentorPortalEnabled: false,
        coachLabel: "Trainer",
        memberLabel: "Trainee",
        defaultTemplateId: "t1",
      },
    });
  });

  it("treats a blank label as the default", () => {
    const form = { ...settingsToForm(defaults), coachLabel: "  " };
    expect(validateSettingsForm(form)).toEqual({ ok: true, value: {} });
  });

  it.each(["", "  ", "abc", "0.9", "0", "-2", "Infinity"])(
    "rejects a safe ratio of %j",
    (safeRatio) => {
      const result = validateSettingsForm({
        ...settingsToForm(defaults),
        safeRatio,
      });
      expect(result.ok).toBe(false);
      expect(!result.ok && result.errors.safeRatio).toBeDefined();
    },
  );

  it("accepts a ratio of exactly 1", () => {
    expect(
      validateSettingsForm({ ...settingsToForm(defaults), safeRatio: "1" }),
    ).toEqual({ ok: true, value: { safeRatio: 1 } });
  });

  it("stores a renamed sidebar item, and nothing for one left at its default", () => {
    const result = validateSettingsForm({
      ...settingsToForm(defaults),
      planLabel: " Sprint Board ",
      hubLabel: "Training",
      homeLabel: "Home",
    });
    expect(result).toEqual({
      ok: true,
      value: { planLabel: "Sprint Board", hubLabel: "Training" },
    });
  });

  it("a blank sidebar name goes back to the default", () => {
    expect(
      validateSettingsForm({ ...settingsToForm(defaults), hubLabel: "  " }),
    ).toEqual({ ok: true, value: {} });
  });

  it("rejects labels over 30 characters", () => {
    const result = validateSettingsForm({
      ...settingsToForm(defaults),
      coachLabel: "x".repeat(31),
      memberLabel: "y".repeat(31),
      hubLabel: "z".repeat(31),
    });
    expect(!result.ok && Object.keys(result.errors).sort()).toEqual([
      "coachLabel",
      "hubLabel",
      "memberLabel",
    ]);
    expect(
      validateSettingsForm({
        ...settingsToForm(defaults),
        coachLabel: "x".repeat(30),
      }).ok,
    ).toBe(true);
  });
});

describe("roleLabel", () => {
  it("uses the program's own words", () => {
    const labels = { coachLabel: "Trainer", memberLabel: "Trainee" };
    expect(roleLabel("coach", labels)).toBe("Trainer");
    expect(roleLabel("member", labels)).toBe("Trainee");
  });

  it("falls back to Coach and Member", () => {
    expect(roleLabel("coach")).toBe("Coach");
    expect(roleLabel("member")).toBe("Member");
  });
});
