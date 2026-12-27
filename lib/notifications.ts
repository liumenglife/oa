export type Notification = {
  id: string;
  title: string;
  body: string;
  recipientId: string;
  documentId: string | null;
  approvalTaskId: string | null;
  read: boolean;
  createdAt: string;
};

type NotificationRow = {
  id: string;
  recipient_id: string;
  document_id: string | null;
  approval_task_id: string | null;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

type NotificationQuery = {
  select: (columns?: string) => NotificationQuery;
  update: (values: Record<string, unknown>) => NotificationQuery;
  eq: (column: string, value: string) => NotificationQuery;
  order: (column: string, options?: { ascending?: boolean }) => PromiseLike<{ data: unknown; error: unknown }>;
} & PromiseLike<{ data: unknown; error: unknown }>;

export type NotificationQueryClient = {
  from: (table: string) => unknown;
};

function query(value: unknown) {
  return value as NotificationQuery;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "通知查询失败";
}

function formatDate(value: string) {
  return value.replace("T", " ").slice(0, 16);
}

function notificationFromRow(row: NotificationRow): Notification {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    recipientId: row.recipient_id,
    documentId: row.document_id,
    approvalTaskId: row.approval_task_id,
    read: Boolean(row.read_at),
    createdAt: formatDate(row.created_at),
  };
}

export async function listCurrentUserNotifications(client: NotificationQueryClient, profileId: string) {
  if (!profileId) {
    return [];
  }

  const { data, error } = await query(client.from("notifications"))
    .select("id,recipient_id,document_id,approval_task_id,title,body,read_at,created_at")
    .eq("recipient_id", profileId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(errorMessage(error));
  }

  return ((data ?? []) as NotificationRow[]).map(notificationFromRow);
}

export function formatNotification(notification: Pick<Notification, "title">) {
  return notification.title;
}

export function extractNotificationDocumentTitle(notification: Pick<Notification, "title" | "body">) {
  const body = notification.body.trim();
  const suffixPatterns = [
    /\s*需要处理[。.]?$/,
    /\s*需要终审[。.]?$/,
    /\s*已终审通过[。.]?$/,
    /\s*已由发起人撤回[。.]?$/,
    /\s*已由\s*.+\s*转办给您.*$/,
    /\s*已转办给.*$/,
    /\s*已退回至.*$/,
    /\s*已被发起人催办.*$/,
    /\s*已通过.*$/,
    /\s*已被驳回.*$/,
    /\s*已被退回.*$/,
    /\s*已抄送给您.*$/,
    /\s*已流转.*$/,
  ];

  for (const pattern of suffixPatterns) {
    if (pattern.test(body)) {
      const extracted = body.replace(pattern, "").trim();
      if (extracted) {
        return extracted;
      }
    }
  }

  return body || notification.title;
}

export async function markNotificationRead(
  client: NotificationQueryClient,
  notificationId: string,
  profileId: string,
) {
  if (!notificationId || !profileId) {
    return;
  }

  const { error } = await query(client.from("notifications"))
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("recipient_id", profileId);

  if (error) {
    throw new Error(errorMessage(error));
  }
}
