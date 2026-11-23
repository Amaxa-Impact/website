"use client";

import type { QuestionForm, QuestionType } from "@/lib/training-form";
import { useState } from "react";
import {
  Choice,
  notify,
  TRACK_LABELS,
  uploadFile,
} from "@/components/mentor-portal/shared";
import {
  emptyForm,
  emptyQuestion,
  formFromModule,
  formToArgs,
} from "@/lib/training-form";
import { useMutation, useQuery } from "convex/react";

import type { Doc, Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { Checkbox } from "@amaxa/ui/checkbox";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Textarea } from "@amaxa/ui/textarea";

type Module = Doc<"mentorOnboardingModules">;
type Track = Module["tracks"][number];

const MAX_QUIZ = 5;
const MAX_RESOURCES = 20;

const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: "single", label: "One correct answer" },
  { value: "multi", label: "Several correct answers" },
  { value: "order", label: "Put in the right order" },
];

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 border-t pt-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function CheckField({
  id,
  checked,
  onChange,
  label,
  hint,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <Checkbox
        checked={checked}
        className="mt-0.5"
        id={id}
        onCheckedChange={onChange}
      />
      <div>
        <Label htmlFor={id}>{label}</Label>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </div>
    </div>
  );
}

function QuestionEditor({
  index,
  question,
  onChange,
  onRemove,
}: {
  index: number;
  question: QuestionForm;
  onChange: (patch: Partial<QuestionForm>) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  const lines = question.options.split("\n");
  const answers = lines.flatMap((text, position) =>
    text.trim() === "" ? [] : [{ text, position }],
  );
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <Choice
        label={`Kind of question ${n}`}
        onChange={(value) => onChange({ type: value as QuestionType })}
        options={QUESTION_TYPES}
        value={question.type}
      />
      <Textarea
        aria-label={`Scenario for question ${n} (optional)`}
        onChange={(e) => onChange({ scenario: e.target.value })}
        placeholder="Scenario (optional): set the scene for this question"
        rows={2}
        value={question.scenario}
      />
      <Input
        aria-label={`Question ${n}`}
        onChange={(e) => onChange({ question: e.target.value })}
        placeholder="Question"
        required
        value={question.question}
      />
      <Textarea
        aria-label={`Answers for question ${n}, one per line`}
        onChange={(e) => onChange({ options: e.target.value })}
        placeholder={
          question.type === "order"
            ? "Items, one per line, in the RIGHT order (mentors see them shuffled)"
            : "Answers, one per line"
        }
        value={question.options}
      />
      {question.type === "single" && (
        <Choice
          label={`Correct answer for question ${n}`}
          onChange={(value) => onChange({ correct: Number(value) })}
          options={answers.map(({ text, position }) => ({
            value: String(position),
            label: text,
          }))}
          value={String(question.correct)}
        />
      )}
      {question.type === "multi" && (
        <fieldset className="space-y-1">
          <legend className="text-xs font-medium">
            Tick every correct answer
          </legend>
          {answers.map(({ text, position }) => {
            const id = `q${n}-correct-${position}`;
            return (
              <div className="flex items-center gap-2" key={position}>
                <Checkbox
                  checked={question.correctMulti.includes(position)}
                  id={id}
                  onCheckedChange={(on) =>
                    onChange({
                      correctMulti: on
                        ? [...question.correctMulti, position].sort(
                            (a, b) => a - b,
                          )
                        : question.correctMulti.filter((p) => p !== position),
                    })
                  }
                />
                <Label htmlFor={id}>{text}</Label>
              </div>
            );
          })}
        </fieldset>
      )}
      <Textarea
        aria-label={`Explanation for question ${n} (optional)`}
        onChange={(e) => onChange({ explanation: e.target.value })}
        placeholder="Why this is the answer (shown after the mentor submits)"
        rows={2}
        value={question.explanation}
      />
      <Button onClick={onRemove} size="sm" type="button" variant="ghost">
        Remove question
      </Button>
    </div>
  );
}

