import type { Metadata } from "next";

import { WorkspaceUsersClient } from "./client";

export const metadata: Metadata = {
  title: "People",
  description: "Everyone in the organization, across all programs",
};

// The admin layout already limits this to the organization's admins.
export default function WorkspaceUsersPage() {
  return <WorkspaceUsersClient />;
}
