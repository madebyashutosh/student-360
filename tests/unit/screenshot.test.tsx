import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Screenshot } from "@/components/help/screenshot";

const base = { title: "Add user", caption: "The Add user drawer.", alt: "Add user drawer" };

describe("Screenshot", () => {
  it("renders a fixed-ratio placeholder with caption when no image exists", () => {
    const html = renderToStaticMarkup(<Screenshot {...base} />);
    expect(html).toContain("aspect-video");
    expect(html).toContain("Screenshot coming soon");
    expect(html).toContain("The Add user drawer.");
    expect(html).not.toContain("<img");
  });

  it("renders the image with its alt text in the same ratio box once src is provided", () => {
    const html = renderToStaticMarkup(<Screenshot {...base} src="/help/screenshots/add-user.png" />);
    expect(html).toContain("aspect-video");
    expect(html).toContain('alt="Add user drawer"');
    expect(html).not.toContain("Screenshot coming soon");
  });
});
