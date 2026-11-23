"use client";

import { useState } from "react";
import Link from "next/link";
import {
  IconAlertTriangle,
  IconCircle,
  IconCircleCheck,
  IconLock,
} from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button, buttonVariants } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";

import {
  EmptyState,
  formatDay,
  notify,
  PageHeader,
  ProgressBar,
  RichText,
} from "../shared";

const dateTime = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

type Checklist = NonNullable<
  ReturnType<typeof useQuery<typeof api.mentorPortal.onboarding.myChecklist>>
>;
type Row = Checklist["modules"][number];

const HOMEWORK_LABELS = {
  submitted: "Homework handed in",
  reviewed: "Homework approved",
  needs_changes: "Changes asked for on your homework",
} as const;

function RowStatus({ row }: { row: Row }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {row.kind === "live" && row.startsAt !== null && (
        <span className="text-muted-foreground">
          Live · {dateTime.format(row.startsAt)}
        </span>
      )}
      {row.estimatedMinutes !== null && (
        <span className="text-muted-foreground">
          About {row.estimatedMinutes} min
        </span>
      )}
      {row.dueDate !== null && !row.done && (
        <span
          className={row.overdue ? "text-destructive" : "text-muted-foreground"}
        >
          {row.overdue ? "Overdue · was due " : "Due "}
          {formatDay(row.dueDate)}
        </span>
      )}
      {row.homework !== null && (
        <span
          className={
            row.homework === "needs_changes"
              ? "text-warning"
              : "text-muted-foreground"
          }
        >
          {HOMEWORK_LABELS[row.homework]}
        </span>
      )}
      {row.locked && row.blockedBy !== null && (
        <span className="text-muted-foreground">
          Locked: finish "{row.blockedBy}" first
        </span>
      )}
      {!row.done && !row.locked && row.missing.length > 0 && (
        <span className="text-muted-foreground">
          To do: {row.missing.join(", ")}
        </span>
      )}
    </div>
  );
}

function SessionRow({ row, base }: { row: Row; base: string }) {
  const icon = row.done ? (
    <IconCircleCheck
      aria-label="Done"
      className="text-success size-5 shrink-0"
    />
  ) : row.locked ? (
    <IconLock
      aria-label="Locked"
      className="text-muted-foreground size-5 shrink-0"
    />
  ) : (
    <IconCircle
      aria-label="Not done"
      className="text-muted-foreground size-5 shrink-0"
    />
  );
  const body = (
    <>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{row.title}</span>
        <RowStatus row={row} />
      </span>
      {row.overdue && <Badge variant="destructive">Overdue</Badge>}
    </>
  );
  return (
    <li>
      {row.locked ? (
        <div className="bg-card flex items-start gap-3 rounded-xl border p-3 opacity-70">
          {body}
        </div>
      ) : (
        <Link
          className="bg-card hover:border-primary flex items-start gap-3 rounded-xl border p-3"
          href={`${base}/onboarding/${row.id}`}
        >
          {body}
        </Link>
      )}
    </li>
  );
}

function PolicyCard({
  projectId,
  policy,
}: {
  projectId: Id<"projects">;
  policy: {
    id: Id<"trainingPolicies">;
    title: string;
    body: string;
    changeNote: string | null;
    acknowledgedVersion: number | null;
  };
}) {
  const acknowledge = useMutation(api.mentorPortal.policies.acknowledge);
  const [name, setName] = useState("");
  const again = policy.acknowledgedVersion !== null;
  return (
    <Card>
      <CardContent className="space-y-3">
        <h3 className="font-semibold">{policy.title}</h3>
        {again && (
          <p className="text-warning text-sm" role="status">
            This policy changed
            {policy.changeNote ? `: ${policy.changeNote}` : "."} Please read it
            and acknowledge it again.
          </p>
        )}
        <RichText text={policy.body} />
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void notify(
              acknowledge({
                projectId,
                policyId: policy.id,
                typedName: name,
              }),
              "Thank you",
            ).then((ok) => {
              if (ok) setName("");
            });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor={`ack-${policy.id}`}>
              Type your name to acknowledge
            </Label>
            <Input
              id={`ack-${policy.id}`}
              onChange={(e) => setName(e.target.value)}
              required
              value={name}
            />
          </div>
          <Button type="submit">I acknowledge</Button>
        </form>
      </CardContent>
    </Card>
  );
}

const READINESS_LABELS = {
  done: "Done",
  pending: "Not yet",
  behind: "Behind",
} as const;

