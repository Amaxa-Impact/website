import { ConvexError, v } from "convex/values";

import {
  adminMutation,
  adminQuery,
  assertWebUrl,
  inProject,
  portalQuery,
  requireText,
} from "./access";

const fields = {
  title: v.string(),
  startsAt: v.number(),
  joinUrl: v.string(),
  note: v.optional(v.string()),
};

function clean(input: {
  title: string;
  startsAt: number;
  joinUrl: string;
  note?: string;
}) {
  if (!Number.isFinite(input.startsAt)) {
    throw new ConvexError("Choose a date and time");
  }
  return {
    title: requireText(input.title, "Title"),
    startsAt: input.startsAt,
    joinUrl: assertWebUrl(input.joinUrl, "Join link"),
    note: input.note?.trim() ? input.note.trim() : undefined,
  };
}

export const listAdmin = adminQuery({
  args: {},
  handler: async (ctx) =>
    await ctx.db
      .query("mentorCheckIns")
      .withIndex("by_project_and_startsAt", (q) =>
        q.eq("projectId", ctx.project._id),
      )
      .order("desc")
      .take(100),
});

export const create = adminMutation({
  args: fields,
  returns: v.id("mentorCheckIns"),
  handler: async (ctx, input) =>
    await ctx.db.insert("mentorCheckIns", {
      projectId: ctx.project._id,
      ...clean(input),
    }),
});

export const update = adminMutation({
  args: { checkInId: v.id("mentorCheckIns"), ...fields },
  returns: v.null(),
  handler: async (ctx, { checkInId, ...input }) => {
    inProject(await ctx.db.get(checkInId), ctx.project._id, "Check-in");
    await ctx.db.patch(checkInId, clean(input));
    return null;
  },
});

export const cancel = adminMutation({
  args: { checkInId: v.id("mentorCheckIns") },
  returns: v.null(),
  handler: async (ctx, { checkInId }) => {
    inProject(await ctx.db.get(checkInId), ctx.project._id, "Check-in");
    await ctx.db.patch(checkInId, { cancelledAt: Date.now() });
    return null;
  },
});

/** Upcoming check-ins and the program's own channels, for the support page. */
export const support = portalQuery({
  args: { after: v.number() },
  handler: async (ctx, { after }) => {
    const [checkIns, settings] = await Promise.all([
      ctx.db
        .query("mentorCheckIns")
        .withIndex("by_project_and_startsAt", (q) =>
          q.eq("projectId", ctx.project._id).gte("startsAt", after),
        )
        .take(50),
      ctx.db
        .query("mentorPortalSettings")
        .withIndex("by_project", (q) => q.eq("projectId", ctx.project._id))
        .unique(),
    ]);
    return {
      checkIns: checkIns
        .filter((c) => !c.cancelledAt)
        .map((c) => ({
          id: c._id,
          title: c.title,
          startsAt: c.startsAt,
          joinUrl: c.joinUrl,
          note: c.note ?? null,
        })),
      channels: settings?.channelLinks ?? [],
    };
  },
});
