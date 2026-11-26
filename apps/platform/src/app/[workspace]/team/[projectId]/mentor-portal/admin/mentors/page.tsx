import { redirectToProgram } from "@/lib/redirect-to-program";

/**
 * Mentors and mentees are managed with everyone else in the program's Manage
 * Users. Send an old link there.
 */
export default function OldPeoplePage({
  params,
}: {
  params: Promise<{ workspace: string; projectId: string }>;
}) {
  return redirectToProgram(params, "/users", "/mentor-portal/admin/logs");
}
