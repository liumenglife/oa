import { describe, expect, it } from "vitest";
import { canAccessMenu } from "@/lib/permissions";
import { roleFromDemoCookie } from "@/lib/auth";

describe("canAccessMenu", () => {
  it("hides admin menus from ordinary employees", () => {
    expect(canAccessMenu("employee", "organization")).toBe(false);
  });

  it("does not treat a missing demo auth cookie as employee", () => {
    expect(roleFromDemoCookie(undefined)).toBeNull();
  });

  it("does not treat an invalid demo auth cookie as employee", () => {
    expect(roleFromDemoCookie("owner")).toBeNull();
  });
});
