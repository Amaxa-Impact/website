import { describe, expect, it } from "vitest";

import nextConfig from "../../next.config";

describe("old /project/ links", () => {
  it("redirect to the same page under /team/", async () => {
    const rules = (await nextConfig.redirects?.()) ?? [];
    const rule = rules.find((r) => r.source.includes("/project/"));

    expect(rule).toEqual({
      source: "/:workspace/project/:path*",
      destination: "/:workspace/team/:path*",
      permanent: false,
    });
  });

  it("keeps the organization, the team and the page", async () => {
    // Same shape the router applies: :workspace and :path* carry through.
    const rules = (await nextConfig.redirects?.()) ?? [];
    const rule = rules[0];
    expect(rule?.source.split("/").slice(2, 3)).toEqual(["project"]);
    expect(rule?.destination.split("/").slice(2, 3)).toEqual(["team"]);
    expect(rule?.destination.endsWith(":path*")).toBe(true);
  });
});
