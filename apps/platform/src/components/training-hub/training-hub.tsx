"use client";

import { useState } from "react";
import {
  Choice,
  EmptyState,
  notify,
  PageHeader,
  TRACK_LABELS,
  uploadFile,
} from "@/components/mentor-portal/shared";
import { IconArrowDown, IconArrowUp } from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";

import type { Doc, Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { Checkbox } from "@amaxa/ui/checkbox";
import { confirmDialog } from "@amaxa/ui/confirm-dialog";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Textarea } from "@amaxa/ui/textarea";

type Module = Doc<"mentorOnboardingModules">;
type Track = Module["tracks"][number];
type Quiz = NonNullable<Module["quiz"]>;

const MAX_QUIZ = 5;

function Editor({
  programId,
  module,
  onDone,
}: {
  programId: Id<"programs">;
  module?: Module;
  onDone: () => void;
}) {
  const save = useMutation(api.mentorPortal.trainingHub.saveModule);
  const generateUploadUrl = useMutation(
    api.mentorPortal.trainingHub.generateUploadUrl,
  );
  const [title, setTitle] = useState(module?.title ?? "");
  const [tracks, setTracks] = useState<Track[]>(
    module?.tracks ?? ["soft_skills", "technical"],
  );
  const [body, setBody] = useState(module?.body ?? "");
  const [videoUrl, setVideoUrl] = useState(module?.videoUrl ?? "");
  const [isRecording, setIsRecording] = useState(module?.isRecording ?? false);
  const [linkUrl, setLinkUrl] = useState(module?.linkUrl ?? "");
  const [file, setFile] = useState(
    module?.fileStorageId
      ? { id: module.fileStorageId, name: module.fileName ?? "File" }
      : null,
  );
  const [quiz, setQuiz] = useState<Quiz>(module?.quiz ?? []);
  const [busy, setBusy] = useState(false);

  const updateQuestion = (index: number, patch: Partial<Quiz[number]>) =>
    setQuiz(quiz.map((q, i) => (i === index ? { ...q, ...patch } : q)));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{module ? "Edit module" : "New module"}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void notify(
              save({
                programId,
                ...(module ? { moduleId: module._id } : {}),
                title,
                tracks,
                body,
                videoUrl,
                isRecording,
                linkUrl,
                ...(file
                  ? { fileStorageId: file.id, fileName: file.name }
                  : {}),
                quiz,
              }),
              "Module saved",
            ).then((ok) => {
              setBusy(false);
              if (ok) onDone();
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="module-title">Title</Label>
            <Input
              id="module-title"
              onChange={(e) => setTitle(e.target.value)}
              required
              value={title}
            />
          </div>
          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-1 text-sm font-medium">Who it's for</legend>
            {(Object.keys(TRACK_LABELS) as Track[]).map((track) => {
              const id = `track-${track}`;
              return (
                <div className="flex items-center gap-2" key={track}>
                  <Checkbox
                    checked={tracks.includes(track)}
                    id={id}
                    onCheckedChange={(on) =>
                      setTracks(
                        on
                          ? [...tracks, track]
                          : tracks.filter((t) => t !== track),
                      )
                    }
                  />
                  <Label htmlFor={id}>{TRACK_LABELS[track]}</Label>
                </div>
              );
            })}
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="module-body">Text</Label>
            <Textarea
              id="module-body"
              onChange={(e) => setBody(e.target.value)}
              rows={6}
              value={body}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="module-video">Video link</Label>
              <Input
                id="module-video"
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://"
                type="url"
                value={videoUrl}
              />
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={isRecording}
                  id="module-recording"
                  onCheckedChange={setIsRecording}
                />
                <Label htmlFor="module-recording">
                  It's a recording of a live call
                </Label>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="module-link">Web link</Label>
              <Input
                id="module-link"
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://"
                type="url"
                value={linkUrl}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="module-file">File</Label>
            {file ? (
              <p className="flex items-center gap-2 text-sm">
                {file.name}
                <Button
                  onClick={() => setFile(null)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Remove
                </Button>
              </p>
            ) : (
              <Input
                id="module-file"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (!chosen) return;
                  setBusy(true);
                  void notify(
                    uploadFile(chosen, () =>
                      generateUploadUrl({ programId }),
                    ).then((id) => setFile({ id, name: chosen.name })),
                  ).then(() => setBusy(false));
                }}
                type="file"
              />
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-medium">
              Knowledge check (optional, up to {MAX_QUIZ} questions)
            </h3>
            {quiz.map((q, i) => (
              <div className="space-y-2 rounded-lg border p-3" key={i}>
                <Input
                  aria-label={`Question ${i + 1}`}
                  onChange={(e) =>
                    updateQuestion(i, { question: e.target.value })
                  }
                  placeholder="Question"
                  required
                  value={q.question}
                />
                <Textarea
                  aria-label={`Answers for question ${i + 1}, one per line`}
                  onChange={(e) =>
                    updateQuestion(i, {
                      options: e.target.value.split("\n"),
                      correctIndex: 0,
                    })
                  }
                  placeholder="Answers, one per line"
                  value={q.options.join("\n")}
                />
                <Choice
                  label={`Correct answer for question ${i + 1}`}
                  onChange={(v) =>
                    updateQuestion(i, { correctIndex: Number(v) })
                  }
                  options={q.options.map((o, oi) => ({
                    value: String(oi),
                    label: o || `Answer ${oi + 1}`,
                  }))}
                  value={String(q.correctIndex)}
                />
                <Button
                  onClick={() => setQuiz(quiz.filter((_, x) => x !== i))}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Remove question
                </Button>
              </div>
            ))}
            {quiz.length < MAX_QUIZ && (
              <Button
                onClick={() =>
                  setQuiz([
                    ...quiz,
                    { question: "", options: ["", ""], correctIndex: 0 },
                  ])
                }
                size="sm"
                type="button"
                variant="outline"
              >
                Add a question
              </Button>
            )}
          </div>

          <div className="flex gap-2">
            <Button disabled={busy} type="submit">
              Save module
            </Button>
            <Button onClick={onDone} type="button" variant="ghost">
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/**
 * A program's training library: what its mentors complete before their first
 * session. Shared by every team in the program; mentors work through it in
 * their team's mentor portal.
 */
export function TrainingHub({ programId }: { programId: Id<"programs"> }) {
  const modules = useQuery(api.mentorPortal.trainingHub.listModules, {
    programId,
  });
  const reorder = useMutation(api.mentorPortal.trainingHub.reorderModules);
  const deleteModule = useMutation(api.mentorPortal.trainingHub.deleteModule);
  const [editing, setEditing] = useState<
    Id<"mentorOnboardingModules"> | "new" | null
  >(null);

  if (!modules) {
    return <Skeleton className="h-48 w-full" />;
  }
  const current = modules.find((m) => m._id === editing);

  const move = (index: number, delta: number) => {
    const ids = modules.map((m) => m._id);
    const [id] = ids.splice(index, 1);
    if (!id) return;
    ids.splice(index + delta, 0, id);
    void notify(reorder({ programId, moduleIds: ids }));
  };

  const confirmDelete = (moduleId: Id<"mentorOnboardingModules">) =>
    confirmDialog({
      title: "Delete session",
      description:
        "Are you sure you want to delete this session? This cannot be reversed.",
      confirmText: "Delete",
      cancelText: "Cancel",
      variant: "destructive",
      onConfirm: async () => {
        await notify(deleteModule({ programId, moduleId }), "Session deleted");
      },
    });

  return (
    <>
      <PageHeader
        title="Training Hub"
        description="What mentors complete before their first session. Shared by every team in this program."
        action={
          editing === null && (
            <Button onClick={() => setEditing("new")} type="button">
              Add module
            </Button>
          )
        }
      />
      {editing !== null && (
        <Editor
          key={editing}
          programId={programId}
          onDone={() => setEditing(null)}
          {...(current ? { module: current } : {})}
        />
      )}
      {modules.length === 0 ? (
        editing === null && <EmptyState>No modules yet.</EmptyState>
      ) : (
        <ol className="space-y-2">
          {modules.map((m, index) =>
            // The module open in the editor above is not listed again: a
            // second copy below the form reads like a separate module.
            m._id === editing ? null : (
              <li
                className="bg-card flex flex-wrap items-center gap-2 rounded-xl border p-3"
                key={m._id}
              >
                <div className="min-w-40 flex-1">
                  <button
                    className="text-left text-sm font-medium hover:underline focus-visible:underline"
                    onClick={() => setEditing(m._id)}
                    type="button"
                  >
                    {m.title}
                  </button>
                  <p className="text-muted-foreground text-xs">
                    {m.tracks.map((t) => TRACK_LABELS[t]).join(", ")}
                  </p>
                </div>
                {m.retiredAt && <Badge variant="secondary">Retired</Badge>}
                <Button
                  aria-label={`Move ${m.title} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <IconArrowUp />
                </Button>
                <Button
                  aria-label={`Move ${m.title} down`}
                  disabled={index === modules.length - 1}
                  onClick={() => move(index, 1)}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <IconArrowDown />
                </Button>
                <Button
                  onClick={() => setEditing(m._id)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Edit
                </Button>
                <Button
                  onClick={() => confirmDelete(m._id)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Delete
                </Button>
              </li>
            ),
          )}
        </ol>
      )}
    </>
  );
}
