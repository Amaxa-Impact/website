"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  IconArrowDown,
  IconArrowUp,
  IconCircleCheck,
  IconExternalLink,
  IconLock,
} from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Badge } from "@amaxa/ui/badge";
import { Button, buttonVariants } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Checkbox } from "@amaxa/ui/checkbox";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Textarea } from "@amaxa/ui/textarea";

import {
  errorText,
  formatDay,
  FormError,
  NoAccess,
  RichText,
  uploadFile,
  usePortal,
} from "../shared";
import { TrainingHome } from "./training-home";

/** The Training page: the same hub mentors see as their team's Home. */
export function OnboardingChecklist() {
  const { projectId, base, mentor } = usePortal();
  if (!mentor) {
    return <NoAccess message="This page is for mentors." />;
  }
  return <TrainingHome base={base} projectId={projectId} />;
}

function ExternalLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      className={buttonVariants({ variant: "outline", size: "sm" })}
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      {label}
      <IconExternalLink aria-hidden className="size-3.5" />
    </a>
  );
}

type Module = NonNullable<
  ReturnType<typeof useQuery<typeof api.mentorPortal.onboarding.getModule>>
>;
type Question = Module["quiz"][number];
type Answer = number | number[];
interface CheckResult {
  score: number;
  total: number;
  passed: boolean;
  completed: boolean;
  results: { correct: boolean; explanation?: string | undefined }[];
  answerKey?: Answer[] | undefined;
}

const dateTime = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
});

function describeKey(question: Question, key: Answer): string {
  const text = (index: number) => {
    // `options` may be shuffled; find the text by its original index.
    const at = question.optionIndexes.indexOf(index);
    return question.options[at] ?? "";
  };
  return Array.isArray(key)
    ? key.map(text).join(question.type === "order" ? " → " : ", ")
    : text(key);
}

