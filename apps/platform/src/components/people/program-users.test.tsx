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

import type { Id } from "@amaxa/backend/_generated/dataModel";

import { ProgramUsers } from "./program-users";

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
vi.mock("./invite-people-form", () => ({
  InvitePeopleForm: ({ programId }: { programId?: string }) => (
    <div>invite form for {programId}</div>
  ),
}));

const programId = "pA" as Id<"programs">;
const UPDATE = "programPeople:update";

const person = (over: Record<string, unknown> = {}) => ({
  key: "u1",
  userId: "u1",
  invitationId: null,
  name: "Maya Lee",
  email: "maya@x.org",
  status: "active",
  role: "member",
  mentorType: null,
  teamId: null,
  teamName: null,
  expiresAt: null,
  ...over,
});

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
  queries.set("programPeople:programOptions", [
    {
      id: "pA",
      name: "Fall Cohort",
      coachLabel: "Coach",
      memberLabel: "Member",
      teams: [
        { id: "t1", name: "Orca Fundraiser" },
        { id: "t2", name: "Demo Team" },
      ],
    },
  ]);
  queries.set("programPeople:list", [person()]);
});
afterEach(cleanup);

const choose = (label: string, option: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  const item = screen.getByRole("option", { name: option });
  fireEvent.mouseMove(item);
  fireEvent.keyDown(item, { key: "Enter" });
};
const view = () =>
  render(<ProgramUsers programId={programId} workspaceSlug="amaxa" />);

describe("Manage Users", () => {
  it("is titled Manage Users and names the program", () => {
    view();
    expect(screen.getByRole("heading", { name: "Manage Users" })).toBeTruthy();
    expect(screen.getByText(/People in Fall Cohort/)).toBeTruthy();
    expect(screen.getByText("People (1)")).toBeTruthy();
  });

  it("opens the invite form for this program", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Invite User" }));
    expect(screen.getByText("invite form for pA")).toBeTruthy();
  });

  it("says when nobody is in the program", () => {
    queries.set("programPeople:list", []);
    view();
    expect(screen.getByText(/No one is in this program yet/)).toBeTruthy();
  });

  it("puts a person on a team, or takes them off", async () => {
    view();
    choose("Team for Maya Lee", "Demo Team");
    await waitFor(() =>
      expect(mutations.get(UPDATE)).toHaveBeenCalledWith({
        programId,
        userId: "u1",
        teamId: "t2",
      }),
    );
    cleanup();
    queries.set("programPeople:list", [
      person({ teamId: "t2", teamName: "Demo Team" }),
    ]);
    view();
    choose("Team for Maya Lee", "Not on a team");
    await waitFor(() =>
      expect(mutations.get(UPDATE)).toHaveBeenLastCalledWith({
        programId,
        userId: "u1",
        teamId: null,
      }),
    );
  });

  it("changes a role using the program's own words", async () => {
    queries.set("programPeople:programOptions", [
      {
        id: "pA",
        name: "Fall Cohort",
        coachLabel: "Trainer",
        memberLabel: "Trainee",
        teams: [],
      },
    ]);
    view();
    expect(
      screen.getByRole("combobox", { name: "Role for Maya Lee" }).textContent,
    ).toContain("Trainee");
    choose("Role for Maya Lee", "Trainer");
    await waitFor(() =>
      expect(mutations.get(UPDATE)).toHaveBeenCalledWith({
        programId,
        userId: "u1",
        role: "coach",
      }),
    );
  });

  it("shows a mentor type only for coaches, and changes it", async () => {
    queries.set("programPeople:list", [
      person(),
      person({
        key: "u2",
        userId: "u2",
        name: "Cal Coach",
        role: "coach",
        mentorType: "both",
      }),
    ]);
    view();
    expect(
      screen.queryByRole("combobox", { name: "Mentor type for Maya Lee" }),
    ).toBeNull();
    choose("Mentor type for Cal Coach", "Soft skills");
    await waitFor(() =>
      expect(mutations.get(UPDATE)).toHaveBeenCalledWith({
        programId,
        userId: "u2",
        mentorType: "soft_skills",
      }),
    );
  });

  it("shows invited people without editable fields, and lets the invitation be cancelled", async () => {
    queries.set("programPeople:list", [
      person({
        key: "inv1",
        userId: null,
        invitationId: "inv1",
        name: "new@x.org",
        email: "new@x.org",
        status: "invited",
        expiresAt: Date.UTC(2026, 11, 3),
      }),
    ]);
    view();
    expect(screen.getAllByText("Invited").length).toBeGreaterThan(0);
    expect(screen.queryByRole("combobox")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Actions for new@x.org" }),
    );
    fireEvent.click(await screen.findByText("Cancel invitation"));
    await waitFor(() =>
      expect(mutations.get("programPeople:cancelInvite")).toHaveBeenCalledWith({
        programId,
        invitationId: "inv1",
      }),
    );
  });

  it("asks before removing someone from the program, and says they stay in the organization", async () => {
    view();
    fireEvent.click(
      screen.getByRole("button", { name: "Actions for Maya Lee" }),
    );
    fireEvent.click(await screen.findByText("Remove from program"));
    expect(confirmDialog).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
    const asked = confirmDialog.mock.calls[0] as [{ description: string }];
    expect(asked[0].description).toContain("stay in the organization");
    expect(mutations.get("programPeople:remove")).not.toHaveBeenCalled();
    const [{ onConfirm }] = confirmDialog.mock.calls[0] as [
      { onConfirm: () => Promise<void> },
    ];
    await onConfirm();
    expect(mutations.get("programPeople:remove")).toHaveBeenCalledWith({
      programId,
      userId: "u1",
    });
  });
});
