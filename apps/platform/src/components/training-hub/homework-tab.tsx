"use client";

import { useState } from "react";
import { EmptyState, notify } from "@/components/mentor-portal/shared";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Textarea } from "@amaxa/ui/textarea";

const STATUS_LABELS = {
  submitted: "Waiting for review",
  reviewed: "Approved",
  needs_changes: "Changes asked for",
} as const;

function Submission({
  programId,
  row,
}: {
  programId: Id<"programs">;
  row: NonNullable<
    ReturnType<
      typeof useQuery<typeof api.mentorPortal.trainingAdmin.submissions>
    >
  >[number];
}) {
  const review = useMutation(api.mentorPortal.trainingAdmin.reviewSubmission);
  const [feedback, setFeedback] = useState(row.feedback ?? "");
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-40 flex-1 text-sm">
            <span className="font-medium">{row.mentorName}</span>
            <span className="text-muted-foreground">
              {" "}
              · {row.teamName} · {row.moduleTitle}
            </span>
          </p>
          <Badge variant={row.status === "submitted" ? "default" : "secondary"}>
            {STATUS_LABELS[row.status]}
          </Badge>
        </div>
        {row.text && (
          <p className="bg-muted/50 rounded-lg p-3 text-sm whitespace-pre-wrap">
            {row.text}
          </p>
        )}
        {row.url && (
          <a
            className="text-primary text-sm underline"
            href={row.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            {row.url}
          </a>
        )}
        {row.fileUrl && (
          <a
            className="text-primary text-sm underline"
            href={row.fileUrl}
            rel="noopener noreferrer"
            target="_blank"
          >
            {row.fileName ?? "Open file"}
          </a>
        )}
        <Textarea
          aria-label={`Feedback for ${row.mentorName}`}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="Feedback (required if you ask for changes)"
          rows={2}
          value={feedback}
        />
        <div className="flex gap-2">
          <Button
            onClick={() =>
              void notify(
                review({
                  programId,
                  submissionId: row.id,
                  status: "reviewed",
                  ...(feedback.trim() ? { feedback } : {}),
                }),
                "Marked as approved",
              )
            }
            size="sm"
            type="button"
          >
            Approve
          </Button>
          <Button
            onClick={() =>
              void notify(
                review({
                  programId,
                  submissionId: row.id,
                  status: "needs_changes",
                  feedback,
                }),
                "Sent back for changes",
              )
            }
            size="sm"
            type="button"
            variant="outline"
          >
            Ask for changes
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Homework mentors have handed in, oldest waiting first. */
export function HomeworkTab({ programId }: { programId: Id<"programs"> }) {
  const rows = useQuery(api.mentorPortal.trainingAdmin.submissions, {
    programId,
  });
  if (!rows) return <Skeleton className="h-32 w-full" />;
  if (rows.length === 0) {
    return <EmptyState>No homework has been submitted yet.</EmptyState>;
  }
  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <Submission key={row.id} programId={programId} row={row} />
      ))}
    </div>
  );
}
