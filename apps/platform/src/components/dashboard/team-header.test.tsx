import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TeamHeader } from "./team-header";

vi.mock("@amaxa/ui/sidebar", () => ({
  SidebarTrigger: () => <button type="button">Toggle sidebar</button>,
}));

describe("the team header", () => {
  it("has the sidebar toggle and no breadcrumb trail", () => {
    render(<TeamHeader />);
    expect(screen.getByRole("button", { name: "Toggle sidebar" })).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
