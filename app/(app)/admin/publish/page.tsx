import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/app/(app)/admin/_lib";
import { PortalPublishEditor } from "@/components/portal-publish-editor";
import { PortalPublishList } from "@/components/portal-publish-list";
import { getCurrentSession } from "@/lib/auth";
import { buildOrgTree, flattenOrgTree } from "@/lib/org-tree";
import { hasPermission } from "@/lib/permissions";
import {
  getPublishedArticleDetail,
  listPublishedArticles,
  resolveRedHeaderDefaults,
} from "@/lib/portal";
import { unpublishArticleAction } from "@/lib/portal-actions";
import { canSubjectUseSeal, listOrgSeals } from "@/lib/seals";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadOrgDirectory } from "@/lib/workflow-templates";

type AdminPublishPageProps = {
  searchParams?: Promise<{ error?: string; notice?: string; edit?: string }>;
};

export default async function AdminPublishPage({ searchParams }: AdminPublishPageProps) {
  const [session, params] = await Promise.all([getCurrentSession(), searchParams]);
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "portal:publish")) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const editArticleId = params?.edit?.trim() || "";
  const [articles, directory, editingArticle, allActiveSeals] = await Promise.all([
    listPublishedArticles(supabase, { includeUnpublished: true }),
    loadOrgDirectory(supabase),
    editArticleId
      ? getPublishedArticleDetail(supabase, editArticleId).catch(() => null)
      : Promise.resolve(null),
    listOrgSeals(supabase, { onlyActive: true }).catch(() => []),
  ]);
  const availableSeals = allActiveSeals.filter((seal) =>
    canSubjectUseSeal(seal, session.user!),
  );

  const flatOrgNodes = flattenOrgTree(buildOrgTree(directory.departments));
  const orgNameMap = new Map(flatOrgNodes.map((o) => [o.id, o.name]));
  const adminProfile = directory.profiles.find((p) => p.id === session.user?.id);
  const adminDept = directory.departments.find((d) => d.id === adminProfile?.departmentId);
  const redHeaderDefaults = resolveRedHeaderDefaults(directory.departments, adminDept?.name);

  const handleUnpublish = async (formData: FormData) => {
    "use server";

    const result = await unpublishArticleAction(formData);
    if (!result.ok) {
      redirect(`/admin/publish?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/publish?notice=unpublished");
  };

  return (
    <AdminShell user={session.user} currentPath="/admin/publish">
      <header className="page-header">
        <div>
          <h1>企业门户信息发布</h1>
          <p className="intro">
            OA 管理员可在此以 Word 所见即所得方式发布红头文件、重要通知、集团新闻与规章制度，并随时修订或重新发布已下架公文。
          </p>
        </div>
        <div className="page-header-actions">
          <Link className="text-action" href="/home">
            查看门户首页
          </Link>
        </div>
      </header>

      {params?.error ? (
        <p className="form-error" role="alert">
          操作失败：{params.error}
        </p>
      ) : null}
      {params?.notice === "unpublished" ? (
        <p className="form-success" role="status">
          已将该条门户内容下架（正文与套红要素已完整保留，可点击下方列表中的「编辑并重新发布」修订后再次上架）。
        </p>
      ) : null}

      <PortalPublishEditor
        key={editingArticle?.id ?? "new-publish"}
        orgOptions={flatOrgNodes.map((o) => ({ id: o.id, pathLabel: o.pathLabel }))}
        redHeaderDefaults={redHeaderDefaults}
        availableSeals={availableSeals}
        editingArticle={editingArticle}
      />

      <PortalPublishList
        articles={articles}
        orgNameMap={Object.fromEntries(orgNameMap)}
        unpublishAction={handleUnpublish}
      />
    </AdminShell>
  );
}
