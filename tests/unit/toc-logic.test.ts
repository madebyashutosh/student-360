import { describe, expect, it } from "vitest";
import { pickActiveSection } from "@/components/help/toc-logic";

const sections = (...tops: number[]) => tops.map((top, i) => ({ id: `s${i + 1}`, top }));

describe("pickActiveSection", () => {
  it("has no active section above the first heading", () => {
    expect(pickActiveSection(sections(400, 900), 88, false)).toBeNull();
  });

  it("activates a heading once it reaches the activation line", () => {
    expect(pickActiveSection(sections(88, 600, 1200), 88, false)).toBe("s1");
    expect(pickActiveSection(sections(-300, 80, 700), 88, false)).toBe("s2");
  });

  it("keeps the previous section active while scrolling through a long section", () => {
    expect(pickActiveSection(sections(-1500, 900), 88, false)).toBe("s1");
  });

  it("selects the last section at the bottom even if its heading never reaches the line", () => {
    expect(pickActiveSection(sections(-900, -100, 500), 88, true)).toBe("s3");
  });

  it("handles pages without headings", () => {
    expect(pickActiveSection([], 88, false)).toBeNull();
    expect(pickActiveSection([], 88, true)).toBeNull();
  });
});
