import { redirect } from "next/navigation";
import { DocumentComposer } from "@/components/document-composer";
import { getCurrentSession } from "@/lib/auth";
import { saveDocumentDraftAction } from "@/lib/document-actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listWorkflowTemplates, loadOrgDirectory } from "@/lib/workflow-templates";

async function saveDraftFormAction(formData: FormData) {
  "use server";

  const result = await saveDocumentDraftAction(formData);
  if (!result.ok) {
    redirect(`/documents/new?error=${encodeURIComponent(result.error)}`);
  }
  redirect(`/documents/${result.documentId}?saved=1`);
}

type DocumentFormProps = {
  error?: string;
};

export async function DocumentForm({ error }: DocumentFormProps) {
  const [session, client] = await Promise.all([
    getCurrentSession(),
    createSupabaseServerClient(),
  ]);
  const [templates, directory] = await Promise.all([
    listWorkflowTemplates(client, { onlyActive: true }),
    loadOrgDirectory(client),
  ]);

  return (
    <>
      {error ? (
        <p className="sr-only" role="alert">
          保存草稿失败：{error}
        </p>
      ) : null}
      <DocumentComposer
        templates={templates}
        directory={directory}
        creatorId={session.user?.id ?? ""}
        error={error}
        action={saveDraftFormAction}
      />
    </>
  );
}
