"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { cn } from "@amaxa/ui";
import { Skeleton } from "@amaxa/ui/skeleton";

import { NoAccess, PortalContext } from "./shared";

const MENTOR_LINKS = [
  { label: "Home", path: "" },
  { label: "Onboarding", path: "/onboarding" },
  { label: "Support", path: "/support" },
  { label: "Preferences", path: "/preferences" },
];

const ADMIN_LINKS = [
  { label: "Sessions", path: "/admin/logs" },
  { label: "Mentors", path: "/admin/mentors" },
  { label: "Mentees", path: "/admin/people" },
  { label: "Assignments", path: "/admin/assignments" },
  { label: "Guides", path: "/admin/guides" },
  { label: "Training", path: "/admin/onboarding" },
  { label: "Check-ins", path: "/admin/check-ins" },
  { label: "Settings", path: "/admin/settings" },
  { label: "History", path: "/admin/history" },
];

function NavLinks({
  base,
  links,
  pathname,
}: {
  base: string;
  links: typeof MENTOR_LINKS;
  pathname: string;
}) {
  return links.map((link) => {
    const href = `${base}${link.path}`;
    const active =
      link.path === ""
        ? pathname === href
        : pathname === href || pathname.startsWith(`${href}/`);
    return (
      <Link
        aria-current={active ? "page" : undefined}
        className={cn(
          "rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap",
          active
            ? "bg-secondary text-secondary-foreground"
            : "text-muted-foreground hover:text-foreground",
        )}
        href={href}
        key={link.path}
      >
        {link.label}
      </Link>
    );
  });
}

export function PortalShell({ children }: { children: ReactNode }) {
  const { projectId, workspace } = useParams<{
    projectId: Id<"projects">;
    workspace: string;
  }>();
  const pathname = usePathname();
  const access = useQuery(api.mentorPortal.mentors.access, { projectId });
  const base = `/${workspace}/project/${projectId}/mentor-portal`;

  const value = useMemo(
    () =>
      access
        ? {
            projectId,
            base,
            isAdmin: access.isAdmin,
            mentor: access.mentor,
          }
        : null,
    [access, base, projectId],
  );

  if (access === undefined) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (!value || (!value.isAdmin && !value.mentor)) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6">
        <NoAccess message="The mentor portal is only for this project's mentors and mentoring staff." />
      </div>
    );
  }

  return (
    <PortalContext.Provider value={value}>
      <div className="border-b">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 pt-3">
          {access?.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- stored logo, any host
            <img alt="" className="h-7 w-auto" src={access.logoUrl} />
          )}
          <span className="font-semibold">
            {access?.orgName ?? "Mentor portal"}
          </span>
        </div>
        <nav
          aria-label="Mentor portal"
          className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 py-2"
        >
          {value.mentor && (
            <NavLinks base={base} links={MENTOR_LINKS} pathname={pathname} />
          )}
          {value.mentor && value.isAdmin && (
            <span aria-hidden className="bg-border mx-1 w-px shrink-0" />
          )}
          {value.isAdmin && (
            <NavLinks base={base} links={ADMIN_LINKS} pathname={pathname} />
          )}
        </nav>
      </div>
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-5">{children}</div>
    </PortalContext.Provider>
  );
}
