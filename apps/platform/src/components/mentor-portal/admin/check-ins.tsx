"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";

import type { Doc } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";

import { EmptyState, notify, PageHeader, usePortal } from "../shared";

type CheckIn = Doc<"mentorCheckIns">;

/** The value a datetime-local input wants, in the admin's own timezone. */
function toLocalInput(ms: number): string {
  const offset = new Date(ms).getTimezoneOffset() * 60_000;
  return new Date(ms - offset).toISOString().slice(0, 16);
}

function CheckInForm({
  initial,
  onDone,
}: {
  initial?: CheckIn;
  onDone?: () => void;
}) {
  const { projectId } = usePortal();
  const create = useMutation(api.mentorPortal.checkIns.create);
  const update = useMutation(api.mentorPortal.checkIns.update);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [when, setWhen] = useState(
    initial ? toLocalInput(initial.startsAt) : "",
  );
  const [joinUrl, setJoinUrl] = useState(initial?.joinUrl ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const prefix = initial?._id ?? "new";

  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = {
          projectId,
          title,
          startsAt: new Date(when).getTime(),
          joinUrl,
          note,
        };
        void notify(
          initial
            ? update({ ...fields, checkInId: initial._id })
            : create(fields),
          "Check-in saved",
        ).then((ok) => {
          if (!ok) return;
          if (!initial) {
            setTitle("");
            setWhen("");
            setJoinUrl("");
            setNote("");
          }
          onDone?.();
        });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-title`}>Title</Label>
        <Input
          id={`${prefix}-title`}
          onChange={(e) => setTitle(e.target.value)}
          required
          value={title}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-when`}>Date and time (your timezone)</Label>
        <Input
          id={`${prefix}-when`}
          onChange={(e) => setWhen(e.target.value)}
          required
          type="datetime-local"
          value={when}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-url`}>Join link</Label>
        <Input
          id={`${prefix}-url`}
          onChange={(e) => setJoinUrl(e.target.value)}
          placeholder="https://"
          required
          type="url"
          value={joinUrl}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-note`}>Note (optional)</Label>
        <Input
          id={`${prefix}-note`}
          onChange={(e) => setNote(e.target.value)}
          value={note}
        />
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit">{initial ? "Save" : "Post check-in"}</Button>
        {onDone && (
          <Button onClick={onDone} type="button" variant="ghost">
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function AdminCheckIns() {
  const { projectId } = usePortal();
  const checkIns = useQuery(api.mentorPortal.checkIns.listAdmin, { projectId });
  const cancel = useMutation(api.mentorPortal.checkIns.cancel);
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <>
      <PageHeader
        title="Check-ins"
        description="Optional drop-ins for mentors. They see each time in their own timezone."
      />
      <Card>
        <CardContent>
          <CheckInForm />
        </CardContent>
      </Card>
      {!checkIns ? (
        <Skeleton className="h-24 w-full" />
      ) : checkIns.length === 0 ? (
        <EmptyState>No check-ins posted yet.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {checkIns.map((c) => (
            <li className="bg-card rounded-xl border p-3" key={c._id}>
              {editing === c._id ? (
                <CheckInForm initial={c} onDone={() => setEditing(null)} />
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-40 flex-1">
                    <p className="text-sm font-medium">{c.title}</p>
                    <p className="text-muted-foreground text-xs">
                      {new Date(c.startsAt).toLocaleString()}
                    </p>
                  </div>
                  {c.cancelledAt ? (
                    <Badge variant="secondary">Cancelled</Badge>
                  ) : (
                    <>
                      <Button
                        onClick={() => setEditing(c._id)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        Edit
                      </Button>
                      <Button
                        onClick={() =>
                          void notify(
                            cancel({ projectId, checkInId: c._id }),
                            "Check-in cancelled",
                          )
                        }
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        Cancel it
                      </Button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
