import { ConvexError, v } from "convex/values";

import { internalMutation } from "../_generated/server";
import { addDays, todayUtc, weeklyDates } from "./schedule";

const PROJECT_NAME = "Mentor Portal Demo";
const WEEK = 7;

const SOFT_TOPICS = [
  "Getting to know each other",
  "Setting goals",
  "Communicating with confidence",
  "Active listening",
  "Giving and receiving feedback",
  "Time management",
  "Working in teams",
  "Handling conflict",
  "Presenting your ideas",
  "Networking",
  "Writing a strong CV",
  "Interview practice",
  "Personal brand",
  "Negotiating an offer",
  "Looking ahead",
];

const TECH_TOPICS = [
  "Kick-off and product idea",
  "Scrum basics and the first sprint",
  "AWS foundations",
  "Designing the data model",
  "Adding AI features",
  "Mid-project review",
  "Testing with users",
  "Security and deployment",
  "Polishing the product",
  "Preparing the demo",
  "Demo rehearsal",
  "Retrospective",
];

/**
 * Fictional data for demos, in its own new project. Run from the CLI only:
 * npx convex run mentorPortal/demo:seed '{"workspaceSlug":"...","ownerEmail":"..."}'
 * Nobody is emailed. The owner becomes a coach and an active mentor.
 */
