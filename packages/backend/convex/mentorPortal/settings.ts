import { ConvexError, v } from "convex/values";

import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { adminMutation, adminQuery, assertWebUrl, requireText } from "./access";
import { channelLinkValidator, logQuestionValidator } from "./validators";

const MAX_QUESTIONS = 10;
const MAX_CHANNELS = 5;

async function upsert(
  ctx: MutationCtx,
  project: Doc<"projects">,
  patch: Partial<Doc<"mentorPortalSettings">>,
) {
  const existing = await ctx.db
    .query("mentorPortalSettings")
    .withIndex("by_project", (q) => q.eq("projectId", project._id))
    .unique();
  if (existing) {
    await ctx.db.patch(existing._id, patch);
  } else {
    await ctx.db.insert("mentorPortalSettings", {
      projectId: project._id,
      logQuestions: [],
      channelLinks: [],
      ...patch,
    });
  }
}

export const get = adminQuery({
  args: {},
  handler: async (ctx) => {
    const settings = await ctx.db
      .query("mentorPortalSettings")
      .withIndex("by_project", (q) => q.eq("projectId", ctx.project._id))
      .unique();
    return {
      orgName: settings?.orgName ?? "",
      hasLogo: Boolean(settings?.logoStorageId),
      logQuestions: settings?.logQuestions ?? [],
      channelLinks: settings?.channelLinks ?? [],
    };
  },
});

export const saveBranding = adminMutation({
  args: {
    orgName: v.string(),
    logoStorageId: v.optional(v.id("_storage")),
    removeLogo: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, { orgName, logoStorageId, removeLogo }) => {
    const name = orgName.trim();
    if (name.length > 80) {
      throw new ConvexError("Organization name is too long");
    }
    await upsert(ctx, ctx.project, {
      orgName: name === "" ? undefined : name,
      ...(logoStorageId ? { logoStorageId } : {}),
      ...(removeLogo ? { logoStorageId: undefined } : {}),
    });
    return null;
  },
});

export const saveQuestions = adminMutation({
  args: { questions: v.array(logQuestionValidator) },
  returns: v.null(),
  handler: async (ctx, { questions }) => {
    if (questions.length > MAX_QUESTIONS) {
      throw new ConvexError(`You can have up to ${MAX_QUESTIONS} questions`);
    }
    const cleaned = questions.map((q) => {
      const options = q.options?.map((o) => o.trim()).filter(Boolean);
      if (q.kind === "single_choice" && (options?.length ?? 0) < 2) {
        throw new ConvexError(`"${q.label}" needs at least 2 options`);
      }
      return {
        id: q.id,
        kind: q.kind,
        label: requireText(q.label, "Question"),
        ...(q.kind === "single_choice" ? { options } : {}),
      };
    });
    await upsert(ctx, ctx.project, { logQuestions: cleaned });
    return null;
  },
});

export const saveChannels = adminMutation({
  args: { channels: v.array(channelLinkValidator) },
  returns: v.null(),
  handler: async (ctx, { channels }) => {
    if (channels.length > MAX_CHANNELS) {
      throw new ConvexError(`You can show up to ${MAX_CHANNELS} links`);
    }
    await upsert(ctx, ctx.project, {
      channelLinks: channels.map((c) => ({
        label: requireText(c.label, "Link name"),
        url: assertWebUrl(c.url, "Link"),
      })),
    });
    return null;
  },
});
