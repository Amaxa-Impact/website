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

export default crons;
