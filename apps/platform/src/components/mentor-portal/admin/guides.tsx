"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  downloadText,
  guideTemplate,
  parseGuideCsv,
} from "@/lib/mentor-portal/csv";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button, buttonVariants } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Textarea } from "@amaxa/ui/textarea";

import {
  Choice,
  EmptyState,
  errorText,
  NoAccess,
  notify,
  PageHeader,
  TRACK_LABELS,
  usePortal,
} from "../shared";

type Track = keyof typeof TRACK_LABELS;

const TRACK_OPTIONS = (Object.keys(TRACK_LABELS) as Track[]).map((value) => ({
  value,
  label: TRACK_LABELS[value],
}));

function NewGuide() {
  const { projectId, base } = usePortal();
  const router = useRouter();
  const create = useMutation(api.mentorPortal.guides.create);
  const bulkCreate = useMutation(api.mentorPortal.guides.bulkCreate);
  const [title, setTitle] = useState("");
  const [track, setTrack] = useState<Track>("soft_skills");
  const [errors, setErrors] = useState<{ row: number; message: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  const open = (id: Id<"mentorGuides">) =>
    router.push(`${base}/admin/guides/${id}`);

  const importFile = async (file: File) => {
    setErrors([]);
    setError(null);
    if (title.trim() === "") {
      setError("Enter the guide's title first.");
      return;
    }
    const parsed = parseGuideCsv(await file.text());
    if (parsed.errors.length > 0) {
      setErrors(parsed.errors);
      return;
    }
    try {
      open(
        await bulkCreate({
          projectId,
          title,
          track,
          sessions: parsed.sessions,
        }),
      );
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>New guide</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <div className="space-y-1.5">
            <Label htmlFor="guide-title">Title</Label>
            <Input
              id="guide-title"
              onChange={(e) => setTitle(e.target.value)}
              value={title}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="guide-track">Track</Label>
            <Choice
              id="guide-track"
              onChange={(v) => setTrack(v as Track)}
              options={TRACK_OPTIONS}
              value={track}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            disabled={title.trim() === ""}
            onClick={() => {
              create({ projectId, title, track })
                .then(open)
                .catch((e: unknown) => setError(errorText(e)));
            }}
            type="button"
            variant="outline"
          >
            Build session by session
          </Button>
          <Label
            className={buttonVariants({ variant: "outline" })}
            htmlFor="guide-file"
          >
            Upload a spreadsheet (CSV)
          </Label>
          <input
            accept=".csv,text/csv"
            className="sr-only"
            id="guide-file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void importFile(file);
            }}
            type="file"
          />
          <Button
            onClick={() =>
              downloadText("mentor-guide-template.csv", guideTemplate())
            }
            type="button"
            variant="link"
          >
            Download the template
          </Button>
        </div>
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
        {errors.length > 0 && (
          <div className="text-destructive text-sm" role="alert">
            <p className="font-medium">Nothing was saved. Fix these rows:</p>
            <ul className="list-disc pl-5">
              {errors.map((e) => (
                <li key={`${e.row}-${e.message}`}>
                  Row {e.row}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function AdminGuides() {
  const { projectId, base } = usePortal();
  const guides = useQuery(api.mentorPortal.guides.list, { projectId });
  const archive = useMutation(api.mentorPortal.guides.archive);
  return (
    <>
      <PageHeader
        title="Mentorship guides"
        description="Week-by-week plans, one for each track."
      />
      <NewGuide />
      {!guides ? (
        <Skeleton className="h-32 w-full" />
      ) : guides.length === 0 ? (
        <EmptyState>No guides yet.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {guides.map((g) => (
            <li
              className="bg-card flex flex-wrap items-center gap-2 rounded-xl border p-3"
              key={g.id}
            >
              <div className="min-w-40 flex-1">
                <Link
                  className="text-sm font-medium underline-offset-4 hover:underline"
                  href={`${base}/admin/guides/${g.id}`}
                >
                  {g.title}
                </Link>
                <p className="text-muted-foreground text-xs">
                  {TRACK_LABELS[g.track]} · {g.sessionCount} sessions · version{" "}
                  {g.version}
                </p>
              </div>
              <Button
                onClick={() =>
                  void notify(
                    archive({ projectId, guideId: g.id }),
                    "Guide archived",
                  )
                }
                size="sm"
                type="button"
                variant="ghost"
              >
                Archive
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface SessionText {
  title: string;
  objectives: string;
  prompts: string;
  resources: string;
  postActivities: string;
}

const EMPTY_SESSION: SessionText = {
  title: "",
  objectives: "",
  prompts: "",
  resources: "",
  postActivities: "",
};

const SESSION_FIELDS: {
  key: Exclude<keyof SessionText, "title">;
  label: string;
}[] = [
  { key: "objectives", label: "Objectives" },
  { key: "prompts", label: "Session prompts" },
  { key: "resources", label: "Resources" },
  { key: "postActivities", label: "Post-session activities" },
];

function SessionEditor({
  guideId,
  sessionNumber,
  initial,
  onSaved,
}: {
  guideId: Id<"mentorGuides">;
  sessionNumber?: number;
  initial: SessionText;
  onSaved?: () => void;
}) {
  const { projectId } = usePortal();
  const save = useMutation(api.mentorPortal.guides.saveSession);
  const [text, setText] = useState(initial);
  const prefix = `session-${sessionNumber ?? "new"}`;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void notify(
          save({
            projectId,
            guideId,
            ...(sessionNumber === undefined ? {} : { sessionNumber }),
            ...text,
          }),
          "Session saved",
        ).then((ok) => {
          if (ok) onSaved?.();
        });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-title`}>Title</Label>
        <Input
          id={`${prefix}-title`}
          onChange={(e) => setText({ ...text, title: e.target.value })}
          required
          value={text.title}
        />
      </div>
      {SESSION_FIELDS.map(({ key, label }) => (
        <div className="space-y-1.5" key={key}>
          <Label htmlFor={`${prefix}-${key}`}>{label}</Label>
          <Textarea
            id={`${prefix}-${key}`}
            onChange={(e) => setText({ ...text, [key]: e.target.value })}
            value={text[key]}
          />
        </div>
      ))}
      <Button type="submit" variant="outline">
        {sessionNumber === undefined ? "Add session" : "Save session"}
      </Button>
    </form>
  );
}

export function GuideEditor() {
  const { guideId } = useParams<{ guideId: Id<"mentorGuides"> }>();
  const { projectId, base } = usePortal();
  const data = useQuery(api.mentorPortal.guides.get, { projectId, guideId });
  const removeLast = useMutation(api.mentorPortal.guides.removeLastSession);
  const updateTitle = useMutation(api.mentorPortal.guides.updateTitle);
  const [open, setOpen] = useState<number | "new" | null>(null);

  if (data === undefined) {
    return <Skeleton className="h-64 w-full" />;
  }
  if (data === null) {
    return <NoAccess />;
  }
  const { guide, sessions } = data;

  return (
    <>
      <Link className="text-sm underline" href={`${base}/admin/guides`}>
        All guides
      </Link>
      <div className="space-y-1.5">
        <Label htmlFor="guide-name">Guide title</Label>
        <Input
          defaultValue={guide.title}
          id="guide-name"
          key={guide.title}
          onBlur={(e) => {
            if (e.target.value !== guide.title) {
              void notify(
                updateTitle({ projectId, guideId, title: e.target.value }),
              );
            }
          }}
        />
        <p className="text-muted-foreground text-xs">
          {TRACK_LABELS[guide.track]} · version {guide.version}. Edits reach
          mentors straight away.
        </p>
      </div>
      <ol className="space-y-2">
        {sessions.map((s) => (
          <li className="bg-card rounded-xl border" key={s._id}>
            <button
              aria-expanded={open === s.sessionNumber}
              className="flex w-full items-center gap-2 p-3 text-left text-sm font-medium"
              onClick={() =>
                setOpen(open === s.sessionNumber ? null : s.sessionNumber)
              }
              type="button"
            >
              <span className="text-muted-foreground shrink-0">
                Week {s.sessionNumber}
              </span>
              <span className="min-w-0 truncate">{s.title}</span>
            </button>
            {open === s.sessionNumber && (
              <div className="border-t p-3">
                <SessionEditor
                  guideId={guideId}
                  initial={s}
                  sessionNumber={s.sessionNumber}
                />
              </div>
            )}
          </li>
        ))}
      </ol>
      {open === "new" ? (
        <Card>
          <CardContent>
            <SessionEditor
              guideId={guideId}
              initial={EMPTY_SESSION}
              onSaved={() => setOpen(null)}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setOpen("new")} type="button">
            Add a session
          </Button>
          {sessions.length > 0 && (
            <Button
              onClick={() =>
                void notify(
                  removeLast({ projectId, guideId }),
                  "Last session removed",
                )
              }
              type="button"
              variant="ghost"
            >
              Remove the last session
            </Button>
          )}
        </div>
      )}
    </>
  );
}
