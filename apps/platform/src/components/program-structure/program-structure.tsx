"use client";

import type {
  ContentForm,
  LogQuestionForm,
  QuestionKind,
} from "@/lib/program-structure-form";
import { useState } from "react";
import { Choice, EmptyState, notify } from "@/components/mentor-portal/shared";
import {
  contentToArgs,
  contentToForm,
  newQuestion,
  questionsToArgs,
  questionsToForm,
} from "@/lib/program-structure-form";
import { useMutation, useQuery } from "convex/react";

import type { Doc, Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { confirmDialog } from "@amaxa/ui/confirm-dialog";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Textarea } from "@amaxa/ui/textarea";

import { ContentFields } from "./content-fields";

type Unit = "days" | "weeks" | "months";
type Session = Doc<"programSessions"> & { logCount: number };

/**
 * Which half of the program's structure to show: "structure" is the length,
 * frequency, naming and post-session log; "sessions" is the list of sessions
 * and what is in each.
 */
export type StructurePart = "structure" | "sessions";

const UNITS = [
  { value: "days", label: "days" },
  { value: "weeks", label: "weeks" },
  { value: "months", label: "months" },
];
const KINDS: { value: QuestionKind; label: string }[] = [
  { value: "long_text", label: "Long answer" },
  { value: "short_text", label: "Short answer" },
  { value: "yes_no", label: "Yes or no" },
  { value: "single_choice", label: "Choose one" },
  { value: "scale", label: "Scale of 1 to 5" },
  { value: "member", label: "Team member (pick one)" },
  { value: "members", label: "Team members (pick several)" },
];

function SpanInput({
  label,
  prefix,
  value,
  unit,
  onChange,
}: {
  label: string;
  prefix?: string;
  value: string;
  unit: Unit;
  onChange: (value: string, unit: Unit) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`span-${label}`}>{label}</Label>
      <div className="flex items-center gap-2">
        {prefix && <span className="text-sm">{prefix}</span>}
        <Input
          className="w-20"
          id={`span-${label}`}
          min={1}
          onChange={(e) => onChange(e.target.value, unit)}
          type="number"
          value={value}
        />
        <Choice
          className="w-28"
          label={`${label} unit`}
          onChange={(next) => onChange(value, next as Unit)}
          options={UNITS}
          value={unit}
        />
      </div>
    </div>
  );
}

