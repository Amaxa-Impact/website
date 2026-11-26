import { redirectToProgram } from "@/lib/redirect-to-program";

/**
 * Training moved out of a team's mentor portal into the program's Training Hub.
 * Send an old link there, or to the portal if the team has no program.
 */
export default function OldTrainingPage({
  params,
}: {
  params: Promise<{ workspace: string; projectId: string }>;
}) {
  return redirectToProgram(params, "/training", "/mentor-portal");
}
