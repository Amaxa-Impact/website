import { redirect } from "next/navigation";

/** My tasks now lives on the Project Plan page, behind a switch. */
export default async function RouteComponent({
  params,
}: {
  params: Promise<{ workspace: string; projectId: string }>;
}) {
  const { workspace, projectId } = await params;
  redirect(`/${workspace}/team/${projectId}/tasks?view=mine`);
}
