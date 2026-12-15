import type { ReactNode } from "react";
import { assertWorkspaceAdminAccess } from "@/lib/permissions/workspaces";

import { SetupNav } from "../_components/setup-nav";

/** Program Setup: tabs for how the program is built and run. */
export default async function SetupLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ workspace: string; programId: string }>;
}) {
  const { workspace, programId } = await params;
  await assertWorkspaceAdminAccess(workspace);
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-6 py-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Program Setup</h1>
        <p className="text-muted-foreground text-sm">
          How this program is built and run.
        </p>
      </div>
      <SetupNav base={`/${workspace}/program/${programId}/setup`} />
      {children}
    </div>
  );
}
