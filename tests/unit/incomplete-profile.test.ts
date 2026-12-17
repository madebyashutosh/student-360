import { describe, expect, it } from "vitest";
import { isIncompleteProfile } from "@/modules/users/shared";

const dept = { id: "d", name: "CS", code: "CS" };

describe("isIncompleteProfile", () => {
  it.each([
    ["no role", { roles: [], department: dept }, true],
    ["no role and no department", { roles: [], department: null }, true],
    ["non-administrator without a department", { roles: ["FACULTY"], department: null }, true],
    ["student without a department", { roles: ["STUDENT"], department: null }, true],
    ["administrator without a department", { roles: ["ADMINISTRATOR"], department: null }, false],
    ["administrator who is also faculty, no department", { roles: ["FACULTY", "ADMINISTRATOR"], department: null }, false],
    ["staff with a department", { roles: ["FACULTY"], department: dept }, false],
    ["student with a department", { roles: ["STUDENT"], department: dept }, false],
  ] as const)("%s", (_name, user, expected) => {
    expect(isIncompleteProfile({ roles: user.roles, department: user.department })).toBe(expected);
  });
});
