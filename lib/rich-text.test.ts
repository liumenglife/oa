import { describe, expect, it } from "vitest";
import {
  isRichTextEmpty,
  normalizeRichTextForStorage,
  richTextToPlainText,
  richTextToRenderableHtml,
  sanitizeRichTextHtml,
} from "@/lib/rich-text";

describe("rich-text sanitizer & converter", () => {
  it("strips script, iframe, inline event handlers and unsafe css", () => {
    const dirty = `
      <p style="text-align: center; color: #d91c1c; background-image: url(javascript:alert(1));" onclick="alert(1)">
        <strong>公文重点</strong>
      </p>
      <script>alert("xss")</script>
      <iframe src="https://evil.example"></iframe>
      <img src="x" onerror="alert(2)" />
      <span style="font-family: FangSong, 仿宋; font-size: 16pt; color: expression(alert(3));">仿宋三号</span>
    `;

    const clean = sanitizeRichTextHtml(dirty);
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("alert(");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("background-image");
    expect(clean).not.toContain("expression(");
    expect(clean).toContain('style="text-align: center; color: #d91c1c"');
    expect(clean).toContain("<strong>公文重点</strong>");
    expect(clean).toContain("font-family: FangSong, 仿宋; font-size: 16pt");
  });

  it("preserves Word tables, headings, indentation and lists", () => {
    const html = `
      <h2>一、总体要求</h2>
      <p style="text-indent: 2em;">各部门要认真落实。</p>
      <table><tbody><tr><th colspan="2">安排表</th></tr><tr><td>时间</td><td>事项</td></tr></tbody></table>
      <ol><li>第一项</li><li>第二项</li></ol>
    `;

    const clean = sanitizeRichTextHtml(html);
    expect(clean).toContain("<h2>一、总体要求</h2>");
    expect(clean).toContain('style="text-indent: 2em"');
    expect(clean).toContain('<th colspan="2">安排表</th>');
    expect(clean).toContain("<ol><li>第一项</li><li>第二项</li></ol>");
  });

  it("converts legacy plain text to paragraph HTML while keeping storage compatibility", () => {
    const plain = "第一段正文内容。\n第二段正文内容。";
    expect(normalizeRichTextForStorage(plain)).toBe(plain);

    const rendered = richTextToRenderableHtml(plain);
    expect(rendered).toBe("<p>第一段正文内容。</p><p>第二段正文内容。</p>");
  });

  it("detects empty rich text reliably", () => {
    expect(isRichTextEmpty("<p></p><p><br /></p>")).toBe(true);
    expect(isRichTextEmpty("<p>&nbsp;  </p>")).toBe(true);
    expect(isRichTextEmpty("<p>正式通知正文</p>")).toBe(false);
    expect(richTextToPlainText("<p>第一段</p><p><strong>第二段</strong></p>")).toBe(
      "第一段\n第二段",
    );
  });
});
