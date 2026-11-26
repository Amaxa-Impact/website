import type { Metadata } from "next";
import { ProgramUsers } from "@/components/people/program-users";
import { assertWorkspaceAdminAccess } from "@/lib/permissions/workspaces";

import type { Id } from "@amaxa/backend/_generated/dataModel";

export const metadata: Metadata = {
  title: "Manage Users",
  description: "The people in a program: roles, mentor types and teams",
};

/** Manage Users for a program. For organization admins, like the program page. */
export default async function ManageUsersPage({
  params,
}: {
  params: Promise<{ workspace: string; programId: string }>;
}) {
  const { workspace, programId } = await params;
  await assertWorkspaceAdminAccess(workspace);
  return (
    <ProgramUsers
      programId={programId as Id<"programs">}
      workspaceSlug={workspace}
    />
  );
}
