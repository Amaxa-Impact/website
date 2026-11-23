"use node";

import { Resend } from "@convex-dev/resend";
import { render } from "@react-email/render";
import { v } from "convex/values";

import { components } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { MentorInviteEmail } from "../emails/MentorInviteEmail";
import { MentorReminderEmail } from "../emails/MentorReminderEmail";
import { TrainingReminderEmail } from "../emails/TrainingReminderEmail";

const resend = new Resend(components.resend, {
  testMode: process.env.NODE_ENV !== "production",
});

function siteUrl(): string {
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  return process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.amaxaimpact.org";
}

function sender(orgName: string): string {
  const address =
    process.env.RESEND_FROM_EMAIL ?? "noreply@updates.amaxaimpact.org";
  // RESEND_FROM_EMAIL may already be "Name <address>".
  const bare = /<([^>]+)>/.exec(address)?.[1] ?? address;
  return `${orgName.replace(/[<>"]/g, "")} <${bare}>`;
}

export const sendInvite = internalAction({
  args: {
    to: v.string(),
    mentorName: v.string(),
    orgName: v.string(),
    logoUrl: v.optional(v.string()),
    token: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const html = await render(
      MentorInviteEmail({
        mentorName: args.mentorName,
        orgName: args.orgName,
        logoUrl: args.logoUrl,
        inviteUrl: `${siteUrl()}/mentor-invite/${args.token}`,
      }),
    );
    await resend.sendEmail(ctx, {
      from: sender(args.orgName),
      to: args.to,
      subject: `You're invited to mentor with ${args.orgName}`,
      html,
    });
    return null;
  },
});

export const sendReminder = internalAction({
  args: {
    to: v.string(),
    mentorName: v.string(),
    orgName: v.string(),
    logoUrl: v.optional(v.string()),
    sessionNumber: v.number(),
    sessionDate: v.string(),
    logPath: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const html = await render(
      MentorReminderEmail({
        mentorName: args.mentorName,
        orgName: args.orgName,
        logoUrl: args.logoUrl,
        sessionNumber: args.sessionNumber,
        sessionDate: args.sessionDate,
        logUrl: `${siteUrl()}${args.logPath}`,
      }),
    );
    await resend.sendEmail(ctx, {
      from: sender(args.orgName),
      to: args.to,
      subject: `Quick reminder: log session ${args.sessionNumber}`,
      html,
    });
    return null;
  },
});

export const sendTrainingReminder = internalAction({
  args: {
    to: v.string(),
    mentorName: v.string(),
    orgName: v.string(),
    logoUrl: v.optional(v.string()),
    items: v.array(
      v.object({
        title: v.string(),
        kind: v.union(
          v.literal("due_soon"),
          v.literal("overdue"),
          v.literal("live_soon"),
        ),
        when: v.string(),
      }),
    ),
    trainingPath: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const html = await render(
      TrainingReminderEmail({
        mentorName: args.mentorName,
        orgName: args.orgName,
        logoUrl: args.logoUrl,
        items: args.items,
        trainingUrl: `${siteUrl()}${args.trainingPath}`,
      }),
    );
    await resend.sendEmail(ctx, {
      from: sender(args.orgName),
      to: args.to,
      subject: "A note about your training",
      html,
    });
    return null;
  },
});
