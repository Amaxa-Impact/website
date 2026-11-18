import type { Id } from "@amaxa/backend/_generated/dataModel";

import { ProgramDetailClient } from "./client";

interface ProgramPageProps {
  params: Promise<{ workspace: string; programId: string }>;
}

export default async function ProgramPage({ params }: ProgramPageProps) {
  const { workspace: workspaceSlug, programId } = await params;

  return (
    <ProgramDetailClient
      workspaceSlug={workspaceSlug}
      programId={programId as Id<"programs">}
    />
  );
}
