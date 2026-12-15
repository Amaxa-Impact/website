import { assertWorkspaceAdminAccess } from "@/lib/permissions/workspaces";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { ProgramHome } from "./_components/program-home";

/**
 * A program's home: its dashboard. A program is an admin view, so anyone who
 * is not an owner or admin of the organization is sent to the organization's
 * page, which takes them to their team.
 */
export default async function ProgramPage({
  params,
}: {
  params: Promise<{ workspace: string; programId: string }>;
}) {
  const { workspace, programId } = await params;
  await assertWorkspaceAdminAccess(workspace);
  return <ProgramHome programId={programId as Id<"programs">} />;
}
