"use client";

import Link from "next/link";

import { formatProgramDates, pluralize } from "~/lib/programs";

interface ProgramCardProps {
  programId: string;
  name: string;
  organization: { slug: string; name: string };
  teamCount: number;
  startDate?: string;
  endDate?: string;
}

/** One program on the home page. Opens the program's page. */
export function ProgramCard({
  programId,
  name,
  organization,
  teamCount,
  startDate,
  endDate,
}: ProgramCardProps) {
  const dates = formatProgramDates(startDate, endDate);

  return (
    <Link
      href={`/${organization.slug}/program/${programId}`}
      className="bg-card hover:border-primary border-border group flex flex-col rounded-lg border p-4 transition-colors"
    >
      <h3 className="group-hover:text-primary mb-1 truncate font-medium transition-colors">
        {name}
      </h3>
      <p className="text-muted-foreground text-sm">{organization.name}</p>
      <p className="text-muted-foreground mt-3 text-xs">
        {pluralize(teamCount, "team")}
        {dates && ` · ${dates}`}
      </p>
    </Link>
  );
}
