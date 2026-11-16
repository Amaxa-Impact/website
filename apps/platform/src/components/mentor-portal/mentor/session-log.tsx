"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { toast } from "sonner";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button } from "@amaxa/ui/button";
import { Checkbox } from "@amaxa/ui/checkbox";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Textarea } from "@amaxa/ui/textarea";

import { errorText, formatDay, NoAccess, usePortal, useToday } from "../shared";

type Form = NonNullable<
  ReturnType<typeof useQuery<typeof api.mentorPortal.logs.form>>
>;
type Attendance = "held" | "missed" | "rescheduled";

const ATTENDANCE: { value: Attendance; label: string }[] = [
  { value: "held", label: "Held" },
  { value: "missed", label: "Missed" },
  { value: "rescheduled", label: "Rescheduled" },
];

const SUBMIT_TIMEOUT_MS = 15_000;

interface Draft {
  date: string;
  attendance: Attendance | "";
  absent: string[];
  topics: string;
  notes: string;
  flagged: boolean;
  followUpNote: string;
  answers: Record<string, string>;
}

function readDraft(key: string): Draft | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

function writeDraft(key: string, draft: Draft | null) {
  try {
    if (draft) window.localStorage.setItem(key, JSON.stringify(draft));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage can be blocked; the form still works without a saved draft.
  }
}

function initialDraft(form: Form, today: string): Draft {
  const { log } = form;
  return {
    date:
      log?.date ?? (form.scheduledDate <= today ? form.scheduledDate : today),
    attendance: log?.attendance ?? "",
    absent: (log?.memberAttendance ?? [])
      .filter((m) => !m.present)
      .map((m) => m.participantId),
    topics: log?.topics ?? form.suggestedTopics,
    notes: log?.notes ?? "",
    flagged: form.followUpNote !== "",
    followUpNote: form.followUpNote,
    answers: Object.fromEntries(
      (log?.answers ?? []).map((a) => [a.questionId, a.value]),
    ),
  };
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("timeout")), SUBMIT_TIMEOUT_MS);
    }),
  ]);
}

