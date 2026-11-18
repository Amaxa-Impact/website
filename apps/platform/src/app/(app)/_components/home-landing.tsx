"use client";

import type { ReactNode } from "react";
import { useLandingRedirect } from "@/components/landing/use-landing-redirect";
import { useQuery } from "convex/react";

import { api } from "@amaxa/backend/_generated/api";

import { useAuthContext } from "~/lib/auth/auth-context";
import { chooseOrganizationLanding } from "~/lib/landing";

/**
 * Team users have nothing to choose on the home page: someone who is only on a
 * team in a single organization goes straight in. Everyone else sees the page.
 */
export function HomeLanding({ children }: { children: ReactNode }) {
  const { isAdmin, isLoading } = useAuthContext();
  const organizations = useQuery(api.workspaces.listForUser, {});

  const redirecting = useLandingRedirect(
    chooseOrganizationLanding({
      // Do not decide before we know whether this is a site admin.
      isSiteAdmin: isAdmin || isLoading,
      organizations: organizations?.map(({ workspace, role }) => ({
        slug: workspace.slug,
        role,
      })),
    }),
  );

  return redirecting ? null : children;
}
