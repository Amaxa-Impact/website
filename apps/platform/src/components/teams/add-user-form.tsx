"use client";

import type { UserOption } from "@/components/user-dropdown";
import { useEffect } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/kibo-ui/combobox";
import { UserDropdown } from "@/components/user-dropdown";
import { useForm } from "@tanstack/react-form";
import { type } from "arktype";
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@amaxa/ui/field";

import { roleLabel } from "~/lib/programs";

const formSchema = type({
  userId: "string > 1",
  role: type.enumerated("coach", "member"),
});

const roleOptionsFor = (labels?: {
  coachLabel: string;
  memberLabel: string;
}): { label: string; value: "member" | "coach" }[] => [
  { label: roleLabel("member", labels), value: "member" },
  { label: roleLabel("coach", labels), value: "coach" },
];

export function AddUserForm({
  projectId,
  workspaceSlug,
  open,
  onOpenChange,
  existingUserIds,
  labels,
}: {
  projectId: Id<"projects">;
  workspaceSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingUserIds?: string[];
  /** The program's words for Coach and Member. */
  labels?: { coachLabel: string; memberLabel: string };
}) {
  const roleOptions = roleOptionsFor(labels);
  const assignUser = useMutation(api.userToProjects.assign);
  const allUsers = useQuery(api.users.listAll, {}) as UserOption[] | undefined;

  const form = useForm({
    defaultValues: {
      userId: "",
      role: "member" as "coach" | "member",
    },
    validators: {
      onSubmit: formSchema,
    },
    onSubmit: async ({ value }) => {
      try {
        await assignUser({
          userId: value.userId,
          projectId,
          workspaceSlug,
          role: value.role,
        });
        toast.success("Person added", {
          description: `They have been added to the team as ${value.role}.`,
        });
        form.reset();
        onOpenChange(false);
      } catch (error) {
        toast.error("Failed to add person", {
          description:
            error instanceof Error
              ? error.message
              : "An unknown error occurred.",
        });
      }
    },
  });

  useEffect(() => {
    if (!open) {
      form.reset();
    }
  }, [open, form]);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add person to team</DialogTitle>
          <DialogDescription>
            Choose a person and their role on this team.
          </DialogDescription>
        </DialogHeader>

        <div id="add-user-form">
          <FieldGroup>
            <form.Field name="userId">
              {(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid;

                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor="add-user-form-userId">
                      Person
                    </FieldLabel>
                    <UserDropdown
                      aria-invalid={isInvalid}
                      className="w-full"
                      emptyMessage="No people found."
                      excludeUserIds={existingUserIds ?? []}
                      id="add-user-form-userId"
                      isLoading={!allUsers}
                      onValueChange={field.handleChange}
                      placeholder="Search people..."
                      users={allUsers ?? []}
                      value={field.state.value}
                    />
                    <FieldDescription>
                      Search and select a person to add to this team.
                    </FieldDescription>
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="role">
              {(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid;

                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor="add-user-form-role">Role</FieldLabel>
                    <Combobox
                      data={roleOptions}
                      onValueChange={(value) => {
                        if (value === "coach" || value === "member") {
                          field.handleChange(value);
                        }
                      }}
                      type="role"
                      value={field.state.value}
                    >
                      <ComboboxTrigger
                        aria-invalid={isInvalid}
                        className="w-full"
                        id="add-user-form-role"
                      />
                      <ComboboxContent>
                        <ComboboxInput placeholder="Search roles..." />
                        <ComboboxList>
                          <ComboboxEmpty>No roles found.</ComboboxEmpty>
                          <ComboboxGroup>
                            {roleOptions.map((role) => (
                              <ComboboxItem key={role.value} value={role.value}>
                                {role.label}
                              </ComboboxItem>
                            ))}
                          </ComboboxGroup>
                        </ComboboxList>
                      </ComboboxContent>
                    </Combobox>
                    <FieldDescription>
                      Coaches can manage the team; members take part in it.
                    </FieldDescription>
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                );
              }}
            </form.Field>
          </FieldGroup>
        </div>

        <DialogFooter>
          <Button
            onClick={() => {
              form.reset();
              onOpenChange(false);
            }}
            type="button"
            variant="outline"
          >
            Cancel
          </Button>
          <Button onClick={() => void form.handleSubmit()} type="button">
            Add person
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
