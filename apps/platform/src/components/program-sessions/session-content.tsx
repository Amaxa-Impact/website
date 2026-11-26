"use client";

import { RichText } from "@/components/mentor-portal/shared";
import { IconExternalLink } from "@tabler/icons-react";

import { buttonVariants } from "@amaxa/ui/button";

export interface SessionContentView {
  body?: string | undefined;
  videoUrl?: string | undefined;
  linkUrl?: string | undefined;
  fileName?: string | undefined;
  fileUrl: string | null;
  resources?: { label: string; url: string }[] | undefined;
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

/** One part of a session: its text and its video, link, file and resources. */
export function SessionContent({ content }: { content: SessionContentView }) {
  const links = [
    content.videoUrl && { href: content.videoUrl, label: "Watch the video" },
    content.fileUrl && {
      href: content.fileUrl,
      label: `Open ${content.fileName ?? "file"}`,
    },
    content.linkUrl && { href: content.linkUrl, label: "Open link" },
    ...(content.resources ?? []).map((r) => ({ href: r.url, label: r.label })),
  ].filter((link): link is { href: string; label: string } => Boolean(link));
  return (
    <div className="space-y-3">
      {content.body && <RichText text={content.body} />}
      {links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {links.map((link) => (
            <ExternalLink
              href={link.href}
              key={`${link.href}-${link.label}`}
              label={link.label}
            />
          ))}
        </div>
      )}
    </div>
  );
}
