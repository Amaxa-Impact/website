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

import { InvitePeopleForm } from "./invite-people-form";

const { queries, mutations, toast } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutations: new Map<string, ReturnType<typeof vi.fn>>(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">) =>
    queries.get(getFunctionName(ref)),
  useMutation: (ref: FunctionReference<"mutation">) => {
    const name = getFunctionName(ref);
    let fn = mutations.get(name);
    if (!fn) {
      fn = vi
        .fn()
        .mockResolvedValue({ invited: 0, added: 0, alreadyIn: 0, invalid: [] });
      mutations.set(name, fn);
    }
    return fn;
  },
}));
vi.mock("sonner", () => ({ toast }));

const INVITE = "programPeople:invite";
const ADMIN_INVITE = "workspaceInvitations:createInvitation";

const options = [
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
  {
    id: "pB",
    name: "Undergraduate Research",
    coachLabel: "Trainer",
    memberLabel: "Trainee",
    teams: [{ id: "t3", name: "Lab 1" }],
  },
];

beforeEach(() => {
  queries.clear();
  mutations.clear();
  vi.clearAllMocks();
  queries.set("programPeople:programOptions", options);
});
afterEach(cleanup);

const choose = (label: string, option: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  const item = screen.getByRole("option", { name: option });
  fireEvent.mouseMove(item);
  fireEvent.keyDown(item, { key: "Enter" });
};
const type = (text: string) =>
  fireEvent.change(screen.getByLabelText("Emails or CSV"), {
    target: { value: text },
  });
const send = () =>
  fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));
const lastInvite = (name = INVITE) =>
  mutations.get(name)?.mock.calls.at(-1)?.[0] as Record<string, unknown>;

