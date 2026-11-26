import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth/dal";
import { fetchQuery } from "convex/nextjs";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";

/**
 * Sends an old team-level address to the team's program (for example its
 * Manage Users page). A team with no program, or one that cannot be read, goes
 * to `fallback` instead.
 */
export async function redirectToProgram(
  params: Promise<{ workspace: string; projectId: string }>,
  programPath: string,
  fallbackPath: string,
): Promise<never> {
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

  return redirect(
    programId
      ? `/${workspace}/program/${programId}${programPath}`
      : `/${workspace}/team/${projectId}${fallbackPath}`,
  );
}
