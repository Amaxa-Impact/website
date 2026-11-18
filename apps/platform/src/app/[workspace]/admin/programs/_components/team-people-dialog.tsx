"use client";

import type { UserOption } from "@/components/user-dropdown";
import { useMemo, useState } from "react";
import { AddUserForm } from "@/components/teams/add-user-form";
import { getUserDisplayName } from "@/components/user-dropdown";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button } from "@amaxa/ui/button";
import { confirmDialog } from "@amaxa/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@amaxa/ui/dialog";

import { describeStaffing, roleLabel } from "~/lib/programs";

interface Staffing {
  coachesNeeded: number;
  membersNeeded: number;
}

interface TeamPeopleDialogProps {
  workspaceSlug: string;
  team: { projectId: Id<"projects">; name: string } | null;
  /** What the team still needs, as the program page last heard. */
  staffing?: Staffing;
  /** The program's words for Coach and Member. */
  labels?: { coachLabel: string; memberLabel: string };
  onClose: () => void;
}

/** The coaches and members of one team, with add, re-role and remove. */
export function TeamPeopleDialog({
  workspaceSlug,
  team,
  staffing,
  labels,
  onClose,
}: TeamPeopleDialogProps) {
  return (
    <Dialog open={team !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {team && (
          <TeamPeople
            workspaceSlug={workspaceSlug}
            team={team}
            staffing={staffing}
            labels={labels}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TeamPeople({
  workspaceSlug,
  team,
  staffing,
  labels,
}: {
  workspaceSlug: string;
  team: { projectId: Id<"projects">; name: string };
  staffing?: Staffing;
  labels?: { coachLabel: string; memberLabel: string };
}) {
  const { projectId } = team;
  const people = useQuery(api.userToProjects.listUsersForProject, {
    projectId,
  });
  const allUsers = useQuery(api.users.listAll, {}) as UserOption[] | undefined;
  const updateRole = useMutation(api.userToProjects.updateRole);
  const removePerson = useMutation(api.userToProjects.remove);
  const [adding, setAdding] = useState(false);

  const names = useMemo(
    () =>
      new Map(
        (allUsers ?? []).map((user) => [user.id, getUserDisplayName(user)]),
      ),
    [allUsers],
  );

  const fail = (what: string) => (error: unknown) =>
    toast.error(
      `${what}: ${error instanceof Error ? error.message : "Unknown error"}`,
    );

  const handleRemove = (userId: string) => {
    confirmDialog({
      title: "Remove person",
      description: `Remove ${names.get(userId) ?? userId} from ${team.name}? They will lose access to it.`,
      confirmText: "Remove",
      cancelText: "Cancel",
      variant: "destructive",
      onConfirm: async () => {
        try {
          await removePerson({ userId, projectId });
        } catch (error) {
          fail("Could not remove")(error);
        }
      },
    });
  };

  const coaches = people?.filter((person) => person.role === "coach") ?? [];
  const members = people?.filter((person) => person.role === "member") ?? [];

  return (
    <>
      <DialogHeader>
        <DialogTitle>People on {team.name}</DialogTitle>
        <DialogDescription>
          {people === undefined
            ? "Loading..."
            : `${coaches.length} coach${coaches.length === 1 ? "" : "es"} and ${members.length} member${members.length === 1 ? "" : "s"}.`}
          {staffing && describeStaffing(staffing) && (
            <span className="text-destructive block">
              {describeStaffing(staffing)}.
            </span>
          )}
        </DialogDescription>
      </DialogHeader>

      <div className="max-h-80 space-y-2 overflow-y-auto py-2">
        {people?.length === 0 && (
          <p className="text-muted-foreground py-6 text-center text-sm">
            No one is on this team yet.
          </p>
        )}
        {people?.map((person) => {
          // A team always keeps a coach: add or promote another one first.
          const isOnlyCoach = person.role === "coach" && coaches.length === 1;
          return (
            <div
              key={person._id}
              className="flex items-center justify-between gap-3 rounded-lg border p-3"
            >
              <p className="min-w-0 truncate text-sm font-medium">
                {names.get(person.userId) ?? person.userId}
              </p>
              <div className="flex shrink-0 gap-2">
                <select
                  aria-label={`Role of ${names.get(person.userId) ?? person.userId}`}
                  className="rounded-md border px-2 py-1 text-sm disabled:opacity-50"
                  disabled={isOnlyCoach}
                  title={
                    isOnlyCoach
                      ? "A team needs at least one coach. Add another coach first."
                      : undefined
                  }
                  value={person.role}
                  onChange={(e) =>
                    updateRole({
                      userId: person.userId,
                      projectId,
                      role: e.target.value as "coach" | "member",
                    }).catch(fail("Could not change the role"))
                  }
                >
                  <option value="member">{roleLabel("member", labels)}</option>
                  <option value="coach">{roleLabel("coach", labels)}</option>
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isOnlyCoach}
                  title={
                    isOnlyCoach
                      ? "A team needs at least one coach. Add another coach first."
                      : undefined
                  }
                  onClick={() => handleRemove(person.userId)}
                >
                  Remove
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end pt-2">
        <Button onClick={() => setAdding(true)}>Add person</Button>
      </div>
      <AddUserForm
        projectId={projectId}
        workspaceSlug={workspaceSlug}
        open={adding}
        onOpenChange={setAdding}
        existingUserIds={people?.map((person) => person.userId) ?? []}
        labels={labels}
      />
    </>
  );
}
