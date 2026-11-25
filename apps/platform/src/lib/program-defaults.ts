/**
 * What a program does for a setting it leaves unset. These mirror
 * DEFAULT_PROGRAM_SETTINGS in packages/backend/convex/programFields.ts, which is
 * the source of truth. The platform keeps its own copy because the backend
 * package only serves its generated files to the browser build, so a runtime
 * import of a backend source file cannot be resolved. program-defaults.test.ts
 * fails if the two drift apart.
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
