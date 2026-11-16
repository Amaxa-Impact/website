"use client";

import { useMemo, useState } from "react";
import { downloadText, toCsv } from "@/lib/mentor-portal/csv";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { addDays, parseIsoDate } from "@amaxa/ccpm";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Skeleton } from "@amaxa/ui/skeleton";

import {
  Choice,
  EmptyState,
  formatDay,
  notify,
  PageHeader,
  usePortal,
  useToday,
} from "../shared";

type Row = NonNullable<
  ReturnType<typeof useQuery<typeof api.mentorPortal.logs.adminList>>
>[number];
type State = Row["state"];

const STATE: Record<State, { label: string; className: string }> = {
  held: { label: "Held", className: "bg-success-soft text-success" },
  missed: { label: "Missed", className: "bg-danger-soft text-danger" },
  rescheduled: {
    label: "Rescheduled",
    className: "bg-info-soft text-info",
  },
  unlogged: { label: "Not logged", className: "bg-warning-soft text-warning" },
  upcoming: { label: "Upcoming", className: "bg-neutral-soft text-neutral" },
};

const WEEKS_BACK = 16;
const ALL = "all";

/** The Monday of a date's week. */
export function mondayOf(iso: string): string {
  // Epoch day 0 was a Thursday; shift so that Monday is 0.
  return addDays(iso, -((parseIsoDate(iso) + 3) % 7));
}

function exportRows(rows: Row[]) {
  const questions = [
    ...new Set(rows.flatMap((r) => r.answers.map((a) => a.label))),
  ];
  const stamp = (ms: number | null) =>
    ms === null ? "" : new Date(ms).toISOString();
  return toCsv([
    [
      "Scheduled date",
      "Logged date",
      "Week",
      "Mentor",
      "Mentee or group",
      "Guide",
      "Guide version",
      "Status",
      "Attendance by member",
      "Topics",
      "Notes",
      "Follow-up",
      "Follow-up status",
      "Log opened",
      "Log submitted",
      ...questions,
    ],
    ...rows.map((r) => [
      r.scheduledDate,
      r.loggedDate ?? "",
      String(r.sessionNumber),
      r.mentorName,
      r.subject,
      r.guideTitle,
      r.guideVersion === null ? "" : String(r.guideVersion),
      STATE[r.state].label,
      r.memberAttendance
        .map((m) => `${m.label}: ${m.present ? "present" : "absent"}`)
        .join("; "),
      r.topics,
      r.notes,
      r.followUpNote ?? "",
      r.followUpNote === null ? "" : r.followUpOpen ? "Open" : "Resolved",
      stamp(r.openedAt),
      stamp(r.submittedAt),
      ...questions.map(
        (q) => r.answers.find((a) => a.label === q)?.value ?? "",
      ),
    ]),
  ]);
}

