import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RichText } from "./shared";

describe("RichText", () => {
  it("keeps plain text and its line breaks", () => {
    const { container } = render(<RichText text={"one\ntwo"} />);
    expect(container.querySelectorAll("p")).toHaveLength(1);
    expect(container.querySelector("br")).not.toBeNull();
    expect(container.textContent).toBe("onetwo");
  });

  it("makes headings, bullets and numbered lists", () => {
    render(
      <RichText text={"# Before\n- a\n- b\n\n## Steps\n1. first\n2. second"} />,
    );
    expect(screen.getByRole("heading", { name: "Before" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Steps" })).toBeTruthy();
    expect(screen.getAllByRole("list")).toHaveLength(2);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("shows a checklist with done and to-do items", () => {
    render(<RichText text={"[ ] Sign the contract\n[x] Meet your team"} />);
    expect(screen.getAllByRole("img", { name: "To do" })).toHaveLength(1);
    expect(screen.getAllByRole("img", { name: "Done" })).toHaveLength(1);
    expect(screen.getByText("Sign the contract")).toBeTruthy();
  });

  it("makes bold text and opens links safely in a new tab", () => {
    render(
      <RichText text="Read **this** at [the deck](https://figma.com/d) or https://a.org/x." />,
    );
    expect(screen.getByText("this").tagName).toBe("STRONG");
    const deck = screen.getByRole("link", { name: "the deck" });
    expect(deck.getAttribute("href")).toBe("https://figma.com/d");
    expect(deck.getAttribute("target")).toBe("_blank");
    expect(deck.getAttribute("rel")).toContain("noopener");
    expect(
      screen
        .getByRole("link", { name: "https://a.org/x" })
        .getAttribute("href"),
    ).toBe("https://a.org/x");
  });

  it("never turns a script address into a link", () => {
    render(<RichText text="[x](javascript:alert(1))" />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
