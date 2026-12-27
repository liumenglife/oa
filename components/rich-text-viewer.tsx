import { richTextToRenderableHtml } from "@/lib/rich-text";

type RichTextViewerProps = {
  content: string;
  variant?: "default" | "official";
  className?: string;
};

/**
 * 安全渲染公文富文本正文（自动白名单 XSS 清洗，并 100% 兼容历史纯文本按段展示）。
 */
export function RichTextViewer({
  content,
  variant = "default",
  className = "",
}: RichTextViewerProps) {
  const safeHtml = richTextToRenderableHtml(content);
  const baseClass =
    variant === "official" ? "rich-text-viewer is-official" : "rich-text-viewer";
  const mergedClass = className ? `${baseClass} ${className}` : baseClass;

  return <div className={mergedClass} dangerouslySetInnerHTML={{ __html: safeHtml }} />;
}
