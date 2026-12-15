import { redirect } from "next/navigation";

/** The Training Hub is now Training Materials, under Program Setup. */
export default async function OldTrainingPage({
  params,
}: {
  params: Promise<{ workspace: string; programId: string }>;
}) {
  const { workspace, programId } = await params;
  redirect(`/${workspace}/program/${programId}/setup/training`);
}
