import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProgramCard } from "./program-card";

const base = {
  programId: "p1",
  name: "Fall Cohort",
  organization: { slug: "amaxa", name: "ámaxa" },
  teamCount: 3,
};

describe("ProgramCard", () => {
  it("opens the program's page under its organization", () => {
    render(<ProgramCard {...base} />);
    expect(screen.getByRole("link").getAttribute("href")).toBe(
      "/amaxa/program/p1",
    );
  });

  it("shows the name, the organization and the team count", () => {
    render(<ProgramCard {...base} />);
    const text = screen.getByRole("link").textContent;
    expect(text).toContain("Fall Cohort");
    expect(text).toContain("ámaxa");
    expect(text).toContain("3 teams");
  });

  it("says 1 team, and shows the dates when there are some", () => {
    render(
      <ProgramCard
        {...base}
        teamCount={1}
        startDate="2026-09-01"
        endDate="2026-12-15"
      />,
    );
    const text = screen.getByRole("link").textContent;
    expect(text).toContain("1 team");
    expect(text).not.toContain("1 teams");
    expect(text).toContain("1 Sep 2026 to 15 Dec 2026");
  });
});
