import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Page from "./page";

const { state, replace, queries } = vi.hoisted(() => ({
  state: {
    userRole: "member" as "owner" | "admin" | "member",
    isSuperAdmin: false,
    isLoading: false,
  },
  replace: vi.fn(),
  queries: new Map<string, unknown>(),
}));

vi.mock("next/navigation", () => {
  const router = { replace };
  return { useRouter: () => router };
});
vi.mock("convex/react", () => ({
  useQuery: (key: string) => queries.get(key),
}));
vi.mock("@amaxa/backend/_generated/api", () => ({
  api: { projects: { listForUser: "projects.listForUser" } },
}));
vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({
    workspace: { id: "ws1", name: "ámaxa", slug: "amaxa" },
    userRole: state.userRole,
    isLoading: state.isLoading,
  }),
}));
vi.mock("~/lib/auth/auth-context", () => ({
  useAuthContext: () => ({
    user: { id: "u1", email: "ada@example.com" },
    isAdmin: state.isSuperAdmin,
  }),
}));

const team = (id: string, name: string, workspaceId = "ws1") => ({
  _id: id,
  name,
  description: `${name} description`,
  role: "coach" as const,
  workspaceId,
});

beforeEach(() => {
  replace.mockClear();
  state.userRole = "member";
  state.isSuperAdmin = false;
  state.isLoading = false;
  queries.clear();
  queries.set("projects.listForUser", []);
});

describe("an organization's own page", () => {
  it.each(["owner", "admin"] as const)(
    "sends an organization %s to the programs list",
    (role) => {
      state.userRole = role;
      render(<Page />);
      expect(replace).toHaveBeenCalledWith("/amaxa/admin/programs");
    },
  );

  it("sends a super admin to the programs list too", () => {
    state.isSuperAdmin = true;
    render(<Page />);
    expect(replace).toHaveBeenCalledWith("/amaxa/admin/programs");
  });

  it("lists a single team too, rather than redirecting", () => {
    queries.set("projects.listForUser", [team("t1", "Orca Fundraiser")]);
    render(<Page />);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /Orca Fundraiser/ })).toBeTruthy();
  });

  it("lets someone on several teams choose, listing only this organization's", () => {
    queries.set("projects.listForUser", [
      team("t1", "Orca Fundraiser"),
      team("t2", "Bake Sale Fundraiser"),
      team("t3", "Elsewhere", "other"),
    ]);
    render(<Page />);

    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Your teams" })).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Orca Fundraiser/ })
        .getAttribute("href"),
    ).toBe("/amaxa/team/t1");
    expect(screen.queryByRole("link", { name: /Elsewhere/ })).toBeNull();
  });

  it("explains an empty page in terms of the organization", () => {
    const { container } = render(<Page />);
    // The sentence wraps in the source, so compare with whitespace collapsed.
    const text = container.textContent.replace(/\s+/g, " ");
    expect(text).toContain("No teams yet");
    expect(text).toContain(
      "You aren't on any team in this organization yet. Ask an organization admin to add you to a team.",
    );
  });

  it("does nothing while the organization is still loading", () => {
    state.isLoading = true;
    state.userRole = "admin";
    render(<Page />);
    expect(replace).not.toHaveBeenCalled();
  });
});