function FollowUps() {
  const { projectId } = usePortal();
  const flags = useQuery(api.mentorPortal.logs.followUps, { projectId });
  const resolve = useMutation(api.mentorPortal.logs.resolveFollowUp);
  const [showResolved, setShowResolved] = useState(false);
  if (!flags) {
    return <Skeleton className="h-20 w-full" />;
  }
  const open = flags.filter((f) => f.resolvedAt === null);
  const resolved = flags.filter((f) => f.resolvedAt !== null);
  return (
    <section aria-labelledby="follow-ups" className="space-y-2">
      <h2 className="font-semibold" id="follow-ups">
        Follow-ups ({open.length} open)
      </h2>
      {open.length === 0 ? (
        <EmptyState>Nothing needs following up.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {open.map((flag) => (
            <li key={flag.id}>
              <Card size="sm">
                <CardContent className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {flag.subject} · {flag.mentorName}
                    </p>
                    <p className="text-sm break-words">{flag.note}</p>
                    {flag.sessionDate && (
                      <p className="text-muted-foreground text-xs">
                        Week {flag.sessionNumber} ·{" "}
                        {formatDay(flag.sessionDate)}
                      </p>
                    )}
                  </div>
                  <Button
                    onClick={() =>
                      void notify(resolve({ projectId, followUpId: flag.id }))
                    }
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Mark resolved
                  </Button>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {resolved.length > 0 && (
        <div>
          <Button
            aria-expanded={showResolved}
            onClick={() => setShowResolved(!showResolved)}
            size="sm"
            type="button"
            variant="ghost"
          >
            {showResolved ? "Hide" : "Show"} resolved ({resolved.length})
          </Button>
          {showResolved && (
            <ul className="text-muted-foreground space-y-1 px-3 text-sm">
              {resolved.map((flag) => (
                <li key={flag.id}>
                  {flag.subject}: {flag.note}. Resolved by{" "}
                  {flag.resolvedBy ?? "staff"} on{" "}
                  {new Date(flag.resolvedAt ?? 0).toLocaleDateString()}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function SessionRow({ row }: { row: Row }) {
  const [open, setOpen] = useState(false);
  const hasDetail =
    row.topics !== "" ||
    row.notes !== "" ||
    row.answers.length > 0 ||
    row.memberAttendance.length > 0;
  return (
    <li className="bg-card rounded-xl border">
      <button
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 p-3 text-left text-sm disabled:cursor-default"
        disabled={!hasDetail}
        onClick={() => setOpen(!open)}
        type="button"
      >
        <span className="text-muted-foreground w-24 shrink-0">
          {formatDay(row.scheduledDate)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-medium">{row.subject}</span>
          <span className="text-muted-foreground">
            {" "}
            · {row.mentorName} · week {row.sessionNumber}
          </span>
        </span>
        {row.followUpNote !== null && (
          <Badge
            className={
              row.followUpOpen
                ? "bg-coral-dark-0 text-coral-dark-700"
                : "bg-neutral-soft text-neutral"
            }
          >
            {row.followUpOpen ? "Flagged" : "Flag resolved"}
          </Badge>
        )}
        <Badge className={STATE[row.state].className}>
          {STATE[row.state].label}
        </Badge>
      </button>
      {open && (
        <dl className="space-y-2 border-t p-3 text-sm">
          {row.memberAttendance.length > 0 && (
            <div>
              <dt className="font-medium">Attendance</dt>
              <dd>
                {row.memberAttendance
                  .map((m) => `${m.label} ${m.present ? "present" : "absent"}`)
                  .join(", ")}
              </dd>
            </div>
          )}
          {row.topics !== "" && (
            <div>
              <dt className="font-medium">Topics</dt>
              <dd className="whitespace-pre-wrap">{row.topics}</dd>
            </div>
          )}
          {row.notes !== "" && (
            <div>
              <dt className="font-medium">Notes</dt>
              <dd className="whitespace-pre-wrap">{row.notes}</dd>
            </div>
          )}
          {row.answers.map((a) => (
            <div key={a.questionId}>
              <dt className="font-medium">{a.label}</dt>
              <dd className="whitespace-pre-wrap">{a.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

export function AdminLogs() {
  const { projectId } = usePortal();
  const today = useToday();
  const thisMonday = mondayOf(today);
  const [week, setWeek] = useState(thisMonday);
  const [mentorId, setMentorId] = useState(ALL);
  const [subject, setSubject] = useState(ALL);
  const [state, setState] = useState(ALL);
  const [flagged, setFlagged] = useState(ALL);

  const mentors = useQuery(api.mentorPortal.mentors.list, { projectId });
  const people = useQuery(api.mentorPortal.participants.list, { projectId });
  const rows = useQuery(api.mentorPortal.logs.adminList, {
    projectId,
    today,
    ...(week === ALL ? {} : { weekStart: week }),
    ...(mentorId === ALL ? {} : { mentorId: mentorId as Id<"mentors"> }),
    ...(subject.startsWith("p:")
      ? { participantId: subject.slice(2) as Id<"participants"> }
      : {}),
    ...(subject.startsWith("g:")
      ? { groupId: subject.slice(2) as Id<"participantGroups"> }
      : {}),
    ...(state === ALL
      ? {}
      : { state: state as "held" | "missed" | "rescheduled" | "unlogged" }),
    ...(flagged === ALL ? {} : { flagged: true }),
  });

  const weekOptions = useMemo(
    () => [
      { value: ALL, label: "All weeks" },
      ...Array.from({ length: WEEKS_BACK }, (_, i) => {
        const value = addDays(thisMonday, -7 * i);
        return {
          value,
          label:
            i === 0
              ? "This week"
              : i === 1
                ? "Last week"
                : `Week of ${formatDay(value)}`,
        };
      }),
    ],
    [thisMonday],
  );

  const gaps = rows?.filter(
    (r) => r.state === "missed" || r.state === "unlogged",
  ).length;

  return (
    <>
      <PageHeader
        title="Sessions"
        description={
          gaps === undefined
            ? undefined
            : `${gaps} session${gaps === 1 ? "" : "s"} missed or not logged in this view.`
        }
        action={
          <Button
            disabled={!rows || rows.length === 0}
            onClick={() =>
              rows &&
              downloadText(`mentor-sessions-${today}.csv`, exportRows(rows))
            }
            type="button"
            variant="outline"
          >
            Export CSV
          </Button>
        }
      />
      <FollowUps />
      <section aria-label="Filters" className="grid gap-2 sm:grid-cols-5">
        <Choice
          label="Week"
          onChange={setWeek}
          options={weekOptions}
          value={week}
        />
        <Choice
          label="Mentor"
          onChange={setMentorId}
          options={[
            { value: ALL, label: "All mentors" },
            ...(mentors ?? []).map((m) => ({ value: m.id, label: m.name })),
          ]}
          value={mentorId}
        />
        <Choice
          label="Mentee or group"
          onChange={setSubject}
          options={[
            { value: ALL, label: "All mentees" },
            ...(people?.groups ?? []).map((g) => ({
              value: `g:${g._id}`,
              label: g.name,
            })),
            ...(people?.participants ?? []).map((p) => ({
              value: `p:${p._id}`,
              label: `${p.firstName} ${p.lastInitial}.`,
            })),
          ]}
          value={subject}
        />
        <Choice
          label="Status"
          onChange={setState}
          options={[
            { value: ALL, label: "All statuses" },
            { value: "held", label: "Held" },
            { value: "missed", label: "Missed" },
            { value: "rescheduled", label: "Rescheduled" },
            { value: "unlogged", label: "Not logged" },
          ]}
          value={state}
        />
        <Choice
          label="Follow-up"
          onChange={setFlagged}
          options={[
            { value: ALL, label: "With or without flag" },
            { value: "yes", label: "Flagged only" },
          ]}
          value={flagged}
        />
      </section>
      {!rows ? (
        <Skeleton className="h-40 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState>No sessions match these filters.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <SessionRow key={row.sessionId} row={row} />
          ))}
        </ul>
      )}
    </>
  );
}
