import { DEFAULT_PROGRAM_SETTINGS } from "@amaxa/backend/programFields";

/** Small pure helpers for the program and team admin screens. */

export interface ProgramFormValues {
  name: string;
  description: string;
  /** ISO date (YYYY-MM-DD), or "" for none. */
  startDate: string;
  endDate: string;
}

export interface ProgramFormInput {
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
}

export type ProgramFormResult =
  | { ok: true; value: ProgramFormInput }
  | {
      ok: false;
      errors: Partial<Record<"name" | "endDate", string>>;
    };

/**
 * Checks the program form the same way the backend does (a name, and an end
 * date that is not before the start), so people see the problem before they
 * submit. Blank optional fields are dropped.
 */
export function validateProgramForm(
  values: ProgramFormValues,
): ProgramFormResult {
  const errors: Partial<Record<"name" | "endDate", string>> = {};

  const name = values.name.trim();
  if (name === "") {
    errors.name = "A program needs a name";
  }

  const startDate = values.startDate === "" ? undefined : values.startDate;
  const endDate = values.endDate === "" ? undefined : values.endDate;
  if (startDate !== undefined && endDate !== undefined && endDate < startDate) {
    errors.endDate = "The end date can't be before the start date";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const description = values.description.trim();
  return {
    ok: true,
    value: {
      name,
      ...(description === "" ? {} : { description }),
      ...(startDate === undefined ? {} : { startDate }),
      ...(endDate === undefined ? {} : { endDate }),
    },
  };
}

export function pluralize(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "2026-03-09" as "9 Mar 2026". No time zone maths: it is a calendar date. */
export function formatIsoDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const monthName = MONTHS[(month ?? 0) - 1];
  if (!year || !day || monthName === undefined) {
    return iso;
  }
  return `${day} ${monthName} ${year}`;
}

/** The dates a program runs, or "" when it has none. */
export function formatProgramDates(
  startDate: string | undefined,
  endDate: string | undefined,
): string {
  if (startDate && endDate) {
    return `${formatIsoDate(startDate)} to ${formatIsoDate(endDate)}`;
  }
  if (startDate) {
    return `Starts ${formatIsoDate(startDate)}`;
  }
  if (endDate) {
    return `Ends ${formatIsoDate(endDate)}`;
  }
  return "";
}

/**
 * The programs a team can move to: any other active program. Never the one it
 * is in, and never an archived one (the backend refuses those too).
 */
export function movablePrograms<
  P extends { _id: string; status: "active" | "archived" },
>(programs: readonly P[], currentProgramId: string): P[] {
  return programs.filter(
    (program) =>
      program._id !== currentProgramId && program.status === "active",
  );
}

/**
 * What a team still needs, in words ("Needs a coach and 1 member"), or null
 * when it has the minimum. The numbers come from the backend, which owns the
 * rule.
 */
export function describeStaffing(staffing: {
  coachesNeeded: number;
  membersNeeded: number;
}): string | null {
  const parts = [
    staffing.coachesNeeded > 0
      ? staffing.coachesNeeded === 1
        ? "a coach"
        : pluralize(staffing.coachesNeeded, "coach")
      : null,
    staffing.membersNeeded > 0
      ? pluralize(staffing.membersNeeded, "member")
      : null,
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? null : `Needs ${parts.join(" and ")}`;
}

// ---------------------------------------------------------------------------
// Program settings
// ---------------------------------------------------------------------------

const MAX_LABEL_LENGTH = 30;

/** A program's settings with every default filled in (programs.get). */
export interface ResolvedSettings {
  defaultTemplateId?: string;
  bufferMethod: "half" | "rss";
  safeRatio: number;
  mentorPortalEnabled: boolean;
  coachLabel: string;
  memberLabel: string;
}

export interface SettingsForm {
  bufferMethod: "half" | "rss";
  /** Text, so a half-typed number is not lost. */
  safeRatio: string;
  mentorPortalEnabled: boolean;
  coachLabel: string;
  memberLabel: string;
  /** "" for none. */
  defaultTemplateId: string;
}

export interface StoredSettings {
  defaultTemplateId?: string;
  bufferMethod?: "half" | "rss";
  safeRatio?: number;
  mentorPortalEnabled?: boolean;
  coachLabel?: string;
  memberLabel?: string;
}

export type SettingsFormResult =
  | { ok: true; value: StoredSettings }
  | {
      ok: false;
      errors: Partial<
        Record<"safeRatio" | "coachLabel" | "memberLabel", string>
      >;
    };

export function settingsToForm(resolved: ResolvedSettings): SettingsForm {
  return {
    bufferMethod: resolved.bufferMethod,
    safeRatio: String(resolved.safeRatio),
    mentorPortalEnabled: resolved.mentorPortalEnabled,
    coachLabel: resolved.coachLabel,
    memberLabel: resolved.memberLabel,
    defaultTemplateId: resolved.defaultTemplateId ?? "",
  };
}

/**
 * Checks the settings form the way the backend does, and works out what to
 * store. Only values that differ from the defaults are stored, so a program
 * that never changes a setting keeps following the defaults.
 */
export function validateSettingsForm(form: SettingsForm): SettingsFormResult {
  const errors: Partial<
    Record<"safeRatio" | "coachLabel" | "memberLabel", string>
  > = {};

  const safeRatio = Number(form.safeRatio);
  if (
    form.safeRatio.trim() === "" ||
    !Number.isFinite(safeRatio) ||
    safeRatio < 1
  ) {
    errors.safeRatio = "The safe ratio must be a number, 1 or more";
  }

  const coachLabel = form.coachLabel.trim();
  const memberLabel = form.memberLabel.trim();
  if (coachLabel.length > MAX_LABEL_LENGTH) {
    errors.coachLabel = `Keep it to ${MAX_LABEL_LENGTH} characters or fewer`;
  }
  if (memberLabel.length > MAX_LABEL_LENGTH) {
    errors.memberLabel = `Keep it to ${MAX_LABEL_LENGTH} characters or fewer`;
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const value: StoredSettings = {};
  if (form.defaultTemplateId !== "") {
    value.defaultTemplateId = form.defaultTemplateId;
  }
  if (form.bufferMethod !== DEFAULT_PROGRAM_SETTINGS.bufferMethod) {
    value.bufferMethod = form.bufferMethod;
  }
  if (safeRatio !== DEFAULT_PROGRAM_SETTINGS.safeRatio) {
    value.safeRatio = safeRatio;
  }
  if (
    form.mentorPortalEnabled !== DEFAULT_PROGRAM_SETTINGS.mentorPortalEnabled
  ) {
    value.mentorPortalEnabled = form.mentorPortalEnabled;
  }
  if (coachLabel !== "" && coachLabel !== DEFAULT_PROGRAM_SETTINGS.coachLabel) {
    value.coachLabel = coachLabel;
  }
  if (
    memberLabel !== "" &&
    memberLabel !== DEFAULT_PROGRAM_SETTINGS.memberLabel
  ) {
    value.memberLabel = memberLabel;
  }
  return { ok: true, value };
}

/** What this program calls a role: its own label, or "Coach" / "Member". */
export function roleLabel(
  role: "coach" | "member",
  labels?: { coachLabel: string; memberLabel: string },
): string {
  if (role === "coach") {
    return labels?.coachLabel ?? DEFAULT_PROGRAM_SETTINGS.coachLabel;
  }
  return labels?.memberLabel ?? DEFAULT_PROGRAM_SETTINGS.memberLabel;
}
