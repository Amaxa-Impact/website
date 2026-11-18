"use client";

import { useState } from "react";
import Link from "next/link";
import { useWorkspace } from "@/components/workspace/context";
import { IconDots, IconPencil, IconPlus, IconTrash } from "@tabler/icons-react";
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

import type { EditableProgram } from "./_components/program-dialog";
import { formatProgramDates, pluralize } from "~/lib/programs";
import { AdminContainer } from "../_components/admin-container";
import { ProgramDialog } from "./_components/program-dialog";

interface ProgramsClientProps {
  workspaceSlug: string;
}

export function ProgramsClient({ workspaceSlug }: ProgramsClientProps) {
  const { workspace } = useWorkspace();
  const programs = useQuery(api.programs.listByWorkspace, { workspaceSlug });
  const updateProgram = useMutation(api.programs.update);
  const removeProgram = useMutation(api.programs.remove);

  const [dialog, setDialog] = useState<{
    open: boolean;
    program?: EditableProgram;
  }>({ open: false });

  const setArchived = async (
    programId: Id<"programs">,
    status: "active" | "archived",
  ) => {
    try {
      await updateProgram({ programId, status });
      toast.success(
        status === "archived" ? "Program archived" : "Program restored",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update");
    }
  };

  const handleDelete = (programId: Id<"programs">, name: string) => {
    confirmDialog({
      title: "Delete program",
      description: `Delete "${name}"? This can't be undone.`,
      confirmText: "Delete",
      cancelText: "Cancel",
      variant: "destructive",
      onConfirm: async () => {
        try {
          await removeProgram({ programId });
          toast.success("Program deleted");
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Could not delete",
          );
        }
      },
    });
  };

  return (
    <AdminContainer
      title="Programs"
      description={`The courses and cohorts ${workspace.name} runs. Each holds one or more teams.`}
      actions={
        <Button onClick={() => setDialog({ open: true })}>
          <IconPlus className="mr-2 h-4 w-4" />
          New program
        </Button>
      }
    >
      <ProgramDialog
        workspaceSlug={workspaceSlug}
        program={dialog.program}
        open={dialog.open}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
      />

      {programs === undefined ? (
        <div className="text-muted-foreground py-12 text-center">
          Loading programs...
        </div>
      ) : (
        <div className="border-border rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Program</TableHead>
                <TableHead className="w-[200px]">Teams</TableHead>
                <TableHead>Dates</TableHead>
                <TableHead className="w-[80px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {programs.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="text-muted-foreground py-12 text-center"
                  >
                    No programs yet. Create your first program to start adding
                    teams.
                  </TableCell>
                </TableRow>
              ) : (
                programs.map(({ program, teamCount, incompleteTeamCount }) => (
                  <TableRow key={program._id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/${workspaceSlug}/admin/programs/${program._id}`}
                          className="hover:text-primary transition-colors"
                        >
                          {program.name}
                        </Link>
                        {program.isDefault === true && (
                          <Badge variant="outline">Default</Badge>
                        )}
                        {program.status === "archived" && (
                          <Badge variant="secondary">Archived</Badge>
                        )}
                      </div>
                      {program.description && (
                        <p className="text-muted-foreground max-w-md truncate text-xs font-normal">
                          {program.description}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        {pluralize(teamCount, "team")}
                        {incompleteTeamCount > 0 && (
                          <Badge variant="destructive">
                            {incompleteTeamCount} incomplete
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {formatProgramDates(program.startDate, program.endDate)}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Actions for ${program.name}`}
                            >
                              <IconDots className="h-4 w-4" />
                            </Button>
                          }
                        />
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => setDialog({ open: true, program })}
                          >
                            <IconPencil className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() =>
                              void setArchived(
                                program._id,
                                program.status === "archived"
                                  ? "active"
                                  : "archived",
                              )
                            }
                          >
                            {program.status === "archived"
                              ? "Restore"
                              : "Archive"}
                          </DropdownMenuItem>
                          {teamCount === 0 && (
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() =>
                                handleDelete(program._id, program.name)
                              }
                            >
                              <IconTrash className="mr-2 h-4 w-4" />
                              Delete
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </AdminContainer>
  );
}
