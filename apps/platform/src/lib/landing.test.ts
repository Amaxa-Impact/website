import { describe, expect, it } from "vitest";

import {
  chooseOrganizationLanding,
  chooseOrganizationPageLanding,
  chooseTeamLanding,
  isOrganizationAdmin,
} from "./landing";

describe("isOrganizationAdmin", () => {
  it("is true for owners and admins only", () => {
    expect(isOrganizationAdmin("owner")).toBe(true);
    expect(isOrganizationAdmin("admin")).toBe(true);
    expect(isOrganizationAdmin("member")).toBe(false);
    expect(isOrganizationAdmin(null)).toBe(false);
    expect(isOrganizationAdmin(undefined)).toBe(false);
  });
});

describe("chooseTeamLanding", () => {
  const base = { seesAboveTeam: false, workspaceSlug: "naamal" };

  it("sends someone on one team straight to it", () => {
    expect(chooseTeamLanding({ ...base, teamIds: ["team1"] })).toEqual({
      kind: "redirect",
      href: "/naamal/team/team1",
    });
  });

  it("lets a coach of several teams choose", () => {
    expect(chooseTeamLanding({ ...base, teamIds: ["a", "b"] })).toEqual({
      kind: "stay",
    });
  });

  it("stays when there is no team to go to", () => {
    expect(chooseTeamLanding({ ...base, teamIds: [] })).toEqual({
      kind: "stay",
    });
  });

  it("waits while the teams are loading", () => {
    expect(chooseTeamLanding({ ...base, teamIds: undefined })).toEqual({
      kind: "stay",
    });
  });

  it("never redirects people who see above the team", () => {
    expect(
      chooseTeamLanding({ ...base, seesAboveTeam: true, teamIds: ["team1"] }),
    ).toEqual({ kind: "stay" });
  });
});

describe("chooseOrganizationLanding", () => {
  it("sends a team user with one organization into it", () => {
    expect(
      chooseOrganizationLanding({
        isSiteAdmin: false,
        organizations: [{ slug: "naamal", role: "member" }],
      }),
    ).toEqual({ kind: "redirect", href: "/naamal" });
  });

  it("lets people with several organizations choose", () => {
    expect(
      chooseOrganizationLanding({
        isSiteAdmin: false,
        organizations: [
          { slug: "naamal", role: "member" },
          { slug: "amaxa", role: "member" },
        ],
      }),
    ).toEqual({ kind: "stay" });
  });

  it("keeps organization admins on the home page", () => {
    for (const role of ["owner", "admin"] as const) {
      expect(
        chooseOrganizationLanding({
          isSiteAdmin: false,
          organizations: [{ slug: "naamal", role }],
        }),
      ).toEqual({ kind: "stay" });
    }
  });

  it("keeps site admins on the home page", () => {
    expect(
      chooseOrganizationLanding({
        isSiteAdmin: true,
        organizations: [{ slug: "naamal", role: "member" }],
      }),
    ).toEqual({ kind: "stay" });
  });

  it("waits while organizations are loading, and stays when there are none", () => {
    expect(
      chooseOrganizationLanding({
        isSiteAdmin: false,
        organizations: undefined,
      }),
    ).toEqual({ kind: "stay" });
    expect(
      chooseOrganizationLanding({ isSiteAdmin: false, organizations: [] }),
    ).toEqual({ kind: "stay" });
  });
});

describe("chooseOrganizationPageLanding", () => {
  it("sends admins to the organization's programs list", () => {
    expect(
      chooseOrganizationPageLanding({
        seesAboveTeam: true,
        organizationSlug: "amaxa",
      }),
    ).toEqual({ kind: "redirect", href: "/amaxa/admin/programs" });
  });

  it("leaves everyone else on the page for their team landing", () => {
    expect(
      chooseOrganizationPageLanding({
        seesAboveTeam: false,
        organizationSlug: "amaxa",
      }),
    ).toEqual({ kind: "stay" });
  });
});
