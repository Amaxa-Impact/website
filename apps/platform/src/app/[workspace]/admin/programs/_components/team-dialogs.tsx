"use client";

import type { UserOption } from "@/components/user-dropdown";
import { useState } from "react";
import {
  blankTemplateValue,
  TemplateSelector,
} from "@/components/templates/template-selector";
import { getUserDisplayName, UserDropdown } from "@/components/user-dropdown";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button } from "@amaxa/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@amaxa/ui/dialog";
import { Input } from "@amaxa/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@amaxa/ui/select";

import { movablePrograms } from "~/lib/programs";

interface CreateTeamDialogProps {
  workspaceSlug: string;
  /** Leave out to use the default program (the Teams page does). */
  programId?: Id<"programs">;
  /** The program's default template, chosen first when it has one. */
  defaultTemplateId?: Id<"projectTemplates">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateTeamDialog({
  workspaceSlug,
  programId,
  defaultTemplateId,
  open,
  onOpenChange,
}: CreateTeamDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <CreateTeamForm
          workspaceSlug={workspaceSlug}
          programId={programId}
          defaultTemplateId={defaultTemplateId}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function CreateTeamForm({
  workspaceSlug,
  programId,
  defaultTemplateId,
  onClose,
}: Omit<CreateTeamDialogProps, "open" | "onOpenChange"> & {
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [templateId, setTemplateId] = useState<string>(
    defaultTemplateId ?? blankTemplateValue,
  );
  const [coachId, setCoachId] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const people = useQuery(api.users.listAll, {}) as UserOption[] | undefined;
  const createTeam = useMutation(api.projects.create);
  const createTeamFromTemplate = useMutation(api.projects.createFromTemplate);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim() === "") {
      toast.error("A team needs a name");
      return;
    }
    setIsLoading(true);
    const coachUserIds = coachId === "" ? undefined : [coachId];
    try {
      if (templateId === blankTemplateValue) {
        await createTeam({
          workspaceSlug,
          programId,
          name: name.trim(),
          description: description.trim(),
          coachUserIds,
        });
      } else {
        await createTeamFromTemplate({
          workspaceSlug,
          programId,
          templateId: templateId as Id<"projectTemplates">,
          name: name.trim(),
          description: description.trim(),
          coachUserIds,
        });
      }
      toast.success("Team created");
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not create the team",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>New team</DialogTitle>
        <DialogDescription>
          A team has its own project: tasks, critical chain and dashboard. Add
          its coaches and members after you create it.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4 py-4">
        <div className="space-y-2">
          <label htmlFor="team-name" className="text-sm font-medium">
            Team name
          </label>
          <Input
            id="team-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Team Orca"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="team-description" className="text-sm font-medium">
            Description{" "}
            <span className="text-muted-foreground">(optional)</span>
          </label>
          <textarea
            id="team-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="border-input bg-background focus-visible:ring-ring flex min-h-[72px] w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="team-coach" className="text-sm font-medium">
            First coach{" "}
            <span className="text-muted-foreground">(optional)</span>
          </label>
          <UserDropdown
            id="team-coach"
            users={people ?? []}
            isLoading={people === undefined}
            value={coachId}
            onValueChange={setCoachId}
            showUnassigned
            unassignedLabel="No coach yet"
            placeholder="Search people..."
          />
          <p className="text-muted-foreground text-xs">
            {coachId === ""
              ? "A team needs at least one coach and two members. You can add them after you create it."
              : `${getUserDisplayName(people?.find((p) => p.id === coachId) ?? { id: coachId })} will coach this team.`}
          </p>
        </div>
        <TemplateSelector
          workspaceSlug={workspaceSlug}
          value={templateId}
          onValueChange={setTemplateId}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" isLoading={isLoading}>
          Create team
        </Button>
      </DialogFooter>
    </form>
  );
}

interface MoveTeamDialogProps {
  workspaceSlug: string;
  team: { projectId: Id<"projects">; name: string } | null;
  currentProgramId: Id<"programs">;
  onClose: () => void;
}

/** Moves a team into another active program of the same organization. */
export function MoveTeamDialog({
  workspaceSlug,
  team,
  currentProgramId,
  onClose,
}: MoveTeamDialogProps) {
  return (
    <Dialog open={team !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {team && (
          <MoveTeamForm
            workspaceSlug={workspaceSlug}
            team={team}
            currentProgramId={currentProgramId}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MoveTeamForm({
  workspaceSlug,
  team,
  currentProgramId,
  onClose,
}: Omit<MoveTeamDialogProps, "team"> & {
  team: { projectId: Id<"projects">; name: string };
}) {
  const programs = useQuery(api.programs.listByWorkspace, { workspaceSlug });
  const assignProject = useMutation(api.programs.assignProject);
  const [target, setTarget] = useState<Id<"programs"> | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const options = movablePrograms(
    (programs ?? []).map(({ program }) => program),
    currentProgramId,
  );
  const targetName = options.find((program) => program._id === target)?.name;

  const handleMove = async () => {
    if (target === null) return;
    setIsLoading(true);
    try {
      await assignProject({ projectId: team.projectId, programId: target });
      toast.success(`Moved "${team.name}"`);
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not move the team",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Move team</DialogTitle>
        <DialogDescription>
          Move &quot;{team.name}&quot; to another program. Its people and tasks
          stay as they are.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2 py-4">
        <label htmlFor="move-team-program" className="text-sm font-medium">
          Program
        </label>
        {programs !== undefined && options.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            There is no other active program to move this team to.
          </p>
        ) : (
          <Select
            value={target ?? ""}
            onValueChange={(value: string | null) =>
              setTarget(value ? (value as Id<"programs">) : null)
            }
          >
            <SelectTrigger id="move-team-program">
              <SelectValue>{targetName ?? "Choose a program"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {options.map((program) => (
                <SelectItem key={program._id} value={program._id}>
                  {program.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={target === null}
          isLoading={isLoading}
          onClick={() => void handleMove()}
        >
          Move team
        </Button>
      </DialogFooter>
    </>
  );
}
