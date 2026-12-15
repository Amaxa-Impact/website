"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@amaxa/ui";

const TABS = [
  { slug: "", label: "Structure" },
  { slug: "sessions", label: "Session Content" },
  { slug: "training", label: "Training Materials" },
  { slug: "settings", label: "Settings" },
] as const;

/** The horizontal tabs across the top of Program Setup. */
export function SetupNav({ base }: { base: string }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Program Setup"
      className="border-border flex gap-1 overflow-x-auto border-b"
    >
      {TABS.map((tab) => {
        const href = tab.slug ? `${base}/${tab.slug}` : base;
        // Structure is the setup page itself.
        const active = tab.slug ? pathname.startsWith(href) : pathname === base;
        return (
          <Link
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
              active
                ? "border-primary text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
            href={href}
            key={tab.label}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