function SessionEditor({
  programId,
  session,
  sessionLabel,
  onDone,
}: {
  programId: Id<"programs">;
  session: Session;
  sessionLabel: string;
  onDone: () => void;
}) {
  const save = useMutation(api.programStructure.saveSession);
  const generateUploadUrl = useMutation(api.programStructure.generateUploadUrl);
  const logs = useQuery(api.programStructure.logs, {
    programId,
    sessionId: session._id,
  });
  const [title, setTitle] = useState(session.title);
  const [coach, setCoach] = useState<ContentForm>(
    contentToForm(session.coachContent),
  );
  const [shared, setShared] = useState<ContentForm>(
    contentToForm(session.sharedContent),
  );
  const [busy, setBusy] = useState(false);
  const upload = () => generateUploadUrl({ programId });

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          Edit {sessionLabel.toLowerCase()} {session.number}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void notify(
              save({
                programId,
                sessionId: session._id,
                title,
                coachContent: contentToArgs(coach),
                sharedContent: contentToArgs(shared),
              }),
              "Saved",
            ).then((ok) => {
              setBusy(false);
              if (ok) onDone();
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="structure-session-title">Title</Label>
            <Input
              id="structure-session-title"
              onChange={(e) => setTitle(e.target.value)}
              required
              value={title}
            />
          </div>
          <section className="space-y-3 border-t pt-4">
            <div>
              <h3 className="text-sm font-semibold">Coaches only</h3>
              <p className="text-muted-foreground text-xs">
                Facilitation notes and prep that only coaches see.
              </p>
            </div>
            <ContentFields
              generateUploadUrl={upload}
              name="coach"
              onBusy={setBusy}
              onChange={setCoach}
              value={coach}
            />
          </section>
          <section className="space-y-3 border-t pt-4">
            <div>
              <h3 className="text-sm font-semibold">Visible to everyone</h3>
              <p className="text-muted-foreground text-xs">
                What coaches and team members all see.
              </p>
            </div>
            <ContentFields
              generateUploadUrl={upload}
              name="shared"
              onBusy={setBusy}
              onChange={setShared}
              value={shared}
            />
          </section>
          {logs && logs.length > 0 && (
            <section className="space-y-2 border-t pt-4">
              <h3 className="text-sm font-semibold">Logs from coaches</h3>
              {logs.map((log) => (
                <div
                  className="rounded-lg border p-3 text-sm"
                  key={`${log.teamName}-${log.submittedByName}`}
                >
                  <p className="font-medium">
                    {log.teamName}
                    <span className="text-muted-foreground font-normal">
                      {" "}
                      · {log.submittedByName}
                    </span>
                  </p>
                  <dl className="mt-1 space-y-1">
                    {log.answers.map((a) => (
                      <div key={a.questionId}>
                        <dt className="text-muted-foreground text-xs">
                          {a.label}
                        </dt>
                        <dd className="whitespace-pre-wrap">{a.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </section>
          )}
          <div className="flex gap-2">
            <Button disabled={busy} type="submit">
              Save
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

function LogQuestions({
  programId,
  initial,
}: {
  programId: Id<"programs">;
  initial: LogQuestionForm[];
}) {
  const save = useMutation(api.programStructure.saveLogQuestions);
  const [questions, setQuestions] = useState(initial);
  const update = (id: string, patch: Partial<LogQuestionForm>) =>
    setQuestions(questions.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Post-session log</CardTitle>
        <p className="text-muted-foreground text-sm">
          What coaches submit after each session, for you to review: attendance,
          concerns, anything that needs follow-up. A team-member question lets
          them choose people from their team in a dropdown, instead of typing
          names.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {questions.length === 0 && (
          <p className="text-muted-foreground text-sm">
            No questions yet. Add the questions you want coaches to answer in
            their log.
          </p>
        )}
        {questions.map((q, i) => (
          <div className="space-y-2 rounded-lg border p-3" key={q.id}>
            <Input
              aria-label={`Log question ${i + 1}`}
              onChange={(e) => update(q.id, { label: e.target.value })}
              placeholder="Question"
              value={q.label}
            />
            <Choice
              className="w-48"
              label={`Kind of log question ${i + 1}`}
              onChange={(kind) => update(q.id, { kind: kind as QuestionKind })}
              options={KINDS}
              value={q.kind}
            />
            {q.kind === "single_choice" && (
              <Textarea
                aria-label={`Choices for log question ${i + 1}, one per line`}
                onChange={(e) => update(q.id, { options: e.target.value })}
                placeholder="Choices, one per line"
                value={q.options}
              />
            )}
            <Button
              onClick={() =>
                setQuestions(questions.filter((x) => x.id !== q.id))
              }
              size="sm"
              type="button"
              variant="ghost"
            >
              Remove question
            </Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Button
            onClick={() => setQuestions([...questions, newQuestion()])}
            size="sm"
            type="button"
            variant="outline"
          >
            Add a question
          </Button>
          <Button
            onClick={() =>
              void notify(
                save({ programId, questions: questionsToArgs(questions) }),
                "Questions saved",
              )
            }
            size="sm"
            type="button"
          >
            Save questions
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * A program's structure: how long it runs and how often it meets, the numbered
 * sessions that makes, what is in each (for coaches only, and for everyone),
 * and the questions in the log coaches submit after each one.
 */
function StructureBody({
  part,
  programId,
  structure,
  sessions,
}: {
  part: StructurePart;
  programId: Id<"programs">;
  structure: Doc<"programs">["structure"] | null;
  sessions: Session[];
}) {
  const save = useMutation(api.programStructure.save);
  const [length, setLength] = useState({
    value: String(structure?.length.value ?? 12),
    unit: (structure?.length.unit ?? "weeks") as Unit,
  });
  const [frequency, setFrequency] = useState({
    value: String(structure?.frequency.value ?? 1),
    unit: (structure?.frequency.unit ?? "weeks") as Unit,
  });
  const [singular, setSingular] = useState(
    structure?.sessionLabel ?? "Session",
  );
  const [plural, setPlural] = useState(structure?.sessionsLabel ?? "Sessions");
  const [editing, setEditing] = useState<Id<"programSessions"> | null>(null);

  const lengthValue = Number(length.value);
  const frequencyValue = Number(frequency.value);
  const valid =
    Number.isInteger(lengthValue) &&
    lengthValue >= 1 &&
    Number.isInteger(frequencyValue) &&
    frequencyValue >= 1;
  const preview = useQuery(
    api.programStructure.preview,
    valid
      ? {
          programId,
          length: { value: lengthValue, unit: length.unit },
          frequency: { value: frequencyValue, unit: frequency.unit },
        }
      : "skip",
  );

  const label = structure?.sessionLabel ?? "Session";
  const submit = (confirmRemoval: boolean) =>
    void notify(
      save({
        programId,
        length: { value: lengthValue, unit: length.unit },
        frequency: { value: frequencyValue, unit: frequency.unit },
        sessionLabel: singular,
        sessionsLabel: plural,
        ...(confirmRemoval ? { confirmRemoval: true } : {}),
      }).then((result) => {
        setEditing(null);
        return result;
      }),
      structure ? "Updated" : "Created",
    );

  const onSave = () => {
    if (preview && preview.removingWithContent > 0) {
      confirmDialog({
        title: `Remove ${preview.removing} ${plural.toLowerCase()}`,
        description: `${preview.removingWithContent} of the ${plural.toLowerCase()} that would be removed have content. Are you sure? This cannot be reversed.`,
        confirmText: "Remove",
        cancelText: "Cancel",
        variant: "destructive",
        onConfirm: () => submit(true),
      });
      return;
    }
    submit(false);
  };

  const current = sessions.find((s) => s._id === editing);

  return (
    <section
      aria-label={
        part === "structure" ? "Program structure" : "Session content"
      }
      className="space-y-4"
    >
      {part === "structure" && (
        <>
          <div>
            <h2 className="text-lg font-semibold">Program Structure</h2>
            <p className="text-muted-foreground text-sm">
              How long the program runs and how often it meets. This makes the
              list of {plural.toLowerCase()}.
            </p>
          </div>

          <Card>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-6">
                <SpanInput
                  label="Length of program"
                  onChange={(value, unit) => setLength({ value, unit })}
                  unit={length.unit}
                  value={length.value}
                />
                <SpanInput
                  label="How often it meets"
                  onChange={(value, unit) => setFrequency({ value, unit })}
                  prefix="Every"
                  unit={frequency.unit}
                  value={frequency.value}
                />
              </div>
              <div className="flex flex-wrap gap-6">
                <div className="space-y-1.5">
                  <Label htmlFor="structure-singular">
                    One session is called
                  </Label>
                  <Input
                    className="w-40"
                    id="structure-singular"
                    onChange={(e) => setSingular(e.target.value)}
                    value={singular}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="structure-plural">Many are called</Label>
                  <Input
                    className="w-40"
                    id="structure-plural"
                    onChange={(e) => setPlural(e.target.value)}
                    value={plural}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm" role="status">
                  {!valid
                    ? "Enter whole numbers of 1 or more."
                    : preview
                      ? `That makes ${preview.count} ${(preview.count === 1 ? singular : plural).toLowerCase()}${
                          preview.removing > 0
                            ? `, removing ${preview.removing}${
                                preview.removingWithContent > 0
                                  ? ` (${preview.removingWithContent} with content)`
                                  : ""
                              }`
                            : ""
                        }.`
                      : ""}
                </p>
                <Button
                  disabled={!valid || !preview}
                  onClick={onSave}
                  type="button"
                >
                  {structure
                    ? `Update ${plural.toLowerCase()}`
                    : `Create ${plural.toLowerCase()}`}
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {part === "sessions" && !structure && (
        <EmptyState>
          Set up the program structure first, then its {plural.toLowerCase()}{" "}
          appear here.
        </EmptyState>
      )}

      {part === "sessions" && structure && (
        <>
          {current ? (
            <SessionEditor
              key={current._id}
              onDone={() => setEditing(null)}
              programId={programId}
              session={current}
              sessionLabel={label}
            />
          ) : null}
          {sessions.length === 0 ? (
            <EmptyState>No {plural.toLowerCase()} yet.</EmptyState>
          ) : (
            <ol className="space-y-2">
              {sessions.map((s) =>
                s._id === editing ? null : (
                  <li
                    className="bg-card flex flex-wrap items-center gap-2 rounded-xl border p-3"
                    key={s._id}
                  >
                    <span className="text-muted-foreground w-6 text-sm">
                      {s.number}
                    </span>
                    <button
                      className="min-w-40 flex-1 text-left text-sm font-medium hover:underline"
                      onClick={() => setEditing(s._id)}
                      type="button"
                    >
                      {s.title}
                    </button>
                    <Badge variant={s.coachContent ? "default" : "secondary"}>
                      Coaches: {s.coachContent ? "has content" : "empty"}
                    </Badge>
                    <Badge variant={s.sharedContent ? "default" : "secondary"}>
                      Everyone: {s.sharedContent ? "has content" : "empty"}
                    </Badge>
                    <Badge variant={s.logCount > 0 ? "default" : "secondary"}>
                      Logs: {s.logCount}
                    </Badge>
                    <Button
                      onClick={() => setEditing(s._id)}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      Edit
                    </Button>
                  </li>
                ),
              )}
            </ol>
          )}
        </>
      )}

      {part === "structure" && structure && (
        <>
          <LogQuestions
            initial={questionsToForm(structure.logQuestions)}
            key={JSON.stringify(structure.logQuestions ?? [])}
            programId={programId}
          />
        </>
      )}
    </section>
  );
}

/**
 * A program's structure: how long it runs and how often it meets, the numbered
 * sessions that makes, what is in each (for coaches only, and for everyone),
 * and the questions in the log coaches submit after each one.
 */
export function ProgramStructure({
  part,
  programId,
}: {
  part: StructurePart;
  programId: Id<"programs">;
}) {
  const data = useQuery(api.programStructure.get, { programId });
  if (!data) return <Skeleton className="h-48 w-full" />;
  return (
    <StructureBody
      part={part}
      // Start again from what is saved whenever it changes.
      key={JSON.stringify(data.structure)}
      programId={programId}
      sessions={data.sessions}
      structure={data.structure}
    />
  );
}
