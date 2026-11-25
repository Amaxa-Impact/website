"use client";

import { useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";

import { DEFAULT_PROGRAM_SETTINGS } from "~/lib/program-defaults";

/**
 * What a team's program says about the team's own screens: the words for Coach
 * and Member, the sidebar's three names, and whether the mentor portal is on. Falls back to the defaults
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
      homeLabel: DEFAULT_PROGRAM_SETTINGS.homeLabel as string,
      planLabel: DEFAULT_PROGRAM_SETTINGS.planLabel as string,
      hubLabel: DEFAULT_PROGRAM_SETTINGS.hubLabel as string,
    }
  );
}
