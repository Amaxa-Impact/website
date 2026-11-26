"use client";

import type { Preloaded } from "convex/react";
import { useParams } from "next/navigation";
import { useDashboardContext } from "@/components/dashboard/context";
import { TaskStatusChart } from "@/components/dashboard/task-status-chart";
import { TasksTable } from "@/components/dashboard/tasks-table";
import { Support } from "@/components/mentor-portal/mentor/support";
import { TrainingHome } from "@/components/mentor-portal/mentor/training-home";
import { MemberSessions } from "@/components/program-sessions/member-sessions";
import { usePreloadedQuery, useQuery } from "convex/react";

import { api } from "@amaxa/backend/_generated/api";
import { Skeleton } from "@amaxa/ui/skeleton";

export function HomePage({
  statusCountsPrefetched,
}: {
  statusCountsPrefetched: Preloaded<typeof api.dashboard.getTaskStatusCounts>;
}) {
  const { project } = useDashboardContext();
  const { workspace } = useParams<{ workspace: string }>();

  const statusCounts = usePreloadedQuery(statusCountsPrefetched);
  const access = useQuery(api.mentorPortal.mentors.access, {
    projectId: project.id,
  });

  // A mentor sees no team dashboard before the program starts: Home is their
  // training hub. Wait for the answer rather than flashing the dashboard.
  if (access === undefined) {
    return (
      <div className="flex flex-col gap-4 p-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (access?.trainingFirst) {
    return (
      <div className="bg-background mx-auto flex w-full max-w-4xl flex-col gap-5 p-6">
        <TrainingHome
          base={`/${workspace}/team/${project.id}/mentor-portal`}
          projectId={project.id}
        />
      </div>
    );
  }

  return (
    <div className="bg-background flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-3xl font-bold">{project.name}</h1>
        <p className="text-muted-foreground">Team dashboard</p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TaskStatusChart
          ccpmV2={project.ccpmV2}
          data={statusCounts.allTasks}
          description="Task breakdown by status"
          title="All Tasks"
          total={statusCounts.totalAll}
        />
        <TaskStatusChart
          ccpmV2={project.ccpmV2}
          data={statusCounts.userTasks}
          description="Your assigned tasks by status"
          title="My Tasks"
          total={statusCounts.totalUser}
        />
      </div>

      <TasksTable projectId={project.id} />

      {!access?.mentor && <MemberSessions projectId={project.id} />}

      {access?.mentor && (
        <section aria-label="Support" className="flex flex-col gap-3">
          <Support projectId={project.id} timezone={access.mentor.timezone} />
        </section>
      )}
    </div>
  );
}
