"use client";

import { useState } from "react";
import { InvitePeopleForm } from "@/components/people/invite-people-form";
import { useWorkspace } from "@/components/workspace/context";
import { IconDotsVertical, IconPlus, IconUsers } from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";

import { api } from "@amaxa/backend/_generated/api";
import { cn } from "@amaxa/ui";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { confirmDialog } from "@amaxa/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@amaxa/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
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

import { AdminContainer } from "../_components/admin-container";

type OrganizationRole = "owner" | "admin" | "member";

const roleBadgeStyles: Record<OrganizationRole, string> = {
  owner: "bg-coral-dark-0 text-coral-dark-700",
  admin: "bg-info-soft text-info",
  member: "bg-neutral-soft text-neutral",
};

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

/**
 * Everyone in the organization, across all programs: who they are, their role
 * in the organization, and which programs and teams they are in. Invite people
 * here by choosing a program and a role, one by one or from a CSV.
 */
export function WorkspaceUsersClient() {
  const { workspace } = useWorkspace();
  const people = useQuery(api.programPeople.listOrganization, {
    workspaceSlug: workspace.slug,
  });
  const updateRole = useMutation(api.workspaceToUser.updateRole);
  const removeUser = useMutation(api.workspaceToUser.removeUser);
  const resendInvitation = useMutation(
    api.workspaceInvitations.resendInvitation,
  );
  const revokeInvitation = useMutation(
    api.workspaceInvitations.revokeInvitation,
  );
  const [inviting, setInviting] = useState(false);

  const run = async (work: Promise<unknown>, success: string, fail: string) => {
    try {
      await work;
      toast.success(success);
    } catch (error) {
      toast.error(errorMessage(error, fail));
    }
  };

  return (
    <AdminContainer
      actions={
        <Button onClick={() => setInviting(true)} size="sm" type="button">
          <IconPlus className="size-4" />
          Invite User
        </Button>
      }
      description={`Everyone in ${workspace.name}, across all programs.`}
      title="People"
    >
      <Dialog onOpenChange={setInviting} open={inviting}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite people</DialogTitle>
            <DialogDescription>
              Choose a program and a role, or paste a CSV to invite people to
              several programs at once.
            </DialogDescription>
          </DialogHeader>
          <InvitePeopleForm
            onDone={() => setInviting(false)}
            workspaceSlug={workspace.slug}
          />
        </DialogContent>
      </Dialog>

      {!people ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <IconUsers className="size-5" />
              People ({people.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>Organization role</TableHead>
                  <TableHead>Programs</TableHead>
                  <TableHead className="w-[50px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.map((person) => (
                  <TableRow key={person.key}>
                    <TableCell>
                      <div className="font-medium">{person.name}</div>
                      {person.status === "invited" ? (
                        <Badge variant="secondary">Invited</Badge>
                      ) : (
                        <div className="text-muted-foreground text-xs">
                          {person.email}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={cn(roleBadgeStyles[person.orgRole])}
                        variant="secondary"
                      >
                        {person.orgRole}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {person.programs.length === 0 ? (
                        <span className="text-muted-foreground">-</span>
                      ) : (
                        <ul className="space-y-0.5 text-sm">
                          {person.programs.map((p) => (
                            <li key={p.programId}>
                              {p.programName}
                              <span className="text-muted-foreground">
                                {" "}
                                · {p.role === "coach" ? "Coach" : "Member"}
                                {p.teamName ? ` · ${p.teamName}` : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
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
                          {person.invitationId !== null ? (
                            <>
                              <DropdownMenuItem
                                onClick={() => {
                                  const invitationId = person.invitationId;
                                  if (invitationId === null) return;
                                  void run(
                                    resendInvitation({ invitationId }),
                                    "Invitation resent",
                                    "Failed to resend invitation",
                                  );
                                }}
                              >
                                Resend invitation
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => {
                                  const invitationId = person.invitationId;
                                  if (invitationId === null) return;
                                  void run(
                                    revokeInvitation({ invitationId }),
                                    "Invitation revoked",
                                    "Failed to revoke invitation",
                                  );
                                }}
                              >
                                Revoke invitation
                              </DropdownMenuItem>
                            </>
                          ) : (
                            <>
                              <DropdownMenuItem
                                disabled={person.orgRole === "admin"}
                                onClick={() => {
                                  const userId = person.userId;
                                  if (userId === null) return;
                                  void run(
                                    updateRole({
                                      workspaceSlug: workspace.slug,
                                      userId,
                                      role: "admin",
                                    }),
                                    "Role updated",
                                    "Failed to update role",
                                  );
                                }}
                              >
                                Make organization admin
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={person.orgRole === "member"}
                                onClick={() => {
                                  const userId = person.userId;
                                  if (userId === null) return;
                                  void run(
                                    updateRole({
                                      workspaceSlug: workspace.slug,
                                      userId,
                                      role: "member",
                                    }),
                                    "Role updated",
                                    "Failed to update role",
                                  );
                                }}
                              >
                                Make member
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                disabled={person.orgRole === "owner"}
                                onClick={() =>
                                  confirmDialog({
                                    title: "Remove from organization",
                                    description: `Remove ${person.name} from ${workspace.name}? They lose access to every program and team in it.`,
                                    confirmText: "Remove",
                                    cancelText: "Cancel",
                                    variant: "destructive",
                                    onConfirm: async () => {
                                      const userId = person.userId;
                                      if (userId === null) return;
                                      await run(
                                        removeUser({
                                          workspaceSlug: workspace.slug,
                                          userId,
                                        }),
                                        "User removed",
                                        "Failed to remove user",
                                      );
                                    },
                                  })
                                }
                              >
                                Remove from organization
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </AdminContainer>
  );
}
