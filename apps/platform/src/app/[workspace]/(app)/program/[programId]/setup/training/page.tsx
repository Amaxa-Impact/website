import { TrainingHub } from "@/components/training-hub/training-hub";

import type { Id } from "@amaxa/backend/_generated/dataModel";

/**
 * Training Materials: the program's library of mentor training, shared by all
 * its teams. (Formerly the Training Hub page; the setup layout checks access.)
 */
export default async function TrainingMaterialsPage({
  params,
}: {
  params: Promise<{ programId: string }>;
}) {
  const { programId } = await params;
  return <TrainingHub programId={programId as Id<"programs">} />;
}
