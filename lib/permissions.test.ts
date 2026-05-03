import { describe, expect, it } from "vitest";
import { canAccessMenu } from "@/lib/permissions";

describe("canAccessMenu", () => {
  it("hides admin menus from ordinary employees", () => {
    expect(canAccessMenu("employee", "organization")).toBe(false);
  });
});
