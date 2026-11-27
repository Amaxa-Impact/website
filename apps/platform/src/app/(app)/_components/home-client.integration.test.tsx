import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HomeClient } from "./home-client";

const { queries, auth, asked } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  auth: { isAuthenticated: true },
  asked: [] as unknown[],
}));

vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: auth.isAuthenticated }),
  useQuery: (key: string, args: unknown) => {
    asked.push(args);
    return args === "skip" ? undefined : queries.get(key);
  },
}));

vi.mock("@amaxa/backend/_generated/api", () => ({
  api: {
    programs: { listForUser: "programs.listForUser" },
    workspaces: { listForUser: "workspaces.listForUser" },
    projects: { listForUser: "projects.listForUser" },
    workspaceInvitations: {
      listPendingForUser: "workspaceInvitations.listPendingForUser",
    },
  },
}));

vi.mock("./invitation-card", () => ({
  InvitationCard: ({
    invitation,
  }: {
    invitation: { workspaceName: string };
  }) => <div data-testid="invitation-card">{invitation.workspaceName}</div>,
}));

const program = (id: string, name: string, teamCount = 2) => ({
  programId: id,
  name,
  teamCount,
  organization: { slug: "amaxa", name: "ámaxa" },
});

const organization = (
  id: string,
  slug: string,
  role: "owner" | "admin" | "member",
) => ({ workspace: { _id: id, slug, name: slug }, role });

const invitation = {
  _id: "inv_1",
  workspaceId: "ws_1",
  email: "member@example.com",
  role: "member",
  token: "token-1",
  workspaceName: "Naamal",
  workspaceSlug: "naamal",
};

beforeEach(() => {
  queries.clear();
  queries.set("programs.listForUser", []);
  queries.set("workspaces.listForUser", []);
  queries.set("projects.listForUser", []);
  queries.set("workspaceInvitations.listPendingForUser", []);
});

describe("HomeClient", () => {
  it("shows a skeleton while anything is still loading", () => {
    queries.delete("projects.listForUser");
    render(<HomeClient />);

    expect(document.querySelector(".animate-pulse")).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "Your programs" })).toBeNull();
  });

  it("lists the person's programs, each opening its program page", () => {
    queries.set("programs.listForUser", [
      program("p1", "Fall Cohort"),
      program("p2", "Undergraduate Research", 1),
    ]);
    queries.set("workspaces.listForUser", [
      organization("o1", "amaxa", "owner"),
    ]);
    render(<HomeClient />);

    expect(screen.getByRole("heading", { name: "Your programs" })).toBeTruthy();
    const card = screen.getByRole("link", { name: /Fall Cohort/ });
    expect(card.getAttribute("href")).toBe("/amaxa/program/p1");
    expect(card.textContent).toContain("ámaxa");
    expect(card.textContent).toContain("2 teams");
    expect(
      screen.getByRole("link", { name: /Undergraduate Research/ }).textContent,
    ).toContain("1 team");
  });

  it("lists the teams of someone who is only on teams, with no programs", () => {
    queries.set("workspaces.listForUser", [
      organization("o2", "naamal", "member"),
    ]);
    queries.set("projects.listForUser", [
      {
        _id: "t1",
        name: "Team Orca",
        description: "Fundraiser",
        role: "coach",
        workspaceId: "o2",
      },
    ]);
    render(<HomeClient />);

    expect(screen.getByRole("heading", { name: "Your teams" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Team Orca/ }).getAttribute("href"),
    ).toBe("/naamal/team/t1");
    // Teams are enough: no "no programs" message.
    expect(screen.queryByText("No programs yet")).toBeNull();
  });

  it("does not repeat an admin's teams: they come through their programs", () => {
    queries.set("programs.listForUser", [program("p1", "Fall Cohort")]);
    queries.set("workspaces.listForUser", [
      organization("o1", "amaxa", "admin"),
    ]);
    queries.set("projects.listForUser", [
      {
        _id: "t1",
        name: "Orca Fundraiser",
        description: "",
        role: "coach",
        workspaceId: "o1",
      },
    ]);
    render(<HomeClient />);

    expect(screen.queryByRole("heading", { name: "Your teams" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Orca Fundraiser/ })).toBeNull();
  });

  it("lists pending invitations", () => {
    queries.set("workspaceInvitations.listPendingForUser", [invitation]);
    render(<HomeClient />);

    expect(
      screen.getByRole("heading", { name: "Pending Invitations" }),
    ).toBeTruthy();
    expect(screen.getAllByTestId("invitation-card")).toHaveLength(1);
  });

  it("explains an empty home page", () => {
    render(<HomeClient />);

    expect(screen.getByText("No programs yet")).toBeTruthy();
    expect(
      screen.getByText(
        "You'll see your programs here once you're added to one",
      ),
    ).toBeTruthy();
  });

  it("points to the invitation when there is one and nothing else", () => {
    queries.set("workspaceInvitations.listPendingForUser", [invitation]);
    render(<HomeClient />);

    expect(screen.getByText("No programs yet")).toBeTruthy();
    expect(
      screen.getByText("Accept an invitation below to get started"),
    ).toBeTruthy();
  });
});

describe("before the Convex client has its sign-in token", () => {
  beforeEach(() => {
    auth.isAuthenticated = false;
    asked.length = 0;
  });

  it("asks for nothing, so no query fails with 'User not authenticated', and shows the loading state", () => {
    const { container } = render(<HomeClient />);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((args) => args === "skip")).toBe(true);
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
  });

  it("asks once it is signed in", () => {
    auth.isAuthenticated = true;
    asked.length = 0;
    render(<HomeClient />);
    expect(asked.some((args) => args !== "skip")).toBe(true);
  });
});
