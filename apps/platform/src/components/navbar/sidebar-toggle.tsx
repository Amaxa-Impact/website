"use client";

import { SidebarTrigger } from "@amaxa/ui/sidebar";

/**
 * There is no top bar: all navigation lives in the sidebar. These are the two
 * ways to open and close it.
 */

/** Sits in the sidebar's header and collapses it to icons (desktop). */
export function SidebarCollapseButton() {
  return <SidebarTrigger className="hidden shrink-0 md:inline-flex" />;
}

/**
 * On phones the sidebar is hidden off-screen, so this small floating button in
 * the top-left corner is the only way to open it. Hidden on desktop. Render it
 * as the first thing inside the page's content column.
 */
export function MobileSidebarTrigger() {
  return (
    <>
      <SidebarTrigger className="bg-background fixed top-3 left-3 z-40 border shadow-sm md:hidden" />
      {/* Invisible space so page content starts below the floating button. */}
      <div aria-hidden className="h-12 shrink-0 md:hidden" />
    </>
  );
}
