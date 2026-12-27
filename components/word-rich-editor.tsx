"use client";

import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { EditorContent, Extension, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useState } from "react";
import { richTextToRenderableHtml } from "@/lib/rich-text";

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

type WordRichEditorProps = {
  name: string;
  defaultValue?: string;
  placeholder?: string;
  label?: string;
  required?: boolean;
  onChangeHtml?: (html: string) => void;
};

export function WordRichEditor({
  name,
  defaultValue = "",
  placeholder = "在此撰写正式公文正文，支持所见即所得 Word 排版、字体字号、首行缩进与表格编辑…",
  label = "公文正文",
  required = false,
  onChangeHtml,
}: WordRichEditorProps) {
  const initialHtml = defaultValue ? richTextToRenderableHtml(defaultValue) : "<p></p>";
  const [htmlValue, setHtmlValue] = useState<string>(initialHtml);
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
        class: "word-editor-prose",
        "aria-label": label,
      },
    },
    onUpdate: ({ editor: current }) => {
      const nextHtml = current.getHTML();
      const plain = current.getText().trim();
      setHtmlValue(plain ? nextHtml : "");
      setIsEmpty(!plain);
      onChangeHtml?.(plain ? nextHtml : "");
    },
  });

  useEffect(() => {
    if (!editor) return;
    const plain = editor.getText().trim();
    setIsEmpty(!plain);
    setHtmlValue(plain ? editor.getHTML() : "");
  }, [editor]);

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
      {/* 隐藏域无缝对接服务端 FormData；保留 required 语义时由服务端 + 前端双重兜底 */}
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
        <div className="word-paper-sheet">
          {isEmpty ? <div className="word-editor-placeholder">{placeholder}</div> : null}
          <EditorContent editor={editor} />
        </div>
      </div>

      <div className="word-editor-footer">
        <span>所见即所得公文排版（默认三号仿宋，支持加粗、红字、首行缩进两字与 Word 表格）</span>
        <span>发布为红头文件时将自动按 GB/T 9704 套红版式输出</span>
      </div>
    </div>
  );
}
