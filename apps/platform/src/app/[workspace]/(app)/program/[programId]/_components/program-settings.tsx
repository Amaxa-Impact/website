"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  blankTemplateValue,
  TemplateSelector,
} from "@/components/templates/template-selector";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { confirmDialog } from "@amaxa/ui/confirm-dialog";
import { Input } from "@amaxa/ui/input";
import { Skeleton } from "@amaxa/ui/skeleton";

import type {
  ProgramFormValues,
  ResolvedSettings,
  SettingsForm,
  StoredSettings,
} from "~/lib/programs";
import {
  settingsToForm,
  validateProgramForm,
  validateSettingsForm,
} from "~/lib/programs";

interface ProgramSettingsProps {
  workspaceSlug: string;
  programId: Id<"programs">;
}

interface ProgramDetails {
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  status: "active" | "archived";
}

/**
 * Everything about the program in one page: its details (what "Edit program"
 * used to hold) and its settings, saved together.
 */
export function ProgramSettings({
  workspaceSlug,
  programId,
}: ProgramSettingsProps) {
  const summary = useQuery(api.programs.get, { programId });
  if (!summary) return <Skeleton className="h-96 w-full" />;
  const { program, resolvedSettings } = summary;
  return (
    <SettingsBody
      // Start again from what is saved whenever it changes.
      key={JSON.stringify([program, resolvedSettings])}
      programId={programId}
      program={program}
      settings={resolvedSettings}
      workspaceSlug={workspaceSlug}
    />
  );
}

