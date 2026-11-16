"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  IconCircle,
  IconCircleCheck,
  IconExternalLink,
} from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button, buttonVariants } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Skeleton } from "@amaxa/ui/skeleton";

import {
  EmptyState,
  errorText,
  FormError,
  NoAccess,
  PageHeader,
  ProgressBar,
  RichText,
  usePortal,
} from "../shared";

export function OnboardingChecklist() {
  const { projectId, base, mentor } = usePortal();
  const checklist = useQuery(
    api.mentorPortal.onboarding.myChecklist,
    mentor ? { projectId } : "skip",
  );
  if (!mentor) {
    return <NoAccess message="This page is for mentors." />;
  }
  if (!checklist) {
    return <Skeleton className="h-48 w-full" />;
  }
  return (
    <>
      <PageHeader
        title="Onboarding"
        description="Work through these at your own pace. You can come back to any of them whenever you need."
      />
      {checklist.total === 0 ? (
        <EmptyState>No onboarding has been published yet.</EmptyState>
      ) : (
        <>
          <div className="space-y-1">
            <p className="text-sm font-medium">
              {checklist.done} of {checklist.total} done
            </p>
            <ProgressBar done={checklist.done} total={checklist.total} />
          </div>
          <ol className="space-y-2">
            {checklist.modules.map((m) => (
              <li key={m.id}>
                <Link
                  className="bg-card hover:border-primary flex items-center gap-3 rounded-xl border p-3 text-sm font-medium"
                  href={`${base}/onboarding/${m.id}`}
                >
                  {m.done ? (
                    <IconCircleCheck
                      aria-label="Done"
                      className="text-success size-5 shrink-0"
                    />
                  ) : (
                    <IconCircle
                      aria-label="Not done"
                      className="text-muted-foreground size-5 shrink-0"
                    />
                  )}
                  <span className="min-w-0 flex-1">{m.title}</span>
                  {m.hasCheck && (
                    <span className="text-muted-foreground text-xs">
                      Short check
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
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

export function ModuleView() {
  const { moduleId } = useParams<{ moduleId: Id<"mentorOnboardingModules"> }>();
  const { projectId, base, mentor } = usePortal();
  const mod = useQuery(
    api.mentorPortal.onboarding.getModule,
    mentor ? { projectId, moduleId } : "skip",
  );
  const markComplete = useMutation(api.mentorPortal.onboarding.markComplete);
  const submitCheck = useMutation(api.mentorPortal.onboarding.submitCheck);
  const [answers, setAnswers] = useState<Record<number, number>>({});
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
  const hasCheck = mod.quiz.length > 0;
  const allAnswered = mod.quiz.every((_, i) => answers[i] !== undefined);

  return (
    <>
      <Link className="text-sm underline" href={`${base}/onboarding`}>
        Back to onboarding
      </Link>
      <h1 className="text-2xl font-bold">{mod.title}</h1>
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

      {hasCheck && (
        <Card>
          <CardContent className="space-y-4">
            <h2 className="font-semibold">Quick check</h2>
            {mod.quiz.map((q, qi) => (
              <fieldset className="space-y-1" key={q.question}>
                <legend className="text-sm font-medium">{q.question}</legend>
                {q.options.map((option, oi) => (
                  <label
                    className="flex items-center gap-2 text-sm"
                    key={option}
                  >
                    <input
                      checked={answers[qi] === oi}
                      name={`question-${qi}`}
                      onChange={() =>
                        setAnswers((current) => ({ ...current, [qi]: oi }))
                      }
                      type="radio"
                    />
                    {option}
                  </label>
                ))}
              </fieldset>
            ))}
            {mod.quizScore !== null && (
              <p className="text-sm font-medium" role="status">
                Your score: {mod.quizScore} out of {mod.quizTotal}
              </p>
            )}
            <Button
              disabled={busy || !allAnswered}
              onClick={() =>
                void run(() =>
                  submitCheck({
                    projectId,
                    moduleId,
                    answers: mod.quiz.map((_, i) => answers[i] ?? -1),
                  }),
                )
              }
              type="button"
            >
              Submit answers
            </Button>
          </CardContent>
        </Card>
      )}

      <FormError message={error} />
      {mod.completedAt !== null ? (
        <p className="text-success flex items-center gap-1.5 text-sm">
          <IconCircleCheck aria-hidden className="size-4" />
          Completed
        </p>
      ) : (
        !hasCheck && (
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
    </>
  );
}
