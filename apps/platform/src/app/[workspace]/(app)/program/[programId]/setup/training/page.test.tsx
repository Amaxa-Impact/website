import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import TrainingMaterialsPage from "./page";

vi.mock("@/components/training-hub/training-hub", () => ({
  TrainingHub: ({ programId }: { programId: string }) => (
    <div data-testid="hub">{programId}</div>
  ),
}));

describe("the Training Materials tab", () => {
  it("shows the program's training library (access is checked by the setup layout)", async () => {
    render(
      await TrainingMaterialsPage({
        params: Promise.resolve({ programId: "p1" }),
      }),
    );
    expect(screen.getByTestId("hub").textContent).toBe("p1");
  });
});
