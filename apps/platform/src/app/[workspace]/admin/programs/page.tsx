import { ProgramsClient } from "./client";

interface ProgramsPageProps {
  params: Promise<{ workspace: string }>;
}

export default async function ProgramsPage({ params }: ProgramsPageProps) {
  const { workspace: workspaceSlug } = await params;

  return <ProgramsClient workspaceSlug={workspaceSlug} />;
}
