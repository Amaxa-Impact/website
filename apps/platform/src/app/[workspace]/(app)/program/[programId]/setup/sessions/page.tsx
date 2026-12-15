import { ProgramStructure } from "@/components/program-structure/program-structure";

import type { Id } from "@amaxa/backend/_generated/dataModel";

export default async function SetupPart({
  params,
}: {
  params: Promise<{ programId: string }>;
}) {
  const { programId } = await params;
  return (
    <ProgramStructure part="sessions" programId={programId as Id<"programs">} />
  );
}
