import { AppSidebar } from "@/components/navbar/app-sidebar";
import { MobileSidebarTrigger } from "@/components/navbar/sidebar-toggle";

import { SidebarInset, SidebarProvider } from "@amaxa/ui/sidebar";

export default function Layout({ children }: { children: React.ReactNode }) {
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
