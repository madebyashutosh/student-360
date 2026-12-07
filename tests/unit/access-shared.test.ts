import { describe, expect, it } from "vitest";
import { loginUrl, sanitizeCallbackUrl } from "@/lib/auth/callback-url";
import { homeForRoles, levelOf, matchesRoute, normalizeActions } from "@/modules/access/shared";
import { stripSecrets } from "@/modules/audit/record";
import { csvCell } from "@/modules/users/csv";

describe("sanitizeCallbackUrl", () => {
  it.each(["/students/123", "/admin/users?x=1", "/a/b#c"])("keeps %s", (url) => {
    expect(sanitizeCallbackUrl(url)).toBe(url.replace(/#.*/, ""));
  });

  it.each([
    "//evil.com",
    "https://evil.com/x",
    "/\\evil.com",
    "javascript:alert(1)",
    "/login",
    "/auth/continue",
    "/api/v1/admin/users",
    "/foo\nbar",
    "",
    null,
    undefined,
  ])("rejects %s", (url) => {
    expect(sanitizeCallbackUrl(url)).toBeNull();
  });

  it("builds a login URL that preserves the requested page", () => {
    expect(loginUrl("/students/123")).toBe("/login?callbackUrl=%2Fstudents%2F123");
    expect(loginUrl("//evil.com", "expired")).toBe("/login?reason=expired");
  });
});

describe("role destinations and levels", () => {
  it("routes each role to its configured dashboard", () => {
    expect(homeForRoles(["STUDENT"])).toBe("/student/dashboard");
    expect(homeForRoles(["FACULTY", "MENTOR"])).toBe("/faculty/dashboard");
    expect(homeForRoles(["HOD_DEAN"])).toBe("/institution/dashboard");
    expect(homeForRoles(["STUDENT", "ADMINISTRATOR"])).toBe("/admin/dashboard");
    expect(homeForRoles([])).toBe("/access-denied");
  });

  it("derives permission levels", () => {
    expect(levelOf([])).toBe("none");
    expect(levelOf(["VIEW"])).toBe("view");
    expect(levelOf(["VIEW", "EDIT"])).toBe("edit");
    expect(levelOf(["VIEW", "MANAGE"])).toBe("full");
  });

  it("normalizes actions to those available and implies VIEW", () => {
    expect(normalizeActions(["EDIT", "EXPORT"], ["VIEW", "EDIT"])).toEqual(["VIEW", "EDIT"]);
    expect(normalizeActions(["EXPORT"], ["VIEW", "EDIT"])).toEqual([]);
  });

  it("matches nested routes only on segment boundaries", () => {
    expect(matchesRoute("/admin/users", "/admin/users/1")).toBe(true);
    expect(matchesRoute("/admin/users", "/admin/users-evil")).toBe(false);
  });
});

describe("secrets and exports", () => {
  it("strips secret-looking keys from audit payloads", () => {
    expect(stripSecrets({ a: 1, password: "x", nested: { resetToken: "t", ok: true }, list: [{ hash: "h", n: 2 }] })).toEqual({
      a: 1,
      nested: { ok: true },
      list: [{ n: 2 }],
    });
  });

  it("neutralizes spreadsheet formulas in CSV cells", () => {
    expect(csvCell("=HYPERLINK(\"x\")").startsWith("\"'=")).toBe(true);
    expect(csvCell("plain")).toBe("plain");
  });
});
