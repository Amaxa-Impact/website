import { assertWorkspaceAdminAccess } from "@/lib/permissions/workspaces";

import { SidebarInset, SidebarProvider } from "@amaxa/ui/sidebar";

import { OrganizationNavbar } from "../(app)/_components/organization-navbar";
import { OrganizationSidebar } from "../(app)/_components/organization-sidebar";

/**
 * The admin home: the organization's own pages (programs, people, templates,
 * settings), with the same sidebar and top bar as a program's pages.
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
        <OrganizationNavbar />
        <main>{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
