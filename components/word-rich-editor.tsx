"use client";

import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { EditorContent, Extension, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useState } from "react";
import { SealStampSvg } from "@/components/seal-stamp-svg";
import { richTextToRenderableHtml } from "@/lib/rich-text";
import type { SealSnapshot } from "@/lib/seals";

/**
 * 公文首行缩进两字扩展：支持在工具栏一键切换段落 `text-indent: 2em`。
 */
const ParagraphIndent = Extension.create({
  name: "paragraphIndent",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          textIndent: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const raw = element.style.textIndent;
              return raw && raw !== "0" && raw !== "0px" ? raw : null;
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              if (!attributes.textIndent || typeof attributes.textIndent !== "string") {
                return {};
              }
              return { style: `text-indent: ${attributes.textIndent}` };
            },
          },
        },
      },
    ];
  },
});

const FONT_FAMILIES = [
  { label: "仿宋（公文默认）", value: "'FangSong', 'STFangsong', '仿宋', serif" },
  { label: "宋体 / 小标宋", value: "'SimSun', 'Songti SC', '宋体', serif" },
  { label: "黑体（一级标题）", value: "'SimHei', 'Heiti SC', '黑体', sans-serif" },
  { label: "楷体（二级标题）", value: "'KaiTi', 'Kaiti SC', '楷体', serif" },
  { label: "现代黑体（常规）", value: "'PingFang SC', 'Microsoft YaHei', sans-serif" },
];

const FONT_SIZES = [
  { label: "二号 (22pt)", value: "22pt" },
  { label: "小二 (18pt)", value: "18pt" },
  { label: "三号 (16pt)", value: "16pt" },
  { label: "四号 (14pt)", value: "14pt" },
  { label: "小四 (12pt)", value: "12pt" },
  { label: "五号 (10.5pt)", value: "10.5pt" },
];

const TEXT_COLORS = [
  { label: "正墨黑", value: "#18181b" },
  { label: "公文红", value: "#d91c1c" },
  { label: "重点蓝", value: "#1d4ed8" },
  { label: "批注灰", value: "#52525b" },
];

export type RedHeaderPaperBinding = {
  headerOrgName: string;
  docNumber: string;
  title: string;
  recipientOrg: string;
  signOrgName: string;
  issueDate: string;
  printOrgName: string;
  sealSnapshot?: SealSnapshot | null;
  onHeaderOrgNameChange?: (value: string) => void;
  onDocNumberChange?: (value: string) => void;
  onTitleChange?: (value: string) => void;
  onRecipientOrgChange?: (value: string) => void;
  onSignOrgNameChange?: (value: string) => void;
  onIssueDateChange?: (value: string) => void;
  onPrintOrgNameChange?: (value: string) => void;
};

type WordRichEditorProps = {
  name: string;
  defaultValue?: string;
  placeholder?: string;
  label?: string;
  required?: boolean;
  onChangeHtml?: (html: string) => void;
  /** 传入后直接将编辑画布升级为实时套红 A4 红头文件所见即所得纸面 */
  redHeaderLayout?: RedHeaderPaperBinding | null;
};

function formatRecipientPreview(recipientOrg: string) {
  const trimmed = recipientOrg.trim();
  if (!trimmed) return "";
  return /[：:]$/.test(trimmed) ? trimmed : `${trimmed}：`;
}

