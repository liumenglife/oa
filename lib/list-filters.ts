import type { DocumentStatus } from "@/lib/approval";
import type { PublishCategory } from "@/lib/bpm/free-flow";
import type { CcDocumentItem } from "@/lib/cc-remind";
import type { ApprovalTaskListItem, DocumentListItem } from "@/lib/document-queries";
import type { DocumentUrgency } from "@/lib/documents";
import type { PublishedArticleStatus, PublishedArticleSummary } from "@/lib/portal";

export type TemplateLabelMap = Record<string, { key: string; name: string }>;

export type DocumentFilterCriteria = {
  keyword?: string;
  status?: DocumentStatus | "all";
  urgency?: DocumentUrgency | "all";
  templateKey?: string;
  dateFrom?: string;
  dateTo?: string;
};

export type TaskFilterCriteria = {
  keyword?: string;
  decision?: string;
  urgency?: DocumentUrgency | "all";
  templateKey?: string;
  dateFrom?: string;
  dateTo?: string;
};

export type CcFilterCriteria = {
  keyword?: string;
  readState?: "all" | "unread" | "read";
  source?: "all" | "workflow" | "manual";
  status?: DocumentStatus | "all";
  dateFrom?: string;
  dateTo?: string;
};

export type PortalArticleFilterCriteria = {
  keyword?: string;
  category?: PublishCategory | "all";
  status?: PublishedArticleStatus | "all";
};

function datePart(value: string | undefined): string {
  if (!value) return "";
  const match = value.match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : "";
}

function matchesDateRange(dateStr: string, dateFrom?: string, dateTo?: string): boolean {
  const day = datePart(dateStr);
  const from = dateFrom?.trim() || "";
  const to = dateTo?.trim() || "";
  if (!from && !to) return true;
  if (!day) return false;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

function matchesKeyword(fields: Array<string | undefined | null>, keyword?: string): boolean {
  const q = keyword?.trim().toLowerCase();
  if (!q) return true;
  return fields
    .filter((v): v is string => typeof v === "string" && v.length > 0)
    .join(" ")
    .toLowerCase()
    .includes(q);
}

export function filterDocumentsByCriteria(
  items: DocumentListItem[],
  criteria: DocumentFilterCriteria,
  templateMap: TemplateLabelMap = {},
): DocumentListItem[] {
  return items.filter((item) => {
    const tpl = templateMap[item.id];
    if (criteria.status && criteria.status !== "all" && item.status !== criteria.status) {
      return false;
    }
    if (criteria.urgency && criteria.urgency !== "all" && item.urgency !== criteria.urgency) {
      return false;
    }
    if (criteria.templateKey && criteria.templateKey !== "all") {
      if ((tpl?.key ?? "general_document") !== criteria.templateKey) {
        return false;
      }
    }
    if (!matchesDateRange(item.updatedAt, criteria.dateFrom, criteria.dateTo)) {
      return false;
    }
    return matchesKeyword(
      [item.title, item.creatorName, item.currentStep, tpl?.name],
      criteria.keyword,
    );
  });
}

export function filterTasksByCriteria(
  items: ApprovalTaskListItem[],
  criteria: TaskFilterCriteria,
  templateMap: TemplateLabelMap = {},
): ApprovalTaskListItem[] {
  return items.filter((item) => {
    const tpl = templateMap[item.documentId];
    if (criteria.decision && criteria.decision !== "all" && item.decision !== criteria.decision) {
      return false;
    }
    if (criteria.urgency && criteria.urgency !== "all" && item.urgency !== criteria.urgency) {
      return false;
    }
    if (criteria.templateKey && criteria.templateKey !== "all") {
      if ((tpl?.key ?? "general_document") !== criteria.templateKey) {
        return false;
      }
    }
    if (!matchesDateRange(item.handledAt, criteria.dateFrom, criteria.dateTo)) {
      return false;
    }
    return matchesKeyword(
      [item.title, item.creatorName, item.currentStep, tpl?.name],
      criteria.keyword,
    );
  });
}

export function filterCcDocumentsByCriteria(
  items: CcDocumentItem[],
  criteria: CcFilterCriteria,
  templateMap: TemplateLabelMap = {},
): CcDocumentItem[] {
  return items.filter((item) => {
    const tpl = templateMap[item.documentId];
    if (criteria.readState === "unread" && item.read) {
      return false;
    }
    if (criteria.readState === "read" && !item.read) {
      return false;
    }
    if (criteria.source && criteria.source !== "all" && item.source !== criteria.source) {
      return false;
    }
    if (criteria.status && criteria.status !== "all" && item.status !== criteria.status) {
      return false;
    }
    if (!matchesDateRange(item.createdAt, criteria.dateFrom, criteria.dateTo)) {
      return false;
    }
    return matchesKeyword(
      [item.title, item.creatorName, item.currentStep, tpl?.name],
      criteria.keyword,
    );
  });
}

export function filterPortalArticlesByCriteria(
  items: PublishedArticleSummary[],
  criteria: PortalArticleFilterCriteria,
): PublishedArticleSummary[] {
  return items.filter((article) => {
    if (criteria.category && criteria.category !== "all" && article.category !== criteria.category) {
      return false;
    }
    if (criteria.status && criteria.status !== "all" && article.status !== criteria.status) {
      return false;
    }
    return matchesKeyword(
      [
        article.title,
        article.docNumber,
        article.summary,
        article.sourceDepartmentName,
        article.headerOrgName,
        article.publishedByName,
      ],
      criteria.keyword,
    );
  });
}

export function collectTemplateOptions(
  templateMap: TemplateLabelMap,
): Array<{ key: string; name: string }> {
  const seen = new Map<string, string>();
  for (const entry of Object.values(templateMap)) {
    if (entry.key && !seen.has(entry.key)) {
      seen.set(entry.key, entry.name);
    }
  }
  return Array.from(seen.entries()).map(([key, name]) => ({ key, name }));
}
