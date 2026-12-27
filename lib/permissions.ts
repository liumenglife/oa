export type Role = "employee" | "manager" | "admin";

export const roleLabels: Record<Role, string> = {
  employee: "普通员工",
  manager: "部门主管",
  admin: "行政管理员",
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
  | "integrations"
  | "notifications";

export type MenuItem = {
  key: MenuKey;
  label: string;
  href: string;
  group: "core" | "admin";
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
  { key: "organization", label: "组织架构", href: "/admin/organization", group: "admin" },
  { key: "users", label: "用户管理", href: "/admin/users", group: "admin" },
  { key: "roles", label: "角色权限", href: "/admin/roles", group: "admin" },
  { key: "workflows", label: "流程设计", href: "/admin/workflows", group: "admin" },
  { key: "publish", label: "信息发布", href: "/admin/publish", group: "admin" },
  { key: "integrations", label: "开放接口", href: "/admin/integrations", group: "admin" },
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
  integrations: ["admin"],
};

export function canAccessMenu(role: Role, menu: MenuKey) {
  return menuAccess[menu].includes(role);
}

export function menusForRole(role: Role) {
  return menuItems.filter((item) => canAccessMenu(role, item.key));
}
