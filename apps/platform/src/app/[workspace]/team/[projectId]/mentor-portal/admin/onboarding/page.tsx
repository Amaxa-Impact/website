import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth/dal";
import { fetchQuery } from "convex/nextjs";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";

interface OldTrainingPageProps {
  params: Promise<{ workspace: string; projectId: string }>;
}

/**
 * Training moved out of a team's mentor portal into the program's Training Hub.
 * Send an old link there, or to the portal if the team has no program.
 */
export default async function OldTrainingPage({
  params,
}: OldTrainingPageProps) {
  const { workspace, projectId } = await params;
  const session = await verifySession();

  let programId: string | undefined;
  try {
    const team = await fetchQuery(
      api.projects.get,
      { projectId: projectId as Id<"projects"> },
      { token: session.accessToken },
    );
    programId = team.programId;
  } catch {
    programId = undefined;
  }

  redirect(
    programId
      ? `/${workspace}/program/${programId}/training`
      : `/${workspace}/team/${projectId}/mentor-portal`,
  );
}
