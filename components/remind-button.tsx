"use client";

import { useState, useTransition } from "react";
import { remindDocumentAction } from "@/lib/document-actions";

type RemindButtonProps = {
  documentId: string;
  compact?: boolean;
};

export function RemindButton({ documentId, compact = false }: RemindButtonProps) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  const handleRemind = () => {
    setFeedback(null);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("documentId", documentId);
      const result = await remindDocumentAction(formData);
      if (!result.ok) {
        setFeedback({ type: "error", text: result.error });
        return;
      }
      setFeedback({
        type: "success",
        text: `已向 ${result.remindedCount} 位当前审批人发送催办提醒（12 小时内不可重复催办）`,
      });
    });
  };

  return (
    <span className={compact ? "remind-inline-wrap" : "remind-header-wrap"}>
      <button
        type="button"
        className="secondary-btn"
        onClick={handleRemind}
        disabled={isPending}
      >
        {isPending ? "催办中..." : "催办"}
      </button>
      {feedback ? (
        <span
          className={feedback.type === "error" ? "remind-msg is-error" : "remind-msg is-success"}
          role={feedback.type === "error" ? "alert" : "status"}
        >
          {feedback.text}
        </span>
      ) : null}
    </span>
  );
}
