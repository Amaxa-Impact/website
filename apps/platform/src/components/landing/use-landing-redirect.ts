"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import type { Landing } from "~/lib/landing";

/**
 * Follows a landing decision. Returns true while a redirect is pending, so the
 * caller can show a placeholder instead of flashing the page it is leaving.
 */
export function useLandingRedirect(landing: Landing): boolean {
  const router = useRouter();
  const href = landing.kind === "redirect" ? landing.href : null;

  useEffect(() => {
    if (href !== null) {
      router.replace(href);
    }
  }, [href, router]);

  return href !== null;
}
