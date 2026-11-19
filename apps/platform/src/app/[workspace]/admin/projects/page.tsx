import { redirect } from "next/navigation";

interface AdminProjectsPageProps {
  params: Promise<{ workspace: string }>;
}

/** Teams have their own page now. */
export default async function AdminProjectsPage({
  params,
}: AdminProjectsPageProps) {
  const { workspace } = await params;
  redirect(`/${workspace}/admin/teams`);
}
