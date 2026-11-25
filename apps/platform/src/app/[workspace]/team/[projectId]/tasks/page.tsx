import type { Metadata } from "next";
import { ProjectPlan } from "@/components/dashboard/project-plan";
import { withAuth } from "@workos-inc/authkit-nextjs";
import { fetchQuery } from "convex/nextjs";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";

export async function generateMetadata({
  params,
}: {
  params: Promise<{
    projectId: Id<"projects">;
  }>;
}): Promise<Metadata> {
  const [{ projectId }, { accessToken }] = await Promise.all([
    params,
    withAuth({
      ensureSignedIn: true,
    }),
  ]);

  try {
    const project = await fetchQuery(
      api.projects.get,
      { projectId },
      { token: accessToken },
    );

    return {
      title: `Project plan - ${project.name}`,
      description: `Manage and view tasks for ${project.name}`,
    };
  } catch {
    return {
      title: "Project plan",
      description: "Manage and view project tasks",
    };
  }
}

export default function RouteComponent() {
  return <ProjectPlan />;
}
