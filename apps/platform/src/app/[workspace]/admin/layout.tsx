import { assertWorkspaceAdminAccess } from "@/lib/permissions/workspaces";

import { WorkspaceNav } from "./nav";

export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workspace: string }>;
}) {
  const { workspace: slug } = await params;
  await assertWorkspaceAdminAccess(slug);

  return (
    <div className="bg-background min-h-screen">
      <WorkspaceNav />
      <main>{children}</main>
    </div>
  );
}
