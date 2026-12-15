import type { Id } from "@amaxa/backend/_generated/dataModel";

import { ProgramSettings } from "../../_components/program-settings";

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ workspace: string; programId: string }>;
}) {
  const { workspace, programId } = await params;
  return (
    <ProgramSettings
      workspaceSlug={workspace}
      programId={programId as Id<"programs">}
    />
  );
}
