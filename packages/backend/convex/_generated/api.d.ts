/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as applicationFormFields from "../applicationFormFields.js";
import type * as applicationFormSections from "../applicationFormSections.js";
import type * as applicationForms from "../applicationForms.js";
import type * as applicationResponses from "../applicationResponses.js";
import type * as auth from "../auth.js";
import type * as consolidation from "../consolidation.js";
import type * as crons from "../crons.js";
import type * as custom from "../custom.js";
import type * as dashboard from "../dashboard.js";
import type * as e2eTestData from "../e2eTestData.js";
import type * as edges from "../edges.js";
import type * as emails_MentorInviteEmail from "../emails/MentorInviteEmail.js";
import type * as emails_MentorReminderEmail from "../emails/MentorReminderEmail.js";
import type * as emails_RejectionEmail from "../emails/RejectionEmail.js";
import type * as emails_SchedulingEmail from "../emails/SchedulingEmail.js";
import type * as emails_TrainingReminderEmail from "../emails/TrainingReminderEmail.js";
import type * as emails_WorkspaceInvitationEmail from "../emails/WorkspaceInvitationEmail.js";
import type * as files from "../files.js";
import type * as fs from "../fs.js";
import type * as graph from "../graph.js";
import type * as http from "../http.js";
import type * as interviewTimeSlots from "../interviewTimeSlots.js";
import type * as mentorPortal_access from "../mentorPortal/access.js";
import type * as mentorPortal_assignments from "../mentorPortal/assignments.js";
import type * as mentorPortal_checkIns from "../mentorPortal/checkIns.js";
import type * as mentorPortal_demo from "../mentorPortal/demo.js";
import type * as mentorPortal_email from "../mentorPortal/email.js";
import type * as mentorPortal_guides from "../mentorPortal/guides.js";
import type * as mentorPortal_logs from "../mentorPortal/logs.js";
import type * as mentorPortal_mentors from "../mentorPortal/mentors.js";
import type * as mentorPortal_onboarding from "../mentorPortal/onboarding.js";
import type * as mentorPortal_participants from "../mentorPortal/participants.js";
import type * as mentorPortal_policies from "../mentorPortal/policies.js";
import type * as mentorPortal_programSessions from "../mentorPortal/programSessions.js";
import type * as mentorPortal_readiness from "../mentorPortal/readiness.js";
import type * as mentorPortal_reminders from "../mentorPortal/reminders.js";
import type * as mentorPortal_schedule from "../mentorPortal/schedule.js";
import type * as mentorPortal_settings from "../mentorPortal/settings.js";
import type * as mentorPortal_trainingAdmin from "../mentorPortal/trainingAdmin.js";
import type * as mentorPortal_trainingFields from "../mentorPortal/trainingFields.js";
import type * as mentorPortal_trainingHub from "../mentorPortal/trainingHub.js";
import type * as mentorPortal_trainingModules from "../mentorPortal/trainingModules.js";
import type * as mentorPortal_trainingProgress from "../mentorPortal/trainingProgress.js";
import type * as mentorPortal_trainingReminders from "../mentorPortal/trainingReminders.js";
import type * as mentorPortal_trainingRules from "../mentorPortal/trainingRules.js";
import type * as mentorPortal_validators from "../mentorPortal/validators.js";
import type * as migrations from "../migrations.js";
import type * as permissions from "../permissions.js";
import type * as presence from "../presence.js";
import type * as programFields from "../programFields.js";
import type * as programPeople from "../programPeople.js";
import type * as programStructure from "../programStructure.js";
import type * as programStructureRules from "../programStructureRules.js";
import type * as programs from "../programs.js";
import type * as projectTemplates from "../projectTemplates.js";
import type * as projects from "../projects.js";
import type * as schedulingEmail from "../schedulingEmail.js";
import type * as schedulingInternal from "../schedulingInternal.js";
import type * as schedulingTokens from "../schedulingTokens.js";
import type * as taskFields from "../taskFields.js";
import type * as taskUpdates from "../taskUpdates.js";
import type * as tasks from "../tasks.js";
import type * as teamRules from "../teamRules.js";
import type * as templateTasks from "../templateTasks.js";
import type * as userToProjects from "../userToProjects.js";
import type * as users from "../users.js";
import type * as workspaceInvitationEmail from "../workspaceInvitationEmail.js";
import type * as workspaceInvitations from "../workspaceInvitations.js";
import type * as workspaceToUser from "../workspaceToUser.js";
import type * as workspaces from "../workspaces.js";
import type * as workstreams from "../workstreams.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  applicationFormFields: typeof applicationFormFields;
  applicationFormSections: typeof applicationFormSections;
  applicationForms: typeof applicationForms;
  applicationResponses: typeof applicationResponses;
  auth: typeof auth;
  consolidation: typeof consolidation;
  crons: typeof crons;
  custom: typeof custom;
  dashboard: typeof dashboard;
  e2eTestData: typeof e2eTestData;
  edges: typeof edges;
  "emails/MentorInviteEmail": typeof emails_MentorInviteEmail;
  "emails/MentorReminderEmail": typeof emails_MentorReminderEmail;
  "emails/RejectionEmail": typeof emails_RejectionEmail;
  "emails/SchedulingEmail": typeof emails_SchedulingEmail;
  "emails/TrainingReminderEmail": typeof emails_TrainingReminderEmail;
  "emails/WorkspaceInvitationEmail": typeof emails_WorkspaceInvitationEmail;
  files: typeof files;
  fs: typeof fs;
  graph: typeof graph;
  http: typeof http;
  interviewTimeSlots: typeof interviewTimeSlots;
  "mentorPortal/access": typeof mentorPortal_access;
  "mentorPortal/assignments": typeof mentorPortal_assignments;
  "mentorPortal/checkIns": typeof mentorPortal_checkIns;
  "mentorPortal/demo": typeof mentorPortal_demo;
  "mentorPortal/email": typeof mentorPortal_email;
  "mentorPortal/guides": typeof mentorPortal_guides;
  "mentorPortal/logs": typeof mentorPortal_logs;
  "mentorPortal/mentors": typeof mentorPortal_mentors;
  "mentorPortal/onboarding": typeof mentorPortal_onboarding;
  "mentorPortal/participants": typeof mentorPortal_participants;
  "mentorPortal/policies": typeof mentorPortal_policies;
  "mentorPortal/programSessions": typeof mentorPortal_programSessions;
  "mentorPortal/readiness": typeof mentorPortal_readiness;
  "mentorPortal/reminders": typeof mentorPortal_reminders;
  "mentorPortal/schedule": typeof mentorPortal_schedule;
  "mentorPortal/settings": typeof mentorPortal_settings;
  "mentorPortal/trainingAdmin": typeof mentorPortal_trainingAdmin;
  "mentorPortal/trainingFields": typeof mentorPortal_trainingFields;
  "mentorPortal/trainingHub": typeof mentorPortal_trainingHub;
  "mentorPortal/trainingModules": typeof mentorPortal_trainingModules;
  "mentorPortal/trainingProgress": typeof mentorPortal_trainingProgress;
  "mentorPortal/trainingReminders": typeof mentorPortal_trainingReminders;
  "mentorPortal/trainingRules": typeof mentorPortal_trainingRules;
  "mentorPortal/validators": typeof mentorPortal_validators;
  migrations: typeof migrations;
  permissions: typeof permissions;
  presence: typeof presence;
  programFields: typeof programFields;
  programPeople: typeof programPeople;
  programStructure: typeof programStructure;
  programStructureRules: typeof programStructureRules;
  programs: typeof programs;
  projectTemplates: typeof projectTemplates;
  projects: typeof projects;
  schedulingEmail: typeof schedulingEmail;
  schedulingInternal: typeof schedulingInternal;
  schedulingTokens: typeof schedulingTokens;
  taskFields: typeof taskFields;
  taskUpdates: typeof taskUpdates;
  tasks: typeof tasks;
  teamRules: typeof teamRules;
  templateTasks: typeof templateTasks;
  userToProjects: typeof userToProjects;
  users: typeof users;
  workspaceInvitationEmail: typeof workspaceInvitationEmail;
  workspaceInvitations: typeof workspaceInvitations;
  workspaceToUser: typeof workspaceToUser;
  workspaces: typeof workspaces;
  workstreams: typeof workstreams;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  fs: {
    lib: {
      commitFiles: FunctionReference<
        "mutation",
        "internal",
        {
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          files: Array<{
            attributes?: { expiresAt?: number };
            basis?: null | string;
            blobId: string;
            path: string;
          }>;
        },
        null
      >;
      copyByPath: FunctionReference<
        "mutation",
        "internal",
        {
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          destPath: string;
          sourcePath: string;
        },
        null
      >;
      deleteByPath: FunctionReference<
        "mutation",
        "internal",
        {
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          path: string;
        },
        null
      >;
      getDownloadUrl: FunctionReference<
        "action",
        "internal",
        {
          blobId: string;
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          extraParams?: Record<string, string>;
        },
        string
      >;
      list: FunctionReference<
        "query",
        "internal",
        {
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          paginationOpts: {
            cursor: string | null;
            endCursor?: string | null;
            id?: number;
            maximumBytesRead?: number;
            maximumRowsRead?: number;
            numItems: number;
          };
          prefix?: string;
        },
        {
          continueCursor: string;
          isDone: boolean;
          page: Array<{
            attributes?: { expiresAt?: number };
            blobId: string;
            contentType: string;
            path: string;
            size: number;
          }>;
        }
      >;
      moveByPath: FunctionReference<
        "mutation",
        "internal",
        {
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          destPath: string;
          sourcePath: string;
        },
        null
      >;
      registerPendingUpload: FunctionReference<
        "mutation",
        "internal",
        {
          blobId: string;
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          contentType: string;
          size: number;
        },
        null
      >;
      stat: FunctionReference<
        "query",
        "internal",
        {
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          path: string;
        },
        null | {
          attributes?: { expiresAt?: number };
          blobId: string;
          contentType: string;
          path: string;
          size: number;
        }
      >;
      transact: FunctionReference<
        "mutation",
        "internal",
        {
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          ops: Array<
            | {
                dest: { basis?: null | string; path: string };
                op: "move";
                source: {
                  attributes?: { expiresAt?: number };
                  blobId: string;
                  contentType: string;
                  path: string;
                  size: number;
                };
              }
            | {
                dest: { basis?: null | string; path: string };
                op: "copy";
                source: {
                  attributes?: { expiresAt?: number };
                  blobId: string;
                  contentType: string;
                  path: string;
                  size: number;
                };
              }
            | {
                op: "delete";
                source: {
                  attributes?: { expiresAt?: number };
                  blobId: string;
                  contentType: string;
                  path: string;
                  size: number;
                };
              }
            | {
                attributes: { expiresAt?: null | number };
                op: "setAttributes";
                source: {
                  attributes?: { expiresAt?: number };
                  blobId: string;
                  contentType: string;
                  path: string;
                  size: number;
                };
              }
          >;
        },
        null
      >;
    };
    ops: {
      basics: {
        copyByPath: FunctionReference<
          "mutation",
          "internal",
          {
            config: {
              blobGracePeriod?: number;
              downloadUrlTtl?: number;
              storage:
                | {
                    apiKey: string;
                    cdnHostname: string;
                    region?: string;
                    storageZoneName: string;
                    tokenKey?: string;
                    type: "bunny";
                  }
                | { type: "test" };
            };
            destPath: string;
            sourcePath: string;
          },
          null
        >;
        deleteByPath: FunctionReference<
          "mutation",
          "internal",
          {
            config: {
              blobGracePeriod?: number;
              downloadUrlTtl?: number;
              storage:
                | {
                    apiKey: string;
                    cdnHostname: string;
                    region?: string;
                    storageZoneName: string;
                    tokenKey?: string;
                    type: "bunny";
                  }
                | { type: "test" };
            };
            path: string;
          },
          null
        >;
        list: FunctionReference<
          "query",
          "internal",
          {
            config: {
              blobGracePeriod?: number;
              downloadUrlTtl?: number;
              storage:
                | {
                    apiKey: string;
                    cdnHostname: string;
                    region?: string;
                    storageZoneName: string;
                    tokenKey?: string;
                    type: "bunny";
                  }
                | { type: "test" };
            };
            paginationOpts: {
              cursor: string | null;
              endCursor?: string | null;
              id?: number;
              maximumBytesRead?: number;
              maximumRowsRead?: number;
              numItems: number;
            };
            prefix?: string;
          },
          {
            continueCursor: string;
            isDone: boolean;
            page: Array<{
              attributes?: { expiresAt?: number };
              blobId: string;
              contentType: string;
              path: string;
              size: number;
            }>;
          }
        >;
        moveByPath: FunctionReference<
          "mutation",
          "internal",
          {
            config: {
              blobGracePeriod?: number;
              downloadUrlTtl?: number;
              storage:
                | {
                    apiKey: string;
                    cdnHostname: string;
                    region?: string;
                    storageZoneName: string;
                    tokenKey?: string;
                    type: "bunny";
                  }
                | { type: "test" };
            };
            destPath: string;
            sourcePath: string;
          },
          null
        >;
        stat: FunctionReference<
          "query",
          "internal",
          {
            config: {
              blobGracePeriod?: number;
              downloadUrlTtl?: number;
              storage:
                | {
                    apiKey: string;
                    cdnHostname: string;
                    region?: string;
                    storageZoneName: string;
                    tokenKey?: string;
                    type: "bunny";
                  }
                | { type: "test" };
            };
            path: string;
          },
          null | {
            attributes?: { expiresAt?: number };
            blobId: string;
            contentType: string;
            path: string;
            size: number;
          }
        >;
      };
      transact: {
        commitFiles: FunctionReference<
          "mutation",
          "internal",
          {
            config: {
              blobGracePeriod?: number;
              downloadUrlTtl?: number;
              storage:
                | {
                    apiKey: string;
                    cdnHostname: string;
                    region?: string;
                    storageZoneName: string;
                    tokenKey?: string;
                    type: "bunny";
                  }
                | { type: "test" };
            };
            files: Array<{
              attributes?: { expiresAt?: number };
              basis?: null | string;
              blobId: string;
              path: string;
            }>;
          },
          null
        >;
        transact: FunctionReference<
          "mutation",
          "internal",
          {
            config: {
              blobGracePeriod?: number;
              downloadUrlTtl?: number;
              storage:
                | {
                    apiKey: string;
                    cdnHostname: string;
                    region?: string;
                    storageZoneName: string;
                    tokenKey?: string;
                    type: "bunny";
                  }
                | { type: "test" };
            };
            ops: Array<
              | {
                  dest: { basis?: null | string; path: string };
                  op: "move";
                  source: {
                    attributes?: { expiresAt?: number };
                    blobId: string;
                    contentType: string;
                    path: string;
                    size: number;
                  };
                }
              | {
                  dest: { basis?: null | string; path: string };
                  op: "copy";
                  source: {
                    attributes?: { expiresAt?: number };
                    blobId: string;
                    contentType: string;
                    path: string;
                    size: number;
                  };
                }
              | {
                  op: "delete";
                  source: {
                    attributes?: { expiresAt?: number };
                    blobId: string;
                    contentType: string;
                    path: string;
                    size: number;
                  };
                }
              | {
                  attributes: { expiresAt?: null | number };
                  op: "setAttributes";
                  source: {
                    attributes?: { expiresAt?: number };
                    blobId: string;
                    contentType: string;
                    path: string;
                    size: number;
                  };
                }
            >;
          },
          null
        >;
      };
    };
    transfer: {
      getDownloadUrl: FunctionReference<
        "action",
        "internal",
        {
          blobId: string;
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          extraParams?: Record<string, string>;
        },
        string
      >;
      registerPendingUpload: FunctionReference<
        "mutation",
        "internal",
        {
          blobId: string;
          config: {
            blobGracePeriod?: number;
            downloadUrlTtl?: number;
            storage:
              | {
                  apiKey: string;
                  cdnHostname: string;
                  region?: string;
                  storageZoneName: string;
                  tokenKey?: string;
                  type: "bunny";
                }
              | { type: "test" };
          };
          contentType: string;
          size: number;
        },
        null
      >;
    };
  };
  resend: {
    lib: {
      cancelEmail: FunctionReference<
        "mutation",
        "internal",
        { emailId: string },
        null
      >;
      cleanupAbandonedEmails: FunctionReference<
        "mutation",
        "internal",
        { olderThan?: number },
        null
      >;
      cleanupOldEmails: FunctionReference<
        "mutation",
        "internal",
        { olderThan?: number },
        null
      >;
      createManualEmail: FunctionReference<
        "mutation",
        "internal",
        {
          from: string;
          headers?: Array<{ name: string; value: string }>;
          replyTo?: Array<string>;
          subject: string;
          to: Array<string> | string;
        },
        string
      >;
      get: FunctionReference<
        "query",
        "internal",
        { emailId: string },
        {
          bcc?: Array<string>;
          bounced?: boolean;
          cc?: Array<string>;
          clicked?: boolean;
          complained: boolean;
          createdAt: number;
          deliveryDelayed?: boolean;
          errorMessage?: string;
          failed?: boolean;
          finalizedAt: number;
          from: string;
          headers?: Array<{ name: string; value: string }>;
          html?: string;
          opened: boolean;
          replyTo: Array<string>;
          resendId?: string;
          segment: number;
          status:
            | "waiting"
            | "queued"
            | "cancelled"
            | "sent"
            | "delivered"
            | "delivery_delayed"
            | "bounced"
            | "failed";
          subject?: string;
          template?: {
            id: string;
            variables?: Record<string, string | number>;
          };
          text?: string;
          to: Array<string>;
        } | null
      >;
      getStatus: FunctionReference<
        "query",
        "internal",
        { emailId: string },
        {
          bounced: boolean;
          clicked: boolean;
          complained: boolean;
          deliveryDelayed: boolean;
          errorMessage: string | null;
          failed: boolean;
          opened: boolean;
          status:
            | "waiting"
            | "queued"
            | "cancelled"
            | "sent"
            | "delivered"
            | "delivery_delayed"
            | "bounced"
            | "failed";
        } | null
      >;
      handleEmailEvent: FunctionReference<
        "mutation",
        "internal",
        { event: any },
        null
      >;
      sendEmail: FunctionReference<
        "mutation",
        "internal",
        {
          bcc?: Array<string>;
          cc?: Array<string>;
          from: string;
          headers?: Array<{ name: string; value: string }>;
          html?: string;
          options: {
            apiKey: string;
            initialBackoffMs: number;
            onEmailEvent?: { fnHandle: string };
            retryAttempts: number;
            testMode: boolean;
          };
          replyTo?: Array<string>;
          subject?: string;
          template?: {
            id: string;
            variables?: Record<string, string | number>;
          };
          text?: string;
          to: Array<string>;
        },
        string
      >;
      updateManualEmail: FunctionReference<
        "mutation",
        "internal",
        {
          emailId: string;
          errorMessage?: string;
          resendId?: string;
          status:
            | "waiting"
            | "queued"
            | "cancelled"
            | "sent"
            | "delivered"
            | "delivery_delayed"
            | "bounced"
            | "failed";
        },
        null
      >;
    };
  };
  workOSAuthKit: {
    lib: {
      enqueueWebhookEvent: FunctionReference<
        "mutation",
        "internal",
        {
          apiKey: string;
          event: string;
          eventId: string;
          eventTypes?: Array<string>;
          logLevel?: "DEBUG";
          onEventHandle?: string;
          updatedAt?: string;
        },
        any
      >;
      getAuthUser: FunctionReference<
        "query",
        "internal",
        { id: string },
        {
          createdAt: string;
          email: string;
          emailVerified: boolean;
          externalId?: null | string;
          firstName?: null | string;
          id: string;
          lastName?: null | string;
          lastSignInAt?: null | string;
          locale?: null | string;
          metadata: Record<string, any>;
          profilePictureUrl?: null | string;
          updatedAt: string;
        } | null
      >;
    };
  };
};
