"use client";

import { useState } from "react";
import { useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Card, CardContent } from "@amaxa/ui/card";

import { SessionContent } from "./session-content";

/**
 * What a team member sees of the program's sessions on their Home: only the
 * sessions with something for everyone, and only that part of them.
 */
export function MemberSessions({ projectId }: { projectId: Id<"projects"> }) {
  const data = useQuery(api.mentorPortal.programSessions.sharedForTeam, {
    projectId,
  });
  const [openId, setOpenId] = useState<string | null>(null);
  if (!data || data.sessions.length === 0) return null;
  return (
    <section aria-labelledby="program-sessions" className="space-y-3">
      <h2 className="text-xl font-semibold" id="program-sessions">
        {data.labels.sessions}
      </h2>
      <ol className="space-y-2">
        {data.sessions.map((session) => {
          const open = openId === session.id;
          return (
            <li key={session.id}>
              <Card size="sm">
                <CardContent className="space-y-3">
                  <button
                    aria-expanded={open}
                    className="flex w-full items-center gap-2 text-left"
                    onClick={() => setOpenId(open ? null : session.id)}
                    type="button"
                  >
                    <span className="text-muted-foreground w-6 text-sm">
                      {session.number}
                    </span>
                    <span className="text-sm font-medium">{session.title}</span>
                  </button>
                  {open && session.sharedContent && (
                    <div className="border-t pt-3">
                      <SessionContent content={session.sharedContent} />
                    </div>
                  )}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
