"use client";

import { useState } from "react";
import { getDefaultTimezone } from "@/components/scheduling/timezone-select";
import { IconExternalLink } from "@tabler/icons-react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button, buttonVariants } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Switch } from "@amaxa/ui/switch";

import {
  EmptyState,
  errorText,
  FIELD_SELECT,
  NoAccess,
  RichText,
  usePortal,
} from "../shared";

export function formatInZone(ms: number, timeZone: string): string {
  const options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  };
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone }).format(
      ms,
    );
  } catch {
    return new Intl.DateTimeFormat(undefined, options).format(ms);
  }
}

/**
 * Optional check-ins with staff and where to reach the team. It sits on the
 * mentor's Home, so it takes what it needs rather than reading the portal.
 */
export function Support({
  projectId,
  timezone,
}: {
  projectId: Id<"projects">;
  timezone: string | null;
}) {
  const [after] = useState(() => Date.now());
  const data = useQuery(api.mentorPortal.checkIns.support, {
    projectId,
    after,
  });
  const [browserZone] = useState(getDefaultTimezone);
  const timeZone = timezone ?? browserZone;

  if (!data) {
    return <Skeleton className="h-32 w-full" />;
  }
  return (
    <>
      <section aria-labelledby="check-ins" className="space-y-2">
        <h2 className="font-semibold" id="check-ins">
          Upcoming check-ins
        </h2>
        {data.checkIns.length === 0 ? (
          <EmptyState>No check-ins are scheduled right now.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {data.checkIns.map((checkIn) => (
              <li key={checkIn.id}>
                <Card size="sm">
                  <CardContent className="space-y-2">
                    <div>
                      <h3 className="font-semibold">{checkIn.title}</h3>
                      <p className="text-muted-foreground text-sm">
                        {formatInZone(checkIn.startsAt, timeZone)}
                      </p>
                    </div>
                    {checkIn.note && <RichText text={checkIn.note} />}
                    <a
                      className={buttonVariants({ size: "sm" })}
                      href={checkIn.joinUrl}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      Join
                    </a>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      {data.channels.length > 0 && (
        <section aria-labelledby="channels" className="space-y-2">
          <h2 className="font-semibold" id="channels">
            Mentor channels
          </h2>
          <div className="flex flex-wrap gap-2">
            {data.channels.map((channel) => (
              <a
                className={buttonVariants({ variant: "outline", size: "sm" })}
                href={channel.url}
                key={channel.url}
                rel="noopener noreferrer"
                target="_blank"
              >
                {channel.label}
                <IconExternalLink aria-hidden className="size-3.5" />
              </a>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export function Preferences() {
  const { projectId, mentor } = usePortal();
  const save = useMutation(api.mentorPortal.mentors.updateMyPreferences);
  const [timezone, setTimezone] = useState(
    () => mentor?.timezone ?? getDefaultTimezone(),
  );
  const [remindersOff, setRemindersOff] = useState(
    mentor?.remindersOff ?? false,
  );
  const [zones] = useState(() => Intl.supportedValuesOf("timeZone"));

  if (!mentor) {
    return <NoAccess message="This page is for mentors." />;
  }
  return (
    <>
      <Card className="max-w-md">
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pref-timezone">Your timezone</Label>
            <select
              className={FIELD_SELECT}
              id="pref-timezone"
              onChange={(e) => setTimezone(e.target.value)}
              value={timezone}
            >
              {[...new Set([timezone, ...zones])].map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="pref-reminders">
              Email me if a session isn't logged
            </Label>
            <Switch
              checked={!remindersOff}
              id="pref-reminders"
              onCheckedChange={(on) => setRemindersOff(!on)}
            />
          </div>
          <Button
            onClick={() => {
              save({ projectId, timezone, remindersOff })
                .then(() => toast.success("Preferences saved"))
                .catch((e: unknown) => toast.error(errorText(e)));
            }}
            type="button"
          >
            Save
          </Button>
        </CardContent>
      </Card>
    </>
  );
}
