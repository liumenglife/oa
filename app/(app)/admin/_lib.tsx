import { Sidebar } from "@/components/sidebar";
export { loadAdminPageData } from "./_data";

export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="app-shell">
      <Sidebar role="admin" />
      <section className="workbench document-page">{children}</section>
    </main>
  );
}
