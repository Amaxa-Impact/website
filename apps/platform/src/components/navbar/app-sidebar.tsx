"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { NavUser } from "@/components/dashboard/sidebar/nav-user";
import { SidebarCollapseButton } from "@/components/navbar/sidebar-toggle";
import { LayoutTemplate, ShieldCheck } from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@amaxa/ui/sidebar";

import { useAuthContext } from "~/lib/auth/auth-context";

export function AppSidebar() {
  const { isAdmin: isSiteAdmin } = useAuthContext();
  const pathname = usePathname();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
          <SidebarMenu className="min-w-0 flex-1">
            <SidebarMenuItem>
              <Link className="flex items-center gap-2" href="/">
                <SidebarMenuButton tooltip="ámaxa">
                  <Logo className="text-base group-data-[collapsible=icon]:[&>span]:hidden" />
                </SidebarMenuButton>
              </Link>
            </SidebarMenuItem>
          </SidebarMenu>
          <SidebarCollapseButton />
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Home</SidebarGroupLabel>
          <SidebarMenu>
            <SidebarMenuItem>
              <Link className="flex items-center gap-2" href="/">
                <SidebarMenuButton isActive={pathname === "/"} tooltip="Home">
                  <ShieldCheck />
                  <span>Your programs</span>
                </SidebarMenuButton>
              </Link>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        {isSiteAdmin && (
          <SidebarGroup>
            <SidebarGroupLabel>Super admin</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <Link className="flex items-center gap-2" href="/workspaces">
                  <SidebarMenuButton
                    isActive={pathname.startsWith("/workspaces")}
                    tooltip="All organizations"
                  >
                    <ShieldCheck />
                    <span>All organizations</span>
                  </SidebarMenuButton>
                </Link>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <Link className="flex items-center gap-2" href="/applications">
                  <SidebarMenuButton
                    isActive={pathname.startsWith("/applications")}
                    tooltip="Applications"
                  >
                    <LayoutTemplate />
                    <span>Applications</span>
                  </SidebarMenuButton>
                </Link>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
