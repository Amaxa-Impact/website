import type { Metadata } from "next";
import { PortalShell } from "@/components/mentor-portal/portal-shell";

export const metadata: Metadata = {
  title: "Mentor portal",
  description: "Mentor training, weekly guides and session logs",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PortalShell>{children}</PortalShell>;
}
