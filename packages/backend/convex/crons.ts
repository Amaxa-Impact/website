import { cronJobs } from "convex/server";

import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
  "cleanup expired invitations",
  { hourUTC: 3, minuteUTC: 0 },
  internal.workspaceInvitations.cleanupExpired,
);

crons.hourly(
  "mentor session log reminders",
  { minuteUTC: 15 },
  internal.mentorPortal.reminders.sendDue,
);

crons.daily(
  "mentor training reminders",
  { hourUTC: 14, minuteUTC: 0 },
  internal.mentorPortal.trainingReminders.sendDue,
);

export default crons;
