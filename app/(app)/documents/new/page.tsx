import { Sidebar } from "@/components/sidebar";
import { DocumentForm } from "@/components/document-form";
import { getDemoSession } from "@/lib/auth";

export default async function NewDocumentPage() {
  const session = await getDemoSession();
  const role = session.user?.role ?? "employee";

  return (
    <main className="app-shell">
      <Sidebar role={role} />
      <section className="workbench document-page" aria-labelledby="new-document-title">
        <p className="eyebrow">General OA Document</p>
        <h1 id="new-document-title">起草通用公文</h1>
        <p className="intro">
          先提供本地演示表单，覆盖标题、正文、紧急程度和附件占位；按钮用于表达首批流程动作，不代表真实数据库写入。
        </p>
        <DocumentForm />
      </section>
    </main>
  );
}
