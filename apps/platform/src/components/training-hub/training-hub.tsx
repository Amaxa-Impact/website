"use client";

import { useState } from "react";
import {
  EmptyState,
  notify,
  PageHeader,
  TRACK_LABELS,
} from "@/components/mentor-portal/shared";
import { IconArrowDown, IconArrowUp } from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";

import type { Doc, Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { confirmDialog } from "@amaxa/ui/confirm-dialog";
import { Skeleton } from "@amaxa/ui/skeleton";

import { AttendancePanel } from "./attendance-panel";
import { HomeworkTab } from "./homework-tab";
import { InsightsTab } from "./insights-tab";
import { PoliciesTab } from "./policies-tab";
import { ReadinessTab } from "./readiness-tab";
import { SessionEditor } from "./session-editor";

type Module = Doc<"mentorOnboardingModules">;

const TABS = [
  { id: "sessions", label: "Sessions" },
  { id: "homework", label: "Homework" },
  { id: "policies", label: "Policies" },
  { id: "insights", label: "Insights" },
  { id: "readiness", label: "Readiness" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const when = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

function dueText(m: Module): string | null {
  if (m.dueDate) return `Due ${m.dueDate}`;
  if (m.dueOffsetDays === undefined) return null;
  if (m.dueOffsetDays === 0) return "Due on the start date";
  const days = Math.abs(m.dueOffsetDays);
  const unit = days === 1 ? "day" : "days";
  return m.dueOffsetDays < 0
    ? `Due ${days} ${unit} before start`
    : `Due ${days} ${unit} after start`;
}

/** The one-line summary under a session's title. */
function summary(m: Module): string {
  return [
    m.tracks.map((t) => TRACK_LABELS[t]).join(", "),
    m.kind === "live" && m.live ? `Live ${when.format(m.live.startsAt)}` : null,
    m.required === false ? "Optional" : null,
    m.estimatedMinutes ? `${m.estimatedMinutes} min` : null,
    dueText(m),
    m.assignment ? "Homework" : null,
    m.quiz?.length ? "Knowledge check" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function Sessions({ programId }: { programId: Id<"programs"> }) {
  const modules = useQuery(api.mentorPortal.trainingHub.listModules, {
    programId,
  });
  const reorder = useMutation(api.mentorPortal.trainingHub.reorderModules);
  const deleteModule = useMutation(api.mentorPortal.trainingHub.deleteModule);
  const [editing, setEditing] = useState<
    Id<"mentorOnboardingModules"> | "new" | null
  >(null);
  const [attendance, setAttendance] =
    useState<Id<"mentorOnboardingModules"> | null>(null);

  if (!modules) {
    return <Skeleton className="h-48 w-full" />;
  }
  const current = modules.find((m) => m._id === editing);

  const move = (index: number, delta: number) => {
    const ids = modules.map((m) => m._id);
    const [id] = ids.splice(index, 1);
    if (!id) return;
    ids.splice(index + delta, 0, id);
    void notify(reorder({ programId, moduleIds: ids }));
  };

  const confirmDelete = (moduleId: Id<"mentorOnboardingModules">) =>
    confirmDialog({
      title: "Delete session",
      description:
        "Are you sure you want to delete this session? This cannot be reversed.",
      confirmText: "Delete",
      cancelText: "Cancel",
      variant: "destructive",
      onConfirm: async () => {
        await notify(deleteModule({ programId, moduleId }), "Session deleted");
      },
    });

  return (
    <div className="space-y-3">
      {editing === null && (
        <div>
          <Button onClick={() => setEditing("new")} type="button">
            Add session
          </Button>
        </div>
      )}
      {editing !== null && (
        <SessionEditor
          key={editing}
          programId={programId}
          onDone={() => setEditing(null)}
          {...(current ? { module: current } : {})}
        />
      )}
      {modules.length === 0 ? (
        editing === null && <EmptyState>No sessions yet.</EmptyState>
      ) : (
        <ol className="space-y-2">
          {modules.map((m, index) =>
            // The session open in the editor above is not listed again: a
            // second copy below the form reads like a separate session.
            m._id === editing ? null : (
              <li
                className="bg-card flex flex-wrap items-center gap-2 rounded-xl border p-3"
                key={m._id}
              >
                <div className="min-w-40 flex-1">
                  <button
                    className="text-left text-sm font-medium hover:underline focus-visible:underline"
                    onClick={() => setEditing(m._id)}
                    type="button"
                  >
                    {m.title}
                  </button>
                  <p className="text-muted-foreground text-xs">{summary(m)}</p>
                </div>
                {m.retiredAt && <Badge variant="secondary">Retired</Badge>}
                {m.kind === "live" && (
                  <Button
                    onClick={() =>
                      setAttendance(attendance === m._id ? null : m._id)
                    }
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Attendance
                  </Button>
                )}
                <Button
                  aria-label={`Move ${m.title} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <IconArrowUp />
                </Button>
                <Button
                  aria-label={`Move ${m.title} down`}
                  disabled={index === modules.length - 1}
                  onClick={() => move(index, 1)}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <IconArrowDown />
                </Button>
                <Button
                  onClick={() => setEditing(m._id)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Edit
                </Button>
                <Button
                  onClick={() => confirmDelete(m._id)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Delete
                </Button>
                {attendance === m._id && (
                  <div className="w-full border-t pt-3">
                    <AttendancePanel moduleId={m._id} programId={programId} />
                  </div>
                )}
              </li>
            ),
          )}
        </ol>
      )}
    </div>
  );
}

/**
 * A program's training library: what its mentors complete before their first
 * session, and how they are getting on. Shared by every team in the program;
 * mentors work through it from their team's Home.
 */
export function TrainingHub({ programId }: { programId: Id<"programs"> }) {
  const [tab, setTab] = useState<TabId>("sessions");
  const homework = useQuery(api.mentorPortal.trainingAdmin.submissions, {
    programId,
  });
  const waiting = homework?.filter((h) => h.status === "submitted").length ?? 0;

  return (
    <>
      <PageHeader
        title="Training Hub"
        description="What mentors complete before their first session. Shared by every team in this program."
      />
      <div
        aria-label="Training Hub sections"
        className="flex flex-wrap gap-1"
        role="tablist"
      >
        {TABS.map((t) => (
          <Button
            aria-selected={tab === t.id}
            key={t.id}
            onClick={() => setTab(t.id)}
            role="tab"
            size="sm"
            type="button"
            variant={tab === t.id ? "default" : "ghost"}
          >
            {t.label}
            {t.id === "homework" && waiting > 0 ? ` (${waiting})` : ""}
          </Button>
        ))}
      </div>
      {tab === "sessions" && <Sessions programId={programId} />}
      {tab === "homework" && <HomeworkTab programId={programId} />}
      {tab === "policies" && <PoliciesTab programId={programId} />}
      {tab === "insights" && <InsightsTab programId={programId} />}
      {tab === "readiness" && <ReadinessTab programId={programId} />}
    </>
  );
}
