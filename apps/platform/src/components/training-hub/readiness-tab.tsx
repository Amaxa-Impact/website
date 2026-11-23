"use client";

import { EmptyState, notify } from "@/components/mentor-portal/shared";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Skeleton } from "@amaxa/ui/skeleton";

const STATE_LABELS = {
  done: "Done",
  pending: "Not yet",
  behind: "Behind",
} as const;

const STATE_VARIANTS = {
  done: "default",
  pending: "secondary",
  behind: "destructive",
} as const;

/** Which teams are ready for the program, and which are falling behind. */
export function ReadinessTab({ programId }: { programId: Id<"programs"> }) {
  const teams = useQuery(api.mentorPortal.trainingAdmin.readiness, {
    programId,
  });
  const setMilestone = useMutation(api.mentorPortal.trainingAdmin.setMilestone);
  if (!teams) return <Skeleton className="h-32 w-full" />;
  if (teams.length === 0) {
    return <EmptyState>No teams in this program yet.</EmptyState>;
  }
  const behind = teams.filter((t) => t.behind > 0).length;
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">
        {behind === 0
          ? "No team is behind."
          : `${behind} of ${teams.length} teams ${behind === 1 ? "is" : "are"} behind.`}
      </p>
      {teams.map((team) => (
        <Card key={team.projectId}>
          <CardContent className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="min-w-40 flex-1 text-sm font-semibold">
                {team.teamName}
              </h3>
              <span className="text-muted-foreground text-xs">
                {team.mentors} {team.mentors === 1 ? "mentor" : "mentors"}
              </span>
            </div>
            <ul className="space-y-1.5">
              {team.items.map((item) => (
                <li
                  className="flex flex-wrap items-center gap-2 text-sm"
                  key={item.key}
                >
                  <Badge variant={STATE_VARIANTS[item.state]}>
                    {STATE_LABELS[item.state]}
                  </Badge>
                  <span className="font-medium">{item.label}</span>
                  <span className="text-muted-foreground">{item.detail}</span>
                  {item.key === "contract" && (
                    <Button
                      className="ml-auto"
                      onClick={() =>
                        void notify(
                          setMilestone({
                            programId,
                            projectId: team.projectId,
                            key: "contract_signed",
                            done: item.state !== "done",
                          }),
                        )
                      }
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {item.state === "done"
                        ? `Unmark ${team.teamName} contract as signed`
                        : `Mark ${team.teamName} contract as signed`}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
