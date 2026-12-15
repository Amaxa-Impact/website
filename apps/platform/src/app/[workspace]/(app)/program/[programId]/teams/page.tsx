import type { Metadata } from "next";
import { assertWorkspaceAdminAccess } from "@/lib/permissions/workspaces";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { ProgramTeams } from "../_components/program-teams";

export const metadata: Metadata = {
  title: "Teams",
  description: "The teams in a program",
};

export default async function TeamsPage({
  params,
}: {
  params: Promise<{ workspace: string; programId: string }>;
}) {
  const { workspace, programId } = await params;
  await assertWorkspaceAdminAccess(workspace);
  return (
    <ProgramTeams
      workspaceSlug={workspace}
      programId={programId as Id<"programs">}
    />
  );
}
