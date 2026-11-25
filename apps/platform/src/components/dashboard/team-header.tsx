"use client";

import { SidebarTrigger } from "@amaxa/ui/sidebar";

/**
 * The bar above every team page: just the sidebar toggle. There is no
 * breadcrumb trail here; the sidebar is how people move around a team.
 */
export function TeamHeader() {
  return (
    <header className="border-border bg-background sticky top-0 z-10 border-b">
      <div className="flex items-center gap-2 px-4 py-3">
        <SidebarTrigger className="-ml-1" />
      </div>
    </header>
  );
}
