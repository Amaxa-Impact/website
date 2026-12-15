import type React from "react";
import { MobileSidebarTrigger } from "@/components/navbar/sidebar-toggle";

import { SidebarInset, SidebarProvider } from "@amaxa/ui/sidebar";

import { OrganizationSidebar } from "./_components/organization-sidebar";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <OrganizationSidebar />
      <SidebarInset>
        <MobileSidebarTrigger />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
