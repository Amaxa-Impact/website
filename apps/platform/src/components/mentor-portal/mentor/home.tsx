"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconCircleCheck } from "@tabler/icons-react";
import { useQuery } from "convex/react";

import { api } from "@amaxa/backend/_generated/api";
import { buttonVariants } from "@amaxa/ui/button";
import { Card, CardContent } from "@amaxa/ui/card";
import { Skeleton } from "@amaxa/ui/skeleton";

import {
  EmptyState,
  formatDay,
  ProgressBar,
  usePortal,
  useToday,
} from "../shared";

type Home = NonNullable<
  ReturnType<typeof useQuery<typeof api.mentorPortal.assignments.myHome>>
>;

function SessionCard({
  session,
  base,
}: {
  session: Home["sessions"][number];
  base: string;
}) {
  return (
    <li>
      <Card size="sm">
        <CardContent className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-semibold">{session.subject}</h3>
              <p className="text-muted-foreground text-xs">
                Week {session.sessionNumber} · {formatDay(session.date)} ·{" "}
                {session.guideTitle}
              </p>
            </div>
            {session.logged && (
              <span className="text-success flex shrink-0 items-center gap-1 text-xs">
                <IconCircleCheck aria-hidden className="size-4" />
                Logged
              </span>
            )}
            {session.overdue && (
              <span className="text-warning shrink-0 text-xs">Needs a log</span>
            )}
          </div>
          <div className="flex gap-2">
            <Link
              className={buttonVariants({ variant: "outline", size: "sm" })}
              href={`${base}/assignments/${session.assignmentId}?week=${session.sessionNumber}`}
            >
              Open guide
            </Link>
            <Link
              className={buttonVariants({
                variant: session.logged ? "ghost" : "default",
                size: "sm",
              })}
              href={`${base}/log/${session.id}`}
            >
              {session.logged ? "View log" : "Log session"}
            </Link>
          </div>
        </CardContent>
      </Card>
    </li>
  );
}

function MentorHome() {
  const { projectId, base, mentor } = usePortal();
  const today = useToday();
  const home = useQuery(api.mentorPortal.assignments.myHome, {
    projectId,
    today,
  });
  const checklist = useQuery(api.mentorPortal.onboarding.myChecklist, {
    projectId,
  });

  if (!home || !checklist) {
    return <Skeleton className="h-48 w-full" />;
  }

  const next = checklist.modules.find((m) => !m.done && !m.locked);
  const unfinished = checklist.total > 0 && next !== undefined;
  const overdue = home.sessions.filter((s) => s.overdue);
  const current = home.sessions.filter((s) => !s.overdue);

  return (
    <>
      <h1 className="text-2xl font-bold">
        Hi {mentor?.name.split(" ")[0] ?? "there"}
      </h1>

      {unfinished && (
        <Card>
          <CardContent className="space-y-3">
            <div>
              <h2 className="font-semibold">Finish your onboarding</h2>
              <p className="text-muted-foreground text-sm">
                {checklist.done} of {checklist.total} modules done
              </p>
            </div>
            <ProgressBar done={checklist.done} total={checklist.total} />
            <Link
              className={buttonVariants()}
              href={`${base}/onboarding/${next.id}`}
            >
              {checklist.done === 0 ? "Start" : "Continue"}: {next.title}
            </Link>
          </CardContent>
        </Card>
      )}

      {overdue.length > 0 && (
        <section aria-labelledby="not-logged" className="space-y-2">
          <h2 className="font-semibold" id="not-logged">
            Not logged yet
          </h2>
          <ul className="space-y-2">
            {overdue.map((session) => (
              <SessionCard base={base} key={session.id} session={session} />
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="this-week" className="space-y-2">
        <h2 className="font-semibold" id="this-week">
          This week
        </h2>
        {current.length > 0 ? (
          <ul className="space-y-2">
            {current.map((session) => (
              <SessionCard base={base} key={session.id} session={session} />
            ))}
          </ul>
        ) : (
          <EmptyState>
            Your sessions will appear here once you've been assigned a mentee or
            group.
          </EmptyState>
        )}
      </section>
    </>
  );
}

/** Mentors land on what to do next; staff who only administer go to sessions. */
export function PortalHome() {
  const { mentor, base } = usePortal();
  const router = useRouter();
  useEffect(() => {
    if (!mentor) router.replace(`${base}/admin/logs`);
  }, [base, mentor, router]);
  return mentor ? <MentorHome /> : <Skeleton className="h-48 w-full" />;
}
