"use client";

import { useQuery } from "convex/react";

import { api } from "@amaxa/backend/_generated/api";
import { Skeleton } from "@amaxa/ui/skeleton";

import { EmptyState, PageHeader, usePortal } from "../shared";

export function AdminHistory() {
  const { projectId } = usePortal();
  const events = useQuery(api.mentorPortal.logs.history, { projectId });
  return (
    <>
      <PageHeader
        title="History"
        description="The latest 200 changes to guides, assignments and logs."
      />
      {!events ? (
        <Skeleton className="h-40 w-full" />
      ) : events.length === 0 ? (
        <EmptyState>Nothing has changed yet.</EmptyState>
      ) : (
        <ul className="bg-card divide-y rounded-xl border">
          {events.map((e) => (
            <li className="px-3 py-2 text-sm" key={e.id}>
              <p>{e.summary}</p>
              <p className="text-muted-foreground text-xs">
                {e.actor} · {new Date(e.at).toLocaleString()}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
