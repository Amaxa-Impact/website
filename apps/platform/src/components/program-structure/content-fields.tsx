"use client";

import type { ContentForm } from "@/lib/program-structure-form";
import { notify, uploadFile } from "@/components/mentor-portal/shared";

import { Button } from "@amaxa/ui/button";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Textarea } from "@amaxa/ui/textarea";

const MAX_RESOURCES = 20;

/**
 * One part of a session: text, a video, a link, a file and labelled resources.
 * The same fields as a Training Hub session. `name` makes the labels unique
 * where two parts sit on one page.
 */
export function ContentFields({
  name,
  value,
  onChange,
  generateUploadUrl,
  onBusy,
}: {
  name: string;
  value: ContentForm;
  onChange: (value: ContentForm) => void;
  generateUploadUrl: () => Promise<string>;
  onBusy: (busy: boolean) => void;
}) {
  const set = (patch: Partial<ContentForm>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${name}-body`}>Text</Label>
        <Textarea
          id={`${name}-body`}
          onChange={(e) => set({ body: e.target.value })}
          rows={6}
          value={value.body}
        />
        <p className="text-muted-foreground text-xs">
          Use # for a heading, - for bullets, [ ] for a checklist, **bold**, and
          [words](https://link).
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${name}-video`}>Video link</Label>
          <Input
            id={`${name}-video`}
            onChange={(e) => set({ videoUrl: e.target.value })}
            placeholder="https://"
            type="url"
            value={value.videoUrl}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${name}-link`}>Web link</Label>
          <Input
            id={`${name}-link`}
            onChange={(e) => set({ linkUrl: e.target.value })}
            placeholder="https://"
            type="url"
            value={value.linkUrl}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${name}-file`}>File</Label>
        {value.file ? (
          <p className="flex items-center gap-2 text-sm">
            {value.file.name}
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
            id={`${name}-file`}
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              if (!chosen) return;
              onBusy(true);
              void notify(
                uploadFile(chosen, generateUploadUrl).then((id) =>
                  set({ file: { id, name: chosen.name } }),
                ),
              ).then(() => onBusy(false));
            }}
            type="file"
          />
        )}
      </div>
      <div className="space-y-2">
        <Label>More resources</Label>
        {value.resources.map((r, i) => (
          <div className="flex flex-wrap gap-2" key={i}>
            <Input
              aria-label={`${name} resource ${i + 1} label`}
              className="min-w-32 flex-1"
              onChange={(e) =>
                set({
                  resources: value.resources.map((x, xi) =>
                    xi === i ? { ...x, label: e.target.value } : x,
                  ),
                })
              }
              placeholder="Label (e.g. Slides)"
              value={r.label}
            />
            <Input
              aria-label={`${name} resource ${i + 1} link`}
              className="min-w-48 flex-[2]"
              onChange={(e) =>
                set({
                  resources: value.resources.map((x, xi) =>
                    xi === i ? { ...x, url: e.target.value } : x,
                  ),
                })
              }
              placeholder="https://"
              type="url"
              value={r.url}
            />
            <Button
              aria-label={`Remove ${name} resource ${i + 1}`}
              onClick={() =>
                set({ resources: value.resources.filter((_, xi) => xi !== i) })
              }
              size="sm"
              type="button"
              variant="ghost"
            >
              Remove
            </Button>
          </div>
        ))}
        {value.resources.length < MAX_RESOURCES && (
          <Button
            onClick={() =>
              set({ resources: [...value.resources, { label: "", url: "" }] })
            }
            size="sm"
            type="button"
            variant="outline"
          >
            Add a resource
          </Button>
        )}
      </div>
    </div>
  );
}
