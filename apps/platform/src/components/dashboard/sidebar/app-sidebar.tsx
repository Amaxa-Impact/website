"use client";

import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { SidebarCollapseButton } from "@/components/navbar/sidebar-toggle";
import { useTeamSettings } from "@/components/teams/use-team-settings";
import { useWorkspace } from "@/components/workspace/context";
import { useQuery } from "convex/react";
import { GraduationCap, Layout, PieChart, Settings, Wand2 } from "lucide-react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@amaxa/ui/sidebar";

import { roleLabel } from "~/lib/programs";
import { useDashboardContext } from "../context";
import { NavProjects } from "./nav-projects";
import { NavUser } from "./nav-user";

export function AppSidebar({
  projectId,
  ...props
}: React.ComponentProps<typeof Sidebar> & { projectId: Id<"projects"> }) {
  const { userRole } = useDashboardContext();
  const { workspace } = useWorkspace();
  const portalAccess = useQuery(api.mentorPortal.mentors.access, { projectId });
  const teamSettings = useTeamSettings(projectId);
  const base = `/${workspace.slug}/team/${projectId}`;

  // Everyone on a team gets Home and the Project Plan. Mentors also get the
  // Mentor Hub, unless the program switched the mentor portal off. The names
  // are the program's own.
  const links = [
    { name: teamSettings.homeLabel, url: base, icon: Layout },
    { name: teamSettings.planLabel, url: `${base}/tasks`, icon: PieChart },
    ...(teamSettings.mentorPortalEnabled && portalAccess?.mentor
      ? [
          {
            name: teamSettings.hubLabel,
            url: `${base}/mentor-portal`,
            icon: GraduationCap,
          },
        ]
      : []),
  ];

  // The team's mentoring and setup are an administrator's job, so they are
  // listed for administrators only. People are managed in the program's
  // Manage Users, not here.
  const adminLinks = portalAccess?.isAdmin
    ? [
        {
          name: "Mentoring",
          url: `${base}/mentor-portal/admin/logs`,
          icon: GraduationCap,
        },
        { name: "Guided setup", url: `${base}/setup`, icon: Wand2 },
        { name: "Settings", url: `${base}/settings`, icon: Settings },
      ]
    : [];

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
          <Link
            aria-label="ámaxa home"
            className="flex h-10 min-w-0 flex-1 items-center px-2"
            href="/"
          >
            {/* Just the mark when the sidebar is collapsed to icons. */}
            <Logo className="text-base group-data-[collapsible=icon]:[&>span]:hidden" />
          </Link>
          <SidebarCollapseButton />
        </div>
      </SidebarHeader>
      <SidebarContent>
        <NavProjects label="My team" projects={links} />
        {adminLinks.length > 0 && (
          <NavProjects
            firstIsHome={false}
            label="Admin"
            projects={adminLinks}
          />
        )}
      </SidebarContent>
      <SidebarFooter>
        <div className="text-muted-foreground px-2 py-2 text-xs">
          Role:{" "}
          <span className="font-medium">
            {userRole ? roleLabel(userRole, teamSettings) : "None"}
          </span>
        </div>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
