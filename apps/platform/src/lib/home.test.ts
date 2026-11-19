import { describe, expect, it } from "vitest";

import { teamsForHome } from "./home";

const org = (id: string, slug: string, role: "owner" | "admin" | "member") => ({
  workspace: { _id: id, slug },
  role,
});
const team = (
  id: string,
  workspaceId: string,
  role: "coach" | "member" = "coach",
) => ({
  _id: id,
  name: `Team ${id}`,
  description: "",
  role,
  workspaceId,
});

describe("teamsForHome", () => {
  it("lists teams in organizations where the person is only a member", () => {
    expect(
      teamsForHome(
        [team("t1", "o1", "member")],
        [org("o1", "naamal", "member")],
      ),
    ).toEqual([
      {
        id: "t1",
        name: "Team t1",
        description: "",
        role: "member",
        organizationSlug: "naamal",
      },
    ]);
  });

  it("leaves out teams in organizations the person administers", () => {
    const organizations = [
      org("o1", "amaxa", "owner"),
      org("o2", "other", "admin"),
    ];
    expect(
      teamsForHome([team("t1", "o1"), team("t2", "o2")], organizations),
    ).toEqual([]);
  });

  it("keeps the team-only teams when the person also administers another organization", () => {
    const organizations = [
      org("o1", "amaxa", "admin"),
      org("o2", "naamal", "member"),
    ];
    const result = teamsForHome(
      [team("t1", "o1"), team("t2", "o2")],
      organizations,
    );
    expect(result.map((t) => [t.id, t.organizationSlug])).toEqual([
      ["t2", "naamal"],
    ]);
  });

  it("skips a team whose organization is not in the list", () => {
    expect(
      teamsForHome([team("t1", "unknown")], [org("o1", "amaxa", "member")]),
    ).toEqual([]);
  });

  it("is empty for no teams", () => {
    expect(teamsForHome([], [org("o1", "amaxa", "member")])).toEqual([]);
  });
});
