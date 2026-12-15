import type { ReactNode } from "react";
import { AppSidebar } from "@/components/navbar/app-sidebar";
import { MobileSidebarTrigger } from "@/components/navbar/sidebar-toggle";

import { SidebarInset, SidebarProvider } from "@amaxa/ui/sidebar";

interface AppLayoutProps {
  children: ReactNode;
}

export default function AppLayout({ children }: AppLayoutProps) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <MobileSidebarTrigger />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