function SettingsBody({
  workspaceSlug,
  programId,
  program,
  settings,
}: ProgramSettingsProps & {
  program: ProgramDetails;
  settings: ResolvedSettings;
}) {
  const router = useRouter();
  const updateProgram = useMutation(api.programs.update);
  const removeProgram = useMutation(api.programs.remove);

  const [details, setDetails] = useState<ProgramFormValues>({
    name: program.name,
    description: program.description ?? "",
    startDate: program.startDate ?? "",
    endDate: program.endDate ?? "",
  });
  const [form, setForm] = useState<SettingsForm>(() =>
    settingsToForm(settings),
  );
  const [detailErrors, setDetailErrors] = useState<{
    name?: string;
    endDate?: string;
  }>({});
  const [errors, setErrors] = useState<
    Partial<Record<keyof SettingsForm, string>>
  >({});
  const [isLoading, setIsLoading] = useState(false);

  const setDetail = (field: keyof ProgramFormValues, value: string) =>
    setDetails((current) => ({ ...current, [field]: value }));
  const set = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const toArgs = (stored: StoredSettings) => ({
    // Replaces the whole settings object: send everything that should stay.
    ...stored,
    defaultTemplateId: stored.defaultTemplateId
      ? (stored.defaultTemplateId as Id<"projectTemplates">)
      : undefined,
  });

  const run = async (action: () => Promise<unknown>, success: string) => {
    setIsLoading(true);
    try {
      await action();
      toast.success(success);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save the program",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const detailsResult = validateProgramForm(details);
    const settingsResult = validateSettingsForm(form);
    setDetailErrors(detailsResult.ok ? {} : detailsResult.errors);
    setErrors(settingsResult.ok ? {} : settingsResult.errors);
    if (!detailsResult.ok || !settingsResult.ok) return;

    const { name, description, startDate, endDate } = detailsResult.value;
    void run(
      () =>
        updateProgram({
          programId,
          name,
          // null clears a field; leaving it out would keep the old value.
          description: description ?? null,
          startDate: startDate ?? null,
          endDate: endDate ?? null,
          settings: toArgs(settingsResult.value),
        }),
      "Settings saved",
    );
  };

  const archived = program.status === "archived";

  const handleDelete = () =>
    confirmDialog({
      title: "Delete program",
      description: `Delete "${program.name}"? This can't be undone.`,
      confirmText: "Delete",
      cancelText: "Cancel",
      variant: "destructive",
      onConfirm: async () => {
        try {
          await removeProgram({ programId });
          toast.success("Program deleted");
          router.push(`/${workspaceSlug}/admin/programs`);
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Could not delete",
          );
        }
      },
    });

  return (
    <div className="space-y-6">
      <form className="space-y-6" noValidate onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Program details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="program-name">
                Name
              </label>
              <Input
                aria-invalid={detailErrors.name !== undefined}
                id="program-name"
                onChange={(e) => setDetail("name", e.target.value)}
                value={details.name}
              />
              {detailErrors.name && (
                <p className="text-destructive text-xs">{detailErrors.name}</p>
              )}
            </div>
            <div className="space-y-2">
              <label
                className="text-sm font-medium"
                htmlFor="program-description"
              >
                Description{" "}
                <span className="text-muted-foreground">(optional)</span>
              </label>
              <textarea
                className="border-input bg-background focus-visible:ring-ring flex min-h-[72px] w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
                id="program-description"
                onChange={(e) => setDetail("description", e.target.value)}
                value={details.description}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="program-start">
                  Starts
                </label>
                <Input
                  id="program-start"
                  onChange={(e) => setDetail("startDate", e.target.value)}
                  type="date"
                  value={details.startDate}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="program-end">
                  Ends
                </label>
                <Input
                  aria-invalid={detailErrors.endDate !== undefined}
                  id="program-end"
                  onChange={(e) => setDetail("endDate", e.target.value)}
                  type="date"
                  value={details.endDate}
                />
              </div>
            </div>
            {detailErrors.endDate && (
              <p className="text-destructive -mt-2 text-xs">
                {detailErrors.endDate}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Program settings</CardTitle>
            <p className="text-muted-foreground text-sm">
              These apply to every team in this program. Critical chain settings
              are copied to a team when it is created; changing them later does
              not change teams that already exist.
            </p>
          </CardHeader>
          <CardContent className="space-y-6">
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold">Critical chain</legend>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label
                    className="text-sm font-medium"
                    htmlFor="setting-buffer"
                  >
                    Buffer method
                  </label>
                  <select
                    className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                    id="setting-buffer"
                    onChange={(e) =>
                      set("bufferMethod", e.target.value as "half" | "rss")
                    }
                    value={form.bufferMethod}
                  >
                    <option value="half">Half of the safety</option>
                    <option value="rss">Root sum of squares</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label
                    className="text-sm font-medium"
                    htmlFor="setting-ratio"
                  >
                    Safe ratio
                  </label>
                  <Input
                    aria-invalid={errors.safeRatio !== undefined}
                    id="setting-ratio"
                    inputMode="decimal"
                    onChange={(e) => set("safeRatio", e.target.value)}
                    value={form.safeRatio}
                  />
                  {errors.safeRatio && (
                    <p className="text-destructive text-xs">
                      {errors.safeRatio}
                    </p>
                  )}
                </div>
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold">
                Words used for people
              </legend>
              <div className="grid grid-cols-2 gap-4">
                {(
                  [
                    ["coachLabel", "setting-coach", "Coach is called"],
                    ["memberLabel", "setting-member", "Member is called"],
                  ] as const
                ).map(([key, id, label]) => (
                  <div className="space-y-2" key={key}>
                    <label className="text-sm font-medium" htmlFor={id}>
                      {label}
                    </label>
                    <Input
                      aria-invalid={errors[key] !== undefined}
                      id={id}
                      onChange={(e) => set(key, e.target.value)}
                      value={form[key]}
                    />
                    {errors[key] && (
                      <p className="text-destructive text-xs">{errors[key]}</p>
                    )}
                  </div>
                ))}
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
                    <label className="text-sm font-medium" htmlFor={id}>
                      {label}
                    </label>
                    <Input
                      aria-invalid={errors[key] !== undefined}
                      id={id}
                      onChange={(e) => set(key, e.target.value)}
                      value={form[key]}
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
                  checked={form.mentorPortalEnabled}
                  onChange={(e) => set("mentorPortalEnabled", e.target.checked)}
                  type="checkbox"
                />
                Mentor portal on for this program&apos;s teams
              </label>
              <TemplateSelector
                onValueChange={(value) =>
                  set(
                    "defaultTemplateId",
                    value === blankTemplateValue ? "" : value,
                  )
                }
                value={
                  form.defaultTemplateId === ""
                    ? blankTemplateValue
                    : form.defaultTemplateId
                }
                workspaceSlug={workspaceSlug}
              />
              <p className="text-muted-foreground text-xs">
                The template New team starts from. Choose Blank for none.
              </p>
            </fieldset>
          </CardContent>
        </Card>

        <div className="flex justify-between gap-2">
          <Button
            disabled={isLoading}
            onClick={() =>
              void run(
                () => updateProgram({ programId, settings: toArgs({}) }),
                "Settings reset to defaults",
              )
            }
            type="button"
            variant="ghost"
          >
            Reset settings to defaults
          </Button>
          <Button isLoading={isLoading} type="submit">
            Save changes
          </Button>
        </div>
      </form>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle>Danger zone</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            disabled={isLoading}
            onClick={() =>
              void run(
                () =>
                  updateProgram({
                    programId,
                    status: archived ? "active" : "archived",
                  }),
                archived ? "Program restored" : "Program archived",
              )
            }
            type="button"
            variant="outline"
          >
            {archived ? "Restore program" : "Archive program"}
          </Button>
          <Button onClick={handleDelete} type="button" variant="destructive">
            Delete program
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