export const seed = internalMutation({
  args: { workspaceSlug: v.string(), ownerEmail: v.string() },
  handler: async (ctx, { workspaceSlug, ownerEmail }) => {
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", workspaceSlug))
      .unique();
    if (!workspace) {
      throw new ConvexError("Workspace not found");
    }
    const owner = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", ownerEmail))
      .first();
    if (!owner) {
      throw new ConvexError("No user with that email");
    }
    const existing = await ctx.db
      .query("projects")
      .filter((q) =>
        q.and(
          q.eq(q.field("workspaceId"), workspace._id),
          q.eq(q.field("name"), PROJECT_NAME),
        ),
      )
      .first();
    if (existing) {
      throw new ConvexError(`"${PROJECT_NAME}" already exists`);
    }

    const projectId = await ctx.db.insert("projects", {
      name: PROJECT_NAME,
      description: "Fictional data for demonstrating the mentor portal",
      workspaceId: workspace._id,
    });
    await ctx.db.insert("userToProject", {
      workspaceId: workspace._id,
      userId: owner.authId,
      projectId,
      role: "coach",
    });
    await ctx.db.insert("mentorPortalSettings", {
      projectId,
      orgName: "Naamal",
      logQuestions: [
        {
          id: "confidence",
          label: "How confident did they seem?",
          kind: "scale",
        },
        {
          id: "pace",
          label: "How was the pace of the guide?",
          kind: "single_choice",
          options: ["Too slow", "About right", "Too fast"],
        },
      ],
      channelLinks: [
        { label: "Mentor WhatsApp group", url: "https://example.org/whatsapp" },
      ],
    });

    const moduleRows = [
      {
        title: "Welcome and program context",
        body: "What the program is, who it serves, and how mentoring fits in.\n\nRead this first.",
        tracks: ["soft_skills", "technical"] as const,
      },
      {
        title: "Understanding the refugee context",
        body: "Ten minutes on the context participants come from, including Eritrea, and what that means for how you mentor.",
        tracks: ["soft_skills", "technical"] as const,
      },
      {
        title: "The mentoring process",
        body: "How sessions run week by week, and what we ask you to record.",
        videoUrl: "https://example.org/onboarding-call",
        isRecording: true,
        tracks: ["soft_skills", "technical"] as const,
      },
      {
        title: "Listening and mentoring techniques",
        linkUrl: "https://example.org/listening",
        body: "Practical techniques for your first conversations.",
        tracks: ["soft_skills"] as const,
        quiz: [
          {
            question: "What matters most in a first session?",
            options: ["Giving advice", "Listening and building trust"],
            correctIndex: 1,
          },
        ],
      },
      {
        title: "Mentoring a capstone team",
        body: "How to guide a team building with AWS, AI, Kanban and Scrum.",
        tracks: ["technical"] as const,
      },
    ];
    const demoProgramId = (await ctx.db.get(projectId))?.programId;
    const moduleIds = [];
    for (const [index, row] of moduleRows.entries()) {
      moduleIds.push(
        await ctx.db.insert("mentorOnboardingModules", {
          // Training belongs to the team's program when it has one.
          ...(demoProgramId ? { programId: demoProgramId } : { projectId }),
          order: index + 1,
          ...row,
          tracks: [...row.tracks],
        }),
      );
    }

    const addGuide = async (
      title: string,
      track: "soft_skills" | "technical",
      topics: string[],
    ) => {
      const guideId = await ctx.db.insert("mentorGuides", {
        projectId,
        title,
        track,
        version: 1,
      });
      for (const [index, topic] of topics.entries()) {
        await ctx.db.insert("mentorGuideSessions", {
          guideId,
          sessionNumber: index + 1,
          title: topic,
          objectives: `By the end of this session, your mentee can talk confidently about: ${topic.toLowerCase()}.`,
          prompts:
            "What went well since we last spoke?\nWhat feels hardest about this topic?\nWhat will you try before next week?",
          resources: "Session handout: https://example.org/handout",
          postActivities: "Agree one small action to try before next week.",
        });
      }
      return guideId;
    };
    const softGuide = await addGuide(
      "Soft-skills mentoring",
      "soft_skills",
      SOFT_TOPICS,
    );
    const techGuide = await addGuide(
      "Capstone technical mentoring",
      "technical",
      TECH_TOPICS,
    );

    const addParticipant = (firstName: string, lastInitial: string) =>
      ctx.db.insert("participants", {
        projectId,
        firstName,
        lastInitial,
        cohort: "Demo cohort",
      });
    const amira = await addParticipant("Amira", "K");
    const bilal = await addParticipant("Bilal", "S");
    const dina = await addParticipant("Dina", "H");
    const eman = await addParticipant("Eman", "T");
    const farid = await addParticipant("Farid", "M");
    const groupId = await ctx.db.insert("participantGroups", {
      projectId,
      name: "Team Nile",
      memberIds: [dina, eman, farid],
      cohort: "Demo cohort",
    });

    const you = await ctx.db.insert("mentors", {
      projectId,
      userId: owner.authId,
      name: owner.firstName ?? "Demo mentor",
      email: owner.email.toLowerCase(),
      mentorType: "both",
      status: "active",
      invitedBy: owner.authId,
      timezone: "UTC",
      // Nothing should reach a real inbox from demo data.
      remindersOff: true,
    });
    const hana = await ctx.db.insert("mentors", {
      projectId,
      name: "Hana Example",
      email: "hana@example.com",
      mentorType: "soft_skills",
      status: "invited",
      invitedBy: owner.authId,
      inviteExpiresAt: Date.now() + WEEK * 86_400_000,
      inviteToken: crypto.randomUUID().replace(/-/g, ""),
    });
    const [firstModule] = moduleIds;
    if (!firstModule) throw new ConvexError("No modules");
    await ctx.db.insert("mentorOnboardingCompletions", {
      projectId,
      moduleId: firstModule,
      mentorId: you,
      completedAt: Date.now(),
    });

    const today = todayUtc(Date.now());
    const start = addDays(today, -3 * WEEK);
    const assign = async (
      mentorId: typeof you,
      guideId: typeof softGuide,
      track: "soft_skills" | "technical",
      count: number,
      subject: { participantId: typeof amira } | { groupId: typeof groupId },
    ) => {
      const assignmentId = await ctx.db.insert("mentorAssignments", {
        projectId,
        mentorId,
        guideId,
        track,
        startDate: start,
        ...subject,
      });
      const ids = [];
      for (const [index, date] of weeklyDates(start, count).entries()) {
        ids.push(
          await ctx.db.insert("mentorAssignmentSessions", {
            projectId,
            assignmentId,
            mentorId,
            sessionNumber: index + 1,
            date,
            needsReminder: false,
          }),
        );
      }
      return { assignmentId, ids };
    };

    const first = await assign(
      you,
      softGuide,
      "soft_skills",
      SOFT_TOPICS.length,
      {
        participantId: amira,
      },
    );
    const logs = [
      { number: 1, notes: "A warm first conversation." },
      {
        number: 2,
        notes: "Goals are clear, but work hours are getting in the way.",
      },
    ];
    let lastLog = null;
    for (const { number, notes } of logs) {
      const sessionId = first.ids[number - 1];
      if (!sessionId) throw new ConvexError("No session");
      lastLog = await ctx.db.insert("mentorSessionLogs", {
        projectId,
        assignmentId: first.assignmentId,
        assignmentSessionId: sessionId,
        mentorId: you,
        sessionNumber: number,
        guideId: softGuide,
        guideVersion: 1,
        date: addDays(start, (number - 1) * WEEK),
        attendance: "held",
        topics: SOFT_TOPICS[number - 1] ?? "",
        notes,
        answers: [
          {
            questionId: "confidence",
            label: "How confident did they seem?",
            value: "4",
          },
        ],
        openedAt: Date.now() - 150_000,
        submittedAt: Date.now(),
        updatedAt: Date.now(),
      });
    }
    if (lastLog) {
      await ctx.db.insert("mentorFollowUps", {
        projectId,
        logId: lastLog,
        mentorId: you,
        note: "May need help balancing sessions with a new job.",
        createdAt: Date.now(),
      });
    }
    await assign(you, techGuide, "technical", TECH_TOPICS.length, { groupId });
    await assign(hana, softGuide, "soft_skills", SOFT_TOPICS.length, {
      participantId: bilal,
    });

    await ctx.db.insert("mentorCheckIns", {
      projectId,
      title: "Monthly mentor check-in",
      startsAt: Date.now() + 5 * 86_400_000,
      joinUrl: "https://example.org/zoom",
      note: "Bring any questions.",
    });
    return {
      projectId,
      path: `/${workspace.slug}/team/${projectId}/mentor-portal`,
    };
  },
});
