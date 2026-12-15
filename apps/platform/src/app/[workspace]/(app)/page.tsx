"use client";

import { useLandingRedirect } from "@/components/landing/use-landing-redirect";
import { useWorkspace } from "@/components/workspace/context";
import { useQuery } from "convex/react";

import { api } from "@amaxa/backend/_generated/api";
import { Skeleton } from "@amaxa/ui/skeleton";

import { useAuthContext } from "~/lib/auth/auth-context";
import { chooseTeamLanding, isOrganizationAdmin } from "~/lib/landing";
import { OrganizationDashboard } from "./_components/organization-dashboard";

/**
 * The organization's home: a dashboard of how its programs are doing.
 * Someone on exactly one team (and nothing above it) still goes straight to
 * that team.
 */
export default function Page() {
  const { isAdmin: isSiteAdmin } = useAuthContext();
  const { workspace, userRole, isLoading } = useWorkspace();
  const seesAboveTeam = isSiteAdmin || isOrganizationAdmin(userRole);

  const projects = useQuery(
    api.projects.listForUser,
    seesAboveTeam ? "skip" : {},
  );
  const redirecting = useLandingRedirect(
    chooseTeamLanding({
      seesAboveTeam,
      workspaceSlug: workspace.slug,
      teamIds: projects
        ?.filter((project) => project.workspaceId === workspace.id)
        .map((project) => project._id),
    }),
  );

  if (isLoading || redirecting) {
    return (
      <div className="flex min-h-screen flex-col p-6">
        <div className="mx-auto w-full max-w-6xl space-y-6">
          <Skeleton className="h-8 w-64" />
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        </div>
      </div>
    );
  }

  return <OrganizationDashboard organizationName={workspace.name} />;
}
