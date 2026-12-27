export type ExternalApiClientRecord = {
  id: string;
  name: string;
  clientKey: string;
  apiKeyPrefix: string;
  webhookUrl: string;
  webhookSecret: string;
  allowedTemplates: string[];
  isActive: boolean;
  lastUsedAt: string;
  createdAt: string;
};

export type WebhookEventType =
  | "workflow.approved"
  | "workflow.rejected"
  | "webhook.test";

export type WebhookDeliveryStatus = "pending" | "success" | "failed";

export type ExternalWebhookDeliveryRecord = {
  id: string;
  clientId: string;
  clientName: string;
  documentId: string | null;
  documentTitle: string;
  externalBizId: string;
  eventType: WebhookEventType | string;
  targetUrl: string;
  payload: Record<string, unknown>;
  status: WebhookDeliveryStatus;
  attemptCount: number;
  responseStatus: number | null;
  responseBody: string;
  errorMessage: string;
  durationMs: number | null;
  deliveredAt: string;
  createdAt: string;
};

export const webhookEventLabels: Record<string, string> = {
  "workflow.approved": "终审通过",
  "workflow.rejected": "驳回 / 退回起草",
  "webhook.test": "测试回调",
};

export const webhookDeliveryStatusLabels: Record<WebhookDeliveryStatus, string> = {
  pending: "待投递",
  success: "投递成功",
  failed: "投递失败",
};
