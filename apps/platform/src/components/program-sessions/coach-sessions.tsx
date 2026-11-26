"use client";

import { useState } from "react";
import {
  EmptyState,
  errorText,
  FormError,
} from "@/components/mentor-portal/shared";
import { IconCircleCheck } from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Textarea } from "@amaxa/ui/textarea";

import { SessionContent } from "./session-content";

type Data = NonNullable<
  ReturnType<
    typeof useQuery<typeof api.mentorPortal.programSessions.mySessions>
  >
>;
type Session = Data["sessions"][number];
type Question = Data["questions"][number];

const savedAt = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
});

function Field({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = `note-${question.id}`;
  if (question.kind === "long_text") {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{question.label}</Label>
        <Textarea
          id={id}
          onChange={(e) => onChange(e.target.value)}
          rows={4}
          value={value}
        />
      </div>
    );
  }
  if (question.kind === "short_text") {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{question.label}</Label>
        <Input
          id={id}
          onChange={(e) => onChange(e.target.value)}
          value={value}
        />
      </div>
    );
  }
  const options =
    question.kind === "scale"
      ? ["1", "2", "3", "4", "5"]
      : (question.options ?? []);
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">{question.label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Button
            aria-pressed={value === option}
            key={option}
            onClick={() => onChange(value === option ? "" : option)}
            size="sm"
            type="button"
            variant={value === option ? "default" : "outline"}
          >
            {option}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

function NoteForm({
  projectId,
  session,
  questions,
}: {
  projectId: Id<"projects">;
  session: Session;
  questions: Question[];
}) {
  const save = useMutation(api.mentorPortal.programSessions.saveNote);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (session.note?.answers ?? []).map((a) => [a.questionId, a.value]),
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (questions.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No note questions have been set for this program yet.
      </p>
    );
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        save({
          projectId,
          sessionId: session.id,
          answers: questions.map((q) => ({
            questionId: q.id,
            value: values[q.id] ?? "",
          })),
        })
          .catch((err: unknown) => setError(errorText(err)))
          .finally(() => setBusy(false));
      }}
    >
      {questions.map((q) => (
        <Field
          key={q.id}
          onChange={(value) =>
            setValues((current) => ({ ...current, [q.id]: value }))
          }
          question={q}
          value={values[q.id] ?? ""}
        />
      ))}
      <FormError message={error} />
      <div className="flex items-center gap-3">
        <Button disabled={busy} type="submit">
          {session.note ? "Update note" : "Save note"}
        </Button>
        {session.note && (
          <p className="text-muted-foreground text-xs" role="status">
            Saved by {session.note.savedByName} on{" "}
            {savedAt.format(session.note.savedAt)}
          </p>
        )}
      </div>
    </form>
  );
}

function SessionRow({
  projectId,
  session,
  questions,
  open,
  onToggle,
}: {
  projectId: Id<"projects">;
  session: Session;
  questions: Question[];
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <li>
      <Card size="sm">
        <CardContent className="space-y-3">
          <button
            aria-expanded={open}
            className="flex w-full flex-wrap items-center gap-2 text-left"
            onClick={onToggle}
            type="button"
          >
            <span className="text-muted-foreground w-6 text-sm">
              {session.number}
            </span>
            <span className="min-w-40 flex-1 text-sm font-medium">
              {session.title}
            </span>
            {session.note ? (
              <span className="text-success flex items-center gap-1 text-xs">
                <IconCircleCheck aria-hidden className="size-4" />
                Note saved
              </span>
            ) : (
              <Badge variant="secondary">No note yet</Badge>
            )}
          </button>
          {open && (
            <div className="space-y-5 border-t pt-3">
              {session.coachContent && (
                <section aria-label="For coaches" className="space-y-2">
                  <h3 className="text-sm font-semibold">For coaches</h3>
                  <SessionContent content={session.coachContent} />
                </section>
              )}
              {session.sharedContent && (
                <section
                  aria-label="Shared with the team"
                  className="space-y-2"
                >
                  <h3 className="text-sm font-semibold">
                    Shared with the team
                  </h3>
                  <SessionContent content={session.sharedContent} />
                </section>
              )}
              {!session.coachContent && !session.sharedContent && (
                <p className="text-muted-foreground text-sm">
                  Nothing has been added to this session yet.
                </p>
              )}
              <section aria-label="Your note" className="space-y-2">
                <h3 className="text-sm font-semibold">
                  Your note for your team
                </h3>
                <NoteForm
                  projectId={projectId}
                  questions={questions}
                  session={session}
                />
              </section>
            </div>
          )}
        </CardContent>
      </Card>
    </li>
  );
}

/**
 * The program's full list of sessions for a coach: what is for coaches and what
 * is shared, and a note to write for their team after each one.
 */
export function CoachSessions({ projectId }: { projectId: Id<"projects"> }) {
  const data = useQuery(api.mentorPortal.programSessions.mySessions, {
    projectId,
  });
  const [openId, setOpenId] = useState<string | null>(null);
  if (!data) return <Skeleton className="h-32 w-full" />;
  if (data.sessions.length === 0) {
    return (
      <EmptyState>
        Your program has not set up its {data.labels.sessions.toLowerCase()}{" "}
        yet.
      </EmptyState>
    );
  }
  return (
    <ol aria-label={data.labels.sessions} className="space-y-2">
      {data.sessions.map((session) => (
        <SessionRow
          key={session.id}
          onToggle={() => setOpenId(openId === session.id ? null : session.id)}
          open={openId === session.id}
          projectId={projectId}
          questions={data.questions}
          session={session}
        />
      ))}
    </ol>
  );
}
