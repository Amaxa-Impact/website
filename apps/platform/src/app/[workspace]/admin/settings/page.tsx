import type { Metadata } from "next";

import { WorkspaceSettingsClient } from "./client";

export const metadata: Metadata = {
  title: "Organization Settings",
  description: "Manage organization settings",
};

export default function WorkspaceSettingsPage() {
  return <WorkspaceSettingsClient />;
}
