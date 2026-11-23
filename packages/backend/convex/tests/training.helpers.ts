import { convexTest } from "convex-test";
import { vi } from "vitest";

import type { Id } from "../_generated/dataModel";
import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "./test.setup";

vi.stubEnv("NODE_ENV", "production");

export const P = api.mentorPortal;
export const TODAY = "2026-11-09";

/**
 * One organization with two programs. Program A has two teams (t1, t2),
 * program B has one (t3). `lead` coaches t1 only; `org_admin` administers the
 * organization; `other_admin` administers a different one.
 */
export async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const org = await ctx.db.insert("workspaces", {
      name: "ámaxa",
      slug: "amaxa",
      createdBy: "org_admin",
      createdAt: now,
    });
    const otherOrg = await ctx.db.insert("workspaces", {
      name: "Naamal",
      slug: "naamal",
      createdBy: "other_admin",
      createdAt: now,
    });
    for (const [workspaceId, userId, role] of [
      [org, "org_admin", "admin"],
      [otherOrg, "other_admin", "admin"],
    ] as const) {
      await ctx.db.insert("workspaceToUser", { workspaceId, userId, role });
    }
    await ctx.db.insert("siteUser", { userId: "super", role: "admin" });

    const program = (name: string) =>
      ctx.db.insert("programs", {
        workspaceId: org,
        name,
        status: "active",
        createdBy: "org_admin",
        createdAt: now,
      });
    const programA = await program("Fall Cohort");
    const programB = await program("Undergraduate Research");
    const team = (name: string, programId?: Id<"programs">) =>
      ctx.db.insert("projects", {
        name,
        description: "",
        workspaceId: org,
        ...(programId ? { programId } : {}),
      });
    const t1 = await team("Team 1", programA);
    const t2 = await team("Team 2", programA);
    const t3 = await team("Team 3", programB);
    const loose = await team("Team with no program");
    await ctx.db.insert("userToProject", {
      workspaceId: org,
      userId: "lead",
      projectId: t1,
      role: "coach",
    });
    return { org, programA, programB, t1, t2, t3, loose };
  });

  const as = (subject: string) =>
    t.withIdentity({ subject, email: `${subject}@x.org` });
  const orgAdmin = as("org_admin");

  const addMentor = async (
    name: string,
    projectId: Id<"projects">,
    type: "soft_skills" | "technical" | "both" = "both",
  ) => {
    // An organization admin manages every team; a coach only their own.
    const id = await orgAdmin.mutation(P.mentors.invite, {
      projectId,
      name,
      email: `${name}@x.org`,
      mentorType: type,
    });
    const token = await t.run(async (ctx) =>
      String((await ctx.db.get(id))?.inviteToken),
    );
    await as(name).mutation(P.mentors.acceptInvite, { token });
    return { id, api: as(name) };
  };

  const saveModule = (
    programId: Id<"programs">,
    title: string,
    extra: Record<string, unknown> = {},
    who = orgAdmin,
  ) =>
    who.mutation(P.trainingHub.saveModule, {
      programId,
      title,
      tracks: ["soft_skills", "technical"],
      body: "text",
      ...extra,
    });

  return { t, as, orgAdmin, addMentor, saveModule, ...ids };
}

export type Env = Awaited<ReturnType<typeof setup>>;

/** A value that must exist (for tests that look something up). */
export function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error("Expected a value");
  }
  return value;
}
