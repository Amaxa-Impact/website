"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { NavUser } from "@/components/dashboard/sidebar/nav-user";
import { SidebarCollapseButton } from "@/components/navbar/sidebar-toggle";
import { useWorkspace } from "@/components/workspace/context";
import {
  ArrowLeft,
  FolderKanban,
  Home,
  LayoutList,
  LayoutTemplate,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react";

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
 * The sidebar for pages that sit under an organization but above a team.
 *  - A program's pages: Home, Program Setup, Users and Teams.
 *  - The organization's own pages: Home, Your Programs, and for admins People
 *    and Settings; for super admins also the Super admin group.
 */
export function OrganizationSidebar() {
  const { workspace, userRole } = useWorkspace();
  const { isAdmin: isSuperAdmin } = useAuthContext();
  const { programId } = useParams<{ programId?: string }>();
  const pathname = usePathname();

  const inProgram = programId !== undefined;
  const isOrgAdmin =
    userRole === "admin" || userRole === "owner" || isSuperAdmin;

  const baseUrl = `/${workspace.slug}`;
  const adminUrl = `${baseUrl}/admin`;
  const homeUrl = `${baseUrl}/program/${programId ?? ""}`;
  // Admins' "Your Programs" is the programs list they manage; everyone else
  // sees their own teams on the organization's programs page.
  const programsUrl = isOrgAdmin
    ? `${adminUrl}/programs`
    : `${baseUrl}/programs`;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
          <SidebarMenu className="min-w-0 flex-1">
            <SidebarMenuItem>
              <Link
                aria-label="Back to your programs"
                className="flex items-center gap-2"
                href="/"
              >
                <SidebarMenuButton tooltip="Back to your programs">
                  <ArrowLeft />
                  <span className="truncate font-medium">{workspace.name}</span>
                </SidebarMenuButton>
              </Link>
            </SidebarMenuItem>
          </SidebarMenu>
          <SidebarCollapseButton />
        </div>
      </SidebarHeader>

      <SidebarContent>
        {!inProgram ? (
          <SidebarGroup>
            <SidebarMenu>
              <NavLink
                href={baseUrl}
                label="Home"
                icon={<Home />}
                active={pathname === baseUrl}
              />
              <NavLink
                href={programsUrl}
                label="Your Programs"
                icon={<LayoutList />}
                active={
                  pathname.startsWith(`${baseUrl}/programs`) ||
                  pathname.startsWith(`${adminUrl}/programs`) ||
                  pathname.startsWith(`${adminUrl}/teams`)
                }
              />
              {isOrgAdmin && (
                <>
                  <NavLink
                    href={`${adminUrl}/users`}
                    label="People"
                    icon={<Users />}
                    active={pathname.startsWith(`${adminUrl}/users`)}
                  />
                  <NavLink
                    href={`${adminUrl}/settings`}
                    label="Settings"
                    icon={<Settings />}
                    active={pathname.startsWith(`${adminUrl}/settings`)}
                  />
                </>
              )}
            </SidebarMenu>
          </SidebarGroup>
        ) : (
          <SidebarGroup>
            <SidebarMenu>
              <NavLink
                href={homeUrl}
                label="Home"
                icon={<Home />}
                active={pathname === homeUrl}
              />
              <NavLink
                href={`${homeUrl}/setup`}
                label="Program Setup"
                icon={<SlidersHorizontal />}
                active={pathname.startsWith(`${homeUrl}/setup`)}
              />
              <NavLink
                href={`${homeUrl}/users`}
                label="Users"
                icon={<Users />}
                active={pathname.startsWith(`${homeUrl}/users`)}
              />
              <NavLink
                href={`${homeUrl}/teams`}
                label="Teams"
                icon={<FolderKanban />}
                active={pathname.startsWith(`${homeUrl}/teams`)}
              />
            </SidebarMenu>
          </SidebarGroup>
        )}

        {isSuperAdmin && !inProgram && (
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
