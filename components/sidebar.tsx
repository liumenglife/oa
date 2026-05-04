import Link from "next/link";
import { logoutAction } from "@/lib/auth-actions";
import type { Role } from "@/lib/permissions";
import { menusForRole } from "@/lib/permissions";

type SidebarProps = {
  role: Role;
};

export function Sidebar({ role }: SidebarProps) {
  const menus = menusForRole(role);

  return (
    <aside className="sidebar" aria-label="OA 主导航">
      <div className="brand-block">
        <span className="brand-mark">OA</span>
        <div>
          <p className="brand-kicker">MVP Console</p>
          <strong>通用公文</strong>
        </div>
      </div>
      <nav className="nav-list">
        {menus.map((item) => (
          <Link key={item.key} href={item.href}>
            {item.label}
          </Link>
        ))}
      </nav>
      <form action={logoutAction} className="logout-form">
        <button type="submit">退出登录</button>
      </form>
    </aside>
  );
}
