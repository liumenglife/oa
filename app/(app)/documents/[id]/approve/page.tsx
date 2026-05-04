import { redirect } from "next/navigation";

type ApproveDocumentPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ApproveDocumentPage({ params }: ApproveDocumentPageProps) {
  const { id } = await params;

  redirect(`/documents/${id}`);
}
