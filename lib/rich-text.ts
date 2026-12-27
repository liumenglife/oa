const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "h1",
  "h2",
  "h3",
  "h4",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "ul",
  "ol",
  "li",
  "blockquote",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "colgroup",
  "col",
  "span",
  "div",
  "hr",
]);

const VOID_TAGS = new Set(["br", "hr", "col"]);

const HTML_TAG_DETECT_RE = /<\/?(?:p|div|br|h[1-4]|strong|b|em|i|u|s|ul|ol|li|blockquote|table|thead|tbody|tr|th|td|span|hr)\b[^>]*>/i;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function sanitizeStyleValue(prop: string, rawVal: string): string | null {
  const val = rawVal.trim();
  if (!val) return null;
  const lower = val.toLowerCase();
  if (
    lower.includes("url(") ||
    lower.includes("expression(") ||
    lower.includes("javascript:") ||
    lower.includes("vbscript:") ||
    lower.includes("behavior:") ||
    lower.includes("@import")
  ) {
    return null;
  }

  switch (prop) {
    case "text-align":
      return /^(left|center|right|justify)$/.test(lower) ? lower : null;
    case "color":
    case "background-color":
      if (
        /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(val) ||
        /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(
          val,
        ) ||
        /^(transparent|inherit|black|white|red|blue|green|gray|grey)$/i.test(val)
      ) {
        return val;
      }
      return null;
    case "font-family":
      // 仅允许中文字体名、英文字母、数字、空格、逗号、单双引号与连字符
      if (/^[\u4e00-\u9fa5a-zA-Z0-9\s,'"-]{1,160}$/.test(val)) {
        return val.replace(/"/g, "'");
      }
      return null;
    case "font-size":
      return /^\d{1,3}(?:\.\d{1,2})?(?:px|pt|em|rem|%)$/i.test(val) ? val : null;
    case "text-indent":
      return /^(?:0|\d{1,3}(?:\.\d{1,2})?(?:em|px|pt|rem))$/i.test(val) ? val : null;
    case "line-height":
      return /^(?:\d(?:\.\d{1,2})?|\d{1,3}(?:\.\d{1,2})?(?:px|pt|em|%))$/i.test(val) ? val : null;
    case "width":
    case "min-width":
      return /^\d{1,4}(?:\.\d{1,2})?(?:px|%)$/i.test(val) ? val : null;
    default:
      return null;
  }
}

function sanitizeStyleAttribute(rawStyle: string): string {
  const safePairs: string[] = [];
  for (const decl of rawStyle.split(";")) {
    const colonIdx = decl.indexOf(":");
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1);
    const cleaned = sanitizeStyleValue(prop, val);
    if (cleaned) {
      safePairs.push(`${prop}: ${cleaned}`);
    }
  }
  return safePairs.join("; ");
}

function sanitizeAttributes(tag: string, rawAttrs: string): string {
  if (!rawAttrs.trim()) return "";
  const safeAttrs: string[] = [];
  const attrRe = /([a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;

  while ((match = attrRe.exec(rawAttrs)) !== null) {
    const attrName = match[1].toLowerCase();
    const attrVal = match[2] ?? match[3] ?? match[4] ?? "";

    if (attrName.startsWith("on")) {
      continue;
    }

    if (attrName === "style") {
      const cleanedStyle = sanitizeStyleAttribute(attrVal);
      if (cleanedStyle) {
        safeAttrs.push(`style="${escapeHtml(cleanedStyle)}"`);
      }
      continue;
    }

    if ((tag === "td" || tag === "th") && (attrName === "colspan" || attrName === "rowspan")) {
      const n = Number.parseInt(attrVal, 10);
      if (Number.isFinite(n) && n >= 1 && n <= 20) {
        safeAttrs.push(`${attrName}="${n}"`);
      }
    }
  }

  return safeAttrs.length > 0 ? ` ${safeAttrs.join(" ")}` : "";
}

/**
 * 白名单清洗富文本 HTML：移除 script/style/iframe/事件处理器与危险样式，仅保留公文排版所需的 Word 格式标签。
 */
export function sanitizeRichTextHtml(input: string): string {
  if (!input || typeof input !== "string") {
    return "";
  }

  // 1. 移除高危成对标签及其内容与 HTML 注释
  let html = input
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|meta|link|base)\b[^>]*\/?>/gi, "");

  // 2. 逐标签过滤白名单并清洗属性
  html = html.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)([^>]*)>/g, (_whole, slash: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      return "";
    }
    if (slash === "/") {
      return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
    }
    const attrs = sanitizeAttributes(tag, rawAttrs);
    return VOID_TAGS.has(tag) ? `<${tag}${attrs} />` : `<${tag}${attrs}>`;
  });

  return html.trim();
}

export function looksLikeRichTextHtml(input: string): boolean {
  return HTML_TAG_DETECT_RE.test(input);
}

/**
 * 将纯文本或富文本统一转为安全可渲染的 HTML（历史纯文本按换行自动转换为 <p> 段落）。
 */
export function richTextToRenderableHtml(input: string): string {
  if (!input || typeof input !== "string") {
    return "";
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return "";
  }

  if (looksLikeRichTextHtml(trimmed)) {
    return sanitizeRichTextHtml(trimmed);
  }

  // 历史纯文本：按行转为段落，确保在 Word 编辑器与红头文件版式中自然段首行缩进与换行均正确
  const lines = trimmed.replace(/\r\n/g, "\n").split("\n");
  return lines
    .map((line) => {
      const content = line.trim();
      return content ? `<p>${escapeHtml(content)}</p>` : "<p><br /></p>";
    })
    .join("");
}

/**
 * 服务端持久化前的标准化清洗：
 * - 若含 HTML 标签，进行白名单 XSS 清洗；
 * - 若为普通纯文本（无标签），保持原样以兼容历史接口与现有单测。
 */
export function normalizeRichTextForStorage(input: string): string {
  if (!input || typeof input !== "string") {
    return "";
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return "";
  }
  if (trimmed.includes("<")) {
    return sanitizeRichTextHtml(trimmed);
  }
  return trimmed;
}

export function richTextToPlainText(input: string): string {
  if (!input || typeof input !== "string") {
    return "";
  }
  const stripped = input
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|h[1-4]|li|tr|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeBasicEntities(stripped)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function isRichTextEmpty(input: string): boolean {
  return richTextToPlainText(input).length === 0;
}
