import { ProgramDetailClient } from "@/app/[workspace]/admin/programs/[programId]/client";
import { assertWorkspaceAdminAccess } from "@/lib/permissions/workspaces";

import type { Id } from "@amaxa/backend/_generated/dataModel";

interface ProgramPageProps {
  params: Promise<{ workspace: string; programId: string }>;
}

/**
 * A program's own page: its teams, with everything an admin does to them. A
 * program is an admin view, so anyone who is not an owner or admin of the
 * organization is sent to the organization's page, which takes them to their
 * team.
 */
export default async function ProgramPage({ params }: ProgramPageProps) {
  const { workspace: organizationSlug, programId } = await params;
  await assertWorkspaceAdminAccess(organizationSlug);

  return (
    <ProgramDetailClient
      workspaceSlug={organizationSlug}
      programId={programId as Id<"programs">}
    />
  );
}
