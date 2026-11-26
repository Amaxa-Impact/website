"use client";

import { useState } from "react";
import { Choice, notify } from "@/components/mentor-portal/shared";
import { IconDotsVertical, IconPlus, IconUsers } from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { confirmDialog } from "@amaxa/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@amaxa/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@amaxa/ui/dropdown-menu";
import { Skeleton } from "@amaxa/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@amaxa/ui/table";

import { InvitePeopleForm } from "./invite-people-form";

const NO_TEAM = "none";
const MENTOR_TYPES = [
  { value: "both", label: "Both" },
  { value: "soft_skills", label: "Soft skills" },
  { value: "technical", label: "Technical" },
];

const expiry = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
});

/**
 * Manage Users for one program: everyone in it, their role, mentor type and
 * team, and who has been invited but not yet joined. It works like the
 * organization's People page, for this program only.
 */
export function ProgramUsers({
  workspaceSlug,
  programId,
}: {
  workspaceSlug: string;
  programId: Id<"programs">;
}) {
  const people = useQuery(api.programPeople.list, { programId });
  const options = useQuery(api.programPeople.programOptions, { workspaceSlug });
  const update = useMutation(api.programPeople.update);
  const remove = useMutation(api.programPeople.remove);
  const cancelInvite = useMutation(api.programPeople.cancelInvite);
  const [inviting, setInviting] = useState(false);

  const program = options?.find((p) => p.id === programId);
  if (!people || !program) {
    return <Skeleton className="h-64 w-full" />;
  }

  const labels = { coach: program.coachLabel, member: program.memberLabel };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-6 py-8">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Manage Users
          </h1>
          <p className="text-muted-foreground text-sm">
            People in {program.name}, their roles and teams.
          </p>
        </div>
        <Button onClick={() => setInviting(true)} size="sm" type="button">
          <IconPlus className="size-4" />
          Invite User
        </Button>
      </div>

      <Dialog onOpenChange={setInviting} open={inviting}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite people to {program.name}</DialogTitle>
          </DialogHeader>
          <InvitePeopleForm
            onDone={() => setInviting(false)}
            programId={programId}
            workspaceSlug={workspaceSlug}
          />
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <IconUsers className="size-5" />
            People ({people.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {people.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">
              No one is in this program yet. Invite people to get started.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Mentor type</TableHead>
                  <TableHead>Team</TableHead>
                  <TableHead className="w-[50px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.map((person) => {
                  const invited = person.status === "invited";
                  const who = person.userId;
                  return (
                    <TableRow key={person.key}>
                      <TableCell>
                        <div className="font-medium">{person.name}</div>
                        <div className="text-muted-foreground text-xs">
                          {invited
                            ? person.expiresAt
                              ? `Invited · expires ${expiry.format(person.expiresAt)}`
                              : "Invited"
                            : person.email}
                        </div>
                        {invited && <Badge variant="secondary">Invited</Badge>}
                      </TableCell>
                      <TableCell>
                        {who === null ? (
                          labels[person.role]
                        ) : (
                          <Choice
                            className="w-36"
                            label={`Role for ${person.name}`}
                            onChange={(role) =>
                              void notify(
                                update({
                                  programId,
                                  userId: who,
                                  role: role as "coach" | "member",
                                }),
                              )
                            }
                            options={[
                              { value: "member", label: labels.member },
                              { value: "coach", label: labels.coach },
                            ]}
                            value={person.role}
                          />
                        )}
                      </TableCell>
                      <TableCell>
                        {person.role !== "coach" ? (
                          <span className="text-muted-foreground">-</span>
                        ) : who === null ? (
                          MENTOR_TYPES.find(
                            (m) => m.value === person.mentorType,
                          )?.label
                        ) : (
                          <Choice
                            className="w-32"
                            label={`Mentor type for ${person.name}`}
                            onChange={(mentorType) =>
                              void notify(
                                update({
                                  programId,
                                  userId: who,
                                  mentorType: mentorType as
                                    | "both"
                                    | "soft_skills"
                                    | "technical",
                                }),
                              )
                            }
                            options={MENTOR_TYPES}
                            value={person.mentorType ?? "both"}
                          />
                        )}
                      </TableCell>
                      <TableCell>
                        {who === null ? (
                          (person.teamName ?? (
                            <span className="text-muted-foreground">
                              Assign later
                            </span>
                          ))
                        ) : (
                          <Choice
                            className="w-44"
                            label={`Team for ${person.name}`}
                            onChange={(team) =>
                              void notify(
                                update({
                                  programId,
                                  userId: who,
                                  teamId:
                                    team === NO_TEAM
                                      ? null
                                      : (team as Id<"projects">),
                                }),
                              )
                            }
                            options={[
                              { value: NO_TEAM, label: "Not on a team" },
                              ...program.teams.map((t) => ({
                                value: t.id,
                                label: t.name,
                              })),
                            ]}
                            value={person.teamId ?? NO_TEAM}
                          />
                        )}
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                aria-label={`Actions for ${person.name}`}
                                size="icon"
                                variant="ghost"
                              >
                                <IconDotsVertical className="size-4" />
                              </Button>
                            }
                          />
                          <DropdownMenuContent align="end">
                            {person.invitationId ? (
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => {
                                  const invitationId = person.invitationId;
                                  if (invitationId === null) return;
                                  void notify(
                                    cancelInvite({ programId, invitationId }),
                                    "Invitation cancelled",
                                  );
                                }}
                              >
                                Cancel invitation
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() =>
                                  confirmDialog({
                                    title: "Remove from program",
                                    description: `Remove ${person.name} from ${program.name}? They come off their team too, but stay in the organization.`,
                                    confirmText: "Remove",
                                    cancelText: "Cancel",
                                    variant: "destructive",
                                    onConfirm: async () => {
                                      if (who === null) return;
                                      await notify(
                                        remove({ programId, userId: who }),
                                        "Removed from the program",
                                      );
                                    },
                                  })
                                }
                              >
                                Remove from program
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
