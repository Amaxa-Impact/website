import { TeamsClient } from "./client";

interface TeamsPageProps {
  params: Promise<{ workspace: string }>;
}

export default async function TeamsPage({ params }: TeamsPageProps) {
  const { workspace: workspaceSlug } = await params;

  return <TeamsClient workspaceSlug={workspaceSlug} />;
}
