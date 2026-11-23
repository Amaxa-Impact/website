"use client";

import type { ReactNode } from "react";
import { createContext, Fragment, useContext, useState } from "react";
import { localIsoDate } from "@/lib/chain-view";
import { parseBlocks, parseInline } from "@/lib/rich-text";
import { ConvexError } from "convex/values";
import { toast } from "sonner";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { Card, CardContent } from "@amaxa/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@amaxa/ui/select";

export interface PortalValue {
  projectId: Id<"projects">;
  base: string;
  isAdmin: boolean;
  mentor: {
    id: Id<"mentors">;
    name: string;
    mentorType: "soft_skills" | "technical" | "both";
    timezone: string | null;
    remindersOff: boolean;
  } | null;
}

export const PortalContext = createContext<PortalValue | null>(null);

export function usePortal(): PortalValue {
  const value = useContext(PortalContext);
  if (!value) {
    throw new Error("usePortal must be used inside the mentor portal");
  }
  return value;
}

export function useToday(): string {
  const [today] = useState(localIsoDate);
  return today;
}

export function errorText(error: unknown): string {
  if (error instanceof ConvexError && typeof error.data === "string") {
    return error.data;
  }
  return "Couldn't save. Check your connection and try again.";
}

export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

export const MENTOR_TYPE_LABELS = {
  soft_skills: "Soft skills",
  technical: "Technical",
  both: "Both",
} as const;

export const TRACK_LABELS = {
  soft_skills: "Soft skills",
  technical: "Technical",
} as const;

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold">{title}</h1>
        {description && (
          <p className="text-muted-foreground mt-1 text-sm">{description}</p>
        )}
      </div>
      {action}
    </header>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground rounded-xl border border-dashed p-6 text-center text-sm">
      {children}
    </p>
  );
}

export function NoAccess({
  message = "You don't have access to this page.",
}: {
  message?: string;
}) {
  return (
    <Card>
      <CardContent className="text-muted-foreground py-6 text-center text-sm">
        {message}
      </CardContent>
    </Card>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="text-destructive text-sm" role="alert">
      {message}
    </p>
  );
}

interface ChoiceOption {
  value: string;
  label: string;
}

/** A labelled dropdown that shows the option's label when closed. */
export function Choice({
  id,
  value,
  onChange,
  options,
  placeholder = "Choose…",
  label,
  className = "w-full",
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: ChoiceOption[];
  placeholder?: string;
  label?: string;
  className?: string;
}) {
  return (
    // The select adds a hidden input; the wrapper keeps it out of space-y gaps.
    <div>
      <Select
        items={[{ value: null, label: placeholder }, ...options]}
        onValueChange={(next) => {
          if (next != null) onChange(next);
        }}
        value={value === "" ? null : value}
      >
        <SelectTrigger
          aria-label={label}
          className={className}
          {...(id ? { id } : {})}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((part, index) => {
        switch (part.type) {
          case "bold":
            return <strong key={index}>{part.text}</strong>;
          case "link":
            return (
              <a
                className="text-primary underline"
                href={part.href}
                key={index}
                rel="noopener noreferrer"
                target="_blank"
              >
                {part.text}
              </a>
            );
          case "text":
            return <Fragment key={index}>{part.text}</Fragment>;
        }
      })}
    </>
  );
}

/**
 * Guide and training text: plain text, plus headings, bullets, numbered lists,
 * checklists, **bold** and links (see lib/rich-text). Web addresses are always
 * clickable.
 */
export function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-3 text-sm break-words">
      {parseBlocks(text).map((block, index) => {
        switch (block.type) {
          case "heading":
            return block.level === 1 ? (
              <h3 className="mt-2 text-base font-semibold" key={index}>
                <Inline text={block.text} />
              </h3>
            ) : (
              <h4 className="mt-1 font-semibold" key={index}>
                <Inline text={block.text} />
              </h4>
            );
          case "list": {
            const List = block.ordered ? "ol" : "ul";
            return (
              <List
                className={`ml-5 space-y-1 ${block.ordered ? "list-decimal" : "list-disc"}`}
                key={index}
              >
                {block.items.map((item, i) => (
                  <li key={i}>
                    <Inline text={item} />
                  </li>
                ))}
              </List>
            );
          }
          case "checklist":
            return (
              <ul className="space-y-1" key={index}>
                {block.items.map((item, i) => (
                  <li className="flex items-start gap-2" key={i}>
                    <span
                      aria-label={item.checked ? "Done" : "To do"}
                      className="mt-0.5"
                      role="img"
                    >
                      {item.checked ? "☑" : "☐"}
                    </span>
                    <span>
                      <Inline text={item.text} />
                    </span>
                  </li>
                ))}
              </ul>
            );
          case "paragraph":
            return (
              <p key={index}>
                {block.lines.map((line, i) => (
                  <Fragment key={i}>
                    {i > 0 && <br />}
                    <Inline text={line} />
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}

export function ProgressBar({ done, total }: { done: number; total: number }) {
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div
      aria-label="Onboarding progress"
      aria-valuemax={total}
      aria-valuemin={0}
      aria-valuenow={done}
      className="bg-muted h-2 overflow-hidden rounded-full"
      role="progressbar"
    >
      <div className="bg-primary h-full" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** Uploads a file to storage and returns its id. */
export async function uploadFile(
  file: File,
  generateUrl: () => Promise<string>,
): Promise<Id<"_storage">> {
  const response = await fetch(await generateUrl(), {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  if (!response.ok) {
    throw new Error("Upload failed");
  }
  const { storageId } = (await response.json()) as {
    storageId: Id<"_storage">;
  };
  return storageId;
}

export const FIELD_SELECT =
  "border-input bg-card h-9 w-full rounded-lg border px-3 text-sm";

/** Runs a save and reports the outcome as a toast. Resolves true on success. */
export async function notify(
  work: Promise<unknown>,
  success?: string,
): Promise<boolean> {
  try {
    await work;
    if (success) toast.success(success);
    return true;
  } catch (e) {
    toast.error(errorText(e));
    return false;
  }
}
