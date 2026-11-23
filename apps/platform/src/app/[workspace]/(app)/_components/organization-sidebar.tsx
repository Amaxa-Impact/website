"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { NavUser } from "@/components/dashboard/sidebar/nav-user";
import { useWorkspace } from "@/components/workspace/context";
import { useQuery } from "convex/react";
import {
  ArrowLeft,
  FolderKanban,
  GraduationCap,
  Home,
  LayoutList,
  LayoutTemplate,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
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
  SidebarSeparator,
} from "@amaxa/ui/sidebar";

import { useAuthContext } from "~/lib/auth/auth-context";
import { isOrganizationAdmin } from "~/lib/landing";

interface NavLinkProps {
  href: string;
  label: string;
  icon: React.ReactNode;
  active: boolean;
}

function NavLink({ href, label, icon, active }: NavLinkProps) {
  return (
    <SidebarMenuItem>
      <Link className="flex items-center gap-2" href={href}>
        <SidebarMenuButton isActive={active} tooltip={label}>
          {icon}
          <span>{label}</span>
        </SidebarMenuButton>
      </Link>
    </SidebarMenuItem>
  );
}

/**
 * The sidebar for pages that sit under an organization but above a team:
 * a program's page, and the organization's page for people who are only on
 * teams. On a program's page it lists that program's teams and, for admins,
 * links to the organization's own admin pages.
 */
export function OrganizationSidebar() {
  const { workspace, userRole } = useWorkspace();
  const { isAdmin: isSuperAdmin } = useAuthContext();
  const { programId } = useParams<{ programId?: string }>();
  const pathname = usePathname();

  const isOrgAdmin = isSuperAdmin || isOrganizationAdmin(userRole);
  const inProgram = programId !== undefined;

  const baseUrl = `/${workspace.slug}`;
  const adminUrl = `${baseUrl}/admin`;
  const homeUrl = inProgram ? `${baseUrl}/program/${programId}` : baseUrl;

  // On a program's page: that program's teams. Elsewhere: the person's own
  // teams in this organization.
  const programTeams = useQuery(
    api.programs.listTeams,
    inProgram ? { programId: programId as Id<"programs"> } : "skip",
  );
  const myProjects = useQuery(
    api.projects.listForUser,
    inProgram ? "skip" : {},
  );
  const teams = inProgram
    ? programTeams?.map((team) => ({ id: team.projectId, name: team.name }))
    : myProjects
        ?.filter((project) => project.workspaceId === workspace.id)
        .map((project) => ({ id: project._id, name: project.name }));

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <Link
              aria-label="Back to your programs"
              className="flex items-center gap-2"
              href="/"
            >
              <SidebarMenuButton tooltip="Back to your programs">
                <ArrowLeft />
              </SidebarMenuButton>
            </Link>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>
            {inProgram ? "Program" : "Organization"}
          </SidebarGroupLabel>
          <SidebarMenu>
            <NavLink
              href={homeUrl}
              label="Home"
              icon={<Home />}
              active={pathname === homeUrl}
            />
            {inProgram && (
              <NavLink
                href={`${homeUrl}/training`}
                label="Training Hub"
                icon={<GraduationCap />}
                active={pathname.startsWith(`${homeUrl}/training`)}
              />
            )}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup className="group-data-[collapsible=icon]:hidden">
          <SidebarGroupLabel>Teams</SidebarGroupLabel>
          <SidebarMenu>
            {teams === undefined ? (
              <SidebarMenuItem>
                <SidebarMenuButton disabled>
                  <FolderKanban />
                  <span className="text-muted-foreground">Loading…</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : teams.length === 0 ? (
              <SidebarMenuItem>
                <SidebarMenuButton disabled>
                  <FolderKanban />
                  <span className="text-muted-foreground">No teams</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : (
              teams.map((team) => {
                const url = `${baseUrl}/team/${team.id}`;
                return (
                  <NavLink
                    key={team.id}
                    href={url}
                    label={team.name}
                    icon={<FolderKanban />}
                    active={pathname.startsWith(url)}
                  />
                );
              })
            )}
          </SidebarMenu>
        </SidebarGroup>

        {inProgram && isOrgAdmin && (
          <>
            <SidebarSeparator />
            <SidebarGroup>
              <SidebarGroupLabel>Organization</SidebarGroupLabel>
              <SidebarMenu>
                <NavLink
                  href={`${adminUrl}/programs`}
                  label="All programs"
                  icon={<LayoutList />}
                  active={pathname.startsWith(`${adminUrl}/programs`)}
                />
                <NavLink
                  href={`${adminUrl}/users`}
                  label="People"
                  icon={<Users />}
                  active={pathname.startsWith(`${adminUrl}/users`)}
                />
                <NavLink
                  href={`${adminUrl}/templates`}
                  label="Templates"
                  icon={<LayoutTemplate />}
                  active={pathname.startsWith(`${adminUrl}/templates`)}
                />
                <NavLink
                  href={`${adminUrl}/settings`}
                  label="Settings"
                  icon={<Settings />}
                  active={pathname.startsWith(`${adminUrl}/settings`)}
                />
              </SidebarMenu>
            </SidebarGroup>
          </>
        )}

        {isSuperAdmin && (
          <>
            <SidebarSeparator />
            <SidebarGroup>
              <SidebarGroupLabel>Super admin</SidebarGroupLabel>
              <SidebarMenu>
                <NavLink
                  href="/workspaces"
                  label="All organizations"
                  icon={<ShieldCheck />}
                  active={pathname.startsWith("/workspaces")}
                />
                <NavLink
                  href="/applications"
                  label="Applications"
                  icon={<LayoutTemplate />}
                  active={pathname.startsWith("/applications")}
                />
              </SidebarMenu>
            </SidebarGroup>
          </>
        )}
      </SidebarContent>

      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
