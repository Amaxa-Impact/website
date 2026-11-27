import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

import {
  assignmentValidator,
  attendanceValidator,
  channelLinkValidator,
  guideSessionFields,
  liveSessionValidator,
  logAnswerValidator,
  logQuestionValidator,
  memberAttendanceValidator,
  mentorTypeValidator,
  quizQuestionValidator,
  resourceValidator,
  sessionContentValidator,
  sessionLogAnswerValidator,
  sessionLogQuestionValidator,
  trackValidator,
} from "./mentorPortal/validators";
import { bufferMethodValidator } from "./taskFields";

const spanUnitValidator = v.union(
  v.literal("days"),
  v.literal("weeks"),
  v.literal("months"),
);

export default defineSchema({
  siteUser: defineTable({
    userId: v.string(),
    role: v.union(v.literal("admin"), v.literal("coach")),
  }).index("by_userId", ["userId"]),

  users: defineTable({
    authId: v.string(),
    email: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    profilePictureUrl: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_authId", ["authId"])
    .index("by_email", ["email"]),

  // The sessions a program runs, numbered from 1. What is in `coachContent` is
  // seen by coaches only; `sharedContent` is seen by everyone on a team.
  programSessions: defineTable({
    programId: v.id("programs"),
    number: v.number(),
    title: v.string(),
    coachContent: v.optional(sessionContentValidator),
    sharedContent: v.optional(sessionContentValidator),
    updatedAt: v.number(),
  }).index("by_program_and_number", ["programId", "number"]),

  // The post-session log a coach submits after each session, for the program's
  // admin to review: attendance, concerns about particular students, and so on.
  // One per coach per session.
  programSessionLogs: defineTable({
    programId: v.id("programs"),
    sessionId: v.id("programSessions"),
    projectId: v.id("projects"),
    mentorId: v.id("mentors"),
    answers: v.array(sessionLogAnswerValidator),
    submittedBy: v.string(),
    submittedByName: v.string(),
    submittedAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_mentor_and_session", ["mentorId", "sessionId"])
    .index("by_session", ["sessionId"])
    .index("by_project", ["projectId"]),

  // A person in a program, with their role there. They may not be on a team yet:
  // Manage Users assigns them to one. Team membership itself is userToProject.
  programMembers: defineTable({
    programId: v.id("programs"),
    userId: v.string(),
    role: v.union(v.literal("coach"), v.literal("member")),
    mentorType: v.optional(mentorTypeValidator),
    addedBy: v.string(),
    addedAt: v.number(),
  })
    .index("by_program", ["programId"])
    .index("by_user_and_program", ["userId", "programId"]),

  workspaces: defineTable({
    name: v.string(),
    slug: v.string(),
    createdBy: v.string(),
    createdAt: v.number(),
    deletedAt: v.optional(v.number()),
  })
    .index("by_slug", ["slug"])
    .index("by_createdBy", ["createdBy"]),

  workspaceToUser: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.string(),
    role: v.union(v.literal("owner"), v.literal("admin"), v.literal("member")),
  })
    .index("by_userId", ["userId"])
    .index("by_workspaceId", ["workspaceId"])
    .index("by_userId_and_workspaceId", ["userId", "workspaceId"])
    .index("by_workspaceId_and_role", ["workspaceId", "role"]),

  workspaceInvitations: defineTable({
    workspaceId: v.id("workspaces"),
    email: v.string(),
    role: v.union(v.literal("admin"), v.literal("member")),
    invitedBy: v.string(),
    createdAt: v.number(),
    expiresAt: v.number(),
    token: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("accepted"),
      v.literal("expired"),
      v.literal("revoked"),
    ),
    // Where the person is placed once they join: one entry per program, with
    // their role there and, optionally, the team and (for coaches) mentor type.
    placements: v.optional(
      v.array(
        v.object({
          programId: v.id("programs"),
          role: v.union(v.literal("coach"), v.literal("member")),
          mentorType: v.optional(mentorTypeValidator),
          teamId: v.optional(v.id("projects")),
        }),
      ),
    ),
  })
    .index("by_email", ["email"])
    .index("by_workspaceId", ["workspaceId"])
    .index("by_email_and_workspaceId", ["email", "workspaceId"])
    .index("by_token", ["token"])
    .index("by_status", ["status"]),

  projects: defineTable({
    name: v.string(),
    description: v.string(),
    // TODO: Migrate to v.id("workspaces") - requires data migration for existing records
    workspaceId: v.string(),
    // Critical Chain v2. Dates are ISO calendar dates (YYYY-MM-DD). All
    // optional so existing projects are unaffected; the builder only changes
    // behaviour when ccpmV2 is true.
    ccpmV2: v.optional(v.boolean()),
    startDate: v.optional(v.string()),
    deadline: v.optional(v.string()),
    bufferMethod: v.optional(v.union(v.literal("half"), v.literal("rss"))),
    safeRatio: v.optional(v.number()),
    // The finish date the team agreed to at the end of guided setup.
    commitment: v.optional(
      v.object({
        date: v.string(),
        confirmedAt: v.number(),
        confirmedBy: v.string(),
      }),
    ),
    // The program this team belongs to. Optional only so existing projects
    // load before the backfill runs; new projects always get one.
    programId: v.optional(v.id("programs")),
  })
    .index("by_workspaceId", ["workspaceId"])
    .index("by_programId", ["programId"]),

  // A course or cohort an organization (workspace) runs. Its teams are the
  // projects that point at it. Settings are all optional and fall back to the
  // defaults in programFields.ts.
  programs: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    description: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("archived")),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
    settings: v.optional(
      v.object({
        defaultTemplateId: v.optional(v.id("projectTemplates")),
        bufferMethod: v.optional(bufferMethodValidator),
        safeRatio: v.optional(v.number()),
        mentorPortalEnabled: v.optional(v.boolean()),
        coachLabel: v.optional(v.string()),
        memberLabel: v.optional(v.string()),
        homeLabel: v.optional(v.string()),
        planLabel: v.optional(v.string()),
        hubLabel: v.optional(v.string()),
      }),
    ),
    // How the program runs: its length and how often it meets, which decide how
    // many sessions it has (see programSessions), what it calls them, and the
    // questions coaches answer in their post-session log.
    structure: v.optional(
      v.object({
        length: v.object({ value: v.number(), unit: spanUnitValidator }),
        frequency: v.object({ value: v.number(), unit: spanUnitValidator }),
        sessionLabel: v.optional(v.string()),
        sessionsLabel: v.optional(v.string()),
        logQuestions: v.optional(v.array(sessionLogQuestionValidator)),
      }),
    ),
    // Set on the program created for projects that existed before programs.
    isDefault: v.optional(v.boolean()),
    // The slug this program had when it was its own top-level record, so the
    // old address can redirect to it.
    legacySlug: v.optional(v.string()),
    createdBy: v.string(),
    createdAt: v.number(),
  })
    .index("by_workspaceId", ["workspaceId"])
    .index("by_workspaceId_and_status", ["workspaceId", "status"])
    .index("by_legacySlug", ["legacySlug"]),

  workstreams: defineTable({
    projectId: v.id("projects"),
    name: v.string(),
    colour: v.string(),
  }).index("by_project", ["projectId"]),

  projectTemplates: defineTable({
    name: v.string(),
    description: v.optional(v.string()),
    createdBy: v.string(),
    isPublic: v.boolean(),
    workspaceId: v.union(v.id("workspaces"), v.null()),
  })
    .index("by_createdBy", ["createdBy"])
    .index("by_isPublic", ["isPublic"])
    .index("by_workspaceId", ["workspaceId"])
    .index("by_workspaceId_and_isPublic", ["workspaceId", "isPublic"]),

  templateTasks: defineTable({
    templateId: v.id("projectTemplates"),
    label: v.string(),
    description: v.optional(v.string()),
    status: v.union(
      v.literal("todo"),
      v.literal("in_progress"),
      v.literal("completed"),
      v.literal("blocked"),
    ),
    priority: v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
    position: v.object({
      x: v.number(),
      y: v.number(),
    }),
    dependencies: v.array(v.id("templateTasks")),
  }).index("by_templateId", ["templateId"]),

  tasks: defineTable({
    projectId: v.id("projects"),
    label: v.optional(v.string()),
    description: v.optional(v.string()),
    // Stored values are stable; v2 relabels them: completed = Done,
    // blocked = Unable to Complete, waiting = Waiting on someone.
    status: v.optional(
      v.union(
        v.literal("todo"),
        v.literal("in_progress"),
        v.literal("completed"),
        v.literal("blocked"),
        v.literal("waiting"),
      ),
    ),
    assignedTo: v.optional(v.string()),
    dueDate: v.optional(v.number()),
    priority: v.optional(
      v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
    ),
    // Critical Chain v2 (calendar days; dates are ISO YYYY-MM-DD)
    bestDays: v.optional(v.number()),
    safeDays: v.optional(v.number()),
    workstreamId: v.optional(v.id("workstreams")),
    actualStart: v.optional(v.string()),
    actualFinish: v.optional(v.string()),
    daysRemaining: v.optional(v.number()),
    isExternal: v.optional(v.boolean()),
    externalContact: v.optional(v.string()),
    followUpDate: v.optional(v.string()),
    // Legacy fields - task data now stored in separate fields above
    data: v.optional(
      v.object({
        label: v.optional(v.string()),
        description: v.optional(v.string()),
        status: v.optional(v.string()),
        assignedTo: v.optional(v.string()),
        dueDate: v.optional(v.number()),
        priority: v.optional(v.string()),
      }),
    ),
    position: v.optional(
      v.object({
        x: v.number(),
        y: v.number(),
      }),
    ),
    type: v.optional(v.string()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    style: v.optional(
      v.object({
        backgroundColor: v.optional(v.string()),
        borderColor: v.optional(v.string()),
        color: v.optional(v.string()),
      }),
    ),
    selected: v.optional(v.boolean()),
    dragging: v.optional(v.boolean()),
  })
    .index("by_project", ["projectId"])
    .index("by_project_and_status", ["projectId", "status"])
    .index("by_project_and_assignedTo", ["projectId", "assignedTo"]),

  taskNodes: defineTable({
    taskId: v.id("tasks"),
    projectId: v.id("projects"),
    type: v.string(),
    position: v.object({
      x: v.number(),
      y: v.number(),
    }),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    style: v.optional(
      v.object({
        backgroundColor: v.optional(v.string()),
        borderColor: v.optional(v.string()),
        color: v.optional(v.string()),
      }),
    ),
  })
    .index("by_task", ["taskId"])
    .index("by_project", ["projectId"]),

  edges: defineTable({
    projectId: v.id("projects"),
    source: v.id("tasks"),
    target: v.id("tasks"),
    type: v.string(),
    sourceHandle: v.optional(v.string()),
    targetHandle: v.optional(v.string()),
    label: v.optional(v.string()),
    style: v.optional(
      v.object({
        stroke: v.optional(v.string()),
        strokeWidth: v.optional(v.number()),
      }),
    ),
    animated: v.optional(v.boolean()),
  })
    .index("by_project", ["projectId"])
    .index("by_source", ["source"])
    .index("by_target", ["target"])
    .index("by_project_and_source", ["projectId", "source"]),

  userToProject: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.string(),
    projectId: v.id("projects"),
    role: v.union(v.literal("coach"), v.literal("member")),
  })
    .index("by_userId", ["userId"])
    .index("by_projectId", ["projectId"])
    .index("by_userId_and_projectId", ["userId", "projectId"])
    .index("by_projectId_and_role", ["projectId", "role"]),

  taskUpdates: defineTable({
    taskId: v.id("tasks"),
    projectId: v.id("projects"),
    userId: v.string(),
    date: v.string(),
    daysRemaining: v.optional(v.number()),
    status: v.union(
      v.literal("todo"),
      v.literal("in_progress"),
      v.literal("completed"),
      v.literal("blocked"),
      v.literal("waiting"),
    ),
  })
    .index("by_task", ["taskId"])
    .index("by_project_and_date", ["projectId", "date"]),

  weeklySnapshots: defineTable({
    projectId: v.id("projects"),
    date: v.string(),
    chainCompletePct: v.number(),
    bufferUsedPct: v.number(),
    bufferUsedDays: v.number(),
    zone: v.union(v.literal("green"), v.literal("yellow"), v.literal("red")),
    finishEarliest: v.string(),
    finishLatest: v.string(),
    note: v.optional(v.string()),
  }).index("by_project_and_date", ["projectId", "date"]),

  applicationForms: defineTable({
    title: v.string(),
    description: v.optional(v.string()),
    isPublished: v.boolean(),
    slug: v.string(),
    createdBy: v.string(),
  })
    .index("by_slug", ["slug"])
    .index("by_published", ["isPublished"]),

  applicationFormSections: defineTable({
    formId: v.id("applicationForms"),
    title: v.string(),
    description: v.optional(v.string()),
    order: v.number(),
    condition: v.optional(
      v.object({
        sourceFieldId: v.id("applicationFormFields"),
        operator: v.union(
          v.literal("equals"),
          v.literal("notEquals"),
          v.literal("contains"),
        ),
        value: v.union(v.string(), v.array(v.string())),
      }),
    ),
  })
    .index("by_form", ["formId"])
    .index("by_form_and_order", ["formId", "order"]),

  applicationFormFields: defineTable({
    formId: v.id("applicationForms"),
    sectionId: v.optional(v.id("applicationFormSections")),
    label: v.string(),
    description: v.optional(v.string()),
    type: v.union(
      v.literal("text"),
      v.literal("textarea"),
      v.literal("number"),
      v.literal("select"),
      v.literal("multiselect"),
      v.literal("file"),
    ),
    required: v.boolean(),
    order: v.number(),
    options: v.optional(v.array(v.string())),
    min: v.optional(v.number()),
    max: v.optional(v.number()),
    fileConfig: v.optional(
      v.object({
        maxSizeBytes: v.number(),
        allowedMimeTypes: v.array(v.string()),
        maxFiles: v.optional(v.number()),
      }),
    ),
    condition: v.optional(
      v.object({
        sourceFieldId: v.id("applicationFormFields"),
        operator: v.union(
          v.literal("equals"),
          v.literal("notEquals"),
          v.literal("contains"),
        ),
        value: v.union(v.string(), v.array(v.string())),
      }),
    ),
  })
    .index("by_form", ["formId"])
    .index("by_form_and_order", ["formId", "order"])
    .index("by_section", ["sectionId"]),

  applicationResponses: defineTable({
    formId: v.id("applicationForms"),
    submittedAt: v.number(),
    applicantEmail: v.string(),
    applicantName: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("reviewed"),
      v.literal("accepted"),
      v.literal("rejected"),
    ),
  })
    .index("by_form", ["formId"])
    .index("by_form_and_status", ["formId", "status"])
    .index("by_email", ["applicantEmail"]),

  applicationFieldResponses: defineTable({
    responseId: v.id("applicationResponses"),
    fieldId: v.id("applicationFormFields"),
    value: v.union(
      v.string(),
      v.array(v.string()),
      v.object({
        type: v.literal("file"),
        files: v.array(
          v.object({
            blobId: v.string(),
            path: v.string(),
            filename: v.string(),
            contentType: v.string(),
            sizeBytes: v.number(),
          }),
        ),
      }),
    ),
  })
    .index("by_response", ["responseId"])
    .index("by_fieldId", ["fieldId"]),

  interviewTimeSlots: defineTable({
    formId: v.id("applicationForms"),
    startTime: v.number(),
    timezone: v.string(),
    assignedAdminId: v.optional(v.string()),
    isBooked: v.boolean(),
    bookedByResponseId: v.optional(v.id("applicationResponses")),
    createdBy: v.string(),
    createdAt: v.number(),
  })
    .index("by_form", ["formId"])
    .index("by_form_and_booked", ["formId", "isBooked"])
    .index("by_booked_response", ["bookedByResponseId"]),

  schedulingTokens: defineTable({
    responseId: v.id("applicationResponses"),
    formId: v.id("applicationForms"),
    token: v.string(),
    expiresAt: v.optional(v.number()),
    emailSentAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_response", ["responseId"]),

  presence: defineTable({
    room: v.string(),
    user: v.string(),
    data: v.object({
      x: v.optional(v.number()),
      y: v.optional(v.number()),
      cursor: v.optional(
        v.object({
          x: v.number(),
          y: v.number(),
        }),
      ),
      selection: v.optional(v.array(v.string())),
      name: v.optional(v.string()),
      color: v.optional(v.string()),
      emoji: v.optional(v.string()),
    }),
    created: v.number(),
    latestJoin: v.number(),
    updated: v.number(),
  })
    .index("by_room", ["room"])
    .index("by_room_and_user", ["room", "user"]),

  // Mentor portal. Everything hangs off a project for now. Participants and
  // groups are the shared mentee records other features should reuse. They
  // hold first name and last initial only, because participants are refugees.
  mentorPortalSettings: defineTable({
    projectId: v.id("projects"),
    orgName: v.optional(v.string()),
    logoStorageId: v.optional(v.id("_storage")),
    logQuestions: v.array(logQuestionValidator),
    channelLinks: v.array(channelLinkValidator),
  }).index("by_project", ["projectId"]),

  mentors: defineTable({
    projectId: v.id("projects"),
    userId: v.optional(v.string()),
    name: v.string(),
    email: v.string(),
    mentorType: mentorTypeValidator,
    timezone: v.optional(v.string()),
    status: v.union(
      v.literal("invited"),
      v.literal("active"),
      v.literal("removed"),
    ),
    inviteToken: v.optional(v.string()),
    inviteExpiresAt: v.optional(v.number()),
    invitedBy: v.string(),
    remindersOff: v.optional(v.boolean()),
    // Memberships accepting the invite created, so removal can undo them.
    grantedProjectMembership: v.optional(v.boolean()),
    grantedWorkspaceMembership: v.optional(v.boolean()),
  })
    .index("by_project", ["projectId"])
    .index("by_project_and_email", ["projectId", "email"])
    .index("by_project_and_userId", ["projectId", "userId"])
    .index("by_inviteToken", ["inviteToken"]),

  participants: defineTable({
    projectId: v.id("projects"),
    firstName: v.string(),
    lastInitial: v.string(),
    cohort: v.optional(v.string()),
    programTrack: v.optional(v.string()),
    archivedAt: v.optional(v.number()),
    // Set when the mentee is a student with an account (a team member).
    userId: v.optional(v.string()),
  })
    .index("by_project", ["projectId"])
    .index("by_project_and_userId", ["projectId", "userId"]),

  participantGroups: defineTable({
    projectId: v.id("projects"),
    name: v.string(),
    memberIds: v.array(v.id("participants")),
    cohort: v.optional(v.string()),
    archivedAt: v.optional(v.number()),
  }).index("by_project", ["projectId"]),

  mentorOnboardingModules: defineTable({
    // Training belongs to a program and is shared by all its teams' mentors
    // (see the Training Hub). `projectId` is only set on modules saved on a team
    // before that, and is kept for the record after they move.
    programId: v.optional(v.id("programs")),
    projectId: v.optional(v.id("projects")),
    title: v.string(),
    order: v.number(),
    tracks: v.array(trackValidator),
    body: v.optional(v.string()),
    videoUrl: v.optional(v.string()),
    isRecording: v.optional(v.boolean()),
    linkUrl: v.optional(v.string()),
    fileStorageId: v.optional(v.id("_storage")),
    fileName: v.optional(v.string()),
    quiz: v.optional(v.array(quizQuestionValidator)),
    retiredAt: v.optional(v.number()),
    // Training Hub v2. All optional: a module without them behaves as before.
    kind: v.optional(v.union(v.literal("self_paced"), v.literal("live"))),
    live: v.optional(liveSessionValidator),
    resources: v.optional(v.array(resourceValidator)),
    estimatedMinutes: v.optional(v.number()),
    // Missing means required.
    required: v.optional(v.boolean()),
    // Due on a fixed date (YYYY-MM-DD) or this many days from the program's
    // start date (negative is before it). A fixed date wins.
    dueDate: v.optional(v.string()),
    dueOffsetDays: v.optional(v.number()),
    // Locked until the nearest earlier required session is complete.
    requiresPrevious: v.optional(v.boolean()),
    assignment: v.optional(assignmentValidator),
    // A statement the mentor confirms by typing their name.
    signOffStatement: v.optional(v.string()),
    policyIds: v.optional(v.array(v.id("trainingPolicies"))),
    passMarkPercent: v.optional(v.number()),
    updatedAt: v.optional(v.number()),
  })
    .index("by_project", ["projectId"])
    .index("by_program", ["programId"]),

  // A policy mentors must acknowledge. Editing the text bumps `version`, which
  // asks every mentor to acknowledge it again.
  trainingPolicies: defineTable({
    programId: v.id("programs"),
    title: v.string(),
    body: v.string(),
    version: v.number(),
    changeNote: v.optional(v.string()),
    updatedAt: v.number(),
    retiredAt: v.optional(v.number()),
  }).index("by_program", ["programId"]),

  mentorPolicyAcks: defineTable({
    projectId: v.id("projects"),
    policyId: v.id("trainingPolicies"),
    mentorId: v.id("mentors"),
    version: v.number(),
    typedName: v.string(),
    acknowledgedAt: v.number(),
  })
    .index("by_mentor_and_policy", ["mentorId", "policyId"])
    .index("by_policy", ["policyId"]),

  mentorOnboardingSubmissions: defineTable({
    projectId: v.id("projects"),
    moduleId: v.id("mentorOnboardingModules"),
    mentorId: v.id("mentors"),
    text: v.optional(v.string()),
    url: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    fileName: v.optional(v.string()),
    submittedAt: v.number(),
    status: v.union(
      v.literal("submitted"),
      v.literal("reviewed"),
      v.literal("needs_changes"),
    ),
    feedback: v.optional(v.string()),
    reviewedAt: v.optional(v.number()),
  })
    .index("by_mentor_and_module", ["mentorId", "moduleId"])
    .index("by_module", ["moduleId"]),

  mentorQuizAttempts: defineTable({
    projectId: v.id("projects"),
    moduleId: v.id("mentorOnboardingModules"),
    mentorId: v.id("mentors"),
    score: v.number(),
    total: v.number(),
    passed: v.boolean(),
    // Positions of the questions answered wrongly, for the "most missed" stats.
    missed: v.array(v.number()),
    attemptedAt: v.number(),
  })
    .index("by_mentor_and_module", ["mentorId", "moduleId"])
    .index("by_module", ["moduleId"]),

  mentorOnboardingSignoffs: defineTable({
    projectId: v.id("projects"),
    moduleId: v.id("mentorOnboardingModules"),
    mentorId: v.id("mentors"),
    typedName: v.string(),
    statement: v.string(),
    signedAt: v.number(),
  })
    .index("by_mentor_and_module", ["mentorId", "moduleId"])
    .index("by_module", ["moduleId"]),

  // Whether a mentor was at a live session (marked by an admin) and whether they
  // watched its recording instead.
  mentorSessionAttendance: defineTable({
    projectId: v.id("projects"),
    moduleId: v.id("mentorOnboardingModules"),
    mentorId: v.id("mentors"),
    attended: v.boolean(),
    markedAt: v.optional(v.number()),
    watchedRecordingAt: v.optional(v.number()),
  })
    .index("by_mentor_and_module", ["mentorId", "moduleId"])
    .index("by_module", ["moduleId"]),

  mentorTrainingFeedback: defineTable({
    projectId: v.id("projects"),
    moduleId: v.id("mentorOnboardingModules"),
    mentorId: v.id("mentors"),
    rating: v.number(),
    comment: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_mentor_and_module", ["mentorId", "moduleId"])
    .index("by_module", ["moduleId"]),

  // Which training reminders a mentor has had, so each goes out only once.
  trainingReminders: defineTable({
    mentorId: v.id("mentors"),
    moduleId: v.id("mentorOnboardingModules"),
    kind: v.string(),
    sentAt: v.number(),
  }).index("by_mentor_and_module", ["mentorId", "moduleId"]),

  // Readiness items that cannot be read from the team's data (a signed contract).
  teamMilestones: defineTable({
    projectId: v.id("projects"),
    key: v.string(),
    doneAt: v.number(),
  }).index("by_project_and_key", ["projectId", "key"]),

  mentorOnboardingCompletions: defineTable({
    projectId: v.id("projects"),
    moduleId: v.id("mentorOnboardingModules"),
    mentorId: v.id("mentors"),
    completedAt: v.number(),
    quizScore: v.optional(v.number()),
    quizTotal: v.optional(v.number()),
  })
    .index("by_project", ["projectId"])
    .index("by_mentor", ["mentorId"])
    .index("by_mentor_and_module", ["mentorId", "moduleId"])
    .index("by_module", ["moduleId"]),

  mentorGuides: defineTable({
    projectId: v.id("projects"),
    title: v.string(),
    track: trackValidator,
    version: v.number(),
    archivedAt: v.optional(v.number()),
  }).index("by_project", ["projectId"]),

  mentorGuideSessions: defineTable({
    guideId: v.id("mentorGuides"),
    sessionNumber: v.number(),
    ...guideSessionFields,
  }).index("by_guide_and_number", ["guideId", "sessionNumber"]),

  mentorAssignments: defineTable({
    projectId: v.id("projects"),
    mentorId: v.id("mentors"),
    guideId: v.id("mentorGuides"),
    track: trackValidator,
    participantId: v.optional(v.id("participants")),
    groupId: v.optional(v.id("participantGroups")),
    startDate: v.string(),
    endedAt: v.optional(v.number()),
  })
    .index("by_project", ["projectId"])
    .index("by_mentor", ["mentorId"])
    .index("by_guide", ["guideId"])
    .index("by_participant", ["participantId"])
    .index("by_group", ["groupId"]),

  mentorAssignmentSessions: defineTable({
    projectId: v.id("projects"),
    assignmentId: v.id("mentorAssignments"),
    mentorId: v.id("mentors"),
    sessionNumber: v.number(),
    date: v.string(),
    // Cleared once logged, reminded, or the assignment ends.
    needsReminder: v.boolean(),
  })
    .index("by_assignment_and_number", ["assignmentId", "sessionNumber"])
    .index("by_project_and_date", ["projectId", "date"])
    .index("by_mentor", ["mentorId"])
    .index("by_needsReminder_and_date", ["needsReminder", "date"]),

  mentorSessionLogs: defineTable({
    projectId: v.id("projects"),
    assignmentId: v.id("mentorAssignments"),
    assignmentSessionId: v.id("mentorAssignmentSessions"),
    mentorId: v.id("mentors"),
    sessionNumber: v.number(),
    guideId: v.id("mentorGuides"),
    guideVersion: v.number(),
    date: v.string(),
    attendance: attendanceValidator,
    memberAttendance: v.optional(v.array(memberAttendanceValidator)),
    topics: v.string(),
    notes: v.string(),
    answers: v.array(logAnswerValidator),
    openedAt: v.number(),
    submittedAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_project_and_date", ["projectId", "date"])
    .index("by_assignmentSession", ["assignmentSessionId"]),

  mentorFollowUps: defineTable({
    projectId: v.id("projects"),
    logId: v.id("mentorSessionLogs"),
    mentorId: v.id("mentors"),
    note: v.string(),
    createdAt: v.number(),
    resolvedAt: v.optional(v.number()),
    resolvedBy: v.optional(v.string()),
  })
    .index("by_project", ["projectId"])
    .index("by_log", ["logId"]),

  mentorCheckIns: defineTable({
    projectId: v.id("projects"),
    title: v.string(),
    startsAt: v.number(),
    joinUrl: v.string(),
    note: v.optional(v.string()),
    cancelledAt: v.optional(v.number()),
  }).index("by_project_and_startsAt", ["projectId", "startsAt"]),

  mentorAuditEvents: defineTable({
    projectId: v.id("projects"),
    actorId: v.string(),
    entity: v.union(
      v.literal("guide"),
      v.literal("assignment"),
      v.literal("log"),
    ),
    entityId: v.string(),
    summary: v.string(),
    at: v.number(),
  }).index("by_project_and_at", ["projectId", "at"]),

  rateLimits: defineTable({
    userId: v.string(),
    action: v.string(),
    count: v.number(),
    windowStart: v.number(),
  }).index("by_userId_and_action", ["userId", "action"]),
});
