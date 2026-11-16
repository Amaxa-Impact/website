"use client";

import { useWorkspace } from "@/components/workspace/context";
import { useQuery } from "convex/react";
import {
  GraduationCap,
  Layout,
  ListChecks,
  MapIcon,
  PieChart,
  Settings,
  Wand2,
} from "lucide-react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@amaxa/ui/sidebar";

import { useDashboardContext } from "../context";
import { NavProjects } from "./nav-projects";
import { NavUser } from "./nav-user";
import { TeamDisplay } from "./team-switcher";

export function AppSidebar({
  projectId,
  ...props
}: React.ComponentProps<typeof Sidebar> & { projectId: Id<"projects"> }) {
  const { userRole } = useDashboardContext();
  const { workspace } = useWorkspace();
  const isCoach = userRole === "coach";
  const portalAccess = useQuery(api.mentorPortal.mentors.access, { projectId });
  const showMentorPortal =
    portalAccess?.isAdmin === true || Boolean(portalAccess?.mentor);

  const links = [
    {
      name: "Home",
      url: `/${workspace.slug}/project/${projectId}`,
      icon: Layout,
    },
    {
      name: "Tasks",
      url: `/${workspace.slug}/project/${projectId}/tasks`,
      icon: PieChart,
    },
    {
      name: "My tasks",
      url: `/${workspace.slug}/project/${projectId}/my-tasks`,
      icon: ListChecks,
    },
    {
      name: "Users",
      url: `/${workspace.slug}/project/${projectId}/users`,
      icon: MapIcon,
    },
    ...(showMentorPortal
      ? [
          {
            name: "Mentor portal",
            url: `/${workspace.slug}/project/${projectId}/mentor-portal`,
            icon: GraduationCap,
          },
        ]
      : []),
    ...(isCoach
      ? [
          {
            name: "Guided setup",
            url: `/${workspace.slug}/project/${projectId}/setup`,
            icon: Wand2,
          },
          {
            name: "Settings",
            url: `/${workspace.slug}/project/${projectId}/settings`,
            icon: Settings,
          },
        ]
      : []),
  ];
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <TeamDisplay />
      </SidebarHeader>
      <SidebarContent>
        <NavProjects projects={links} />
      </SidebarContent>
      <SidebarFooter>
        <div className="text-muted-foreground px-2 py-2 text-xs">
          Role:{" "}
          <span className="font-medium capitalize">{userRole ?? "None"}</span>
        </div>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
