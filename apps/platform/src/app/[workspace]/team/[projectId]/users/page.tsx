import { redirectToProgram } from "@/lib/redirect-to-program";

/**
 * A team's people are managed in its program's Manage Users, by organization
 * admins. Send an old link there.
 */
export default function UsersPage({
  params,
}: {
  params: Promise<{ workspace: string; projectId: string }>;
}) {
  return redirectToProgram(params, "/users", "");
}
