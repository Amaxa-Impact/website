/**
 * Which teams the home page lists under "Your teams": the ones in
 * organizations where the person is NOT an owner or admin. Admins reach their
 * teams through their programs; everyone else has no program pages, so their
 * teams are shown directly.
 */

interface TeamRow {
  _id: string;
  name: string;
  description: string;
  role: "coach" | "member";
  workspaceId: string;
}

interface OrganizationRow {
  workspace: { _id: string; slug: string };
  role: "owner" | "admin" | "member";
}

export interface HomeTeam {
  id: string;
  name: string;
  description: string;
  role: "coach" | "member";
  organizationSlug: string;
}

export function teamsForHome(
  teams: readonly TeamRow[],
  organizations: readonly OrganizationRow[],
): HomeTeam[] {
  const bySlugId = new Map(
    organizations.map(({ workspace, role }) => [
      workspace._id,
      { slug: workspace.slug, role },
    ]),
  );

  return teams.flatMap((team) => {
    const organization = bySlugId.get(team.workspaceId);
    // A team whose organization we cannot see cannot be linked to.
    if (!organization) return [];
    if (organization.role === "owner" || organization.role === "admin") {
      return [];
    }
    return [
      {
        id: team._id,
        name: team.name,
        description: team.description,
        role: team.role,
        organizationSlug: organization.slug,
      },
    ];
  });
}
