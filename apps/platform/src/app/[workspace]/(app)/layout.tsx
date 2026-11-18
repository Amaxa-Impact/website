import type React from "react";

import { SidebarInset, SidebarProvider } from "@amaxa/ui/sidebar";

import { OrganizationNavbar } from "./_components/organization-navbar";
import { OrganizationSidebar } from "./_components/organization-sidebar";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <OrganizationSidebar />
      <SidebarInset>
        <OrganizationNavbar />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
