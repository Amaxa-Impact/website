"use client";

import { OrganizationDashboard } from "@/app/[workspace]/(app)/_components/organization-dashboard";
import { useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";

/** The program's dashboard: the same placeholder as the organization's. */
export function ProgramHome({ programId }: { programId: Id<"programs"> }) {
  const summary = useQuery(api.programs.get, { programId });
  return (
    <OrganizationDashboard
      organizationName={summary?.program.name ?? "Program"}
      subtitle="Progress across this program"
    />
  );
}
