import { ConvexError, v } from "convex/values";

import type { Id } from "../_generated/dataModel";
import { adminMutation, adminQuery, inProject, requireText } from "./access";

function cleanInitial(value: string): string {
  const letters = [...value.trim().replace(/\.$/, "")];
  if (letters.length !== 1) {
    throw new ConvexError("Last initial must be a single letter");
  }
  return (letters[0] ?? "").toUpperCase();
}

const personFields = {
  firstName: v.string(),
  lastInitial: v.string(),
  cohort: v.optional(v.string()),
  programTrack: v.optional(v.string()),
};

function cleanPerson(person: {
  firstName: string;
  lastInitial: string;
  cohort?: string;
  programTrack?: string;
}) {
  return {
    firstName: requireText(person.firstName, "First name", 60),
    lastInitial: cleanInitial(person.lastInitial),
    ...(person.cohort?.trim() ? { cohort: person.cohort.trim() } : {}),
    ...(person.programTrack?.trim()
      ? { programTrack: person.programTrack.trim() }
      : {}),
  };
}

export const list = adminQuery({
  args: {},
  handler: async (ctx) => {
    const projectId = ctx.project._id;
    const [participants, groups] = await Promise.all([
      ctx.db
        .query("participants")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      ctx.db
        .query("participantGroups")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
    ]);
    return {
      participants: participants
        .filter((p) => !p.archivedAt)
        .sort((a, b) => a.firstName.localeCompare(b.firstName)),
      groups: groups
        .filter((g) => !g.archivedAt)
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  },
});

export const createMany = adminMutation({
  args: { people: v.array(v.object(personFields)) },
  returns: v.number(),
  handler: async (ctx, { people }) => {
    if (people.length === 0 || people.length > 200) {
      throw new ConvexError("Add between 1 and 200 mentees at a time");
    }
    const cleaned = people.map(cleanPerson);
    for (const person of cleaned) {
      await ctx.db.insert("participants", {
        projectId: ctx.project._id,
        ...person,
      });
    }
    return cleaned.length;
  },
});

export const update = adminMutation({
  args: { participantId: v.id("participants"), ...personFields },
  returns: v.null(),
  handler: async (ctx, { participantId, ...person }) => {
    inProject(await ctx.db.get(participantId), ctx.project._id, "Mentee");
    await ctx.db.patch(participantId, {
      cohort: undefined,
      programTrack: undefined,
      ...cleanPerson(person),
    });
    return null;
  },
});

export const archive = adminMutation({
  args: { participantId: v.id("participants") },
  returns: v.null(),
  handler: async (ctx, { participantId }) => {
    inProject(await ctx.db.get(participantId), ctx.project._id, "Mentee");
    const assignments = await ctx.db
      .query("mentorAssignments")
      .withIndex("by_participant", (q) => q.eq("participantId", participantId))
      .collect();
    if (assignments.some((a) => !a.endedAt)) {
      throw new ConvexError("End this mentee's assignments first");
    }
    await ctx.db.patch(participantId, { archivedAt: Date.now() });
    return null;
  },
});

const groupFields = {
  name: v.string(),
  memberIds: v.array(v.id("participants")),
  cohort: v.optional(v.string()),
};

async function checkMembers(
  get: (id: Id<"participants">) => Promise<{
    projectId: Id<"projects">;
  } | null>,
  memberIds: Id<"participants">[],
  projectId: Id<"projects">,
) {
  if (memberIds.length === 0) {
    throw new ConvexError("A group needs at least one member");
  }
  for (const id of memberIds) {
    inProject(await get(id), projectId, "Mentee");
  }
}

export const createGroup = adminMutation({
  args: groupFields,
  returns: v.id("participantGroups"),
  handler: async (ctx, { name, memberIds, cohort }) => {
    await checkMembers((id) => ctx.db.get(id), memberIds, ctx.project._id);
    return await ctx.db.insert("participantGroups", {
      projectId: ctx.project._id,
      name: requireText(name, "Group name"),
      memberIds: [...new Set(memberIds)],
      ...(cohort?.trim() ? { cohort: cohort.trim() } : {}),
    });
  },
});

export const updateGroup = adminMutation({
  args: { groupId: v.id("participantGroups"), ...groupFields },
  returns: v.null(),
  handler: async (ctx, { groupId, name, memberIds, cohort }) => {
    inProject(await ctx.db.get(groupId), ctx.project._id, "Group");
    await checkMembers((id) => ctx.db.get(id), memberIds, ctx.project._id);
    await ctx.db.patch(groupId, {
      name: requireText(name, "Group name"),
      memberIds: [...new Set(memberIds)],
      cohort: cohort?.trim() ? cohort.trim() : undefined,
    });
    return null;
  },
});

export const archiveGroup = adminMutation({
  args: { groupId: v.id("participantGroups") },
  returns: v.null(),
  handler: async (ctx, { groupId }) => {
    inProject(await ctx.db.get(groupId), ctx.project._id, "Group");
    const assignments = await ctx.db
      .query("mentorAssignments")
      .withIndex("by_group", (q) => q.eq("groupId", groupId))
      .collect();
    if (assignments.some((a) => !a.endedAt)) {
      throw new ConvexError("End this group's assignment first");
    }
    await ctx.db.patch(groupId, { archivedAt: Date.now() });
    return null;
  },
});
