/**
 * Where people land. Coaches and members see only their own team, nothing above
 * it, so someone on exactly one team is sent straight to it. Organization
 * admins and site admins keep the pages above the team. A coach with several
 * teams stays on the organization page, which then shows just their teams.
 */

export type Landing = { kind: "stay" } | { kind: "redirect"; href: string };

const STAY: Landing = { kind: "stay" };

export type OrganizationRole = "owner" | "admin" | "member";

/** Owners and admins see programs, teams and organization settings. */
export function isOrganizationAdmin(
  role: OrganizationRole | null | undefined,
): boolean {
  return role === "owner" || role === "admin";
}

/**
 * Inside an organization: a team user with exactly one team goes to it.
 * `teamIds` is undefined while the list is still loading.
 */
export function chooseTeamLanding(input: {
  seesAboveTeam: boolean;
  workspaceSlug: string;
  teamIds: readonly string[] | undefined;
}): Landing {
  const { seesAboveTeam, workspaceSlug, teamIds } = input;
  if (seesAboveTeam || teamIds?.length !== 1) {
    return STAY;
  }
  return {
    kind: "redirect",
    href: `/${workspaceSlug}/team/${teamIds[0]}`,
  };
}

/**
 * On the home page: a team user who belongs to a single organization goes into
 * it (and from there to their team). Admins, and people with several
 * organizations, choose. `organizations` is undefined while loading.
 */
export function chooseOrganizationLanding(input: {
  isSiteAdmin: boolean;
  organizations:
    | readonly { slug: string; role: OrganizationRole }[]
    | undefined;
}): Landing {
  const { isSiteAdmin, organizations } = input;
  if (isSiteAdmin || organizations?.length !== 1) {
    return STAY;
  }
  const [only] = organizations;
  if (!only || isOrganizationAdmin(only.role)) {
    return STAY;
  }
  return { kind: "redirect", href: `/${only.slug}` };
}

/**
 * On an organization's own page: owners and admins have nothing to look at
 * there but the programs list, so they go straight to it. Everyone else stays
 * for the team landing (see chooseTeamLanding).
 */
export function chooseOrganizationPageLanding(input: {
  seesAboveTeam: boolean;
  organizationSlug: string;
}): Landing {
  if (!input.seesAboveTeam) {
    return STAY;
  }
  return {
    kind: "redirect",
    href: `/${input.organizationSlug}/admin/programs`,
  };
}
