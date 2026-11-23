"use client";

import { notify } from "@/components/mentor-portal/shared";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Checkbox } from "@amaxa/ui/checkbox";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";

/** Who came to a live session. Ticking a mentor marks them as attending. */
export function AttendancePanel({
  programId,
  moduleId,
}: {
  programId: Id<"programs">;
  moduleId: Id<"mentorOnboardingModules">;
}) {
  const sheet = useQuery(api.mentorPortal.trainingAdmin.attendanceSheet, {
    programId,
    moduleId,
  });
  const mark = useMutation(api.mentorPortal.trainingAdmin.markAttendance);
  if (!sheet) return <Skeleton className="h-16 w-full" />;
  if (sheet.mentors.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No mentors in this program yet.
      </p>
    );
  }
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1 text-sm font-medium">Attendance</legend>
      {sheet.mentors.map((m) => {
        const id = `attend-${m.mentorId}`;
        return (
          <div className="flex items-center gap-2" key={m.mentorId}>
            <Checkbox
              checked={m.attended}
              id={id}
              onCheckedChange={(attended) =>
                void notify(
                  mark({
                    programId,
                    moduleId,
                    mentorId: m.mentorId,
                    attended,
                  }),
                )
              }
            />
            <Label htmlFor={id}>
              {m.name}
              <span className="text-muted-foreground font-normal">
                {" "}
                · {m.teamName}
                {m.watchedRecording && !m.attended
                  ? " · watched the recording"
                  : ""}
              </span>
            </Label>
          </div>
        );
      })}
    </fieldset>
  );
}
