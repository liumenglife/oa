export type Role = "employee" | "manager" | "admin";

export const roleLabels: Record<Role, string> = {
  employee: "普通员工",
  manager: "部门主管",
  admin: "行政管理员",
};

export type PermissionKey =
  | "document:create"
  | "document:approve_department"
  | "document:approve_final"
  | "admin:manage_org"
  | "admin:manage_users"
  | "admin:manage_roles"
  | "admin:manage_workflows"
  | "portal:publish"
  | "admin:manage_seals"
  | "seal:apply"
  | "admin:manage_integrations"
  | "admin:view_audit";

export const ALL_PERMISSIONS: PermissionKey[] = [
  "document:create",
  "document:approve_department",
  "document:approve_final",
  "admin:manage_org",
  "admin:manage_users",
  "admin:manage_roles",
  "admin:manage_workflows",
  "portal:publish",
  "admin:manage_seals",
  "seal:apply",
  "admin:manage_integrations",
  "admin:view_audit",
];

export const permissionLabels: Record<PermissionKey, string> = {
  "document:create": "创建公文",
  "document:approve_department": "部门审批",
  "document:approve_final": "行政终审",
  "admin:manage_org": "组织架构管理",
  "admin:manage_users": "用户账号管理",
  "admin:manage_roles": "角色权限管理",
  "admin:manage_workflows": "流程模板设计",
  "portal:publish": "门户信息发布",
  "admin:manage_seals": "印章管理",
  "seal:apply": "加盖印章",
  "admin:manage_integrations": "开放接口管理",
  "admin:view_audit": "审计日志查阅",
};

export type MenuKey =
  | "home"
  | "workbench"
  | "todo"
  | "done"
  | "mine"
  | "cc"
  | "drafts"
  | "organization"
  | "users"
  | "roles"
  | "workflows"
  | "publish"
  | "seals"
  | "integrations"
  | "audit"
  | "notifications";

export type MenuItem = {
  key: MenuKey;
  label: string;
  href: string;
  group: "core" | "admin";
  requiredPermission?: PermissionKey;
};

export const menuItems: MenuItem[] = [
  { key: "home", label: "首页", href: "/home", group: "core" },
  { key: "workbench", label: "工作台", href: "/workbench", group: "core" },
  { key: "todo", label: "待办事项", href: "/tasks/todo", group: "core" },
  { key: "done", label: "已办事项", href: "/tasks/done", group: "core" },
  { key: "mine", label: "我发起的", href: "/documents/mine", group: "core" },
  { key: "cc", label: "抄送我的", href: "/documents/cc", group: "core" },
  { key: "drafts", label: "草稿箱", href: "/documents/drafts", group: "core" },
  { key: "notifications", label: "消息通知", href: "/notifications", group: "core" },
  {
    key: "organization",
    label: "组织架构",
    href: "/admin/organization",
    group: "admin",
    requiredPermission: "admin:manage_org",
  },
  {
    key: "users",
    label: "用户管理",
    href: "/admin/users",
    group: "admin",
    requiredPermission: "admin:manage_users",
  },
  {
    key: "roles",
    label: "角色权限",
    href: "/admin/roles",
    group: "admin",
    requiredPermission: "admin:manage_roles",
  },
  {
    key: "workflows",
    label: "流程设计",
    href: "/admin/workflows",
    group: "admin",
    requiredPermission: "admin:manage_workflows",
  },
  {
    key: "publish",
    label: "信息发布",
    href: "/admin/publish",
    group: "admin",
    requiredPermission: "portal:publish",
  },
  {
    key: "seals",
    label: "印章管理",
    href: "/admin/seals",
    group: "admin",
    requiredPermission: "admin:manage_seals",
  },
  {
    key: "integrations",
    label: "开放接口",
    href: "/admin/integrations",
    group: "admin",
    requiredPermission: "admin:manage_integrations",
  },
  {
    key: "audit",
    label: "审计日志",
    href: "/admin/audit",
    group: "admin",
    requiredPermission: "admin:view_audit",
  },
];

const menuAccess: Record<MenuKey, Role[]> = {
  home: ["employee", "manager", "admin"],
  workbench: ["employee", "manager", "admin"],
  todo: ["employee", "manager", "admin"],
  done: ["employee", "manager", "admin"],
  mine: ["employee", "manager", "admin"],
  cc: ["employee", "manager", "admin"],
  drafts: ["employee", "manager", "admin"],
  notifications: ["employee", "manager", "admin"],
  organization: ["admin"],
  users: ["admin"],
  roles: ["admin"],
  workflows: ["admin"],
  publish: ["admin"],
  seals: ["admin"],
  integrations: ["admin"],
  audit: ["admin"],
};

const defaultPermissionsByRole: Record<Role, PermissionKey[]> = {
  employee: ["document:create"],
  manager: ["document:create", "document:approve_department"],
  admin: [...ALL_PERMISSIONS],
};

export type PermissionSubject = {
  role: Role;
  permissions?: string[];
};

export function defaultPermissionsForRole(role: Role): PermissionKey[] {
  return [...defaultPermissionsByRole[role]];
}

export function hasPermission(
  subject: PermissionSubject | null | undefined,
  permission: PermissionKey,
): boolean {
  if (!subject) {
    return false;
  }
  if (subject.role === "admin") {
    return true;
  }
  if (Array.isArray(subject.permissions)) {
    return subject.permissions.includes(permission);
  }
  return defaultPermissionsByRole[subject.role].includes(permission);
}

export function canAccessMenu(role: Role, menu: MenuKey) {
  return menuAccess[menu].includes(role);
}

export function canAccessMenuForUser(subject: PermissionSubject, menu: MenuKey): boolean {
  const item = menuItems.find((entry) => entry.key === menu);
  if (!item) {
    return false;
  }
  if (!item.requiredPermission) {
    return true;
  }
  return hasPermission(subject, item.requiredPermission);
}

export function menusForRole(role: Role) {
  return menuItems.filter((item) => canAccessMenu(role, item.key));
}

export function menusForUser(subject: PermissionSubject) {
  return menuItems.filter((item) => canAccessMenuForUser(subject, item.key));
}
