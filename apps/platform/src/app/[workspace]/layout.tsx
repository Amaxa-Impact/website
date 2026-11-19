import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { WorkspaceProvider } from "@/components/workspace/context";
import {
  hasWorkspaceAccess,
  redirectIfOldAddress,
} from "@/lib/permissions/workspaces";

interface WorkspaceLayoutProps {
  children: ReactNode;
  params: Promise<{ workspace: string }>;
}

export default async function WorkspaceLayout({
  children,
  params,
}: WorkspaceLayoutProps) {
  const { workspace: slug } = await params;

  const access = await hasWorkspaceAccess(slug);
  if (!access.data?.authorized) {
    // A program that used to have its own address sends people to its page.
    await redirectIfOldAddress(slug);
    notFound();
  }

  return <WorkspaceProvider slug={slug}>{children}</WorkspaceProvider>;
}
