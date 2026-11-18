import { redirect } from "next/navigation";

interface AdminProjectsPageProps {
  params: Promise<{ workspace: string }>;
}

/** Projects are managed as teams inside programs now. */
export default async function AdminProjectsPage({
  params,
}: AdminProjectsPageProps) {
  const { workspace } = await params;
  redirect(`/${workspace}/admin/programs`);
}