/** Creates or edits a Training Hub session. */
export function SessionEditor({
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
  const policies = useQuery(api.mentorPortal.policies.listPolicies, {
    programId,
  });
  const [form, setForm] = useState(() =>
    module ? formFromModule(module) : emptyForm(),
  );
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof form>) =>
    setForm((current) => ({ ...current, ...patch }));
  const updateQuestion = (index: number, patch: Partial<QuestionForm>) =>
    set({
      quiz: form.quiz.map((q, i) => (i === index ? { ...q, ...patch } : q)),
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{module ? "Edit session" : "New session"}</CardTitle>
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
                ...(module ? { moduleId: module._id } : {}),
                ...formToArgs(form),
              }),
              "Session saved",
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
              onChange={(e) => set({ title: e.target.value })}
              required
              value={form.title}
            />
          </div>
          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-1 text-sm font-medium">Who it's for</legend>
            {(Object.keys(TRACK_LABELS) as Track[]).map((track) => {
              const id = `track-${track}`;
              return (
                <div className="flex items-center gap-2" key={track}>
                  <Checkbox
                    checked={form.tracks.includes(track)}
                    id={id}
                    onCheckedChange={(on) =>
                      set({
                        tracks: on
                          ? [...form.tracks, track]
                          : form.tracks.filter((t) => t !== track),
                      })
                    }
                  />
                  <Label htmlFor={id}>{TRACK_LABELS[track]}</Label>
                </div>
              );
            })}
          </fieldset>

          <Section
            title="Type of session"
            hint="A live session has a date, time and join link. Mentors are marked as attending, or can watch the recording."
          >
            <Choice
              label="Type of session"
              onChange={(value) =>
                set({ kind: value as "self_paced" | "live" })
              }
              options={[
                { value: "self_paced", label: "Self-paced" },
                { value: "live", label: "Live session" },
              ]}
              value={form.kind}
            />
            {form.kind === "live" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="live-start">Starts</Label>
                  <Input
                    id="live-start"
                    onChange={(e) => set({ startsAt: e.target.value })}
                    required
                    type="datetime-local"
                    value={form.startsAt}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="live-end">Ends (optional)</Label>
                  <Input
                    id="live-end"
                    onChange={(e) => set({ endsAt: e.target.value })}
                    type="datetime-local"
                    value={form.endsAt}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="live-join">Join link</Label>
                  <Input
                    id="live-join"
                    onChange={(e) => set({ joinUrl: e.target.value })}
                    placeholder="https://"
                    type="url"
                    value={form.joinUrl}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="live-location">Place (optional)</Label>
                  <Input
                    id="live-location"
                    onChange={(e) => set({ location: e.target.value })}
                    value={form.location}
                  />
                </div>
              </div>
            )}
          </Section>

          <Section
            title="Content"
            hint="Use # for a heading, - for bullets, [ ] for a checklist, **bold**, and [words](https://link)."
          >
            <div className="space-y-1.5">
              <Label htmlFor="module-body">Text</Label>
              <Textarea
                id="module-body"
                onChange={(e) => set({ body: e.target.value })}
                rows={8}
                value={form.body}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="module-video">Video link</Label>
                <Input
                  id="module-video"
                  onChange={(e) => set({ videoUrl: e.target.value })}
                  placeholder="https://"
                  type="url"
                  value={form.videoUrl}
                />
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={form.isRecording}
                    id="module-recording"
                    onCheckedChange={(on) => set({ isRecording: on })}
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
                  onChange={(e) => set({ linkUrl: e.target.value })}
                  placeholder="https://"
                  type="url"
                  value={form.linkUrl}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="module-file">File</Label>
              {form.file ? (
                <p className="flex items-center gap-2 text-sm">
                  {form.file.name}
                  <Button
                    onClick={() => set({ file: null })}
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
                      ).then((id) => set({ file: { id, name: chosen.name } })),
                    ).then(() => setBusy(false));
                  }}
                  type="file"
                />
              )}
            </div>
            <div className="space-y-2">
              <Label>More resources</Label>
              {form.resources.map((r, i) => (
                <div className="flex flex-wrap gap-2" key={i}>
                  <Input
                    aria-label={`Resource ${i + 1} label`}
                    className="min-w-32 flex-1"
                    onChange={(e) =>
                      set({
                        resources: form.resources.map((x, xi) =>
                          xi === i ? { ...x, label: e.target.value } : x,
                        ),
                      })
                    }
                    placeholder="Label (e.g. Slides)"
                    value={r.label}
                  />
                  <Input
                    aria-label={`Resource ${i + 1} link`}
                    className="min-w-48 flex-[2]"
                    onChange={(e) =>
                      set({
                        resources: form.resources.map((x, xi) =>
                          xi === i ? { ...x, url: e.target.value } : x,
                        ),
                      })
                    }
                    placeholder="https://"
                    type="url"
                    value={r.url}
                  />
                  <Button
                    aria-label={`Remove resource ${i + 1}`}
                    onClick={() =>
                      set({
                        resources: form.resources.filter((_, xi) => xi !== i),
                      })
                    }
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    Remove
                  </Button>
                </div>
              ))}
              {form.resources.length < MAX_RESOURCES && (
                <Button
                  onClick={() =>
                    set({
                      resources: [...form.resources, { label: "", url: "" }],
                    })
                  }
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Add a resource
                </Button>
              )}
            </div>
          </Section>

          <Section
            title="Order and deadline"
            hint="Required sessions count toward readiness. A deadline can be a date, or a number of days from the program's start date."
          >
            <div className="flex flex-wrap gap-6">
              <CheckField
                checked={form.required}
                id="module-required"
                label="Required"
                onChange={(required) => set({ required })}
              />
              <CheckField
                checked={form.requiresPrevious}
                id="module-previous"
                label="Finish the previous required session first"
                onChange={(requiresPrevious) => set({ requiresPrevious })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="module-minutes">Takes about (minutes)</Label>
                <Input
                  id="module-minutes"
                  min={1}
                  onChange={(e) => set({ estimatedMinutes: e.target.value })}
                  type="number"
                  value={form.estimatedMinutes}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="module-due-mode">Deadline</Label>
                <Choice
                  id="module-due-mode"
                  onChange={(value) =>
                    set({ dueMode: value as "none" | "date" | "offset" })
                  }
                  options={[
                    { value: "none", label: "No deadline" },
                    { value: "date", label: "On a date" },
                    { value: "offset", label: "Days from program start" },
                  ]}
                  value={form.dueMode}
                />
              </div>
              {form.dueMode === "date" && (
                <div className="space-y-1.5">
                  <Label htmlFor="module-due-date">Due on</Label>
                  <Input
                    id="module-due-date"
                    onChange={(e) => set({ dueDate: e.target.value })}
                    type="date"
                    value={form.dueDate}
                  />
                </div>
              )}
              {form.dueMode === "offset" && (
                <div className="space-y-1.5">
                  <Label htmlFor="module-due-offset">
                    Days from program start
                  </Label>
                  <Input
                    id="module-due-offset"
                    onChange={(e) => set({ dueOffsetDays: e.target.value })}
                    placeholder="-7 is a week before"
                    type="number"
                    value={form.dueOffsetDays}
                  />
                </div>
              )}
            </div>
          </Section>

          <Section
            title={`Knowledge check (optional, up to ${MAX_QUIZ} questions)`}
          >
            {form.quiz.map((q, i) => (
              <QuestionEditor
                index={i}
                key={i}
                onChange={(patch) => updateQuestion(i, patch)}
                onRemove={() =>
                  set({ quiz: form.quiz.filter((_, x) => x !== i) })
                }
                question={q}
              />
            ))}
            {form.quiz.length < MAX_QUIZ && (
              <Button
                onClick={() => set({ quiz: [...form.quiz, emptyQuestion()] })}
                size="sm"
                type="button"
                variant="outline"
              >
                Add a question
              </Button>
            )}
            {form.quiz.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="module-pass-mark">
                  Pass mark, percent (leave empty if anyone who submits passes)
                </Label>
                <Input
                  className="w-32"
                  id="module-pass-mark"
                  max={100}
                  min={1}
                  onChange={(e) => set({ passMark: e.target.value })}
                  type="number"
                  value={form.passMark}
                />
              </div>
            )}
          </Section>

          <Section
            title="Homework"
            hint="Mentors submit it from the session, and you review it under Homework."
          >
            <CheckField
              checked={form.hasHomework}
              id="module-homework"
              label="This session has homework"
              onChange={(hasHomework) => set({ hasHomework })}
            />
            {form.hasHomework && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="homework-instructions">Instructions</Label>
                  <Textarea
                    id="homework-instructions"
                    onChange={(e) =>
                      set({ homeworkInstructions: e.target.value })
                    }
                    rows={3}
                    value={form.homeworkInstructions}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="homework-kind">Mentors submit</Label>
                  <Choice
                    id="homework-kind"
                    onChange={(value) =>
                      set({
                        homeworkKind: value as "text" | "link" | "file",
                      })
                    }
                    options={[
                      { value: "text", label: "Written text" },
                      { value: "link", label: "A link" },
                      { value: "file", label: "A file" },
                    ]}
                    value={form.homeworkKind}
                  />
                </div>
              </div>
            )}
          </Section>

          <Section
            title="Sign-off"
            hint="Mentors confirm by typing their name. The time is kept."
          >
            <div className="space-y-1.5">
              <Label htmlFor="module-signoff">
                Statement to sign (leave empty for none)
              </Label>
              <Textarea
                id="module-signoff"
                onChange={(e) => set({ signOff: e.target.value })}
                rows={2}
                value={form.signOff}
              />
            </div>
          </Section>

          {policies && policies.length > 0 && (
            <Section
              title="Policies"
              hint="Mentors must acknowledge these to finish the session."
            >
              <div className="space-y-1.5">
                {policies.map((policy) => {
                  const id = `policy-${policy._id}`;
                  return (
                    <CheckField
                      checked={form.policyIds.includes(policy._id)}
                      id={id}
                      key={policy._id}
                      label={policy.title}
                      onChange={(on) =>
                        set({
                          policyIds: on
                            ? [...form.policyIds, policy._id]
                            : form.policyIds.filter((p) => p !== policy._id),
                        })
                      }
                    />
                  );
                })}
              </div>
            </Section>
          )}

          <div className="flex gap-2">
            <Button disabled={busy} type="submit">
              Save session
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
