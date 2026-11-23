"use client";

import { useTeamSettings } from "@/components/teams/use-team-settings";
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

import { roleLabel } from "~/lib/programs";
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
  const teamSettings = useTeamSettings(projectId);
  // The program can switch the mentor portal off for its teams.
  const showMentorPortal =
    teamSettings.mentorPortalEnabled &&
    (portalAccess?.isAdmin === true || Boolean(portalAccess?.mentor));

  // Until the program starts a mentor's Home is their training hub.
  const homeName =
    portalAccess?.trainingFirst === true ? "Training Hub" : "Home";

  const links = [
    {
      name: homeName,
      url: `/${workspace.slug}/team/${projectId}`,
      icon: Layout,
    },
    {
      name: "Tasks",
      url: `/${workspace.slug}/team/${projectId}/tasks`,
      icon: PieChart,
    },
    {
      name: "My tasks",
      url: `/${workspace.slug}/team/${projectId}/my-tasks`,
      icon: ListChecks,
    },
    {
      name: "Users",
      url: `/${workspace.slug}/team/${projectId}/users`,
      icon: MapIcon,
    },
    ...(showMentorPortal
      ? [
          {
            name: "Mentor portal",
            url: `/${workspace.slug}/team/${projectId}/mentor-portal`,
            icon: GraduationCap,
          },
        ]
      : []),
    ...(isCoach
      ? [
          {
            name: "Guided setup",
            url: `/${workspace.slug}/team/${projectId}/setup`,
            icon: Wand2,
          },
          {
            name: "Settings",
            url: `/${workspace.slug}/team/${projectId}/settings`,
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
