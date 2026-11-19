import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { HomeClient } from "./home-client";

const { useQueryMock } = vi.hoisted(() => ({
  useQueryMock: vi.fn(),
}));

vi.mock("convex/react", () => ({
  useQuery: useQueryMock,
}));

vi.mock("@amaxa/backend/_generated/api", () => ({
  api: {
    workspaces: {
      listForUser: "workspaces.listForUser",
    },
    workspaceInvitations: {
      listPendingForUser: "workspaceInvitations.listPendingForUser",
    },
  },
}));

vi.mock("./organization-card", () => ({
  OrganizationCard: ({
    role,
    workspace,
  }: {
    role: string;
    workspace: { name: string };
  }) => (
    <div data-testid="organization-card">
      {workspace.name}:{role}
    </div>
  ),
}));

vi.mock("./invitation-card", () => ({
  InvitationCard: ({
    invitation,
  }: {
    invitation: { workspaceName: string };
  }) => <div data-testid="invitation-card">{invitation.workspaceName}</div>,
}));

const workspaceRows = [
  {
    workspace: {
      _id: "ws_1" as Id<"workspaces">,
      slug: "acme",
      name: "Acme",
    },
    role: "owner" as const,
  },
  {
    workspace: {
      _id: "ws_2" as Id<"workspaces">,
      slug: "beta",
      name: "Beta",
    },
    role: "member" as const,
  },
];

const invitationRows = [
  {
    _id: "inv_1" as Id<"workspaceInvitations">,
    workspaceId: "ws_1" as Id<"workspaces">,
    email: "member@example.com",
    role: "member" as const,
    token: "token-1",
    workspaceName: "Gamma Workspace",
    workspaceSlug: "gamma",
  },
];

describe("HomeClient integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders loading skeleton while queries are pending", () => {
    useQueryMock.mockReturnValue(undefined);

    render(<HomeClient />);

    expect(document.querySelector(".animate-pulse")).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "Your programs" })).toBeNull();
  });

  it("renders program cards and pending invitations", () => {
    useQueryMock.mockImplementation((query: string) => {
      if (query === "workspaces.listForUser") {
        return workspaceRows;
      }

      return invitationRows;
    });

    render(<HomeClient />);

    expect(screen.getByRole("heading", { name: "Your programs" })).toBeTruthy();
    expect(screen.getAllByTestId("organization-card")).toHaveLength(2);
    expect(
      screen.getByRole("heading", { name: "Pending Invitations" }),
    ).toBeTruthy();
    expect(screen.getAllByTestId("invitation-card")).toHaveLength(1);
  });

  it("shows empty state guidance when no program exists", () => {
    useQueryMock.mockImplementation((query: string) => {
      if (query === "workspaces.listForUser") {
        return [];
      }

      return [];
    });

    render(<HomeClient />);

    expect(screen.getByText("No programs yet")).toBeTruthy();
    expect(
      screen.getByText(
        "You'll see your programs here once you're added to one",
      ),
    ).toBeTruthy();
  });

  it("changes empty-state copy when invitations exist", () => {
    useQueryMock.mockImplementation((query: string) => {
      if (query === "workspaces.listForUser") {
        return [];
      }

      return invitationRows;
    });

    render(<HomeClient />);

    expect(screen.getByText("No programs yet")).toBeTruthy();
    expect(
      screen.getByText("Accept an invitation below to get started"),
    ).toBeTruthy();
  });
});
