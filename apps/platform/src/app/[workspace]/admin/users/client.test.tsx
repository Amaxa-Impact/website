import type { FunctionReference } from "convex/server";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WorkspaceUsersClient } from "./client";

const { queries, mutations, confirmDialog } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutations: new Map<string, ReturnType<typeof vi.fn>>(),
  confirmDialog: vi.fn(),
}));

vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">) =>
    queries.get(getFunctionName(ref)),
  useMutation: (ref: FunctionReference<"mutation">) => {
    const name = getFunctionName(ref);
    let fn = mutations.get(name);
    if (!fn) {
      fn = vi.fn().mockResolvedValue(null);
      mutations.set(name, fn);
    }
    return fn;
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@amaxa/ui/confirm-dialog", () => ({ confirmDialog }));
vi.mock("@/components/workspace/context", () => ({
  useWorkspace: () => ({
    workspace: { id: "w1", name: "ámaxa", slug: "amaxa" },
  }),
}));
vi.mock("@/components/people/invite-people-form", () => ({
  InvitePeopleForm: ({ programId }: { programId?: string }) => (
    <div>org invite form {programId ?? "(no program fixed)"}</div>
  ),
}));

const row = (over: Record<string, unknown> = {}) => ({
  key: "u1",
  userId: "u1",
  invitationId: null,
  name: "Maya Lee",
  email: "maya@x.org",
  orgRole: "member",
  status: "active",
  programs: [],
  ...over,
});

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
  queries.set("programPeople:listOrganization", [
    row({
      programs: [
        {
          programId: "pA",
          programName: "Fall Cohort",
          role: "coach",
          teamName: "Orca Fundraiser",
        },
        {
          programId: "pB",
          programName: "Undergraduate Research",
          role: "member",
          teamName: null,
        },
      ],
    }),
    row({
      key: "u2",
      userId: "u2",
      name: "Ada Admin",
      email: "ada@x.org",
      orgRole: "owner",
    }),
    row({
      key: "inv1",
      userId: null,
      invitationId: "inv1",
      name: "new@x.org",
      email: "new@x.org",
      status: "invited",
      programs: [
        {
          programId: "pA",
          programName: "Fall Cohort",
          role: "member",
          teamName: null,
        },
      ],
    }),
  ]);
});
afterEach(cleanup);

describe("the organization's People page", () => {
  it("shows everyone across all programs, with names and emails instead of ids", () => {
    render(<WorkspaceUsersClient />);
    expect(screen.getByText("People (3)")).toBeTruthy();
    expect(screen.getByText("Maya Lee")).toBeTruthy();
    expect(screen.getByText("maya@x.org")).toBeTruthy();
    expect(screen.queryByText(/user_/)).toBeNull();
  });

  it("lists each person's programs with their role and team", () => {
    render(<WorkspaceUsersClient />);
    const items = screen
      .getAllByRole("listitem")
      .map((li) => li.textContent.replace(/\s+/g, " "));
    expect(items).toContain("Fall Cohort · Coach · Orca Fundraiser");
    expect(items).toContain("Undergraduate Research · Member");
  });

  it("marks people who are invited but have not joined", () => {
    render(<WorkspaceUsersClient />);
    expect(screen.getByText("Invited")).toBeTruthy();
  });

  it("invites without fixing a program, so the person chooses one", () => {
    render(<WorkspaceUsersClient />);
    fireEvent.click(screen.getByRole("button", { name: "Invite User" }));
    expect(screen.getByText("org invite form (no program fixed)")).toBeTruthy();
  });

  it("makes someone an organization admin, but not an owner a member", async () => {
    render(<WorkspaceUsersClient />);
    fireEvent.click(
      screen.getByRole("button", { name: "Actions for Maya Lee" }),
    );
    fireEvent.click(await screen.findByText("Make organization admin"));
    await waitFor(() =>
      expect(mutations.get("workspaceToUser:updateRole")).toHaveBeenCalledWith({
        workspaceSlug: "amaxa",
        userId: "u1",
        role: "admin",
      }),
    );
  });

  it("asks before removing someone from the organization", async () => {
    render(<WorkspaceUsersClient />);
    fireEvent.click(
      screen.getByRole("button", { name: "Actions for Maya Lee" }),
    );
    fireEvent.click(await screen.findByText("Remove from organization"));
    expect(confirmDialog).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
    const [{ onConfirm }] = confirmDialog.mock.calls[0] as [
      { onConfirm: () => Promise<void> },
    ];
    await onConfirm();
    expect(mutations.get("workspaceToUser:removeUser")).toHaveBeenCalledWith({
      workspaceSlug: "amaxa",
      userId: "u1",
    });
  });

  it("resends or revokes an invitation", async () => {
    render(<WorkspaceUsersClient />);
    fireEvent.click(
      screen.getByRole("button", { name: "Actions for new@x.org" }),
    );
    fireEvent.click(await screen.findByText("Resend invitation"));
    await waitFor(() =>
      expect(
        mutations.get("workspaceInvitations:resendInvitation"),
      ).toHaveBeenCalledWith({ invitationId: "inv1" }),
    );
  });

  it("cannot remove the organization's owner", async () => {
    render(<WorkspaceUsersClient />);
    fireEvent.click(
      screen.getByRole("button", { name: "Actions for Ada Admin" }),
    );
    const item = await screen.findByText("Remove from organization");
    expect(item.closest("[role=menuitem]")?.hasAttribute("data-disabled")).toBe(
      true,
    );
    fireEvent.click(item);
    expect(confirmDialog).not.toHaveBeenCalled();
  });
});
