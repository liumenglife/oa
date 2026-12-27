import { Sidebar, type SidebarUser } from "@/components/sidebar";
export { loadAdminPageData } from "./_data";

export function AdminShell({
  children,
  user,
  currentPath,
}: {
  children: React.ReactNode;
  user?: SidebarUser | null;
  currentPath?: string;
}) {
  return (
    <main className="app-shell">
      <Sidebar role={user?.role ?? "admin"} user={user} currentPath={currentPath} />
      <section className="workbench document-page">{children}</section>
    </main>
  );
}
