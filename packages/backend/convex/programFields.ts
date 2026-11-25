import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { assertIsoDate, bufferMethodValidator } from "./taskFields";

export const programStatusValidator = v.union(
  v.literal("active"),
  v.literal("archived"),
);

/** Same shape as `programs.settings` in the schema. Every field is optional. */
export const programSettingsValidator = v.object({
  defaultTemplateId: v.optional(v.id("projectTemplates")),
  bufferMethod: v.optional(bufferMethodValidator),
  safeRatio: v.optional(v.number()),
  mentorPortalEnabled: v.optional(v.boolean()),
  coachLabel: v.optional(v.string()),
  memberLabel: v.optional(v.string()),
  // What the team sidebar calls its three items.
  homeLabel: v.optional(v.string()),
  planLabel: v.optional(v.string()),
  hubLabel: v.optional(v.string()),
});

export type ProgramSettings = NonNullable<Doc<"programs">["settings"]>;

/**
 * What a program does when a setting is left unset. The critical chain values
 * match the engine defaults in packages/ccpm (DEFAULT_BUFFER_METHOD,
 * DEFAULT_SAFE_RATIO); this package does not depend on it, so keep them in step.
 */
export const DEFAULT_PROGRAM_SETTINGS = {
  bufferMethod: "half",
  safeRatio: 1.5,
  mentorPortalEnabled: true,
  coachLabel: "Coach",
  memberLabel: "Member",
  homeLabel: "Home",
  planLabel: "Project Plan",
  hubLabel: "Mentor Hub",
} as const;

export const DEFAULT_PROGRAM_NAME = "Default program";

const MAX_LABEL_LENGTH = 30;

/** The trimmed text, or undefined when it is missing or only whitespace. */
export function nonBlank(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}

export interface ResolvedProgramSettings {
  defaultTemplateId: Id<"projectTemplates"> | undefined;
  bufferMethod: "half" | "rss";
  safeRatio: number;
  mentorPortalEnabled: boolean;
  coachLabel: string;
  memberLabel: string;
  homeLabel: string;
  planLabel: string;
  hubLabel: string;
}

/** A program's settings with every unset (or blank) value filled in. */
export function resolveProgramSettings(
  settings: ProgramSettings | undefined,
): ResolvedProgramSettings {
  return {
    defaultTemplateId: settings?.defaultTemplateId,
    bufferMethod:
      settings?.bufferMethod ?? DEFAULT_PROGRAM_SETTINGS.bufferMethod,
    safeRatio: settings?.safeRatio ?? DEFAULT_PROGRAM_SETTINGS.safeRatio,
    mentorPortalEnabled:
      settings?.mentorPortalEnabled ??
      DEFAULT_PROGRAM_SETTINGS.mentorPortalEnabled,
    coachLabel:
      nonBlank(settings?.coachLabel) ?? DEFAULT_PROGRAM_SETTINGS.coachLabel,
    memberLabel:
      nonBlank(settings?.memberLabel) ?? DEFAULT_PROGRAM_SETTINGS.memberLabel,
    homeLabel:
      nonBlank(settings?.homeLabel) ?? DEFAULT_PROGRAM_SETTINGS.homeLabel,
    planLabel:
      nonBlank(settings?.planLabel) ?? DEFAULT_PROGRAM_SETTINGS.planLabel,
    hubLabel: nonBlank(settings?.hubLabel) ?? DEFAULT_PROGRAM_SETTINGS.hubLabel,
  };
}

export function assertValidProgramDates(
  startDate: string | undefined,
  endDate: string | undefined,
): void {
  assertIsoDate(startDate, "startDate");
  assertIsoDate(endDate, "endDate");
  if (startDate !== undefined && endDate !== undefined && endDate < startDate) {
    throw new ConvexError("endDate cannot be before startDate");
  }
}

export function assertValidProgramName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new ConvexError("A program needs a name");
  }
  return trimmed;
}

/**
 * Checks program settings before they are stored. The default template must be
 * one this organization may use: its own, or a public global template.
 */