export function WordRichEditor({
  name,
  defaultValue = "",
  placeholder = "在此直接输入公文正文，支持所见即所得 Word 排版、字体字号、首行缩进与表格编辑…",
  label = "公文正文",
  required = false,
  onChangeHtml,
  redHeaderLayout = null,
}: WordRichEditorProps) {
  const initialHtml = defaultValue ? richTextToRenderableHtml(defaultValue) : "<p></p>";
  const [htmlValue, setHtmlValue] = useState<string>(defaultValue.trim() ? initialHtml : "");
  const [isEmpty, setIsEmpty] = useState<boolean>(!defaultValue.trim());

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
      }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      ParagraphIndent,
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      Table.configure({
        resizable: false,
      }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: initialHtml,
    editorProps: {
      attributes: {
        class: redHeaderLayout ? "word-editor-prose is-official" : "word-editor-prose",
        "aria-label": label,
      },
    },
    onUpdate: ({ editor: current }) => {
      const nextHtml = current.getHTML();
      const plain = current.getText().trim();
      const valueToEmit = plain ? nextHtml : "";
      setHtmlValue(valueToEmit);
      setIsEmpty(!plain);
      onChangeHtml?.(valueToEmit);
    },
  });

  useEffect(() => {
    if (!editor) return;
    const plain = editor.getText().trim();
    setIsEmpty(!plain);
    setHtmlValue(plain ? editor.getHTML() : "");
  }, [editor]);

  // 同步切换普通公文纸 / 红头文件纸面时的正文 class
  useEffect(() => {
    if (!editor) return;
    editor.setOptions({
      editorProps: {
        attributes: {
          class: redHeaderLayout ? "word-editor-prose is-official" : "word-editor-prose",
          "aria-label": label,
        },
      },
    });
  }, [editor, label, redHeaderLayout]);

  const activeFontFamily = editor?.getAttributes("textStyle").fontFamily ?? "";
  const activeFontSize = editor?.getAttributes("textStyle").fontSize ?? "";
  const activeColor = editor?.getAttributes("textStyle").color ?? "#18181b";
  const inTable = Boolean(editor?.isActive("table"));
  const hasIndent = Boolean(editor?.getAttributes("paragraph").textIndent);

  const insertOfficialTemplate = () => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .setContent(
        `<p style="text-indent: 2em;">根据集团年度工作部署，为进一步规范相关业务管理流程，现就有关事项通知如下：</p>` +
          `<p style="text-indent: 2em;"><strong>一、总体要求</strong></p>` +
          `<p style="text-indent: 2em;">各事业部、各职能部门要高度重视，严格按照本通知要求组织实施。</p>` +
          `<p style="text-indent: 2em;"><strong>二、具体安排</strong></p>` +
          `<p style="text-indent: 2em;">请各单位于规定时限内完成自查与报送工作。</p>` +
          `<p style="text-indent: 2em;">特此通知。</p>`,
      )
      .run();
  };

  return (
    <div className="word-editor-shell">
      <input type="hidden" name={name} value={htmlValue} required={required} />

      <div className="word-toolbar" role="toolbar" aria-label="Word 所见即所得排版工具栏">
        <div className="word-toolbar-group">
          <select
            aria-label="字体"
            className="word-toolbar-select"
            value={activeFontFamily}
            onChange={(e) => {
              const val = e.target.value;
              if (!editor) return;
              if (!val) {
                editor.chain().focus().unsetFontFamily().run();
              } else {
                editor.chain().focus().setFontFamily(val).run();
              }
            }}
          >
            <option value="">默认仿宋</option>
            {FONT_FAMILIES.map((f) => (
              <option key={f.label} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          <select
            aria-label="字号"
            className="word-toolbar-select is-narrow"
            value={activeFontSize}
            onChange={(e) => {
              const val = e.target.value;
              if (!editor) return;
              if (!val) {
                editor.chain().focus().unsetFontSize().run();
              } else {
                editor.chain().focus().setFontSize(val).run();
              }
            }}
          >
            <option value="">三号默认</option>
            {FONT_SIZES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <span className="word-toolbar-sep" aria-hidden="true" />

        <div className="word-toolbar-group">
          <button
            type="button"
            className={editor?.isActive("bold") ? "word-tool-btn is-active" : "word-tool-btn"}
            title="加粗"
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <strong>B</strong>
          </button>
          <button
            type="button"
            className={editor?.isActive("italic") ? "word-tool-btn is-active" : "word-tool-btn"}
            title="斜体"
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <em>I</em>
          </button>
          <button
            type="button"
            className={editor?.isActive("underline") ? "word-tool-btn is-active" : "word-tool-btn"}
            title="下划线"
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
          >
            <u>U</u>
          </button>
          <button
            type="button"
            className={editor?.isActive("strike") ? "word-tool-btn is-active" : "word-tool-btn"}
            title="删除线"
            onClick={() => editor?.chain().focus().toggleStrike().run()}
          >
            <s>S</s>
          </button>
        </div>

        <span className="word-toolbar-sep" aria-hidden="true" />

        <div className="word-toolbar-group" aria-label="文字颜色">
          {TEXT_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              className={
                activeColor.toLowerCase() === c.value.toLowerCase()
                  ? "word-color-btn is-active"
                  : "word-color-btn"
              }
              title={c.label}
              aria-label={`文字颜色：${c.label}`}
              onClick={() => editor?.chain().focus().setColor(c.value).run()}
            >
              <span className="word-color-swatch" style={{ backgroundColor: c.value }} />
            </button>
          ))}
        </div>

        <span className="word-toolbar-sep" aria-hidden="true" />

        <div className="word-toolbar-group">
          <button
            type="button"
            className={
              editor?.isActive("heading", { level: 2 }) ? "word-tool-btn is-active" : "word-tool-btn"
            }
            title="一级小标题"
            onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            标题一
          </button>
          <button
            type="button"
            className={
              editor?.isActive("heading", { level: 3 }) ? "word-tool-btn is-active" : "word-tool-btn"
            }
            title="二级小标题"
            onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
          >
            标题二
          </button>
          <button
            type="button"
            className={hasIndent ? "word-tool-btn is-active" : "word-tool-btn"}
            title="公文自然段首行缩进两字"
            onClick={() =>
              editor
                ?.chain()
                .focus()
                .updateAttributes("paragraph", { textIndent: hasIndent ? null : "2em" })
                .run()
            }
          >
            首行缩进
          </button>
        </div>

        <span className="word-toolbar-sep" aria-hidden="true" />

        <div className="word-toolbar-group">
          <button
            type="button"
            className={
              editor?.isActive({ textAlign: "left" }) ? "word-tool-btn is-active" : "word-tool-btn"
            }
            title="左对齐"
            onClick={() => editor?.chain().focus().setTextAlign("left").run()}
          >
            左对齐
          </button>
          <button
            type="button"
            className={
              editor?.isActive({ textAlign: "center" }) ? "word-tool-btn is-active" : "word-tool-btn"
            }
            title="居中对齐"
            onClick={() => editor?.chain().focus().setTextAlign("center").run()}
          >
            居中
          </button>
          <button
            type="button"
            className={
              editor?.isActive({ textAlign: "right" }) ? "word-tool-btn is-active" : "word-tool-btn"
            }
            title="右对齐"
            onClick={() => editor?.chain().focus().setTextAlign("right").run()}
          >
            右对齐
          </button>
          <button
            type="button"
            className={
              editor?.isActive({ textAlign: "justify" })
                ? "word-tool-btn is-active"
                : "word-tool-btn"
            }
            title="两端对齐"
            onClick={() => editor?.chain().focus().setTextAlign("justify").run()}
          >
            两端
          </button>
        </div>

        <span className="word-toolbar-sep" aria-hidden="true" />

        <div className="word-toolbar-group">
          <button
            type="button"
            className={
              editor?.isActive("orderedList") ? "word-tool-btn is-active" : "word-tool-btn"
            }
            title="编号列表"
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          >
            编号
          </button>
          <button
            type="button"
            className={editor?.isActive("bulletList") ? "word-tool-btn is-active" : "word-tool-btn"}
            title="项目符号列表"
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            列表
          </button>
          <button
            type="button"
            className={inTable ? "word-tool-btn is-active" : "word-tool-btn"}
            title="插入 3×3 表格"
            onClick={() =>
              editor
                ?.chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
          >
            插入表格
          </button>
          {inTable ? (
            <>
              <button
                type="button"
                className="word-tool-btn"
                title="下方加一行"
                onClick={() => editor?.chain().focus().addRowAfter().run()}
              >
                +行
              </button>
              <button
                type="button"
                className="word-tool-btn"
                title="右侧加一列"
                onClick={() => editor?.chain().focus().addColumnAfter().run()}
              >
                +列
              </button>
              <button
                type="button"
                className="word-tool-btn"
                title="删除当前表格"
                onClick={() => editor?.chain().focus().deleteTable().run()}
              >
                删表
              </button>
            </>
          ) : null}
        </div>

        <span className="word-toolbar-sep" aria-hidden="true" />

        <div className="word-toolbar-group">
          <button
            type="button"
            className="word-tool-btn"
            title="撤销"
            disabled={!editor?.can().undo()}
            onClick={() => editor?.chain().focus().undo().run()}
          >
            撤销
          </button>
          <button
            type="button"
            className="word-tool-btn"
            title="重做"
            disabled={!editor?.can().redo()}
            onClick={() => editor?.chain().focus().redo().run()}
          >
            重做
          </button>
          <button
            type="button"
            className="word-tool-btn"
            title="清除选中文字格式"
            onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}
          >
            清格式
          </button>
          <button
            type="button"
            className="word-tool-btn"
            title="填充标准公文正文范式段落"
            onClick={insertOfficialTemplate}
          >
            公文范本
          </button>
        </div>
      </div>

      <div className="word-paper-stage">
        {redHeaderLayout ? (
          <div className="word-paper-sheet is-red-header" aria-label="红头文件所见即所得 A4 编辑纸面">
            {/* 1. 文头（红头大字） */}
            <header className="official-masthead">
              {redHeaderLayout.onHeaderOrgNameChange ? (
                <input
                  type="text"
                  className="word-paper-inline-input official-masthead-title"
                  aria-label="红头文件文头机关（纸面实时编辑）"
                  value={redHeaderLayout.headerOrgName}
                  onChange={(e) => redHeaderLayout.onHeaderOrgNameChange?.(e.target.value)}
                  placeholder="企业文件"
                />
              ) : (
                <div className="official-masthead-title">
                  {redHeaderLayout.headerOrgName || "企业文件"}
                </div>
              )}
              {/* 2. 上粗下细双红线 */}
              <div className="official-double-rule" aria-hidden="true" />
            </header>

            {/* 3. 发文字号：居右空一字 */}
            <div className="official-doc-number">
              {redHeaderLayout.onDocNumberChange ? (
                <input
                  type="text"
                  className="word-paper-inline-input is-docno"
                  aria-label="正式发文字号（纸面实时编辑）"
                  value={redHeaderLayout.docNumber}
                  onChange={(e) => redHeaderLayout.onDocNumberChange?.(e.target.value)}
                  placeholder="集团发〔2026〕103号（点击直接填写文号）"
                />
              ) : (
                <span className={redHeaderLayout.docNumber ? "" : "word-paper-muted-hint"}>
                  {redHeaderLayout.docNumber || "发文字号（待 OA 管理员核定）"}
                </span>
              )}
            </div>

            {/* 4. 公文标题：二号小标宋居中（支持多行自动换行不裁切） */}
            <div className="official-doc-title-wrap">
              {redHeaderLayout.onTitleChange ? (
                <textarea
                  rows={redHeaderLayout.title.length > 18 ? 2 : 1}
                  className="word-paper-inline-input official-doc-title is-multiline"
                  aria-label="公文标题（纸面实时编辑）"
                  value={redHeaderLayout.title}
                  onChange={(e) =>
                    redHeaderLayout.onTitleChange?.(e.target.value.replace(/\r?\n/g, ""))
                  }
                  placeholder="点击直接输入红头文件标题，例如：关于 2027 年元旦节放假的通知"
                />
              ) : (
                <div className="official-doc-title">
                  {redHeaderLayout.title || (
                    <span className="word-paper-muted-hint">请填写公文标题</span>
                  )}
                </div>
              )}
            </div>

            {/* 5. 主送机关：顶格 + 全角冒号 */}
            <div className="official-recipient-wrap">
              {redHeaderLayout.onRecipientOrgChange ? (
                <input
                  type="text"
                  className="word-paper-inline-input official-recipient"
                  aria-label="主送机关（纸面实时编辑）"
                  value={redHeaderLayout.recipientOrg}
                  onChange={(e) => redHeaderLayout.onRecipientOrgChange?.(e.target.value)}
                  placeholder="主送机关（选填，例如：各事业部、各部门：）"
                />
              ) : redHeaderLayout.recipientOrg.trim() ? (
                <p className="official-recipient">
                  {formatRecipientPreview(redHeaderLayout.recipientOrg)}
                </p>
              ) : null}
            </div>

            {/* 6. 正文编辑画布：三号仿宋首行缩进两字，与最终发布逐像素一致 */}
            <div className="word-paper-body-editor">
              {isEmpty ? (
                <div className="word-editor-placeholder is-official">{placeholder}</div>
              ) : null}
              <EditorContent editor={editor} />
            </div>

            {/* 7. 落款：成文日期居右空四字，发文机关署名居中于其上（支持骑年盖月实时电子印章） */}
            <div className="official-signature-wrap">
              <div className="official-signature-inner">
                {redHeaderLayout.sealSnapshot ? (
                  <div className="official-seal-overlay" aria-hidden="true">
                    <SealStampSvg seal={redHeaderLayout.sealSnapshot} size={156} />
                  </div>
                ) : null}
                {redHeaderLayout.onSignOrgNameChange ? (
                  <input
                    type="text"
                    className="word-paper-inline-input official-sign-org"
                    aria-label="落款发文机关署名（纸面实时编辑）"
                    value={redHeaderLayout.signOrgName}
                    onChange={(e) => redHeaderLayout.onSignOrgNameChange?.(e.target.value)}
                    placeholder="发文机关署名"
                  />
                ) : (
                  <div className="official-sign-org">{redHeaderLayout.signOrgName}</div>
                )}
                {redHeaderLayout.onIssueDateChange ? (
                  <input
                    type="text"
                    className="word-paper-inline-input official-sign-date"
                    aria-label="成文日期（纸面实时编辑）"
                    value={redHeaderLayout.issueDate}
                    onChange={(e) => redHeaderLayout.onIssueDateChange?.(e.target.value)}
                    placeholder="2026年12月27日"
                  />
                ) : (
                  <div className="official-sign-date">{redHeaderLayout.issueDate}</div>
                )}
              </div>
            </div>

            {/* 8. 版记双横线与页码 */}
            <footer className="official-colophon">
              <div className="official-colophon-row">
                {redHeaderLayout.onPrintOrgNameChange ? (
                  <input
                    type="text"
                    className="word-paper-inline-input is-colophon-org"
                    aria-label="版记印发机关（纸面实时编辑）"
                    value={redHeaderLayout.printOrgName}
                    onChange={(e) => redHeaderLayout.onPrintOrgNameChange?.(e.target.value)}
                    placeholder="印发机关"
                  />
                ) : (
                  <span>{redHeaderLayout.printOrgName}</span>
                )}
                <span className="official-colophon-date">
                  {(redHeaderLayout.issueDate || "2026年12月27日").replace(/印发$/, "")}印发
                </span>
              </div>
              <div className="official-page-number">— 1 —</div>
            </footer>
          </div>
        ) : (
          <div className="word-paper-sheet">
            {isEmpty ? <div className="word-editor-placeholder">{placeholder}</div> : null}
            <EditorContent editor={editor} />
          </div>
        )}
      </div>

      <div className="word-editor-footer">
        <span>
          {redHeaderLayout
            ? "红头文件所见即所得模式：纸面上展示即最终发布与打印版式（可直接点击纸面文头、文号、标题、正文与落款实时修改）"
            : "所见即所得公文排版（默认三号仿宋，支持加粗、红字、首行缩进两字与 Word 表格）"}
        </span>
        <span>{redHeaderLayout ? "GB/T 9704 实时套红预览已开启" : "选中「红头文件」栏目可开启实时套红纸面"}</span>
      </div>
    </div>
  );
}
