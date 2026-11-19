"use client";

import { useState } from "react";
import Link from "next/link";
import { useWorkspace } from "@/components/workspace/context";
import { IconDots, IconPlus, IconTrash } from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { confirmDialog } from "@amaxa/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@amaxa/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@amaxa/ui/table";

import { describeStaffing } from "~/lib/programs";
import { AdminContainer } from "../_components/admin-container";
import { CreateTeamDialog } from "../programs/_components/team-dialogs";
import { TeamPeopleDialog } from "../programs/_components/team-people-dialog";

interface TeamsClientProps {
  workspaceSlug: string;
}

interface TeamRef {
  projectId: Id<"projects">;
  name: string;
}

/** Every team in this program, with who is on it and what it still needs. */
export function TeamsClient({ workspaceSlug }: TeamsClientProps) {
  const { workspace } = useWorkspace();
  const teams = useQuery(api.programs.listAllTeams, { workspaceSlug });
  const removeTeam = useMutation(api.projects.remove);

  const [creating, setCreating] = useState(false);
  const [peopleOf, setPeopleOf] = useState<TeamRef | null>(null);

  const handleDelete = (team: TeamRef) => {
    confirmDialog({
      title: "Delete team",
      description: `Delete "${team.name}"? This permanently deletes its tasks and data and can't be undone.`,
      confirmText: "Delete",
      cancelText: "Cancel",
      variant: "destructive",
      onConfirm: async () => {
        try {
          await removeTeam({ projectId: team.projectId, workspaceSlug });
          toast.success("Team deleted");
        } catch (error) {
          toast.error(
            error instanceof Error
              ? error.message
              : "Could not delete the team",
          );
        }
      },
    });
  };

  return (
    <AdminContainer
      title="Teams"
      description={`The teams in ${workspace.name}.`}
      actions={
        <Button onClick={() => setCreating(true)}>
          <IconPlus className="mr-2 h-4 w-4" />
          New team
        </Button>
      }
    >
      <CreateTeamDialog
        workspaceSlug={workspaceSlug}
        open={creating}
        onOpenChange={setCreating}
      />
      <TeamPeopleDialog
        workspaceSlug={workspaceSlug}
        team={peopleOf}
        staffing={
          teams?.find((team) => team.projectId === peopleOf?.projectId)
            ?.staffing
        }
        onClose={() => setPeopleOf(null)}
      />

      {teams === undefined ? (
        <div className="text-muted-foreground py-12 text-center">
          Loading teams...
        </div>
      ) : (
        <div className="border-border rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Team</TableHead>
                <TableHead className="w-[110px]">Coaches</TableHead>
                <TableHead className="w-[110px]">Members</TableHead>
                <TableHead className="w-[80px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {teams.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="text-muted-foreground py-12 text-center"
                  >
                    No teams yet. Create the first team of this program.
                  </TableCell>
                </TableRow>
              ) : (
                teams.map((team) => {
                  const ref = { projectId: team.projectId, name: team.name };
                  const needs = describeStaffing(team.staffing);
                  return (
                    <TableRow key={team.projectId}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/${workspaceSlug}/team/${team.projectId}`}
                          className="hover:text-primary transition-colors"
                        >
                          {team.name}
                        </Link>
                        {needs && (
                          <Badge variant="destructive" className="ml-2">
                            {needs}
                          </Badge>
                        )}
                        {team.description && (
                          <p className="text-muted-foreground max-w-md truncate text-xs font-normal">
                            {team.description}
                          </p>
                        )}
                      </TableCell>
                      <TableCell>{team.coachCount}</TableCell>
                      <TableCell>{team.memberCount}</TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Actions for ${team.name}`}
                              >
                                <IconDots className="h-4 w-4" />
                              </Button>
                            }
                          />
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setPeopleOf(ref)}>
                              Manage people
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() => handleDelete(ref)}
                            >
                              <IconTrash className="mr-2 h-4 w-4" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </AdminContainer>
  );
}
