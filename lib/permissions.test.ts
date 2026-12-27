import { describe, expect, it } from "vitest";
import {
  canAccessMenu,
  canAccessMenuForUser,
  hasPermission,
  menusForUser,
  permissionLabels,
  roleLabels,
} from "@/lib/permissions";
import { roleFromDemoCookie } from "@/lib/auth";

describe("canAccessMenu", () => {
  it("hides admin menus from ordinary employees", () => {
    expect(canAccessMenu("employee", "organization")).toBe(false);
    expect(canAccessMenu("employee", "audit")).toBe(false);
  });

  it("exposes audit menu to admin role", () => {
    expect(canAccessMenu("admin", "audit")).toBe(true);
  });

  it("does not treat a missing demo auth cookie as employee", () => {
    expect(roleFromDemoCookie(undefined)).toBeNull();
  });

  it("does not treat an invalid demo auth cookie as employee", () => {
    expect(roleFromDemoCookie("owner")).toBeNull();
  });
});

describe("fine-grained RBAC permissions", () => {
  it("grants delegated admin menu access when a non-admin role holds explicit permission", () => {
    const delegatedManager = {
      role: "manager" as const,
      permissions: ["document:create", "document:approve_department", "admin:view_audit", "portal:publish"],
    };

    expect(hasPermission(delegatedManager, "admin:view_audit")).toBe(true);
    expect(hasPermission(delegatedManager, "portal:publish")).toBe(true);
    expect(hasPermission(delegatedManager, "admin:manage_integrations")).toBe(false);
    expect(canAccessMenuForUser(delegatedManager, "audit")).toBe(true);
    expect(canAccessMenuForUser(delegatedManager, "publish")).toBe(true);
    expect(canAccessMenuForUser(delegatedManager, "integrations")).toBe(false);

    const visibleKeys = menusForUser(delegatedManager).map((item) => item.key);
    expect(visibleKeys).toContain("audit");
    expect(visibleKeys).toContain("publish");
    expect(visibleKeys).not.toContain("integrations");
  });

  it("enforces revoked document:create when explicit permission list omits it", () => {
    const readOnlyEmployee = {
      role: "employee" as const,
      permissions: [],
    };
    expect(hasPermission(readOnlyEmployee, "document:create")).toBe(false);
  });

  it("always keeps full permissions for built-in admin role", () => {
    const admin = { role: "admin" as const, permissions: [] };
    expect(hasPermission(admin, "admin:view_audit")).toBe(true);
    expect(hasPermission(admin, "admin:manage_roles")).toBe(true);
    expect(hasPermission(admin, "document:create")).toBe(true);
    expect(roleLabels.admin).toBe("系统管理员");
    expect(permissionLabels["document:approve_final"]).toBe("终审审批");
  });
});
