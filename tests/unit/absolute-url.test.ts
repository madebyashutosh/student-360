import { describe, expect, it, vi } from "vitest";
import { buildAbsoluteUrl, normalizeOrigin } from "@/lib/absolute-url";
import { copyText } from "@/lib/clipboard";

describe("normalizeOrigin", () => {
  it("drops paths and trailing slashes", () => {
    expect(normalizeOrigin("https://student360.example.edu/")).toBe("https://student360.example.edu");
    expect(normalizeOrigin("http://localhost:3000/app/")).toBe("http://localhost:3000");
  });

  it.each([undefined, null, "", "not a url", "javascript:alert(1)", "ftp://x.test"])("rejects %s", (v) => {
    expect(normalizeOrigin(v)).toBeNull();
  });
});

describe("buildAbsoluteUrl", () => {
  const origin = "https://student360.example.edu/";

  it.each([
    ["/help/getting-started", "https://student360.example.edu/help/getting-started"],
    ["/help/roles/student", "https://student360.example.edu/help/roles/student"],
    ["/help/modules/attendance", "https://student360.example.edu/help/modules/attendance"],
    ["/help/faq#faq-3", "https://student360.example.edu/help/faq#faq-3"],
    ["/help/glossary#term-scope", "https://student360.example.edu/help/glossary#term-scope"],
    ["/help/my-access", "https://student360.example.edu/help/my-access"],
    ["/help/roles-permissions/", "https://student360.example.edu/help/roles-permissions"],
    ["/", "https://student360.example.edu/"],
  ])("builds %s", (path, expected) => {
    expect(buildAbsoluteUrl(origin, path)).toBe(expected);
  });

  it("never carries query strings such as callbacks or tokens", () => {
    expect(buildAbsoluteUrl(origin, "/help/faq?callbackUrl=%2Fadmin&token=abc#faq-1")).toBe(
      "https://student360.example.edu/help/faq#faq-1",
    );
  });

  it("rejects paths that could point off-site", () => {
    for (const path of ["//evil.test/x", "https://evil.test", "help/faq", "/\\evil.test"]) {
      expect(buildAbsoluteUrl(origin, path)).toBeNull();
    }
  });

  it("returns null without a usable origin", () => {
    expect(buildAbsoluteUrl(undefined, "/help")).toBeNull();
    expect(buildAbsoluteUrl("nope", "/help")).toBeNull();
  });
});

describe("copyText", () => {
  it("writes through the clipboard API", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await expect(copyText("https://x.test/help", { writeText })).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("https://x.test/help");
  });

  it("reports failure when no fallback is available", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    await expect(copyText("x", { writeText })).resolves.toBe(false);
  });
});