function Readiness({ projectId }: { projectId: Id<"projects"> }) {
  const readiness = useQuery(api.mentorPortal.readiness.myReadiness, {
    projectId,
  });
  const markSigned = useMutation(api.mentorPortal.readiness.markContractSigned);
  if (!readiness) return <Skeleton className="h-24 w-full" />;
  return (
    <Card>
      <CardContent className="space-y-2">
        <h2 className="font-semibold">Is your team ready?</h2>
        <ul className="space-y-1.5">
          {readiness.items.map((item) => (
            <li
              className="flex flex-wrap items-center gap-2 text-sm"
              key={item.key}
            >
              <Badge
                variant={
                  item.state === "done"
                    ? "default"
                    : item.state === "behind"
                      ? "destructive"
                      : "secondary"
                }
              >
                {READINESS_LABELS[item.state]}
              </Badge>
              <span className="font-medium">{item.label}</span>
              <span className="text-muted-foreground">{item.detail}</span>
              {item.key === "contract" && (
                <Button
                  className="ml-auto"
                  onClick={() =>
                    void notify(
                      markSigned({
                        projectId,
                        done: item.state !== "done",
                      }),
                    )
                  }
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {item.state === "done"
                    ? "Unmark contract as signed"
                    : "Mark contract as signed"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/**
 * A mentor's training hub: what to do next, what is overdue, the next live
 * session, policies to acknowledge, whether their team is ready, and every
 * session with where it stands. It is the team's Home until the program starts.
 */
export function TrainingHome({
  projectId,
  base,
}: {
  projectId: Id<"projects">;
  base: string;
}) {
  const checklist = useQuery(api.mentorPortal.onboarding.myChecklist, {
    projectId,
  });
  const policies = useQuery(api.mentorPortal.policies.myPolicies, {
    projectId,
  });
  const [now] = useState(() => Date.now());
  if (!checklist) {
    return <Skeleton className="h-48 w-full" />;
  }

  const nextLive = checklist.modules
    .filter((m) => m.kind === "live" && !m.done && (m.startsAt ?? 0) > now)
    .sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0))[0];
  const required = checklist.modules.filter((m) => m.required);
  const optional = checklist.modules.filter((m) => !m.required);
  const toAcknowledge =
    policies?.policies.filter((p) => p.needsAcknowledgement) ?? [];

  const description =
    checklist.daysToStart === null
      ? "Work through these at your own pace. You can come back to any of them whenever you need."
      : `Your program starts in ${checklist.daysToStart} ${checklist.daysToStart === 1 ? "day" : "days"}. Finish your required sessions before then.`;

  return (
    <>
      <PageHeader description={description} title="Your training" />

      {checklist.overdueCount > 0 && (
        <p
          className="text-destructive flex items-center gap-2 text-sm font-medium"
          role="alert"
        >
          <IconAlertTriangle aria-hidden className="size-4" />
          {checklist.overdueCount}{" "}
          {checklist.overdueCount === 1 ? "session is" : "sessions are"}{" "}
          overdue.
        </p>
      )}

      {checklist.total === 0 ? (
        <EmptyState>No training has been published yet.</EmptyState>
      ) : (
        <>
          <Card>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  {checklist.requiredDone} of {checklist.requiredTotal} required
                  sessions done
                </p>
                <ProgressBar
                  done={checklist.requiredDone}
                  total={checklist.requiredTotal}
                />
              </div>
              {checklist.nextUpId !== null && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="min-w-40 flex-1 text-sm">
                    <span className="text-muted-foreground">Next up: </span>
                    <span className="font-medium">{checklist.nextUpTitle}</span>
                  </p>
                  <Link
                    className={buttonVariants({ size: "sm" })}
                    href={`${base}/onboarding/${checklist.nextUpId}`}
                  >
                    Continue
                  </Link>
                </div>
              )}
              {nextLive?.startsAt != null && (
                <div className="flex flex-wrap items-center gap-3 border-t pt-3">
                  <p className="min-w-40 flex-1 text-sm">
                    <span className="text-muted-foreground">
                      Next live session:{" "}
                    </span>
                    <span className="font-medium">{nextLive.title}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {dateTime.format(nextLive.startsAt)}
                    </span>
                  </p>
                  {nextLive.joinUrl !== null && (
                    <a
                      className={buttonVariants({
                        variant: "outline",
                        size: "sm",
                      })}
                      href={nextLive.joinUrl}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      Join link
                    </a>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {toAcknowledge.length > 0 && (
            <section aria-label="Policies to acknowledge" className="space-y-3">
              <h2 className="font-semibold">Policies to acknowledge</h2>
              {toAcknowledge.map((policy) => (
                <PolicyCard
                  key={policy.id}
                  policy={policy}
                  projectId={projectId}
                />
              ))}
            </section>
          )}

          <Readiness projectId={projectId} />

          {required.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-semibold">Required</h2>
              <ol className="space-y-2">
                {required.map((row) => (
                  <SessionRow base={base} key={row.id} row={row} />
                ))}
              </ol>
            </section>
          )}
          {optional.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-semibold">Optional</h2>
              <ol className="space-y-2">
                {optional.map((row) => (
                  <SessionRow base={base} key={row.id} row={row} />
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </>
  );
}
