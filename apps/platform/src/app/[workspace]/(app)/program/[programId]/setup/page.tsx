import { ProgramStructure } from "@/components/program-structure/program-structure";

import type { Id } from "@amaxa/backend/_generated/dataModel";

/** Program Setup opens on its first tab, Structure. */
export default async function SetupPage({
  params,
}: {
  params: Promise<{ programId: string }>;
}) {
  const { programId } = await params;
  return (
    <ProgramStructure
      part="structure"
      programId={programId as Id<"programs">}
    />
  );
}
