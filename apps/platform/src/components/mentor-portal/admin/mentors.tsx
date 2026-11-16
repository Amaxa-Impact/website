"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@amaxa/ui/dialog";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@amaxa/ui/table";

import {
  Choice,
  EmptyState,
  MENTOR_TYPE_LABELS,
  notify,
  PageHeader,
  usePortal,
} from "../shared";

type MentorType = keyof typeof MENTOR_TYPE_LABELS;
type Row = NonNullable<
  ReturnType<typeof useQuery<typeof api.mentorPortal.mentors.list>>
>[number];

const TYPE_OPTIONS = (Object.keys(MENTOR_TYPE_LABELS) as MentorType[]).map(
  (value) => ({ value, label: MENTOR_TYPE_LABELS[value] }),
);

const ONBOARDING = {
  not_started: {
    label: "Not started",
    className: "bg-neutral-soft text-neutral",
  },
  in_progress: {
    label: "In progress",
    className: "bg-warning-soft text-warning",
  },
  complete: { label: "Complete", className: "bg-success-soft text-success" },
} as const;

const INVITE = {
  accepted: null,
  pending: { label: "Invited", className: "bg-info-soft text-info" },
  expired: { label: "Invite expired", className: "bg-danger-soft text-danger" },
} as const;

function InviteForm() {
  const { projectId } = usePortal();
  const invite = useMutation(api.mentorPortal.mentors.invite);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mentorType, setMentorType] = useState<MentorType>("soft_skills");
  const [busy, setBusy] = useState(false);

  return (
    <Card>
      <CardContent>
        <form
          className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_10rem_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void notify(
              invite({ projectId, name, email, mentorType }),
              `Invitation sent to ${email}`,
            ).then((ok) => {
              setBusy(false);
              if (ok) {
                setName("");
                setEmail("");
              }
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="invite-name">Name</Label>
            <Input
              id="invite-name"
              onChange={(e) => setName(e.target.value)}
              required
              value={name}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invite-email">Email</Label>
            <Input
              id="invite-email"
              onChange={(e) => setEmail(e.target.value)}
              required
              type="email"
              value={email}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invite-type">Mentor type</Label>
            <Choice
              id="invite-type"
              onChange={(v) => setMentorType(v as MentorType)}
              options={TYPE_OPTIONS}
              value={mentorType}
            />
          </div>
          <Button disabled={busy} type="submit">
            Invite
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function ProgressDialog({
  mentor,
  onClose,
}: {
  mentor: Row;
  onClose: () => void;
}) {
  const { projectId } = usePortal();
  const progress = useQuery(api.mentorPortal.onboarding.mentorProgress, {
    projectId,
    mentorId: mentor.id,
  });
  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mentor.name}: onboarding</DialogTitle>
        </DialogHeader>
        {!progress ? (
          <Skeleton className="h-24 w-full" />
        ) : progress.length === 0 ? (
          <p className="text-muted-foreground text-sm">No modules apply yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {progress.map((m) => (
              <li className="flex justify-between gap-3" key={m.id}>
                <span className="min-w-0">{m.title}</span>
                <span className="text-muted-foreground shrink-0">
                  {m.quizScore !== null
                    ? `${m.quizScore}/${m.quizTotal}`
                    : m.completedAt !== null
                      ? "Done"
                      : "Not done"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ mentor, onClose }: { mentor: Row; onClose: () => void }) {
  const { projectId } = usePortal();
  const update = useMutation(api.mentorPortal.mentors.update);
  const remove = useMutation(api.mentorPortal.mentors.remove);
  const [name, setName] = useState(mentor.name);
  const [mentorType, setMentorType] = useState<MentorType>(mentor.mentorType);
  const [confirming, setConfirming] = useState(false);
  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit mentor</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="edit-name">Name</Label>
            <Input
              id="edit-name"
              onChange={(e) => setName(e.target.value)}
              value={name}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-type">Mentor type</Label>
            <Choice
              id="edit-type"
              onChange={(v) => setMentorType(v as MentorType)}
              options={TYPE_OPTIONS}
              value={mentorType}
            />
          </div>
          <div className="flex flex-wrap justify-between gap-2 pt-2">
            <Button
              onClick={() => {
                if (!confirming) {
                  setConfirming(true);
                  return;
                }
                void notify(
                  remove({ projectId, mentorId: mentor.id }),
                  `${mentor.name} removed. Their logs are kept.`,
                ).then((ok) => ok && onClose());
              }}
              type="button"
              variant="destructive"
            >
              {confirming ? "Yes, remove and end assignments" : "Remove mentor"}
            </Button>
            <Button
              onClick={() => {
                void notify(
                  update({ projectId, mentorId: mentor.id, name, mentorType }),
                  "Mentor updated",
                ).then((ok) => ok && onClose());
              }}
              type="button"
            >
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AdminMentors() {
  const { projectId } = usePortal();
  const mentors = useQuery(api.mentorPortal.mentors.list, { projectId });
  const resend = useMutation(api.mentorPortal.mentors.resendInvite);
  const [editing, setEditing] = useState<Id<"mentors"> | null>(null);
  const [viewing, setViewing] = useState<Id<"mentors"> | null>(null);
  const editRow = mentors?.find((m) => m.id === editing);
  const viewRow = mentors?.find((m) => m.id === viewing);

  return (
    <>
      <PageHeader
        title="Mentors"
        description="Invite mentors and see who is ready to start."
      />
      <InviteForm />
      {!mentors ? (
        <Skeleton className="h-40 w-full" />
      ) : mentors.length === 0 ? (
        <EmptyState>No mentors yet. Invite your first one above.</EmptyState>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mentor</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Onboarding</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {mentors.map((m) => {
              const invite = INVITE[m.invite];
              return (
                <TableRow key={m.id}>
                  <TableCell>
                    <div className="font-medium">{m.name}</div>
                    <div className="text-muted-foreground text-xs">
                      {m.email}
                    </div>
                  </TableCell>
                  <TableCell>{MENTOR_TYPE_LABELS[m.mentorType]}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Badge className={ONBOARDING[m.onboarding].className}>
                        {ONBOARDING[m.onboarding].label}
                      </Badge>
                      <span className="text-muted-foreground text-xs">
                        {m.done}/{m.total}
                      </span>
                      {invite && (
                        <Badge className={invite.className}>
                          {invite.label}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {m.invite !== "accepted" && (
                      <Button
                        onClick={() =>
                          void notify(
                            resend({ projectId, mentorId: m.id }),
                            "Invitation resent",
                          )
                        }
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        Resend
                      </Button>
                    )}
                    <Button
                      onClick={() => setViewing(m.id)}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      Progress
                    </Button>
                    <Button
                      onClick={() => setEditing(m.id)}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      Edit
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      {editRow && (
        <EditDialog
          key={editRow.id}
          mentor={editRow}
          onClose={() => setEditing(null)}
        />
      )}
      {viewRow && (
        <ProgressDialog mentor={viewRow} onClose={() => setViewing(null)} />
      )}
    </>
  );
}
