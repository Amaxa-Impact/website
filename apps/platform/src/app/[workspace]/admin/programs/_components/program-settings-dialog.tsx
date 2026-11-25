"use client";

import { useState } from "react";
import {
  blankTemplateValue,
  TemplateSelector,
} from "@/components/templates/template-selector";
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

import type {
  ResolvedSettings,
  SettingsForm,
  StoredSettings,
} from "~/lib/programs";
import { settingsToForm, validateSettingsForm } from "~/lib/programs";

interface ProgramSettingsDialogProps {
  workspaceSlug: string;
  programId: Id<"programs">;
  settings: ResolvedSettings;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ProgramSettingsDialog({
  workspaceSlug,
  programId,
  settings,
  open,
  onOpenChange,
}: ProgramSettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Mounted only while open, so every opening starts from what is saved. */}
        <SettingsForm
          workspaceSlug={workspaceSlug}
          programId={programId}
          settings={settings}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function SettingsForm({
  workspaceSlug,
  programId,
  settings,
  onClose,
}: Omit<ProgramSettingsDialogProps, "open" | "onOpenChange"> & {
  onClose: () => void;
}) {
  const [form, setForm] = useState<SettingsForm>(() =>
    settingsToForm(settings),
  );
  const [errors, setErrors] = useState<{
    safeRatio?: string;
    coachLabel?: string;
    memberLabel?: string;
    homeLabel?: string;
    planLabel?: string;
    hubLabel?: string;
  }>({});
  const [isLoading, setIsLoading] = useState(false);
  const updateProgram = useMutation(api.programs.update);

  const set = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const save = async (stored: StoredSettings) => {
    setIsLoading(true);
    try {
      await updateProgram({
        programId,
        // Replaces the whole settings object: send everything that should stay.
        settings: {
          ...stored,
          defaultTemplateId: stored.defaultTemplateId
            ? (stored.defaultTemplateId as Id<"projectTemplates">)
            : undefined,
        },
      });
      toast.success("Settings saved");
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save the settings",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const result = validateSettingsForm(form);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    void save(result.value);
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <DialogHeader>
        <DialogTitle>Program settings</DialogTitle>
        <DialogDescription>
          These apply to every team in this program. Critical chain settings are
          copied to a team when it is created; changing them later does not
          change teams that already exist.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-5 py-4">
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Critical chain</legend>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label htmlFor="setting-buffer" className="text-sm font-medium">
                Buffer method
              </label>
              <select
                id="setting-buffer"
                className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                value={form.bufferMethod}
                onChange={(e) =>
                  set("bufferMethod", e.target.value as "half" | "rss")
                }
              >
                <option value="half">Half of the safety</option>
                <option value="rss">Root sum of squares</option>
              </select>
            </div>
            <div className="space-y-2">
              <label htmlFor="setting-ratio" className="text-sm font-medium">
                Safe ratio
              </label>
              <Input
                id="setting-ratio"
                inputMode="decimal"
                value={form.safeRatio}
                onChange={(e) => set("safeRatio", e.target.value)}
                aria-invalid={errors.safeRatio !== undefined}
              />
              {errors.safeRatio && (
                <p className="text-destructive text-xs">{errors.safeRatio}</p>
              )}
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">
            Words used for people
          </legend>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label htmlFor="setting-coach" className="text-sm font-medium">
                Coach is called
              </label>
              <Input
                id="setting-coach"
                value={form.coachLabel}
                onChange={(e) => set("coachLabel", e.target.value)}
                aria-invalid={errors.coachLabel !== undefined}
              />
              {errors.coachLabel && (
                <p className="text-destructive text-xs">{errors.coachLabel}</p>
              )}
            </div>
            <div className="space-y-2">
              <label htmlFor="setting-member" className="text-sm font-medium">
                Member is called
              </label>
              <Input
                id="setting-member"
                value={form.memberLabel}
                onChange={(e) => set("memberLabel", e.target.value)}
                aria-invalid={errors.memberLabel !== undefined}
              />
              {errors.memberLabel && (
                <p className="text-destructive text-xs">{errors.memberLabel}</p>
              )}
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">
            Names in the team sidebar
          </legend>
          <div className="grid grid-cols-3 gap-4">
            {(
              [
                ["homeLabel", "setting-home", "Home is called"],
                ["planLabel", "setting-plan", "Project Plan is called"],
                ["hubLabel", "setting-hub", "Mentor Hub is called"],
              ] as const
            ).map(([key, id, label]) => (
              <div className="space-y-2" key={key}>
                <label htmlFor={id} className="text-sm font-medium">
                  {label}
                </label>
                <Input
                  id={id}
                  value={form[key]}
                  onChange={(e) => set(key, e.target.value)}
                  aria-invalid={errors[key] !== undefined}
                />
                {errors[key] && (
                  <p className="text-destructive text-xs">{errors[key]}</p>
                )}
              </div>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Teams</legend>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.mentorPortalEnabled}
              onChange={(e) => set("mentorPortalEnabled", e.target.checked)}
            />
            Mentor portal on for this program&apos;s teams
          </label>
          <TemplateSelector
            workspaceSlug={workspaceSlug}
            value={
              form.defaultTemplateId === ""
                ? blankTemplateValue
                : form.defaultTemplateId
            }
            onValueChange={(value) =>
              set(
                "defaultTemplateId",
                value === blankTemplateValue ? "" : value,
              )
            }
          />
          <p className="text-muted-foreground text-xs">
            The template New team starts from. Choose Blank for none.
          </p>
        </fieldset>
      </div>

      <DialogFooter className="sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          disabled={isLoading}
          onClick={() => void save({})}
        >
          Reset to defaults
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isLoading}>
            Save settings
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
