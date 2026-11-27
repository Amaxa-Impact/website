"use client";

import { useConvexAuth, useQuery } from "convex/react";

import { api } from "@amaxa/backend/_generated/api";

import { teamsForHome } from "~/lib/home";
import { TeamCard } from "../../[workspace]/(app)/_components/team-card";
import { InvitationCard } from "./invitation-card";
import { ProgramCard } from "./program-card";

export function HomeClient() {
  // These queries need the signed-in user, so wait until the Convex client has
  // its token. Asking sooner fails with "User not authenticated".
  const { isAuthenticated } = useConvexAuth();
  const args = isAuthenticated ? {} : "skip";
  const programs = useQuery(api.programs.listForUser, args);
  const organizations = useQuery(api.workspaces.listForUser, args);
  const teams = useQuery(api.projects.listForUser, args);
  const invitations = useQuery(
    api.workspaceInvitations.listPendingForUser,
    args,
  );

  const isLoading =
    programs === undefined ||
    organizations === undefined ||
    teams === undefined ||
    invitations === undefined;

  if (isLoading) {
    return (
      <div className="container mx-auto max-w-4xl px-6 py-8">
        <div className="animate-pulse">
          <div className="bg-muted mb-8 h-8 w-48 rounded" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {["workspace-a", "workspace-b", "workspace-c"].map(
              (workspaceSkeletonId) => (
                <div
                  key={workspaceSkeletonId}
                  className="bg-muted h-24 rounded-lg"
                />
              ),
            )}
          </div>
        </div>
      </div>
    );
  }

  const myTeams = teamsForHome(teams, organizations);
  const hasInvitations = invitations.length > 0;

  return (
    <div className="container mx-auto max-w-4xl px-6 py-8">
      <h1 className="mb-8 text-2xl font-semibold">Your programs</h1>

      {programs.length > 0 ? (
        <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {programs.map((program) => (
            <ProgramCard
              key={program.programId}
              programId={program.programId}
              name={program.name}
              organization={program.organization}
              teamCount={program.teamCount}
              startDate={program.startDate}
              endDate={program.endDate}
            />
          ))}
        </div>
      ) : (
        myTeams.length === 0 && (
          <EmptyProgramsState hasInvitations={hasInvitations} />
        )
      )}

      {myTeams.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-4 text-lg font-medium">Your teams</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {myTeams.map((team) => (
              <TeamCard
                key={team.id}
                projectId={team.id}
                name={team.name}
                description={team.description}
                role={team.role}
                workspaceSlug={team.organizationSlug}
              />
            ))}
          </div>
        </section>
      )}

      {hasInvitations && (
        <section className="mt-8">
          <h2 className="mb-4 text-lg font-medium">Pending Invitations</h2>
          <div className="space-y-3">
            {invitations.map((invitation) => (
              <InvitationCard key={invitation._id} invitation={invitation} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function EmptyProgramsState({ hasInvitations }: { hasInvitations: boolean }) {
  return (
    <div className="bg-muted/30 border-border flex flex-col items-center justify-center rounded-lg border border-dashed py-12">
      <div className="text-muted-foreground mb-2 text-4xl">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="48"
          height="48"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect width="7" height="9" x="3" y="3" rx="1" />
          <rect width="7" height="5" x="14" y="3" rx="1" />
          <rect width="7" height="9" x="14" y="12" rx="1" />
          <rect width="7" height="5" x="3" y="16" rx="1" />
        </svg>
      </div>
      <h3 className="mb-1 text-lg font-medium">No programs yet</h3>
      <p className="text-muted-foreground text-sm">
        {hasInvitations
          ? "Accept an invitation below to get started"
          : "You'll see your programs here once you're added to one"}
      </p>
    </div>
  );
}
