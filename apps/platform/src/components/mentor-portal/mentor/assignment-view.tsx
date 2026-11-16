"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button, buttonVariants } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";

import {
  Choice,
  errorText,
  formatDay,
  NoAccess,
  RichText,
  usePortal,
  useToday,
} from "../shared";

function GuideSection({ title, text }: { title: string; text: string }) {
  if (text === "") return null;
  return (
    <section className="space-y-1">
      <h2 className="text-muted-foreground text-xs font-semibold tracking-[0.15em] uppercase">
        {title}
      </h2>
      <RichText text={text} />
    </section>
  );
}

function MoveSession({
  sessionId,
  date,
}: {
  sessionId: Id<"mentorAssignmentSessions">;
  date: string;
}) {
  const { projectId } = usePortal();
  const move = useMutation(api.mentorPortal.assignments.moveSession);
  const [value, setValue] = useState(date);
  const inputId = `move-${sessionId}`;
  return (
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1 space-y-1">
        <Label htmlFor={inputId}>Session date</Label>
        <Input
          id={inputId}
          onChange={(e) => setValue(e.target.value)}
          type="date"
          value={value}
        />
      </div>
      <Button
        disabled={value === date || value === ""}
        onClick={() => {
          move({ projectId, sessionId, date: value })
            .then(() => toast.success("Session date moved"))
            .catch((e: unknown) => toast.error(errorText(e)));
        }}
        type="button"
        variant="outline"
      >
        Move
      </Button>
    </div>
  );
}

export function AssignmentView() {
  const { assignmentId } = useParams<{
    assignmentId: Id<"mentorAssignments">;
  }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { projectId, base } = usePortal();
  const today = useToday();
  const weekParam = Number(searchParams.get("week"));
  const view = useQuery(api.mentorPortal.assignments.view, {
    projectId,
    assignmentId,
    today,
    ...(weekParam > 0 ? { week: weekParam } : {}),
  });

  if (view === undefined) {
    return <Skeleton className="h-64 w-full" />;
  }
  if (view === null) {
    return <NoAccess />;
  }

  const goTo = (week: number) =>
    router.replace(`?week=${week}`, { scroll: false });
  const row = view.schedule.find((s) => s.sessionNumber === view.selected);
  const total = view.schedule.length;

  return (
    <>
      <header>
        <h1 className="text-2xl font-bold">{view.subject.name}</h1>
        <p className="text-muted-foreground text-sm">{view.guideTitle}</p>
        {view.subject.members.length > 0 && (
          <p className="text-muted-foreground text-sm">
            {view.subject.members.map((m) => m.label).join(", ")}
          </p>
        )}
      </header>

      <div className="flex items-center gap-2">
        <Button
          aria-label="Previous week"
          disabled={view.selected <= 1}
          onClick={() => goTo(view.selected - 1)}
          size="icon"
          type="button"
          variant="outline"
        >
          <IconChevronLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <Choice
            label="Week"
            onChange={(value) => goTo(Number(value))}
            options={view.schedule.map((s) => ({
              value: String(s.sessionNumber),
              label: `Week ${s.sessionNumber} · ${formatDay(s.date)}${s.sessionNumber === view.thisWeek ? " (this week)" : ""}`,
            }))}
            value={String(view.selected)}
          />
        </div>
        <Button
          aria-label="Next week"
          disabled={view.selected >= total}
          onClick={() => goTo(view.selected + 1)}
          size="icon"
          type="button"
          variant="outline"
        >
          <IconChevronRight />
        </Button>
      </div>

      <Card>
        <CardContent className="space-y-4">
          <h2 className="text-lg font-semibold">
            {view.content?.title ?? `Week ${view.selected}`}
          </h2>
          {view.content ? (
            <>
              <GuideSection text={view.content.objectives} title="Objectives" />
              <GuideSection
                text={view.content.prompts}
                title="Session prompts"
              />
              <GuideSection text={view.content.resources} title="Resources" />
              <GuideSection
                text={view.content.postActivities}
                title="After the session"
              />
            </>
          ) : (
            <p className="text-muted-foreground text-sm">
              The guide has no content for this week.
            </p>
          )}
        </CardContent>
      </Card>

      {row && (
        <div className="space-y-3">
          {view.isOwner && (
            <Link
              className={buttonVariants({
                variant: row.logged ? "outline" : "default",
              })}
              href={`${base}/log/${row.id}`}
            >
              {row.logged ? "View log" : "Log this session"}
            </Link>
          )}
          <MoveSession
            date={row.date}
            key={`${row.id}-${row.date}`}
            sessionId={row.id}
          />
        </div>
      )}
    </>
  );
}
