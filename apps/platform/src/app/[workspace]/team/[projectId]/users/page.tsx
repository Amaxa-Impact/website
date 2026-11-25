import type { Metadata } from "next";
import { assertWorkspaceAdminAccess } from "@/lib/permissions/workspaces";
import { withAuth } from "@workos-inc/authkit-nextjs";
import { fetchQuery } from "convex/nextjs";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";

import { UsersPageContent } from "./client";

export async function generateMetadata({
  params,
}: {
  params: Promise<{
    projectId: Id<"projects">;
  }>;
}): Promise<Metadata> {
  const [{ projectId }, { accessToken }] = await Promise.all([
    params,
    withAuth(),
  ]);

  if (!accessToken) {
    return {
      title: "Team People",
      description: "Manage project members and their roles",
    };
  }

  try {
    const project = await fetchQuery(
      api.projects.get,
      { projectId },
      { token: accessToken },
    );

    return {
      title: `Users - ${project.name}`,
      description: `Manage team members and their roles for ${project.name}`,
    };
  } catch {
    return {
      title: "Team People",
      description: "Manage project members and their roles",
    };
  }
}

/** Inviting and assigning people is for the organization's admins. */
export default async function UsersPage({
  params,
}: {
  params: Promise<{ workspace: string }>;
}) {
  await assertWorkspaceAdminAccess((await params).workspace);
  return <UsersPageContent />;
}
