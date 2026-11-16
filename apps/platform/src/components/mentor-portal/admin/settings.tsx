"use client";

import { useState } from "react";
import { IconArrowDown, IconArrowUp, IconX } from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";

import type { Doc } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Textarea } from "@amaxa/ui/textarea";

import { Choice, notify, PageHeader, uploadFile, usePortal } from "../shared";

type Question = Doc<"mentorPortalSettings">["logQuestions"][number];
type Channel = Doc<"mentorPortalSettings">["channelLinks"][number];

const MAX_QUESTIONS = 10;
const MAX_CHANNELS = 5;
const KIND_OPTIONS = [
  { value: "short_text", label: "Short text" },
  { value: "long_text", label: "Long text" },
  { value: "single_choice", label: "Single choice" },
  { value: "scale", label: "1 to 5 scale" },
];

function Branding({
  orgName: initialName,
  hasLogo,
}: {
  orgName: string;
  hasLogo: boolean;
}) {
  const { projectId } = usePortal();
  const save = useMutation(api.mentorPortal.settings.saveBranding);
  const generateUploadUrl = useMutation(
    api.mentorPortal.onboarding.generateUploadUrl,
  );
  const [orgName, setOrgName] = useState(initialName);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Branding</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="org-name">Organization name</Label>
          <Input
            id="org-name"
            onChange={(e) => setOrgName(e.target.value)}
            placeholder="Shown to mentors and in emails"
            value={orgName}
          />
        </div>
        <Button
          onClick={() =>
            void notify(save({ projectId, orgName }), "Branding saved")
          }
          type="button"
          variant="outline"
        >
          Save name
        </Button>
        <div className="space-y-1.5">
          <Label htmlFor="org-logo">Logo</Label>
          <Input
            accept="image/*"
            id="org-logo"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void notify(
                uploadFile(file, () => generateUploadUrl({ projectId })).then(
                  (logoStorageId) =>
                    save({ projectId, orgName, logoStorageId }),
                ),
                "Logo updated",
              );
            }}
            type="file"
          />
          {hasLogo && (
            <Button
              onClick={() =>
                void notify(
                  save({ projectId, orgName, removeLogo: true }),
                  "Logo removed",
                )
              }
              size="sm"
              type="button"
              variant="ghost"
            >
              Remove the logo
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Questions({ initial }: { initial: Question[] }) {
  const { projectId } = usePortal();
  const save = useMutation(api.mentorPortal.settings.saveQuestions);
  const [questions, setQuestions] = useState(initial);
  const change = (index: number, patch: Partial<Question>) =>
    setQuestions(
      questions.map((q, i) => (i === index ? { ...q, ...patch } : q)),
    );
  const move = (index: number, delta: number) => {
    const next = [...questions];
    const [item] = next.splice(index, 1);
    if (item) next.splice(index + delta, 0, item);
    setQuestions(next);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Session log questions</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-muted-foreground text-sm">
          Optional extras that match your current form, up to {MAX_QUESTIONS}.
        </p>
        {questions.map((q, i) => (
          <div className="space-y-2 rounded-lg border p-3" key={q.id}>
            <div className="flex items-center gap-1">
              <Input
                aria-label={`Question ${i + 1}`}
                onChange={(e) => change(i, { label: e.target.value })}
                value={q.label}
              />
              <Button
                aria-label={`Move question ${i + 1} up`}
                disabled={i === 0}
                onClick={() => move(i, -1)}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <IconArrowUp />
              </Button>
              <Button
                aria-label={`Move question ${i + 1} down`}
                disabled={i === questions.length - 1}
                onClick={() => move(i, 1)}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <IconArrowDown />
              </Button>
              <Button
                aria-label={`Remove question ${i + 1}`}
                onClick={() =>
                  setQuestions(questions.filter((_, x) => x !== i))
                }
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <IconX />
              </Button>
            </div>
            <Choice
              label={`Answer type for question ${i + 1}`}
              onChange={(kind) => change(i, { kind: kind as Question["kind"] })}
              options={KIND_OPTIONS}
              value={q.kind}
            />
            {q.kind === "single_choice" && (
              <Textarea
                aria-label={`Options for question ${i + 1}, one per line`}
                onChange={(e) =>
                  change(i, { options: e.target.value.split("\n") })
                }
                placeholder="Options, one per line"
                value={(q.options ?? []).join("\n")}
              />
            )}
          </div>
        ))}
        <div className="flex gap-2">
          {questions.length < MAX_QUESTIONS && (
            <Button
              onClick={() =>
                setQuestions([
                  ...questions,
                  { id: crypto.randomUUID(), label: "", kind: "short_text" },
                ])
              }
              type="button"
              variant="outline"
            >
              Add question
            </Button>
          )}
          <Button
            onClick={() =>
              void notify(save({ projectId, questions }), "Questions saved")
            }
            type="button"
          >
            Save questions
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Channels({ initial }: { initial: Channel[] }) {
  const { projectId } = usePortal();
  const save = useMutation(api.mentorPortal.settings.saveChannels);
  const [channels, setChannels] = useState(initial);
  const change = (index: number, patch: Partial<Channel>) =>
    setChannels(channels.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Mentor channels</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-muted-foreground text-sm">
          Links to the groups you already use, such as WhatsApp. Up to{" "}
          {MAX_CHANNELS}.
        </p>
        {channels.map((c, i) => (
          <div className="flex items-center gap-2" key={i}>
            <Input
              aria-label={`Name of link ${i + 1}`}
              onChange={(e) => change(i, { label: e.target.value })}
              placeholder="Name"
              value={c.label}
            />
            <Input
              aria-label={`Address of link ${i + 1}`}
              onChange={(e) => change(i, { url: e.target.value })}
              placeholder="https://"
              type="url"
              value={c.url}
            />
            <Button
              aria-label={`Remove link ${i + 1}`}
              onClick={() => setChannels(channels.filter((_, x) => x !== i))}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              <IconX />
            </Button>
          </div>
        ))}
        <div className="flex gap-2">
          {channels.length < MAX_CHANNELS && (
            <Button
              onClick={() => setChannels([...channels, { label: "", url: "" }])}
              type="button"
              variant="outline"
            >
              Add link
            </Button>
          )}
          <Button
            onClick={() =>
              void notify(save({ projectId, channels }), "Links saved")
            }
            type="button"
          >
            Save links
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function AdminSettings() {
  const { projectId } = usePortal();
  const settings = useQuery(api.mentorPortal.settings.get, { projectId });
  if (!settings) {
    return <Skeleton className="h-64 w-full" />;
  }
  return (
    <>
      <PageHeader title="Settings" />
      <Branding hasLogo={settings.hasLogo} orgName={settings.orgName} />
      <Questions initial={settings.logQuestions} />
      <Channels initial={settings.channelLinks} />
    </>
  );
}
