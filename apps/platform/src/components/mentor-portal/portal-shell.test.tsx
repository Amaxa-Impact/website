import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PortalShell } from "./portal-shell";

const { state } = vi.hoisted(() => ({
  state: {
    access: {
      isAdmin: true,
      mentor: null,
      logoUrl: null,
      orgName: "ámaxa",
    } as {
      isAdmin: boolean;
      mentor: unknown;
      logoUrl: string | null;
      orgName: string;
    },
  },
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ projectId: "t1", workspace: "amaxa" }),
  usePathname: () => "/amaxa/team/t1/mentor-portal",
}));
vi.mock("convex/react", () => ({ useQuery: () => state.access }));
vi.mock("@amaxa/backend/_generated/api", () => ({
  api: { mentorPortal: { mentors: { access: "mentors.access" } } },
}));

const links = () =>
  screen
    .getAllByRole("link")
    .map((a) => [a.textContent, a.getAttribute("href")]);

beforeEach(() => {
  state.access = {
    isAdmin: true,
    mentor: null,
    logoUrl: null,
    orgName: "ámaxa",
  };
});

describe("a team's mentor portal navigation", () => {
  it("gives mentoring admins their pages, without Training (that is in the Training Hub now)", () => {
    render(
      <PortalShell>
        <p>content</p>
      </PortalShell>,
    );

    const labels = links().map(([label]) => label);
    expect(labels).toEqual([
      "Sessions",
      "Assignments",
      "Guides",
      "Check-ins",
      "Settings",
      "History",
    ]);
    expect(labels).not.toContain("Training");
    // Mentors and mentees are managed in the program's Manage Users.
    expect(labels).not.toContain("Mentors");
    expect(labels).not.toContain("Mentees");
    expect(
      links()
        .map(([, href]) => href)
        .join(" "),
    ).not.toContain("/admin/onboarding");
  });

  it("still gives mentors their own Training, where they complete the training", () => {
    state.access = {
      isAdmin: false,
      mentor: { id: "m1" },
      logoUrl: null,
      orgName: "ámaxa",
    };
    render(
      <PortalShell>
        <p>content</p>
      </PortalShell>,
    );
    expect(links()).toContainEqual([
      "Training",
      "/amaxa/team/t1/mentor-portal/onboarding",
    ]);
  });

  it("a mentor who is also an admin gets both sets, and Training appears once", () => {
    state.access = {
      isAdmin: true,
      mentor: { id: "m1" },
      logoUrl: null,
      orgName: "ámaxa",
    };
    render(
      <PortalShell>
        <p>content</p>
      </PortalShell>,
    );
    const labels = links().map(([label]) => label);
    expect(labels.filter((l) => l === "Training")).toHaveLength(1);
    expect(labels).toContain("Sessions");
    // The admin side no longer has its own onboarding page: the Training Hub
    // is on the program.
    expect(labels).not.toContain("Onboarding");
  });

  it("has just the tabs: Sessions, Training, Preferences, with no heading or Support", () => {
    state.access = {
      isAdmin: false,
      mentor: { id: "m1" },
      logoUrl: "https://logo/x.png",
      orgName: "ámaxa",
    };
    const { container } = render(
      <PortalShell>
        <p>content</p>
      </PortalShell>,
    );
    expect(links().map(([label]) => label)).toEqual([
      "Sessions",
      "Training",
      "Preferences",
    ]);
    expect(screen.queryByText("Mentor portal")).toBeNull();
    expect(screen.queryByText("ámaxa")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("renders the page content", () => {
    render(
      <PortalShell>
        <p>content</p>
      </PortalShell>,
    );
    expect(screen.getByText("content")).toBeTruthy();
  });
});
