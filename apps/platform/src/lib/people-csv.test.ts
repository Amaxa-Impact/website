import { describe, expect, it } from "vitest";

import type { Defaults, ProgramRef } from "./people-csv";
import { groupByProgram, parsePeopleList, splitRow } from "./people-csv";

const programs: ProgramRef[] = [
  {
    id: "pA",
    name: "Fall Cohort",
    coachLabel: "Coach",
    memberLabel: "Member",
    teams: [
      { id: "t1", name: "Orca Fundraiser" },
      { id: "t2", name: "Demo Team" },
    ],
  },
  {
    id: "pB",
    name: "Undergraduate Research",
    coachLabel: "Trainer",
    memberLabel: "Trainee",
    teams: [{ id: "t3", name: "Lab 1" }],
  },
];
const defaults = (over: Partial<Defaults> = {}): Defaults => ({
  programId: "pA",
  role: "member",
  mentorType: null,
  teamId: null,
  ...over,
});

describe("splitRow", () => {
  it("splits commas, semicolons and tabs, and honours quotes", () => {
    expect(splitRow("a,b,c")).toEqual(["a", "b", "c"]);
    expect(splitRow("a;b")).toEqual(["a", "b"]);
    expect(splitRow("a\tb")).toEqual(["a", "b"]);
    expect(splitRow('"Doe, Jane",x')).toEqual(["Doe, Jane", "x"]);
    expect(splitRow('"say ""hi""",x')).toEqual(['say "hi"', "x"]);
  });
});

describe("a plain list of emails", () => {
  it("uses the defaults for every person, one email per line", () => {
    const r = parsePeopleList(
      "A@x.org\nb@x.org\n\n  c@x.org  ",
      programs,
      defaults({ role: "coach", mentorType: "technical", teamId: "t1" }),
    );
    expect(r.errors).toEqual([]);
    expect(r.people).toEqual([
      {
        programId: "pA",
        email: "a@x.org",
        role: "coach",
        mentorType: "technical",
        teamId: "t1",
      },
      {
        programId: "pA",
        email: "b@x.org",
        role: "coach",
        mentorType: "technical",
        teamId: "t1",
      },
      {
        programId: "pA",
        email: "c@x.org",
        role: "coach",
        mentorType: "technical",
        teamId: "t1",
      },
    ]);
  });

  it("members get no mentor type", () => {
    const r = parsePeopleList(
      "a@x.org",
      programs,
      defaults({ mentorType: "technical" }),
    );
    expect(r.people[0]).toEqual({
      programId: "pA",
      email: "a@x.org",
      role: "member",
    });
  });

  it("collapses repeats and reports bad lines with their line number", () => {
    const r = parsePeopleList(
      "a@x.org\nA@x.org\nnot an email\nb@x.org",
      programs,
      defaults(),
    );
    expect(r.people.map((p) => p.email)).toEqual(["a@x.org", "b@x.org"]);
    expect(r.duplicates).toBe(1);
    expect(r.errors).toEqual([
      { line: 3, text: "not an email", reason: "Not a valid email address" },
    ]);
  });

  it("needs a program from somewhere", () => {
    const r = parsePeopleList(
      "a@x.org",
      programs,
      defaults({ programId: null }),
    );
    expect(r.people).toEqual([]);
    expect(r.errors[0]?.reason).toMatch(/Choose a program/);
  });
});

describe("a CSV with columns", () => {
  const csv = [
    "email,program,role,team,mentor type",
    "m1@x.org,Fall Cohort,member,,",
    "m2@x.org,Fall Cohort,member,Demo Team,",
    "c1@x.org,Undergraduate Research,Trainer,Lab 1,soft skills",
    "c2@x.org,Undergraduate Research,coach,,technical",
  ].join("\n");

  it("puts different people in different programs with different roles", () => {
    const r = parsePeopleList(csv, programs, defaults({ programId: null }));
    expect(r.errors).toEqual([]);
    expect(r.people).toEqual([
      { programId: "pA", email: "m1@x.org", role: "member" },
      { programId: "pA", email: "m2@x.org", role: "member", teamId: "t2" },
      {
        programId: "pB",
        email: "c1@x.org",
        role: "coach",
        mentorType: "soft_skills",
        teamId: "t3",
      },
      {
        programId: "pB",
        email: "c2@x.org",
        role: "coach",
        mentorType: "technical",
      },
    ]);
    expect(
      groupByProgram(r.people).map((g) => [g.programId, g.people.length]),
    ).toEqual([
      ["pA", 2],
      ["pB", 2],
    ]);
  });

  it("understands the program's own words for the roles, in any case", () => {
    const r = parsePeopleList(
      "email,program,role\na@x.org,Undergraduate Research,TRAINEE\nb@x.org,undergraduate research,trainer",
      programs,
      defaults({ programId: null }),
    );
    expect(r.people.map((p) => p.role)).toEqual(["member", "coach"]);
  });

  it("accepts any column order and mentee/student/mentor as synonyms", () => {
    const r = parsePeopleList(
      "role,email,program\nmentee,a@x.org,Fall Cohort\nmentor,b@x.org,Fall Cohort",
      programs,
      defaults({ programId: null }),
    );
    expect(r.people.map((p) => [p.email, p.role])).toEqual([
      ["a@x.org", "member"],
      ["b@x.org", "coach"],
    ]);
  });

  it("blank cells fall back to the defaults", () => {
    const r = parsePeopleList(
      "email,role\na@x.org,\nb@x.org,coach",
      programs,
      defaults({ role: "member" }),
    );
    expect(r.people.map((p) => p.role)).toEqual(["member", "coach"]);
  });

  it("the default team only applies to the default program", () => {
    const r = parsePeopleList(
      "email,program\na@x.org,Fall Cohort\nb@x.org,Undergraduate Research",
      programs,
      defaults({ teamId: "t1" }),
    );
    expect(r.people[0]?.teamId).toBe("t1");
    expect(r.people[1]?.teamId).toBeUndefined();
  });

  it("the same email can be in two programs", () => {
    const r = parsePeopleList(
      "email,program\na@x.org,Fall Cohort\na@x.org,Undergraduate Research",
      programs,
      defaults({ programId: null }),
    );
    expect(r.people).toHaveLength(2);
    expect(r.duplicates).toBe(0);
  });

  it("reports unknown programs, roles, teams and types by line, and keeps the good rows", () => {
    const r = parsePeopleList(
      [
        "email,program,role,team,type",
        "a@x.org,Nope,member,,",
        "b@x.org,Fall Cohort,boss,,",
        "c@x.org,Fall Cohort,member,Missing Team,",
        "d@x.org,Fall Cohort,coach,,wizard",
        "e@x.org,Fall Cohort,member,,",
      ].join("\n"),
      programs,
      defaults({ programId: null }),
    );
    expect(r.people.map((p) => p.email)).toEqual(["e@x.org"]);
    expect(r.errors.map((e) => [e.line, e.reason])).toEqual([
      [2, 'No program called "Nope"'],
      [3, 'Unknown role "boss"'],
      [4, 'No team called "Missing Team" in Fall Cohort'],
      [5, 'Unknown mentor type "wizard"'],
    ]);
  });

  it("works with quoted cells and Windows line endings", () => {
    const r = parsePeopleList(
      'Email,Program\r\n"a@x.org","Fall Cohort"\r\n',
      programs,
      defaults({ programId: null }),
    );
    expect(r.people).toEqual([
      { programId: "pA", email: "a@x.org", role: "member" },
    ]);
  });
});
