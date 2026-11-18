"use client";

import type { UserOption } from "@/components/user-dropdown";
import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useDashboardContext } from "@/components/dashboard/context";
import { AddUserForm } from "@/components/teams/add-user-form";
import { useTeamSettings } from "@/components/teams/use-team-settings";
import { getUserDisplayName } from "@/components/user-dropdown";
import { useWorkspace } from "@/components/workspace/context";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button } from "@amaxa/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@amaxa/ui/card";
import { confirmDialog } from "@amaxa/ui/confirm-dialog";

import { useAuthContext } from "~/lib/auth/auth-context";
import { isOrganizationAdmin } from "~/lib/landing";
import { roleLabel } from "~/lib/programs";

export function UsersPageContent() {
  const { projectId, workspace } = useParams<{
    projectId: Id<"projects">;
    workspace: string;
  }>();
  const { userRole } = useDashboardContext();
  // Team coaches, organization admins and site admins manage a team's people.
  const canManage = useQuery(api.projects.canManage, { projectId }) === true;
  // Adding people is an admin task: a coach cannot see the wider list to pick
  // from, and the backend refuses it too. Coaches still change roles and
  // remove people on their own team.
  const { isAdmin: isSiteAdmin } = useAuthContext();
  const { userRole: organizationRole } = useWorkspace();
  const canAddPeople = isSiteAdmin || isOrganizationAdmin(organizationRole);
  const labels = useTeamSettings(projectId);
  const allUsers = useQuery(api.users.listAll, {}) as UserOption[] | undefined;

  const existingUsers = useQuery(api.userToProjects.listUsersForProject, {
    projectId,
  });

  const removeUser = useMutation(api.userToProjects.remove);
  const updateRole = useMutation(api.userToProjects.updateRole);

  const [isAddUserDialogOpen, setIsAddUserDialogOpen] = useState(false);

  const existingUserIds = existingUsers?.map((user) => user.userId);
  const userNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const user of allUsers ?? []) {
      map.set(user.id, getUserDisplayName(user));
    }
    return map;
  }, [allUsers]);

  const handleRemoveUser = (userId: string) => {
    confirmDialog({
      title: "Remove person",
      description:
        "Remove this person from the team? They will lose access to it.",
      confirmText: "Remove",
      cancelText: "Cancel",
      variant: "destructive",
      onConfirm: async () => {
        try {
          await removeUser({ userId, projectId });
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Unknown error";
          toast.error(`Failed to remove user: ${message}`);
        }
      },
    });
  };

  const handleUpdateRole = async (userId: string, role: "coach" | "member") => {
    try {
      await updateRole({ userId, projectId, role });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Failed to update role: ${message}`);
    }
  };

  return (
    <div className="container mx-auto p-6">
      <div className="flex items-center justify-between">
        <div className="mb-6">
          <h1 className="mb-2 text-3xl font-bold">Team people</h1>
          <p className="text-muted-foreground">
            The coaches and members of this team.
            {userRole ? (
              <>
                {" "}
                Your role: <strong>{roleLabel(userRole, labels)}</strong>
              </>
            ) : null}
          </p>
        </div>

        {canAddPeople && (
          <>
            <div className="mb-6">
              <Button onClick={() => setIsAddUserDialogOpen(true)}>
                Add person
              </Button>
            </div>
            <AddUserForm
              existingUserIds={existingUserIds ?? []}
              onOpenChange={setIsAddUserDialogOpen}
              open={isAddUserDialogOpen}
              projectId={projectId}
              workspaceSlug={workspace}
              labels={labels}
            />
          </>
        )}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>People ({existingUsers?.length ?? 0})</CardTitle>
          <CardDescription>Everyone with access to this team</CardDescription>
        </CardHeader>
        <CardContent>
          {existingUsers?.length === 0 ? (
            <p className="text-muted-foreground">No one is on this team yet.</p>
          ) : (
            <div className="space-y-2">
              {existingUsers?.map((user) => (
                <div
                  className="flex items-center justify-between rounded-lg border p-4"
                  key={user._id}
                >
                  <div>
                    <p className="font-medium">
                      {userNameById.get(user.userId) ?? user.userId}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {user.userId}
                    </p>
                    <p className="text-muted-foreground text-sm">
                      Role: <span>{roleLabel(user.role, labels)}</span>
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex gap-2">
                      <select
                        className="rounded-md border px-3 py-2"
                        onChange={(e) =>
                          handleUpdateRole(
                            user.userId,
                            e.target.value as "coach" | "member",
                          )
                        }
                        value={user.role}
                      >
                        <option value="member">
                          {roleLabel("member", labels)}
                        </option>
                        <option value="coach">
                          {roleLabel("coach", labels)}
                        </option>
                      </select>
                      <Button
                        onClick={() => handleRemoveUser(user.userId)}
                        variant="destructive"
                      >
                        Remove
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
