"use client";

import { useState } from "react";
import { EmptyState, notify } from "@/components/mentor-portal/shared";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { confirmDialog } from "@amaxa/ui/confirm-dialog";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Textarea } from "@amaxa/ui/textarea";

interface Policy {
  _id: Id<"trainingPolicies">;
  title: string;
  body: string;
  version: number;
}

function PolicyEditor({
  programId,
  policy,
  onDone,
}: {
  programId: Id<"programs">;
  policy?: Policy;
  onDone: () => void;
}) {
  const save = useMutation(api.mentorPortal.policies.savePolicy);
  const [title, setTitle] = useState(policy?.title ?? "");
  const [body, setBody] = useState(policy?.body ?? "");
  const [changeNote, setChangeNote] = useState("");
  const [busy, setBusy] = useState(false);
  const textChanged = policy !== undefined && body.trim() !== policy.body;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{policy ? "Edit policy" : "New policy"}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void notify(
              save({
                programId,
                ...(policy ? { policyId: policy._id } : {}),
                title,
                body,
                ...(textChanged && changeNote.trim() ? { changeNote } : {}),
              }),
              "Policy saved",
            ).then((ok) => {
              setBusy(false);
              if (ok) onDone();
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="policy-title">Title</Label>
            <Input
              id="policy-title"
              onChange={(e) => setTitle(e.target.value)}
              required
              value={title}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="policy-body">Text</Label>
            <Textarea
              id="policy-body"
              onChange={(e) => setBody(e.target.value)}
              required
              rows={8}
              value={body}
            />
          </div>
          {textChanged && (
            <div className="space-y-1.5">
              <Label htmlFor="policy-note">
                What changed (shown to mentors)
              </Label>
              <Input
                id="policy-note"
                onChange={(e) => setChangeNote(e.target.value)}
                value={changeNote}
              />
              <p className="text-muted-foreground text-xs">
                Saving changed text asks every mentor to acknowledge this policy
                again.
              </p>
            </div>
          )}
          <div className="flex gap-2">
            <Button disabled={busy} type="submit">
              Save policy
            </Button>
            <Button onClick={onDone} type="button" variant="ghost">
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/**
 * Policies shared across sessions. A mentor acknowledges one by typing their
 * name; changing the text asks them again.
 */
export function PoliciesTab({ programId }: { programId: Id<"programs"> }) {
  const policies = useQuery(api.mentorPortal.policies.listPolicies, {
    programId,
  });
  const remove = useMutation(api.mentorPortal.policies.deletePolicy);
  const [editing, setEditing] = useState<Id<"trainingPolicies"> | "new" | null>(
    null,
  );
  if (!policies) return <Skeleton className="h-32 w-full" />;
  const current = policies.find((p) => p._id === editing);

  return (
    <div className="space-y-3">
      {editing === null && (
        <div>
          <Button onClick={() => setEditing("new")} type="button">
            Add policy
          </Button>
        </div>
      )}
      {editing !== null && (
        <PolicyEditor
          key={editing}
          onDone={() => setEditing(null)}
          programId={programId}
          {...(current ? { policy: current } : {})}
        />
      )}
      {policies.length === 0 ? (
        editing === null && <EmptyState>No policies yet.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {policies.map((p) =>
            p._id === editing ? null : (
              <li
                className="bg-card flex flex-wrap items-center gap-2 rounded-xl border p-3"
                key={p._id}
              >
                <div className="min-w-40 flex-1">
                  <button
                    className="text-left text-sm font-medium hover:underline"
                    onClick={() => setEditing(p._id)}
                    type="button"
                  >
                    {p.title}
                  </button>
                  <p className="text-muted-foreground text-xs">
                    {p.acknowledged} of {p.mentors} mentors have acknowledged
                    the current version
                  </p>
                </div>
                <Badge variant="secondary">Version {p.version}</Badge>
                <Button
                  onClick={() => setEditing(p._id)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Edit
                </Button>
                <Button
                  onClick={() =>
                    confirmDialog({
                      title: "Delete policy",
                      description:
                        "Are you sure you want to delete this policy? Mentors' acknowledgements of it are deleted too. This cannot be reversed.",
                      confirmText: "Delete",
                      cancelText: "Cancel",
                      variant: "destructive",
                      onConfirm: async () => {
                        await notify(
                          remove({ programId, policyId: p._id }),
                          "Policy deleted",
                        );
                      },
                    })
                  }
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Delete
                </Button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
