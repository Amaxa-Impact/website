import { MobileSidebarTrigger } from "@/components/navbar/sidebar-toggle";
import { assertWorkspaceAdminAccess } from "@/lib/permissions/workspaces";

import { SidebarInset, SidebarProvider } from "@amaxa/ui/sidebar";

import { OrganizationSidebar } from "../(app)/_components/organization-sidebar";

/**
 * The admin home: the organization's own pages (programs, people, templates,
 * settings), with the same sidebar as a program's pages.
 */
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
    <SidebarProvider>
      <OrganizationSidebar />
      <SidebarInset>
        <MobileSidebarTrigger />
        <main>{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
