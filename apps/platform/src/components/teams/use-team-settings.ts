"use client";

import { useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { DEFAULT_PROGRAM_SETTINGS } from "@amaxa/backend/programFields";

/**
 * What a team's program says about the team's own screens: the words for Coach
 * and Member, and whether the mentor portal is on. Falls back to the defaults
 * while it loads.
 */
export function useTeamSettings(projectId: Id<"projects">) {
  const settings = useQuery(api.programs.settingsForTeam, { projectId });
  return (
    settings ?? {
      coachLabel: DEFAULT_PROGRAM_SETTINGS.coachLabel as string,
      memberLabel: DEFAULT_PROGRAM_SETTINGS.memberLabel as string,
      mentorPortalEnabled:
        DEFAULT_PROGRAM_SETTINGS.mentorPortalEnabled as boolean,
    }
  );
}
