"use client";

import type { LucideIcon } from "lucide-react";
import { memo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@amaxa/ui/sidebar";

export const NavProjects = memo(
  ({
    projects,
    label = "My team",
    firstIsHome = true,
  }: {
    projects: { name: string; url: string; icon: LucideIcon }[];
    label?: string;
    /** The first link is the team's home, which every other page sits under. */
    firstIsHome?: boolean;
  }) => {
    const pathname = usePathname();
    const isActive = (url: string, index: number) =>
      firstIsHome && index === 0 ? pathname === url : pathname.startsWith(url);
    return (
      <SidebarGroup className="group-data-[collapsible=icon]:hidden">
        <SidebarGroupLabel>{label}</SidebarGroupLabel>
        <SidebarMenu>
          {projects.map((item, index) => (
            <SidebarMenuItem key={item.name}>
              <Link className="flex items-center gap-2" href={item.url}>
                <SidebarMenuButton isActive={isActive(item.url, index)}>
                  <item.icon />
                  <span>{item.name}</span>
                </SidebarMenuButton>
              </Link>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroup>
    );
  },
);
