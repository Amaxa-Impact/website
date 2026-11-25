"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useWorkspace } from "@/components/workspace/context";

import { cn } from "@amaxa/ui";

import { useDashboardContext } from "./context";
import { MyTasks } from "./my-tasks/my-tasks";
import { TasksFlowContent } from "./tasks-flow/tasks-flow-content";

const VIEWS = [
  { id: "all", label: "All tasks", query: "" },
  { id: "mine", label: "My tasks", query: "?view=mine" },
] as const;

/**
 * The team's project plan. One page with a switch between the whole team's
 * plan and just the person's own tasks, instead of two pages to find.
 */
export function ProjectPlan() {
  const pathname = usePathname();
  const { project, userRole } = useDashboardContext();
  const { workspace } = useWorkspace();
  const view = useSearchParams().get("view") === "mine" ? "mine" : "all";

  return (
    <div className="flex h-[calc(100vh-3.4rem)] flex-col">
      <nav
        aria-label="Project plan views"
        className="flex gap-1 border-b px-4 py-2"
      >
        {VIEWS.map((v) => (
          <Link
            aria-current={view === v.id ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1 text-sm font-medium",
              view === v.id
                ? "bg-secondary text-secondary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
            href={`${pathname}${v.query}`}
            key={v.id}
            replace
          >
            {v.label}
          </Link>
        ))}
        {userRole === "coach" && (
          <Link
            className="text-muted-foreground hover:text-foreground ml-auto rounded-full px-3 py-1 text-sm font-medium"
            href={`/${workspace.slug}/team/${project.id}/setup`}
          >
            Guided setup
          </Link>
        )}
      </nav>
      <div className="min-h-0 flex-1 overflow-auto">
        {view === "mine" ? <MyTasks /> : <TasksFlowContent />}
      </div>
    </div>
  );
}