export async function assertValidProgramSettings(
  ctx: QueryCtx | MutationCtx,
  settings: ProgramSettings,
  workspaceId: Id<"workspaces">,
): Promise<void> {
  if (
    settings.safeRatio !== undefined &&
    !(Number.isFinite(settings.safeRatio) && settings.safeRatio >= 1)
  ) {
    throw new ConvexError("safeRatio must be 1 or more");
  }

  for (const [field, value] of [
    ["coachLabel", settings.coachLabel],
    ["memberLabel", settings.memberLabel],
    ["homeLabel", settings.homeLabel],
    ["planLabel", settings.planLabel],
    ["hubLabel", settings.hubLabel],
  ] as const) {
    if (value !== undefined && value.trim().length > MAX_LABEL_LENGTH) {
      throw new ConvexError(
        `${field} must be ${MAX_LABEL_LENGTH} characters or fewer`,
      );
    }
  }

  if (settings.defaultTemplateId !== undefined) {
    const template = await ctx.db.get(settings.defaultTemplateId);
    const unavailable = new ConvexError(
      "That template is not available to this organization",
    );
    if (!template) {
      throw unavailable;
    }
    const usable =
      template.workspaceId === workspaceId ||
      (template.workspaceId === null && template.isPublic);
    if (!usable) {
      throw unavailable;
    }
  }
}

/** Stored settings with blank labels dropped, so "" never shadows a default. */
export function normalizeProgramSettings(
  settings: ProgramSettings,
): ProgramSettings {
  const { coachLabel, memberLabel, homeLabel, planLabel, hubLabel, ...rest } =
    settings;
  const labels = {
    coachLabel: nonBlank(coachLabel),
    memberLabel: nonBlank(memberLabel),
    homeLabel: nonBlank(homeLabel),
    planLabel: nonBlank(planLabel),
    hubLabel: nonBlank(hubLabel),
  };
  return {
    ...rest,
    ...Object.fromEntries(
      Object.entries(labels).filter(([, value]) => value !== undefined),
    ),
  };
}

/**
 * Throws unless the program exists and belongs to the given workspace, so a
 * project can never point at another organization's program. Returns it.
 */
export async function assertProgramInWorkspace(
  ctx: QueryCtx | MutationCtx,
  programId: Id<"programs">,
  workspaceId: Id<"workspaces">,
): Promise<Doc<"programs">> {
  const program = await ctx.db.get(programId);
  if (program?.workspaceId !== workspaceId) {
    throw new ConvexError("Program not found in this organization");
  }
  return program;
}

/**
 * The organization's default program, created on first use. It is where
 * projects land when no program is named, and where the backfill puts the
 * projects that existed before programs. Reuses the earliest one if there is
 * ever more than one.
 */
export async function getOrCreateDefaultProgram(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  createdBy: string,
): Promise<Id<"programs">> {
  const existing = await ctx.db
    .query("programs")
    .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
    .collect();
  const found = existing.find((program) => program.isDefault === true);
  if (found) {
    return found._id;
  }
  return await ctx.db.insert("programs", {
    workspaceId,
    name: DEFAULT_PROGRAM_NAME,
    status: "active",
    isDefault: true,
    createdBy,
    createdAt: Date.now(),
  });
}

/**
 * The critical chain settings a new team starts with: the buffer method and
 * safe ratio its program sets, and nothing for the ones it leaves unset (those
 * keep following the engine default). Copied once when the team is made, so
 * changing the program later does not rewrite existing teams.
 */
export async function programCcpmDefaults(
  ctx: QueryCtx | MutationCtx,
  programId: Id<"programs">,
): Promise<{ bufferMethod?: "half" | "rss"; safeRatio?: number }> {
  const settings = (await ctx.db.get(programId))?.settings;
  return {
    ...(settings?.bufferMethod === undefined
      ? {}
      : { bufferMethod: settings.bufferMethod }),
    ...(settings?.safeRatio === undefined
      ? {}
      : { safeRatio: settings.safeRatio }),
  };
}
