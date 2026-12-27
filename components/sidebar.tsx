import Link from "next/link";
import { logoutAction } from "@/lib/auth-actions";
import {
  hasPermission,
  menusForUser,
  roleLabels,
  type Role,
} from "@/lib/permissions";

export type SidebarUser = {
  name: string;
  email?: string;
  role: Role;
  permissions?: string[];
};

type SidebarProps = {
  role: Role;
  user?: SidebarUser | null;
  currentPath?: string;
};

export function Sidebar({ role, user, currentPath }: SidebarProps) {
  const effectiveSubject = {
    role: user?.role ?? role,
    ...(user?.permissions ? { permissions: user.permissions } : {}),
  };
  const menus = menusForUser(effectiveSubject);
  const coreMenus = menus.filter((item) => item.group === "core");
  const adminMenus = menus.filter((item) => item.group === "admin");
  const canCreateDocument = hasPermission(effectiveSubject, "document:create");
  const displayName = user?.name || roleLabels[role];
  const displayRole = roleLabels[user?.role ?? role];
  const displayEmail = user?.email ?? "";
  const avatarText = displayName.slice(0, 1);

  return (
    <aside className="sidebar" aria-label="OA 主导航">
      <div className="sidebar-top">
        <div className="brand-block">
          <span className="brand-mark">OA</span>
          <div className="brand-copy">
            <strong>OA 办公系统</strong>
            <p className="brand-kicker">通用公文工作台</p>
          </div>
        </div>

        {canCreateDocument ? (
          <Link className="sidebar-cta" href="/documents/new">
            + 起草公文
          </Link>
        ) : null}

        <nav className="nav-list" aria-label="功能菜单">
          <span className="nav-group-label">核心办公</span>
          {coreMenus.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className={currentPath === item.href ? "nav-link active" : "nav-link"}
            >
              {item.label}
            </Link>
          ))}

          {adminMenus.length > 0 ? (
            <>
              <span className="nav-group-label">系统管理</span>
              {adminMenus.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  className={currentPath === item.href ? "nav-link active" : "nav-link"}
                >
                  {item.label}
                </Link>
              ))}
            </>
          ) : null}
        </nav>
      </div>

      <div className="sidebar-footer">
        <div className="user-card" aria-label="当前登录用户">
          <span className="user-avatar" aria-hidden="true">
            {avatarText}
          </span>
          <div className="user-meta">
            <div className="user-name-row">
              <strong>{displayName}</strong>
              <span className="role-badge">{displayRole}</span>
            </div>
            {displayEmail ? <span className="user-email">{displayEmail}</span> : null}
          </div>
        </div>
        <form action={logoutAction} className="logout-form">
          <button type="submit">退出登录</button>
        </form>
      </div>
    </aside>
  );
}
