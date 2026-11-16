import type { Metadata } from "next";
import { withAuth } from "@workos-inc/authkit-nextjs";
import { fetchQuery } from "convex/nextjs";

import { api } from "@amaxa/backend/_generated/api";
import { buttonVariants } from "@amaxa/ui/button";

import { AcceptMentorInvite } from "./client";

export const metadata: Metadata = {
  title: "Mentor invitation",
  description: "Join as a mentor",
};

function Message({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="mx-auto max-w-md text-center">
        <h1 className="mb-2 text-2xl font-bold">{title}</h1>
        <p className="text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invite = await fetchQuery(api.mentorPortal.mentors.getInvite, {
    token,
  });

  if (!invite) {
    return (
      <Message
        body="This link is no longer valid or has already been used. If you've already joined, sign in as usual."
        title="Invitation not found"
      />
    );
  }
  if (invite.expired) {
    return (
      <Message
        body={`This link has expired. Please ask ${invite.orgName} to send a new one.`}
        title="Invitation expired"
      />
    );
  }

  const { user } = await withAuth();
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="bg-card w-full max-w-md rounded-2xl border p-6">
          <h1 className="text-xl font-bold">Mentor with {invite.orgName}</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Hi {invite.name}. Sign in, or create an account, with{" "}
            <strong>{invite.email}</strong> to get started.
          </p>
          {/* A full page load, so sign-in returns here afterwards. */}
          <a
            className={`${buttonVariants()} mt-6 w-full`}
            href={`/mentor-invite/${token}/join`}
          >
            Continue
          </a>
        </div>
      </div>
    );
  }

  return (
    <AcceptMentorInvite
      invitedEmail={invite.email}
      orgName={invite.orgName}
      token={token}
      userEmail={user.email}
    />
  );
}
