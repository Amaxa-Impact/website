import { TrainingHub } from "@/components/training-hub/training-hub";
import { assertWorkspaceAdminAccess } from "@/lib/permissions/workspaces";

import type { Id } from "@amaxa/backend/_generated/dataModel";

interface TrainingPageProps {
  params: Promise<{ workspace: string; programId: string }>;
}

/**
 * The Training Hub: a program's library of mentor training, shared by all its
 * teams. Like the program page, it is for organization admins.
 */
export default async function TrainingPage({ params }: TrainingPageProps) {
  const { workspace: organizationSlug, programId } = await params;
  await assertWorkspaceAdminAccess(organizationSlug);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-6 py-8">
      <TrainingHub programId={programId as Id<"programs">} />
    </div>
  );
}
