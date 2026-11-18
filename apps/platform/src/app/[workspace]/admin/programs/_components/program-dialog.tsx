"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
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

import type { ProgramFormValues } from "~/lib/programs";
import { validateProgramForm } from "~/lib/programs";

export interface EditableProgram {
  _id: Id<"programs">;
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
}

interface ProgramDialogProps {
  workspaceSlug: string;
  /** Leave out to create a program. */
  program?: EditableProgram;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const fromProgram = (program?: EditableProgram): ProgramFormValues => ({
  name: program?.name ?? "",
  description: program?.description ?? "",
  startDate: program?.startDate ?? "",
  endDate: program?.endDate ?? "",
});

export function ProgramDialog({
  workspaceSlug,
  program,
  open,
  onOpenChange,
}: ProgramDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Mounted only while open, so every opening starts from the saved values. */}
        <ProgramForm
          workspaceSlug={workspaceSlug}
          program={program}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function ProgramForm({
  workspaceSlug,
  program,
  onClose,
}: {
  workspaceSlug: string;
  program?: EditableProgram;
  onClose: () => void;
}) {
  const [values, setValues] = useState<ProgramFormValues>(() =>
    fromProgram(program),
  );
  const [errors, setErrors] = useState<{ name?: string; endDate?: string }>({});
  const [isLoading, setIsLoading] = useState(false);

  const createProgram = useMutation(api.programs.create);
  const updateProgram = useMutation(api.programs.update);

  const set = (field: keyof ProgramFormValues) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = validateProgramForm(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setIsLoading(true);
    try {
      const { name, description, startDate, endDate } = result.value;
      if (program) {
        // null clears a field; leaving it out would keep the old value.
        await updateProgram({
          programId: program._id,
          name,
          description: description ?? null,
          startDate: startDate ?? null,
          endDate: endDate ?? null,
        });
        toast.success("Program updated");
      } else {
        await createProgram({
          workspaceSlug,
          name,
          description,
          startDate,
          endDate,
        });
        toast.success("Program created");
      }
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save the program",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <DialogHeader>
        <DialogTitle>{program ? "Edit program" : "New program"}</DialogTitle>
        <DialogDescription>
          A program is a course or cohort, such as a high school cohort or an
          AWS training. It holds one or more teams.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4 py-4">
        <div className="space-y-2">
          <label htmlFor="program-name" className="text-sm font-medium">
            Name
          </label>
          <Input
            id="program-name"
            value={values.name}
            onChange={(e) => set("name")(e.target.value)}
            placeholder="AWS training"
            aria-invalid={errors.name !== undefined}
          />
          {errors.name && (
            <p className="text-destructive text-xs">{errors.name}</p>
          )}
        </div>
        <div className="space-y-2">
          <label htmlFor="program-description" className="text-sm font-medium">
            Description{" "}
            <span className="text-muted-foreground">(optional)</span>
          </label>
          <textarea
            id="program-description"
            value={values.description}
            onChange={(e) => set("description")(e.target.value)}
            className="border-input bg-background focus-visible:ring-ring flex min-h-[72px] w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label htmlFor="program-start" className="text-sm font-medium">
              Starts
            </label>
            <Input
              id="program-start"
              type="date"
              value={values.startDate}
              onChange={(e) => set("startDate")(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="program-end" className="text-sm font-medium">
              Ends
            </label>
            <Input
              id="program-end"
              type="date"
              value={values.endDate}
              onChange={(e) => set("endDate")(e.target.value)}
              aria-invalid={errors.endDate !== undefined}
            />
          </div>
        </div>
        {errors.endDate && (
          <p className="text-destructive -mt-2 text-xs">{errors.endDate}</p>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" isLoading={isLoading}>
          {program ? "Save changes" : "Create program"}
        </Button>
      </DialogFooter>
    </form>
  );
}
