/**
 * Reading a pasted list of people to invite: plain emails, or a CSV whose
 * header names any of `email`, `program`, `role`, `team` and `mentor type`.
 * Each row can name its own program, so one paste can put 10 people in one
 * program as members and 10 in another as coaches. Rows without a program,
 * role, team or mentor type use the defaults chosen in the dialog.
 */

export type Role = "coach" | "member";
export type MentorType = "soft_skills" | "technical" | "both";

export interface ProgramRef {
  id: string;
  name: string;
  /** What the program calls its coaches and members. */
  coachLabel: string;
  memberLabel: string;
  teams: { id: string; name: string }[];
}

export interface Defaults {
  programId: string | null;
  role: Role;
  mentorType: MentorType | null;
  teamId: string | null;
}

export interface ParsedPerson {
  programId: string;
  email: string;
  role: Role;
  mentorType?: MentorType;
  teamId?: string;
}

export interface ParseResult {
  people: ParsedPerson[];
  errors: { line: number; text: string; reason: string }[];
  /** Rows repeating an email already listed for the same program. */
  duplicates: number;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Splits one CSV row, honouring double quotes. */
export function splitRow(row: string): string[] {
  const delimiter = row.includes("\t")
    ? "\t"
    : row.includes(";") && !row.includes(",")
      ? ";"
      : ",";
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row.charAt(i);
    if (quoted) {
      if (ch === '"' && row.charAt(i + 1) === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

type Columns = Partial<
  Record<"email" | "program" | "role" | "team" | "type", number>
>;

const HEADERS: Record<string, "email" | "program" | "role" | "team" | "type"> =
  {
    email: "email",
    "e-mail": "email",
    "email address": "email",
    program: "program",
    role: "role",
    team: "team",
    "mentor type": "type",
    type: "type",
  };

const key = (text: string) => text.trim().toLowerCase();

function roleFrom(text: string, program: ProgramRef): Role | null {
  const word = key(text);
  if (word === key(program.coachLabel) || ["coach", "mentor"].includes(word))
    return "coach";
  if (
    word === key(program.memberLabel) ||
    ["member", "student", "mentee"].includes(word)
  ) {
    return "member";
  }
  return null;
}

function mentorTypeFrom(text: string): MentorType | null {
  const word = key(text).replace(/[_-]/g, " ");
  if (["soft skills", "soft"].includes(word)) return "soft_skills";
  if (["technical", "tech"].includes(word)) return "technical";
  if (word === "both") return "both";
  return null;
}

export function parsePeopleList(
  text: string,
  programs: ProgramRef[],
  defaults: Defaults,
): ParseResult {
  const result: ParseResult = { people: [], errors: [], duplicates: 0 };
  const lines = text.split(/\r?\n/);
  const seen = new Set<string>();
  const state: { columns: Columns | null } = { columns: null };

  lines.forEach((raw, index) => {
    const line = index + 1;
    if (raw.trim() === "") return;
    const cells = splitRow(raw);

    if (state.columns === null && !raw.includes("@")) {
      const found: Columns = {};
      cells.forEach((cell, i) => {
        const name = HEADERS[key(cell)];
        if (name && found[name] === undefined) found[name] = i;
      });
      if (found.email !== undefined) {
        state.columns = found;
        return;
      }
    }

    const emailCell =
      state.columns?.email !== undefined
        ? cells[state.columns.email]
        : cells.find((cell) => cell.includes("@"));
    const email = (emailCell ?? "").trim().toLowerCase();
    if (!EMAIL.test(email)) {
      result.errors.push({
        line,
        text: raw.trim(),
        reason: "Not a valid email address",
      });
      return;
    }
    const cell = (name: "program" | "role" | "team" | "type") => {
      const at = state.columns?.[name];
      return at === undefined ? "" : (cells[at] ?? "").trim();
    };

    // Which program.
    let program: ProgramRef | undefined;
    const programText = cell("program");
    if (programText !== "") {
      program = programs.find((p) => key(p.name) === key(programText));
      if (!program) {
        result.errors.push({
          line,
          text: raw.trim(),
          reason: `No program called "${programText}"`,
        });
        return;
      }
    } else if (defaults.programId !== null) {
      program = programs.find((p) => p.id === defaults.programId);
    }
    if (!program) {
      result.errors.push({
        line,
        text: raw.trim(),
        reason: "Choose a program, or add a program column",
      });
      return;
    }

    // Role, mentor type and team.
    let role: Role = defaults.role;
    if (cell("role") !== "") {
      const parsed = roleFrom(cell("role"), program);
      if (!parsed) {
        result.errors.push({
          line,
          text: raw.trim(),
          reason: `Unknown role "${cell("role")}"`,
        });
        return;
      }
      role = parsed;
    }
    let mentorType: MentorType | undefined = defaults.mentorType ?? undefined;
    if (cell("type") !== "") {
      const parsed = mentorTypeFrom(cell("type"));
      if (!parsed) {
        result.errors.push({
          line,
          text: raw.trim(),
          reason: `Unknown mentor type "${cell("type")}"`,
        });
        return;
      }
      mentorType = parsed;
    }
    let teamId: string | undefined =
      defaults.programId === program.id
        ? (defaults.teamId ?? undefined)
        : undefined;
    if (cell("team") !== "") {
      const team = program.teams.find((t) => key(t.name) === key(cell("team")));
      if (!team) {
        result.errors.push({
          line,
          text: raw.trim(),
          reason: `No team called "${cell("team")}" in ${program.name}`,
        });
        return;
      }
      teamId = team.id;
    }

    const id = `${program.id}:${email}`;
    if (seen.has(id)) {
      result.duplicates++;
      return;
    }
    seen.add(id);
    result.people.push({
      programId: program.id,
      email,
      role,
      ...(role === "coach" && mentorType ? { mentorType } : {}),
      ...(teamId ? { teamId } : {}),
    });
  });
  return result;
}

/** The people grouped by program, in the order each program first appears. */
export function groupByProgram(people: ParsedPerson[]) {
  const groups = new Map<string, ParsedPerson[]>();
  for (const person of people) {
    groups.set(person.programId, [
      ...(groups.get(person.programId) ?? []),
      person,
    ]);
  }
  return [...groups].map(([programId, list]) => ({ programId, people: list }));
}
