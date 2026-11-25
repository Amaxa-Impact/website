"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getDefaultTimezone } from "@/components/scheduling/timezone-select";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";

import { api } from "@amaxa/backend/_generated/api";
import { buttonVariants } from "@amaxa/ui/button";

/** Accepts as soon as the page opens, so joining takes no extra click. */
export function AcceptMentorInvite({
  token,
  orgName,
  invitedEmail,
  userEmail,
}: {
  token: string;
  orgName: string;
  invitedEmail: string;
  userEmail: string;
}) {
  const accept = useMutation(api.mentorPortal.mentors.acceptInvite);
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const mismatch = invitedEmail !== userEmail.toLowerCase();

  useEffect(() => {
    if (mismatch || started.current) return;
    started.current = true;
    accept({ token, timezone: getDefaultTimezone() })
      .then(({ workspaceSlug, projectId }) => {
        router.replace(`/${workspaceSlug}/team/${projectId}/mentor-portal`);
      })
      .catch((e: unknown) => {
        setError(
          e instanceof ConvexError && typeof e.data === "string"
            ? e.data
            : "Something went wrong. Please try the link again.",
        );
      });
  }, [accept, mismatch, router, token]);

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="mx-auto max-w-md text-center">
        {mismatch ? (
          <>
            <h1 className="mb-2 text-2xl font-bold">Wrong account</h1>
            <p className="text-muted-foreground">
              This invitation is for {invitedEmail}, but you're signed in as{" "}
              {userEmail}. Sign out and use the invited email.
            </p>
          </>
        ) : error ? (
          <>
            <h1 className="mb-2 text-2xl font-bold">Couldn't join</h1>
            <p className="text-destructive" role="alert">
              {error}
            </p>
          </>
        ) : (
          <p className="text-muted-foreground" role="status">
            Setting up your {orgName} mentor account…
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * The sign-in button. It is a client component because `buttonVariants` lives
 * in a client module and cannot be called from the server page.
 */
export function ContinueLink({ token }: { token: string }) {
  return (
    // A full page load, so sign-in returns here afterwards.
    <a
      className={`${buttonVariants()} mt-6 w-full`}
      href={`/mentor-invite/${token}/join`}
    >
      Continue
    </a>
  );
}
