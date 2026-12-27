"use client";

export function PrintArticleButton() {
  return (
    <button
      type="button"
      className="secondary-btn no-print"
      onClick={() => window.print()}
    >
      打印 / 导出 PDF
    </button>
  );
}
