"use client";

import { useState } from "react";
import {
  Choice,
  EmptyState,
  errorText,
  FormError,
} from "@/components/mentor-portal/shared";
import { IconCircleCheck, IconPlus, IconX } from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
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
type TeamMember = Data["teamMembers"][number];

const submittedOn = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
});

/** What a log answer is while the coach fills it in: text, or people chosen. */
interface Answer {
  value: string;
  userIds: string[];
}

const NO_ONE = "none";

function PeoplePicker({
  question,
  teamMembers,
  chosen,
  onChange,
}: {
  question: Question;
  teamMembers: TeamMember[];
  chosen: string[];
  onChange: (userIds: string[]) => void;
}) {
  const nameOf = (id: string) =>
    teamMembers.find((m) => m.userId === id)?.name ?? id;
  const several = question.kind === "members";

  if (teamMembers.length === 0) {
    return (
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{question.label}</p>
        <p className="text-muted-foreground text-sm">
          There are no team members to choose from yet.
        </p>
      </div>
    );
  }
  if (!several) {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`log-${question.id}`}>{question.label}</Label>
        <Choice
          className="w-64"
          id={`log-${question.id}`}
          onChange={(id) => onChange(id === NO_ONE ? [] : [id])}
          options={[
            { value: NO_ONE, label: "No one" },
            ...teamMembers.map((m) => ({ value: m.userId, label: m.name })),
          ]}
          value={chosen[0] ?? NO_ONE}
        />
      </div>
    );
  }
  const remaining = teamMembers.filter((m) => !chosen.includes(m.userId));
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`log-${question.id}`}>{question.label}</Label>
      {chosen.length > 0 && (
        <ul
          aria-label={`Chosen for ${question.label}`}
          className="flex flex-wrap gap-2"
        >
          {chosen.map((id) => (
            <li
              className="bg-secondary flex items-center gap-1 rounded-full py-0.5 pr-1 pl-3 text-sm"
              key={id}
            >
              {nameOf(id)}
              <Button
                aria-label={`Remove ${nameOf(id)}`}
                onClick={() => onChange(chosen.filter((x) => x !== id))}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <IconX />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {remaining.length > 0 && (
        <Choice
          className="w-64"
          id={`log-${question.id}`}
          onChange={(id) => onChange([...chosen, id])}
          options={remaining.map((m) => ({ value: m.userId, label: m.name }))}
          placeholder={
            chosen.length === 0 ? "Choose people" : "Add another person"
          }
          value=""
        />
      )}
    </div>
  );
}

function Field({
  question,
  teamMembers,
  answer,
  onChange,
}: {
  question: Question;
  teamMembers: TeamMember[];
  answer: Answer;
  onChange: (answer: Answer) => void;
}) {
  const id = `log-${question.id}`;
  const setValue = (value: string) => onChange({ ...answer, value });
  switch (question.kind) {
    case "member":
    case "members":
      return (
        <PeoplePicker
          chosen={answer.userIds}
          onChange={(userIds) => onChange({ ...answer, userIds })}
          question={question}
          teamMembers={teamMembers}
        />
      );
    case "long_text":
      return (
        <div className="space-y-1.5">
          <Label htmlFor={id}>{question.label}</Label>
          <Textarea
            id={id}
            onChange={(e) => setValue(e.target.value)}
            rows={4}
            value={answer.value}
          />
        </div>
      );
    case "short_text":
      return (
        <div className="space-y-1.5">
          <Label htmlFor={id}>{question.label}</Label>
          <Input
            id={id}
            onChange={(e) => setValue(e.target.value)}
            value={answer.value}
          />
        </div>
      );
    default: {
      const options =
        question.kind === "scale"
          ? ["1", "2", "3", "4", "5"]
          : question.kind === "yes_no"
            ? ["Yes", "No"]
            : (question.options ?? []);
      return (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">{question.label}</legend>
          <div className="flex flex-wrap gap-2">
            {options.map((option) => (
              <Button
                aria-pressed={answer.value === option}
                key={option}
                onClick={() => setValue(answer.value === option ? "" : option)}
                size="sm"
                type="button"
                variant={answer.value === option ? "default" : "outline"}
              >
                {option}
              </Button>
            ))}
          </div>
        </fieldset>
      );
    }
  }
}

function LogForm({
  projectId,
  session,
  questions,
  teamMembers,
}: {
  projectId: Id<"projects">;
  session: Session;
  questions: Question[];
  teamMembers: TeamMember[];
}) {
  const submit = useMutation(api.mentorPortal.programSessions.submitLog);
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(
      (session.log?.answers ?? []).map((a) => [
        a.questionId,
        { value: a.value, userIds: a.userIds ?? [] },
      ]),
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (questions.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        The program admin has not set the log questions yet.
      </p>
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        submit({
          projectId,
          sessionId: session.id,
          answers: questions.map((q) => {
            const answer = answers[q.id];
            return q.kind === "member" || q.kind === "members"
              ? { questionId: q.id, userIds: answer?.userIds ?? [] }
              : { questionId: q.id, value: answer?.value ?? "" };
          }),
        })
          .catch((err: unknown) => setError(errorText(err)))
          .finally(() => setBusy(false));
      }}
    >
      {questions.map((q) => (
        <Field
          answer={answers[q.id] ?? { value: "", userIds: [] }}
          key={q.id}
          onChange={(answer) =>
            setAnswers((current) => ({ ...current, [q.id]: answer }))
          }
          question={q}
          teamMembers={teamMembers}
        />
      ))}
      <FormError message={error} />
      <div className="flex items-center gap-3">
        <Button disabled={busy} type="submit">
          {session.log ? "Update log" : "Submit log"}
        </Button>
        {session.log && (
          <p className="text-muted-foreground text-xs" role="status">
            Submitted on {submittedOn.format(session.log.submittedAt)}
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
  teamMembers,
  open,
  onToggle,
}: {
  projectId: Id<"projects">;
  session: Session;
  questions: Question[];
  teamMembers: TeamMember[];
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
            {session.log ? (
              <span className="text-success flex items-center gap-1 text-xs">
                <IconCircleCheck aria-hidden className="size-4" />
                Log submitted
              </span>
            ) : (
              <span className="text-primary flex items-center gap-1 text-sm font-medium">
                <IconPlus aria-hidden className="size-4" />
                Submit session log
              </span>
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
              <section aria-label="Post-session log" className="space-y-2">
                <h3 className="text-sm font-semibold">Post-session log</h3>
                <p className="text-muted-foreground text-xs">
                  For the program admin to review. Flag anything that needs
                  follow-up, such as attendance or a student who needs support.
                </p>
                <LogForm
                  projectId={projectId}
                  questions={questions}
                  session={session}
                  teamMembers={teamMembers}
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
 * is shared, and a post-session log to submit after each one.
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
          teamMembers={data.teamMembers}
        />
      ))}
    </ol>
  );
}
