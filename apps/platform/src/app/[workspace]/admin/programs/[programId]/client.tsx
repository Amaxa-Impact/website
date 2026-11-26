"use client";

import { useState } from "react";
import Link from "next/link";
import { ProgramStructure } from "@/components/program-structure/program-structure";
import {
  IconArrowLeft,
  IconDots,
  IconPencil,
  IconPlus,
  IconSettings,
  IconTrash,
} from "@tabler/icons-react";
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

import { describeStaffing, formatProgramDates } from "~/lib/programs";
import { ProgramDialog } from "../_components/program-dialog";
import { ProgramSettingsDialog } from "../_components/program-settings-dialog";
import { CreateTeamDialog, MoveTeamDialog } from "../_components/team-dialogs";
import { TeamPeopleDialog } from "../_components/team-people-dialog";
import { AdminContainer } from "../../_components/admin-container";

interface ProgramDetailClientProps {
  workspaceSlug: string;
  programId: Id<"programs">;
}

interface TeamRef {
  projectId: Id<"projects">;
  name: string;
}

export function ProgramDetailClient({
  workspaceSlug,
  programId,
}: ProgramDetailClientProps) {
  const summary = useQuery(api.programs.get, { programId });
  const teams = useQuery(api.programs.listTeams, { programId });
  const removeTeam = useMutation(api.projects.remove);

  const [editing, setEditing] = useState(false);
  const [editingSettings, setEditingSettings] = useState(false);
  const [creating, setCreating] = useState(false);
  const [peopleOf, setPeopleOf] = useState<TeamRef | null>(null);
  const [moving, setMoving] = useState<TeamRef | null>(null);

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

  if (summary === undefined) {
    return (
      <AdminContainer title="Program">
        <div className="text-muted-foreground py-12 text-center">
          Loading...
        </div>
      </AdminContainer>
    );
  }

  const { program, resolvedSettings } = summary;
  const isArchived = program.status === "archived";
  const dates = formatProgramDates(program.startDate, program.endDate);

  return (
    <AdminContainer
      title={program.name}
      description={[program.description, dates].filter(Boolean).join(" · ")}
      actions={
        <>
          <Button variant="outline" onClick={() => setEditing(true)}>
            <IconPencil className="mr-2 h-4 w-4" />
            Edit program
          </Button>
          <Button variant="outline" onClick={() => setEditingSettings(true)}>
            <IconSettings className="mr-2 h-4 w-4" />
            Settings
          </Button>
          {!isArchived && (
            <Button onClick={() => setCreating(true)}>
              <IconPlus className="mr-2 h-4 w-4" />
              New team
            </Button>
          )}
        </>
      }
    >
      <div className="-mt-2 flex items-center gap-2">
        <Link
          href={`/${workspaceSlug}/admin/programs`}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        >
          <IconArrowLeft className="h-4 w-4" />
          All programs
        </Link>
        {program.isDefault === true && <Badge variant="outline">Default</Badge>}
        {isArchived && <Badge variant="secondary">Archived</Badge>}
      </div>

      <ProgramDialog
        workspaceSlug={workspaceSlug}
        program={program}
        open={editing}
        onOpenChange={setEditing}
      />
      <ProgramSettingsDialog
        workspaceSlug={workspaceSlug}
        programId={programId}
        settings={resolvedSettings}
        open={editingSettings}
        onOpenChange={setEditingSettings}
      />
      <CreateTeamDialog
        workspaceSlug={workspaceSlug}
        programId={programId}
        defaultTemplateId={resolvedSettings.defaultTemplateId}
        open={creating}
        onOpenChange={setCreating}
      />
      <TeamPeopleDialog
        workspaceSlug={workspaceSlug}
        team={peopleOf}
        labels={resolvedSettings}
        staffing={
          teams?.find((team) => team.projectId === peopleOf?.projectId)
            ?.staffing
        }
        onClose={() => setPeopleOf(null)}
      />
      <MoveTeamDialog
        workspaceSlug={workspaceSlug}
        team={moving}
        currentProgramId={programId}
        onClose={() => setMoving(null)}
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
                    {isArchived
                      ? "This program is archived and has no teams."
                      : "No teams yet. Create the first team of this program."}
                  </TableCell>
                </TableRow>
              ) : (
                teams.map((team) => {
                  const ref = { projectId: team.projectId, name: team.name };
                  return (
                    <TableRow key={team.projectId}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/${workspaceSlug}/team/${team.projectId}`}
                          className="hover:text-primary transition-colors"
                        >
                          {team.name}
                        </Link>
                        {describeStaffing(team.staffing) && (
                          <Badge variant="destructive" className="ml-2">
                            {describeStaffing(team.staffing)}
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
                            <DropdownMenuItem onClick={() => setMoving(ref)}>
                              Move to another program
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

      <ProgramStructure programId={programId} />
    </AdminContainer>
  );
}
