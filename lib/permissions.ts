export type Role = "employee" | "manager" | "admin";

export type MenuKey =
  | "workbench"
  | "todo"
  | "done"
  | "mine"
  | "drafts"
  | "library"
  | "organization"
  | "users"
  | "roles"
  | "notifications"
  | "settings";

export type MenuItem = {
  key: MenuKey;
  label: string;
  href: string;
};

export const menuItems: MenuItem[] = [
  { key: "workbench", label: "工作台", href: "/workbench" },
  { key: "todo", label: "待办事项", href: "/tasks/todo" },
  { key: "done", label: "已办事项", href: "/tasks/done" },
  { key: "mine", label: "我发起的", href: "/documents/mine" },
  { key: "drafts", label: "草稿箱", href: "/documents/drafts" },
  { key: "library", label: "公文库", href: "/documents" },
  { key: "organization", label: "组织架构", href: "/admin/organization" },
  { key: "users", label: "用户管理", href: "/admin/users" },
  { key: "roles", label: "角色权限", href: "/admin/roles" },
  { key: "notifications", label: "消息通知", href: "/notifications" },
  { key: "settings", label: "账号设置", href: "/settings" },
];

const menuAccess: Record<MenuKey, Role[]> = {
  workbench: ["employee", "manager", "admin"],
  todo: ["employee", "manager", "admin"],
  done: ["employee", "manager", "admin"],
  mine: ["employee", "manager", "admin"],
  drafts: ["employee", "manager", "admin"],
  library: ["employee", "manager", "admin"],
  organization: ["admin"],
  users: ["admin"],
  roles: ["admin"],
  notifications: ["employee", "manager", "admin"],
  settings: ["employee", "manager", "admin"],
};

export function canAccessMenu(role: Role, menu: MenuKey) {
  return menuAccess[menu].includes(role);
}

export function menusForRole(role: Role) {
  return menuItems.filter((item) => canAccessMenu(role, item.key));
}