describe("inviting to one program (Manage Users)", () => {
  const form = (onDone = vi.fn()) =>
    render(
      <InvitePeopleForm
        onDone={onDone}
        programId={"pA" as Id<"programs">}
        workspaceSlug="amaxa"
      />,
    );

  it("has no program picker, and starts on the program's member role", () => {
    form();
    expect(screen.queryByRole("combobox", { name: "Program" })).toBeNull();
    expect(
      screen.getByRole("combobox", { name: "Role" }).textContent,
    ).toContain("Member");
  });

  it("counts the people as emails are typed, and cannot send an empty list", () => {
    form();
    expect(
      screen.getByRole<HTMLButtonElement>("button", {
        name: "Send invitations",
      }).disabled,
    ).toBe(true);
    type("a@x.org\nb@x.org\n");
    expect(screen.getByRole("status").textContent).toBe("2 people to invite");
    type("a@x.org");
    expect(screen.getByRole("status").textContent).toBe("1 person to invite");
  });

  it("invites members by default, with no team", async () => {
    form();
    type("A@x.org\nb@x.org");
    send();
    await waitFor(() => expect(mutations.get(INVITE)).toHaveBeenCalled());
    expect(lastInvite()).toEqual({
      programId: "pA",
      people: [
        { email: "a@x.org", role: "member" },
        { email: "b@x.org", role: "member" },
      ],
    });
  });

  it("invites coaches with a mentor type and a team", async () => {
    form();
    choose("Role", "Coach");
    choose("Mentor type", "Technical");
    choose("Team", "Demo Team");
    type("c@x.org");
    send();
    await waitFor(() => expect(mutations.get(INVITE)).toHaveBeenCalled());
    expect(lastInvite()).toEqual({
      programId: "pA",
      people: [
        {
          email: "c@x.org",
          role: "coach",
          mentorType: "technical",
          teamId: "t2",
        },
      ],
    });
  });

  it("only coaches are asked for a mentor type", () => {
    form();
    expect(screen.queryByRole("combobox", { name: "Mentor type" })).toBeNull();
    choose("Role", "Coach");
    expect(screen.getByRole("combobox", { name: "Mentor type" })).toBeTruthy();
  });

  it("says what happened, and closes", async () => {
    mutations.set(
      INVITE,
      vi
        .fn()
        .mockResolvedValue({ invited: 2, added: 1, alreadyIn: 1, invalid: [] }),
    );
    const onDone = vi.fn();
    form(onDone);
    type("a@x.org\nb@x.org\nc@x.org\nd@x.org");
    send();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith(
      "2 invited, 1 added, 1 already in",
    );
  });

  it("shows a refused invitation instead of closing", async () => {
    mutations.set(
      INVITE,
      vi
        .fn()
        .mockRejectedValue(
          new Error("Only organization admins can manage programs"),
        ),
    );
    const onDone = vi.fn();
    form(onDone);
    type("a@x.org");
    send();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Only organization admins can manage programs",
      ),
    );
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("inviting from the organization's People page", () => {
  const form = (onDone = vi.fn()) =>
    render(<InvitePeopleForm onDone={onDone} workspaceSlug="amaxa" />);

  it("asks which program first, then the roles within it in that program's words", () => {
    form();
    expect(screen.queryByRole("combobox", { name: "Role" })).toBeNull();
    choose("Program", "Undergraduate Research");
    fireEvent.click(screen.getByRole("combobox", { name: "Role" }));
    expect(screen.getByRole("option", { name: "Trainer" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Trainee" })).toBeTruthy();
  });

  it("needs a program, or says which line is missing one", () => {
    form();
    type("a@x.org");
    expect(screen.getByRole("alert").textContent).toContain("Choose a program");
    expect(
      screen.getByRole<HTMLButtonElement>("button", {
        name: "Send invitations",
      }).disabled,
    ).toBe(true);
  });

  it("invites 10 members to one program and 10 coaches to another from one CSV, in one go", async () => {
    form();
    const rows = [
      "email,program,role",
      ...Array.from({ length: 10 }, (_, i) => `m${i}@x.org,Fall Cohort,member`),
      ...Array.from(
        { length: 10 },
        (_, i) => `c${i}@x.org,Undergraduate Research,coach`,
      ),
    ];
    type(rows.join("\n"));
    expect(screen.getByRole("status").textContent).toBe("20 people to invite");
    send();
    await waitFor(() =>
      expect(mutations.get(INVITE)?.mock.calls).toHaveLength(2),
    );
    const calls = mutations
      .get(INVITE)
      ?.mock.calls.map(
        (c) => c[0] as { programId: string; people: { role: string }[] },
      );
    expect(
      calls?.map((c) => [
        c.programId,
        c.people.length,
        [...new Set(c.people.map((p) => p.role))],
      ]),
    ).toEqual([
      ["pA", 10, ["member"]],
      ["pB", 10, ["coach"]],
    ]);
  });

  it("adds up the results across programs", async () => {
    mutations.set(
      INVITE,
      vi
        .fn()
        .mockResolvedValueOnce({
          invited: 2,
          added: 0,
          alreadyIn: 0,
          invalid: [],
        })
        .mockResolvedValueOnce({
          invited: 1,
          added: 1,
          alreadyIn: 0,
          invalid: [],
        }),
    );
    form();
    type(
      "email,program\na@x.org,Fall Cohort\nb@x.org,Fall Cohort\nc@x.org,Undergraduate Research\nd@x.org,Undergraduate Research",
    );
    send();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("3 invited, 1 added");
  });

  it("lists the rows it cannot read by line, and sends the rest", async () => {
    form();
    type(
      "email,program,role\na@x.org,Fall Cohort,member\nb@x.org,Nowhere,member\nc@x.org,Fall Cohort,boss",
    );
    expect(screen.getByRole("alert").textContent).toContain(
      'Line 3: No program called "Nowhere"',
    );
    expect(screen.getByRole("alert").textContent).toContain(
      'Line 4: Unknown role "boss"',
    );
    send();
    await waitFor(() => expect(mutations.get(INVITE)).toHaveBeenCalled());
    expect(lastInvite()).toMatchObject({
      programId: "pA",
      people: [{ email: "a@x.org" }],
    });
    expect(toast.success).toHaveBeenCalledWith("2 skipped");
  });

  it("the program column overrides the program chosen above", async () => {
    form();
    choose("Program", "Fall Cohort");
    type("email,program\na@x.org,\nb@x.org,Undergraduate Research");
    send();
    await waitFor(() =>
      expect(mutations.get(INVITE)?.mock.calls).toHaveLength(2),
    );
    const programs = mutations
      .get(INVITE)
      ?.mock.calls.map((c) => (c[0] as { programId: string }).programId);
    expect(programs).toEqual(["pA", "pB"]);
  });

  it("fills the box from an uploaded CSV file", async () => {
    form();
    const file = new File(
      ["email,program\na@x.org,Fall Cohort\n"],
      "people.csv",
      { type: "text/csv" },
    );
    Object.defineProperty(file, "text", {
      value: () => Promise.resolve("email,program\na@x.org,Fall Cohort\n"),
    });
    fireEvent.change(screen.getByLabelText("Upload a CSV file"), {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(
        screen.getByLabelText<HTMLTextAreaElement>("Emails or CSV").value,
      ).toContain("a@x.org"),
    );
    expect(screen.getByRole("status").textContent).toBe("1 person to invite");
  });

  it("can invite organization admins instead, one invitation each", async () => {
    form();
    choose("Program", "No program: organization admin");
    expect(screen.queryByRole("combobox", { name: "Role" })).toBeNull();
    type("boss@x.org\nboss2@x.org\nboss@x.org");
    expect(screen.getByRole("status").textContent).toBe("2 people to invite");
    send();
    await waitFor(() =>
      expect(mutations.get(ADMIN_INVITE)?.mock.calls).toHaveLength(2),
    );
    expect(lastInvite(ADMIN_INVITE)).toEqual({
      workspaceSlug: "amaxa",
      email: "boss2@x.org",
      role: "admin",
    });
    expect(mutations.get(INVITE)).not.toHaveBeenCalled();
  });
});
