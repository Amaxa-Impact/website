"use client";

import { EmptyState } from "@/components/mentor-portal/shared";
import { useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Card, CardContent } from "@amaxa/ui/card";
import { Skeleton } from "@amaxa/ui/skeleton";

const percent = (n: number) => `${Math.round(n * 100)}%`;

/** How each session is going: finished, rated, passed, missed, waiting. */
export function InsightsTab({ programId }: { programId: Id<"programs"> }) {
  const rows = useQuery(api.mentorPortal.trainingAdmin.insights, {
    programId,
  });
  if (!rows) return <Skeleton className="h-32 w-full" />;
  if (rows.length === 0) {
    return <EmptyState>No sessions to report on yet.</EmptyState>;
  }
  return (
    <div className="space-y-3">
      {rows.map((row) => {
        const hardest = [...row.questions]
          .filter((q) => q.missRate > 0)
          .sort((a, b) => b.missRate - a.missRate)
          .slice(0, 3);
        return (
          <Card key={row.moduleId}>
            <CardContent className="space-y-2">
              <h3 className="text-sm font-semibold">{row.title}</h3>
              <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Finished</dt>
                  <dd>
                    {row.completed} of {row.mentors} mentors
                  </dd>
                </div>
                {row.overdue > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Overdue</dt>
                    <dd className="text-destructive">{row.overdue} mentors</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Rating</dt>
                  <dd>
                    {row.ratingAverage === null
                      ? "No ratings yet"
                      : `${row.ratingAverage} out of 5 (${row.ratingCount})`}
                  </dd>
                </div>
                {row.passRate !== null && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Check pass rate</dt>
                    <dd>
                      {percent(row.passRate)} of {row.attempts} tries
                    </dd>
                  </div>
                )}
                {row.homeworkSubmitted > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Homework</dt>
                    <dd>
                      {row.homeworkSubmitted} handed in
                      {row.homeworkAwaitingReview > 0
                        ? `, ${row.homeworkAwaitingReview} waiting for review`
                        : ""}
                    </dd>
                  </div>
                )}
              </dl>
              {hardest.length > 0 && (
                <div className="text-sm">
                  <p className="text-muted-foreground">Most missed questions</p>
                  <ul className="list-disc pl-5">
                    {hardest.map((q) => (
                      <li key={q.number}>
                        {q.question} ({percent(q.missRate)} missed)
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {row.comments.length > 0 && (
                <div className="text-sm">
                  <p className="text-muted-foreground">
                    Comments (without names)
                  </p>
                  <ul className="list-disc pl-5">
                    {row.comments.map((c, i) => (
                      <li key={i}>
                        {c.rating}/5: {c.comment}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