function LogForm({
  form,
  sessionId,
}: {
  form: Form;
  sessionId: Id<"mentorAssignmentSessions">;
}) {
  const { projectId, base } = usePortal();
  const router = useRouter();
  const today = useToday();
  const submit = useMutation(api.mentorPortal.logs.submit);
  const draftKey = `mentor-log-draft:${sessionId}`;
  const [draft, setDraft] = useState<Draft>(
    () => readDraft(draftKey) ?? initialDraft(form, today),
  );
  const [openedAt] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = form.log !== null && !form.log.canEdit;

  useEffect(() => {
    writeDraft(draftKey, draft);
  }, [draft, draftKey]);

  const update = (patch: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const isGroup = form.subject.kind === "group";
  const showMembers = isGroup && draft.attendance === "held";

  const send = async () => {
    if (draft.attendance === "") {
      setError("Choose whether the session was held, missed or rescheduled.");
      return;
    }
    if (draft.flagged && draft.followUpNote.trim() === "") {
      setError("Say briefly what staff should follow up on.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await withTimeout(
        submit({
          projectId,
          sessionId,
          date: draft.date,
          attendance: draft.attendance,
          ...(isGroup && draft.attendance === "held"
            ? {
                memberAttendance: form.subject.members.map((m) => ({
                  participantId: m.id,
                  present: !draft.absent.includes(m.id),
                })),
              }
            : {}),
          topics: draft.topics,
          notes: draft.notes,
          followUpNote: draft.flagged ? draft.followUpNote : "",
          answers: Object.entries(draft.answers).map(([questionId, value]) => ({
            questionId,
            value,
          })),
          openedAt,
        }),
      );
      writeDraft(draftKey, null);
      toast.success("Session logged");
      router.push(base);
    } catch (e) {
      // Only a real rule failure names the problem; the draft stays either way.
      setError(
        e instanceof ConvexError
          ? errorText(e)
          : "Couldn't save your log. Your answers are kept on this device, so you can try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <header>
        <h1 className="text-2xl font-bold">Log session {form.sessionNumber}</h1>
        <p className="text-muted-foreground text-sm">
          {form.subject.name} · {form.guideTitle} ·{" "}
          {formatDay(form.scheduledDate)}
        </p>
      </header>

      <fieldset className="space-y-1.5" disabled={locked}>
        <legend className="text-sm font-medium">Did the session happen?</legend>
        <div className="flex flex-wrap gap-2">
          {ATTENDANCE.map((option) => (
            <label
              className="has-checked:bg-primary has-checked:text-primary-foreground has-checked:border-primary has-focus-visible:ring-ring/50 cursor-pointer rounded-full border px-4 py-1.5 text-sm font-semibold has-focus-visible:ring-[3px]"
              key={option.value}
            >
              <input
                checked={draft.attendance === option.value}
                className="sr-only"
                name="attendance"
                onChange={() => update({ attendance: option.value })}
                type="radio"
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>

      {showMembers && (
        <fieldset className="space-y-1.5" disabled={locked}>
          <legend className="text-sm font-medium">Who attended?</legend>
          {form.subject.members.map((member) => {
            const id = `member-${member.id}`;
            return (
              <div className="flex items-center gap-2" key={member.id}>
                <Checkbox
                  checked={!draft.absent.includes(member.id)}
                  disabled={locked}
                  id={id}
                  onCheckedChange={(present) =>
                    update({
                      absent: present
                        ? draft.absent.filter((a) => a !== member.id)
                        : [...draft.absent, member.id],
                    })
                  }
                />
                <Label htmlFor={id}>{member.label}</Label>
              </div>
            );
          })}
        </fieldset>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="log-date">Date</Label>
        <Input
          disabled={locked}
          id="log-date"
          onChange={(e) => update({ date: e.target.value })}
          required
          type="date"
          value={draft.date}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="log-topics">Topics covered</Label>
        <Textarea
          disabled={locked}
          id="log-topics"
          onChange={(e) => update({ topics: e.target.value })}
          value={draft.topics}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="log-notes">Notes</Label>
        <Textarea
          disabled={locked}
          id="log-notes"
          onChange={(e) => update({ notes: e.target.value })}
          placeholder="What came up? (optional)"
          value={draft.notes}
        />
      </div>

      {form.questions.map((question) => {
        const id = `question-${question.id}`;
        const value = draft.answers[question.id] ?? "";
        const setValue = (next: string) =>
          update({ answers: { ...draft.answers, [question.id]: next } });
        if (question.kind === "short_text" || question.kind === "long_text") {
          const Field = question.kind === "short_text" ? Input : Textarea;
          return (
            <div className="space-y-1.5" key={question.id}>
              <Label htmlFor={id}>{question.label}</Label>
              <Field
                disabled={locked}
                id={id}
                onChange={(
                  e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>,
                ) => setValue(e.target.value)}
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
          <fieldset className="space-y-1.5" disabled={locked} key={question.id}>
            <legend className="text-sm font-medium">{question.label}</legend>
            <div className="flex flex-wrap gap-2">
              {options.map((option) => (
                <label
                  className="has-checked:bg-secondary has-checked:border-primary has-focus-visible:ring-ring/50 cursor-pointer rounded-full border px-3 py-1 text-sm has-focus-visible:ring-[3px]"
                  key={option}
                >
                  <input
                    checked={value === option}
                    className="sr-only"
                    name={id}
                    onChange={() => setValue(option)}
                    type="radio"
                  />
                  {option}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Checkbox
            checked={draft.flagged}
            disabled={locked || form.followUpResolved}
            id="log-flag"
            onCheckedChange={(checked) => update({ flagged: checked })}
          />
          <Label htmlFor="log-flag">Flag for staff follow-up</Label>
        </div>
        {draft.flagged && (
          <Textarea
            aria-label="What should staff follow up on?"
            disabled={locked || form.followUpResolved}
            onChange={(e) => update({ followUpNote: e.target.value })}
            placeholder="What should staff follow up on?"
            value={draft.followUpNote}
          />
        )}
        {form.followUpResolved && (
          <p className="text-muted-foreground text-xs">
            Staff have resolved this follow-up.
          </p>
        )}
      </div>

      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}

      {locked ? (
        <p className="text-muted-foreground text-sm">
          Logs can be edited for 7 days after they're submitted.
        </p>
      ) : (
        <div className="flex gap-2">
          <Button disabled={saving} type="submit">
            {saving ? "Saving…" : form.log ? "Save changes" : "Submit log"}
          </Button>
          <Link
            className="self-center text-sm underline"
            href={`${base}/assignments/${form.assignmentId}?week=${form.sessionNumber}`}
          >
            Back to guide
          </Link>
        </div>
      )}
    </form>
  );
}

export function SessionLog() {
  const { sessionId } = useParams<{
    sessionId: Id<"mentorAssignmentSessions">;
  }>();
  const { projectId, mentor } = usePortal();
  const form = useQuery(
    api.mentorPortal.logs.form,
    mentor ? { projectId, sessionId } : "skip",
  );
  if (!mentor) {
    return <NoAccess message="This page is for mentors." />;
  }
  if (form === undefined) {
    return <Skeleton className="h-96 w-full" />;
  }
  if (form === null) {
    return <NoAccess />;
  }
  return (
    <div className="mx-auto max-w-xl">
      <LogForm form={form} sessionId={sessionId} />
    </div>
  );
}