function QuestionBlock({
  index,
  question,
  answer,
  order,
  onAnswer,
  onOrder,
  result,
  answerKey,
}: {
  index: number;
  question: Question;
  answer: Answer | undefined;
  order: number[];
  onAnswer: (answer: Answer) => void;
  onOrder: (order: number[]) => void;
  result: CheckResult["results"][number] | undefined;
  answerKey: Answer | undefined;
}) {
  const textOf = (original: number) =>
    question.options[question.optionIndexes.indexOf(original)] ?? "";
  const move = (position: number, delta: number) => {
    const next = [...order];
    const [item] = next.splice(position, 1);
    if (item === undefined) return;
    next.splice(position + delta, 0, item);
    onOrder(next);
  };
  return (
    <fieldset className="space-y-2">
      {question.scenario && (
        <p className="bg-muted/50 rounded-lg p-3 text-sm italic">
          {question.scenario}
        </p>
      )}
      <legend className="text-sm font-medium">{question.question}</legend>
      {question.type === "single" &&
        question.options.map((option, oi) => (
          <label className="flex items-center gap-2 text-sm" key={option}>
            <input
              checked={answer === question.optionIndexes[oi]}
              name={`question-${index}`}
              onChange={() => onAnswer(question.optionIndexes[oi] ?? oi)}
              type="radio"
            />
            {option}
          </label>
        ))}
      {question.type === "multi" && (
        <>
          <p className="text-muted-foreground text-xs">
            Choose every answer that applies.
          </p>
          {question.options.map((option, oi) => {
            const original = question.optionIndexes[oi] ?? oi;
            const chosen = Array.isArray(answer) ? answer : [];
            const id = `q${index}-${original}`;
            return (
              <div className="flex items-center gap-2" key={option}>
                <Checkbox
                  checked={chosen.includes(original)}
                  id={id}
                  onCheckedChange={(on) =>
                    onAnswer(
                      on
                        ? [...chosen, original]
                        : chosen.filter((c) => c !== original),
                    )
                  }
                />
                <Label className="font-normal" htmlFor={id}>
                  {option}
                </Label>
              </div>
            );
          })}
        </>
      )}
      {question.type === "order" && (
        <>
          <p className="text-muted-foreground text-xs">
            Put these in the right order, first at the top.
          </p>
          <ol className="space-y-1">
            {order.map((original, position) => (
              <li
                className="bg-card flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm"
                key={original}
              >
                <span className="text-muted-foreground w-5">
                  {position + 1}.
                </span>
                <span className="flex-1">{textOf(original)}</span>
                <Button
                  aria-label={`Move ${textOf(original)} up`}
                  disabled={position === 0}
                  onClick={() => move(position, -1)}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <IconArrowUp />
                </Button>
                <Button
                  aria-label={`Move ${textOf(original)} down`}
                  disabled={position === order.length - 1}
                  onClick={() => move(position, 1)}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <IconArrowDown />
                </Button>
              </li>
            ))}
          </ol>
        </>
      )}
      {result && (
        <div className="text-sm" role="status">
          <p className={result.correct ? "text-success" : "text-destructive"}>
            {result.correct ? "Correct" : "Not quite"}
          </p>
          {result.explanation && (
            <p className="text-muted-foreground">{result.explanation}</p>
          )}
          {!result.correct && answerKey !== undefined && (
            <p>
              The right answer:{" "}
              <strong>{describeKey(question, answerKey)}</strong>
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}

function Check({
  mod,
  projectId,
  moduleId,
  run,
  busy,
}: {
  mod: Module;
  projectId: Id<"projects">;
  moduleId: Id<"mentorOnboardingModules">;
  run: (action: () => Promise<unknown>) => Promise<void>;
  busy: boolean;
}) {
  const submitCheck = useMutation(api.mentorPortal.onboarding.submitCheck);
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [orders, setOrders] = useState<Record<number, number[]>>({});
  const [result, setResult] = useState<CheckResult | null>(null);

  const orderFor = (qi: number, q: Question) => orders[qi] ?? q.optionIndexes;
  const answered = mod.quiz.every((q, qi) => {
    if (q.type === "order") return true;
    const a = answers[qi];
    return q.type === "multi"
      ? Array.isArray(a) && a.length > 0
      : a !== undefined;
  });

  return (
    <Card>
      <CardContent className="space-y-4">
        <h2 className="font-semibold">Quick check</h2>
        {mod.passMarkPercent !== null && (
          <p className="text-muted-foreground text-sm">
            You need {mod.passMarkPercent}% to pass. You can try again.
          </p>
        )}
        {mod.quiz.map((q, qi) => (
          <QuestionBlock
            answer={answers[qi]}
            answerKey={result?.answerKey?.[qi]}
            index={qi}
            key={q.question}
            onAnswer={(a) => setAnswers((c) => ({ ...c, [qi]: a }))}
            onOrder={(o) => setOrders((c) => ({ ...c, [qi]: o }))}
            order={orderFor(qi, q)}
            question={q}
            result={result?.results[qi]}
          />
        ))}
        {result && (
          <p
            className={`text-sm font-medium ${result.passed ? "text-success" : "text-destructive"}`}
            role="status"
          >
            You scored {result.score} out of {result.total}.{" "}
            {result.passed
              ? "Passed."
              : `Not passed yet${mod.passMarkPercent !== null ? ` (${mod.passMarkPercent}% needed)` : ""}. Try again.`}
          </p>
        )}
        {!result && mod.quizScore !== null && (
          <p className="text-sm font-medium" role="status">
            Your best score: {mod.quizScore} out of {mod.quizTotal}
          </p>
        )}
        <Button
          disabled={busy || !answered}
          onClick={() =>
            void run(async () => {
              const outcome = await submitCheck({
                projectId,
                moduleId,
                answers: mod.quiz.map((q, qi) =>
                  q.type === "order" ? orderFor(qi, q) : (answers[qi] ?? -1),
                ),
              });
              setResult(outcome);
            })
          }
          type="button"
        >
          {result ? "Submit again" : "Submit answers"}
        </Button>
      </CardContent>
    </Card>
  );
}

function Homework({
  mod,
  projectId,
  moduleId,
  run,
  busy,
}: {
  mod: Module;
  projectId: Id<"projects">;
  moduleId: Id<"mentorOnboardingModules">;
  run: (action: () => Promise<unknown>) => Promise<void>;
  busy: boolean;
}) {
  const submit = useMutation(api.mentorPortal.onboarding.submitHomework);
  const uploadUrl = useMutation(
    api.mentorPortal.onboarding.generateSubmissionUploadUrl,
  );
  const [text, setText] = useState(mod.submission?.text ?? "");
  const [url, setUrl] = useState(mod.submission?.url ?? "");
  const [file, setFile] = useState<File | null>(null);
  const assignment = mod.assignment;
  if (!assignment) return null;
  const sent = mod.submission;
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Homework</h2>
          {sent?.status === "submitted" && (
            <Badge variant="secondary">Handed in</Badge>
          )}
          {sent?.status === "reviewed" && <Badge>Approved</Badge>}
          {sent?.status === "needs_changes" && (
            <Badge variant="destructive">Changes asked for</Badge>
          )}
        </div>
        <RichText text={assignment.instructions} />
        {sent?.feedback && (
          <p className="bg-muted/50 rounded-lg p-3 text-sm">
            <span className="font-medium">Feedback: </span>
            {sent.feedback}
          </p>
        )}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              if (assignment.kind === "file") {
                if (!file) return;
                const storageId = await uploadFile(file, () =>
                  uploadUrl({ projectId }),
                );
                await submit({
                  projectId,
                  moduleId,
                  storageId,
                  fileName: file.name,
                });
                setFile(null);
              } else {
                await submit({
                  projectId,
                  moduleId,
                  ...(assignment.kind === "text" ? { text } : { url }),
                });
              }
            });
          }}
        >
          {assignment.kind === "text" && (
            <div className="space-y-1">
              <Label htmlFor="homework-text">Your answer</Label>
              <Textarea
                id="homework-text"
                onChange={(e) => setText(e.target.value)}
                rows={5}
                value={text}
              />
            </div>
          )}
          {assignment.kind === "link" && (
            <div className="space-y-1">
              <Label htmlFor="homework-link">Link to your work</Label>
              <Input
                id="homework-link"
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://"
                type="url"
                value={url}
              />
            </div>
          )}
          {assignment.kind === "file" && (
            <div className="space-y-1">
              <Label htmlFor="homework-file">Your file</Label>
              {sent?.fileUrl && (
                <p className="text-sm">
                  Handed in:{" "}
                  <a
                    className="text-primary underline"
                    href={sent.fileUrl}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {sent.fileName ?? "file"}
                  </a>
                </p>
              )}
              <Input
                id="homework-file"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                type="file"
              />
            </div>
          )}
          <Button disabled={busy} type="submit">
            {sent ? "Hand in again" : "Hand in"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function PolicyBlock({
  policy,
  projectId,
  run,
  busy,
}: {
  policy: Module["policies"][number];
  projectId: Id<"projects">;
  run: (action: () => Promise<unknown>) => Promise<void>;
  busy: boolean;
}) {
  const acknowledge = useMutation(api.mentorPortal.policies.acknowledge);
  const [name, setName] = useState("");
  return (
    <Card>
      <CardContent className="space-y-3">
        <h2 className="font-semibold">{policy.title}</h2>
        {!policy.acknowledged && policy.changeNote && (
          <p className="text-warning text-sm">
            This policy changed: {policy.changeNote}
          </p>
        )}
        <RichText text={policy.body} />
        {policy.acknowledged ? (
          <p className="text-success flex items-center gap-1.5 text-sm">
            <IconCircleCheck aria-hidden className="size-4" />
            Acknowledged
          </p>
        ) : (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() =>
                acknowledge({
                  projectId,
                  policyId: policy.id,
                  typedName: name,
                }),
              );
            }}
          >
            <div className="space-y-1">
              <Label htmlFor={`ack-${policy.id}`}>
                Type your name to acknowledge {policy.title}
              </Label>
              <Input
                id={`ack-${policy.id}`}
                onChange={(e) => setName(e.target.value)}
                value={name}
              />
            </div>
            <Button disabled={busy} type="submit">
              I acknowledge
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function SignOff({
  mod,
  projectId,
  moduleId,
  run,
  busy,
}: {
  mod: Module;
  projectId: Id<"projects">;
  moduleId: Id<"mentorOnboardingModules">;
  run: (action: () => Promise<unknown>) => Promise<void>;
  busy: boolean;
}) {
  const signOff = useMutation(api.mentorPortal.onboarding.signOff);
  const [name, setName] = useState("");
  if (!mod.signOffStatement) return null;
  return (
    <Card>
      <CardContent className="space-y-3">
        <h2 className="font-semibold">Sign-off</h2>
        <RichText text={mod.signOffStatement} />
        {mod.signedOff ? (
          <p className="text-success flex items-center gap-1.5 text-sm">
            <IconCircleCheck aria-hidden className="size-4" />
            Signed by {mod.signedOff.typedName} on{" "}
            {formatDay(
              new Date(mod.signedOff.signedAt).toISOString().slice(0, 10),
            )}
          </p>
        ) : (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => signOff({ projectId, moduleId, typedName: name }));
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="signoff-name">Type your name to sign</Label>
              <Input
                id="signoff-name"
                onChange={(e) => setName(e.target.value)}
                value={name}
              />
            </div>
            <Button disabled={busy} type="submit">
              Sign
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function Feedback({
  mod,
  projectId,
  moduleId,
  run,
  busy,
}: {
  mod: Module;
  projectId: Id<"projects">;
  moduleId: Id<"mentorOnboardingModules">;
  run: (action: () => Promise<unknown>) => Promise<void>;
  busy: boolean;
}) {
  const submit = useMutation(api.mentorPortal.onboarding.submitFeedback);
  const [rating, setRating] = useState(mod.feedback?.rating ?? 0);
  const [comment, setComment] = useState(mod.feedback?.comment ?? "");
  return (
    <Card>
      <CardContent className="space-y-3">
        <h2 className="font-semibold">How was this session?</h2>
        <div aria-label="Rating" className="flex gap-1" role="group">
          {[1, 2, 3, 4, 5].map((n) => (
            <Button
              aria-label={`${n} out of 5`}
              aria-pressed={rating === n}
              key={n}
              onClick={() => setRating(n)}
              size="sm"
              type="button"
              variant={rating === n ? "default" : "outline"}
            >
              {n}
            </Button>
          ))}
        </div>
        <Textarea
          aria-label="Comment (optional)"
          onChange={(e) => setComment(e.target.value)}
          placeholder="Anything to add? Comments are shared without your name."
          rows={2}
          value={comment}
        />
        <Button
          disabled={busy || rating === 0}
          onClick={() =>
            void run(() =>
              submit({
                projectId,
                moduleId,
                rating,
                ...(comment.trim() ? { comment } : {}),
              }),
            )
          }
          type="button"
          variant="outline"
        >
          {mod.feedback ? "Update feedback" : "Send feedback"}
        </Button>
        {mod.feedback && (
          <p className="text-muted-foreground text-xs" role="status">
            Thanks, your feedback was saved.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function ModuleView() {
  const { moduleId } = useParams<{ moduleId: Id<"mentorOnboardingModules"> }>();
  const { projectId, base, mentor } = usePortal();
  const mod = useQuery(
    api.mentorPortal.onboarding.getModule,
    mentor ? { projectId, moduleId } : "skip",
  );
  const markComplete = useMutation(api.mentorPortal.onboarding.markComplete);
  const markWatched = useMutation(
    api.mentorPortal.onboarding.markRecordingWatched,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!mentor) {
    return <NoAccess message="This page is for mentors." />;
  }
  if (mod === undefined) {
    return <Skeleton className="h-48 w-full" />;
  }
  if (mod === null) {
    return <NoAccess />;
  }

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const back = (
    <Link className="text-sm underline" href={`${base}/onboarding`}>
      Back to your training
    </Link>
  );

  if (mod.locked) {
    return (
      <>
        {back}
        <h1 className="text-2xl font-bold">{mod.title}</h1>
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <IconLock aria-hidden className="size-4" />
          Finish "{mod.blockedBy ?? "the previous session"}" first. This session
          opens when you have.
        </p>
      </>
    );
  }

  const hasCheck = mod.quiz.length > 0;
  const isLive = mod.kind === "live";
  const pending = mod.completedAt === null;

  return (
    <>
      {back}
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">{mod.title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {isLive && <Badge>Live session</Badge>}
          {!mod.required && <Badge variant="secondary">Optional</Badge>}
          {mod.estimatedMinutes !== null && (
            <span className="text-muted-foreground">
              About {mod.estimatedMinutes} min
            </span>
          )}
          {mod.dueDate !== null && pending && (
            <span
              className={
                mod.overdue ? "text-destructive" : "text-muted-foreground"
              }
            >
              {mod.overdue ? "Overdue · was due " : "Due "}
              {formatDay(mod.dueDate)}
            </span>
          )}
        </div>
      </header>

      {mod.live && (
        <Card>
          <CardContent className="space-y-2">
            <p className="text-sm font-medium">
              {dateTime.format(mod.live.startsAt)}
            </p>
            {mod.live.location && (
              <p className="text-muted-foreground text-sm">
                {mod.live.location}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {mod.live.joinUrl && (
                <ExternalLink
                  href={mod.live.joinUrl}
                  label="Join the session"
                />
              )}
              {mod.attendance.attended && (
                <span className="text-success flex items-center gap-1.5 text-sm">
                  <IconCircleCheck aria-hidden className="size-4" />
                  You were marked as attending
                </span>
              )}
            </div>
            {mod.videoUrl && mod.isRecording && !mod.attendance.attended && (
              <div className="flex flex-wrap items-center gap-2 border-t pt-2">
                <p className="text-sm">
                  Missed it? Watch the recording instead.
                </p>
                {mod.attendance.watchedRecording ? (
                  <span className="text-success text-sm">
                    You watched the recording
                  </span>
                ) : (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void run(() => markWatched({ projectId, moduleId }))
                    }
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    I watched the recording
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {mod.body && <RichText text={mod.body} />}
      {(mod.videoUrl ?? mod.fileUrl ?? mod.linkUrl) && (
        <div className="flex flex-wrap gap-2">
          {mod.videoUrl && (
            <ExternalLink
              href={mod.videoUrl}
              label={
                mod.isRecording ? "Watch the recording" : "Watch the video"
              }
            />
          )}
          {mod.fileUrl && (
            <ExternalLink
              href={mod.fileUrl}
              label={`Open ${mod.fileName ?? "file"}`}
            />
          )}
          {mod.linkUrl && <ExternalLink href={mod.linkUrl} label="Open link" />}
        </div>
      )}
      {mod.resources.length > 0 && (
        <section aria-label="Resources" className="space-y-2">
          <h2 className="text-sm font-semibold">Resources</h2>
          <div className="flex flex-wrap gap-2">
            {mod.resources.map((r) => (
              <ExternalLink href={r.url} key={r.url} label={r.label} />
            ))}
          </div>
        </section>
      )}

      {mod.policies.map((policy) => (
        <PolicyBlock
          busy={busy}
          key={policy.id}
          policy={policy}
          projectId={projectId}
          run={run}
        />
      ))}

      {hasCheck && (
        <Check
          busy={busy}
          mod={mod}
          moduleId={moduleId}
          projectId={projectId}
          run={run}
        />
      )}
      <Homework
        busy={busy}
        mod={mod}
        moduleId={moduleId}
        projectId={projectId}
        run={run}
      />
      <SignOff
        busy={busy}
        mod={mod}
        moduleId={moduleId}
        projectId={projectId}
        run={run}
      />

      <FormError message={error} />
      {pending && mod.missing.length > 0 && (
        <div className="text-sm">
          <p className="font-medium">To finish this session:</p>
          <ul className="text-muted-foreground list-disc pl-5">
            {mod.missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {mod.completedAt !== null ? (
        <p className="text-success flex items-center gap-1.5 text-sm">
          <IconCircleCheck aria-hidden className="size-4" />
          Completed
        </p>
      ) : (
        mod.missing.length === 0 && (
          <Button
            disabled={busy}
            onClick={() =>
              void run(() => markComplete({ projectId, moduleId }))
            }
            type="button"
          >
            Mark complete
          </Button>
        )
      )}

      <Feedback
        busy={busy}
        mod={mod}
        moduleId={moduleId}
        projectId={projectId}
        run={run}
      />
    </>
  );
}
