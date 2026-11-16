"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { Checkbox } from "@amaxa/ui/checkbox";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";

import {
  Choice,
  EmptyState,
  formatDay,
  notify,
  PageHeader,
  TRACK_LABELS,
  usePortal,
  useToday,
} from "../shared";

function NewAssignment() {
  const { projectId } = usePortal();
  const today = useToday();
  const mentors = useQuery(api.mentorPortal.mentors.list, { projectId });
  const guides = useQuery(api.mentorPortal.guides.list, { projectId });
  const people = useQuery(api.mentorPortal.participants.list, { projectId });
  const create = useMutation(api.mentorPortal.assignments.create);
  const [mentorId, setMentorId] = useState("");
  const [guideId, setGuideId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [picked, setPicked] = useState<Id<"participants">[]>([]);
  const [startDate, setStartDate] = useState(today);
  const [mode, setMode] = useState<"mentees" | "group">("mentees");

  if (!mentors || !guides || !people) {
    return <Skeleton className="h-48 w-full" />;
  }
  const mentor = mentors.find((m) => m.id === mentorId);
  const usableGuides = guides.filter(
    (g) =>
      g.sessionCount > 0 &&
      (!mentor ||
        mentor.mentorType === "both" ||
        mentor.mentorType === g.track),
  );
  const ready =
    mentorId !== "" &&
    usableGuides.some((g) => g.id === guideId) &&
    startDate !== "" &&
    (mode === "group" ? groupId !== "" : picked.length > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>New assignment</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void notify(
              create({
                projectId,
                mentorId: mentorId as Id<"mentors">,
                guideId: guideId as Id<"mentorGuides">,
                participantIds: mode === "mentees" ? picked : [],
                ...(mode === "group"
                  ? { groupId: groupId as Id<"participantGroups"> }
                  : {}),
                startDate,
                today,
              }),
              "Assigned, and the weekly schedule is set",
            ).then((ok) => {
              if (ok) {
                setPicked([]);
                setGroupId("");
              }
            });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="assign-mentor">Mentor</Label>
              <Choice
                id="assign-mentor"
                onChange={setMentorId}
                options={mentors.map((m) => ({ value: m.id, label: m.name }))}
                value={mentorId}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-guide">Guide</Label>
              <Choice
                id="assign-guide"
                onChange={setGuideId}
                options={usableGuides.map((g) => ({
                  value: g.id,
                  label: `${g.title} (${TRACK_LABELS[g.track]})`,
                }))}
                value={guideId}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-start">Start date</Label>
              <Input
                id="assign-start"
                onChange={(e) => setStartDate(e.target.value)}
                type="date"
                value={startDate}
              />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex gap-2" role="group" aria-label="Assign to">
              {(["mentees", "group"] as const).map((option) => (
                <Button
                  aria-pressed={mode === option}
                  key={option}
                  onClick={() => setMode(option)}
                  size="sm"
                  type="button"
                  variant={mode === option ? "default" : "outline"}
                >
                  {option === "mentees" ? "Mentees" : "A group"}
                </Button>
              ))}
            </div>
            {mode === "group" ? (
              <Choice
                label="Group"
                onChange={setGroupId}
                options={people.groups.map((g) => ({
                  value: g._id,
                  label: g.name,
                }))}
                value={groupId}
              />
            ) : (
              <fieldset className="grid gap-1.5 sm:grid-cols-3">
                <legend className="sr-only">Mentees</legend>
                {people.participants.map((p) => {
                  const id = `assign-${p._id}`;
                  return (
                    <div className="flex items-center gap-2" key={p._id}>
                      <Checkbox
                        checked={picked.includes(p._id)}
                        id={id}
                        onCheckedChange={(on) =>
                          setPicked(
                            on
                              ? [...picked, p._id]
                              : picked.filter((x) => x !== p._id),
                          )
                        }
                      />
                      <Label htmlFor={id}>
                        {p.firstName} {p.lastInitial}.
                      </Label>
                    </div>
                  );
                })}
              </fieldset>
            )}
          </div>
          <Button disabled={!ready} type="submit">
            Assign
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function AdminAssignments() {
  const { projectId, base } = usePortal();
  const assignments = useQuery(api.mentorPortal.assignments.list, {
    projectId,
  });
  const end = useMutation(api.mentorPortal.assignments.end);
  const [confirming, setConfirming] = useState<string | null>(null);
  return (
    <>
      <PageHeader
        title="Assignments"
        description="Who mentors whom. A weekly schedule is created automatically."
      />
      <NewAssignment />
      {!assignments ? (
        <Skeleton className="h-32 w-full" />
      ) : assignments.length === 0 ? (
        <EmptyState>No assignments yet.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {assignments.map((a) => (
            <li
              className="bg-card flex flex-wrap items-center gap-2 rounded-xl border p-3"
              key={a.id}
            >
              <div className="min-w-40 flex-1">
                <p className="text-sm font-medium">
                  {a.mentorName} → {a.subject}
                </p>
                <p className="text-muted-foreground text-xs">
                  {a.guideTitle} · from {formatDay(a.startDate)}
                </p>
              </div>
              <Link
                className="text-sm underline"
                href={`${base}/assignments/${a.id}`}
              >
                Schedule
              </Link>
              <Button
                onClick={() => {
                  if (confirming !== a.id) {
                    setConfirming(a.id);
                    return;
                  }
                  void notify(
                    end({ projectId, assignmentId: a.id }),
                    "Assignment ended. Its logs are kept.",
                  );
                }}
                size="sm"
                type="button"
                variant="ghost"
              >
                {confirming === a.id ? "Yes, end it" : "End"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
