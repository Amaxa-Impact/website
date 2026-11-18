import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useLandingRedirect } from "./use-landing-redirect";

const { replace, router } = vi.hoisted(() => {
  const replace = vi.fn();
  // Next's useRouter returns the same object on every render.
  return { replace, router: { replace } };
});

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

describe("useLandingRedirect", () => {
  it("replaces the route and reports a pending redirect", () => {
    const { result } = renderHook(() =>
      useLandingRedirect({ kind: "redirect", href: "/naamal/project/t1" }),
    );
    expect(result.current).toBe(true);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/naamal/project/t1");
  });

  it("does nothing when the person should stay", () => {
    const { result } = renderHook(() => useLandingRedirect({ kind: "stay" }));
    expect(result.current).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not redirect again on re-render", () => {
    const { rerender } = renderHook(() =>
      useLandingRedirect({ kind: "redirect", href: "/naamal" }),
    );
    rerender();
    rerender();
    expect(replace).toHaveBeenCalledTimes(1);
  });
});
