import { useEffect, useRef, useState } from 'react';
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type NodeViewProps } from '@tiptap/react';
import { Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import { Link } from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import katex from 'katex';
import PanelHeader from './components/PanelHeader';

type Props = { id: string; html: string; readOnly: boolean; onChange: (html: string) => void };

function FormulaNodeView({ node, editor, updateAttributes }: NodeViewProps) {
  const latex = String(node.attrs.latex ?? '');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(latex);
  const inputRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  useEffect(() => {
    if (!editing) setDraft(latex);
  }, [latex, editing]);

  function beginEdit(event?: { preventDefault: () => void; stopPropagation: () => void }) {
    if (!editor.isEditable) return;
    event?.preventDefault();
    event?.stopPropagation();
    doneRef.current = false;
    setDraft(latex);
    setEditing(true);
  }

  function commit() {
    if (doneRef.current) return;
    doneRef.current = true;
    const next = draft.trim();
    setEditing(false);
    if (next && next !== latex) updateAttributes({ latex: next });
  }

  function cancel(event?: { preventDefault: () => void; stopPropagation: () => void }) {
    event?.preventDefault();
    event?.stopPropagation();
    doneRef.current = true;
    setEditing(false);
  }

  if (editing) {
    return (
      <NodeViewWrapper as="span" className="rich-formula rich-formula-editing" contentEditable={false} data-formula-key={String(node.attrs.formulaKey ?? '')} data-latex={latex}>
        <input
          ref={inputRef}
          className="rich-formula-input"
          value={draft}
          size={Math.max(10, Math.min(60, draft.length + 2))}
          spellCheck={false}
          aria-label="编辑公式 LaTeX"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            event.stopPropagation();
            // 组合输入时 Enter 用于上屏、Esc 用于取消候选，不能提交或退出编辑
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') { event.preventDefault(); commit(); }
            else if (event.key === 'Escape') cancel(event);
          }}
          onMouseDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
        />
      </NodeViewWrapper>
    );
  }

  let html = '';
  try {
    html = katex.renderToString(latex || '\\square', { throwOnError: false, displayMode: false });
  } catch {
    html = '';
  }
  return (
    <NodeViewWrapper
      as="span"
      className="rich-formula"
      data-formula-key={String(node.attrs.formulaKey ?? '')}
      data-latex={latex}
      title={editor.isEditable ? '双击编辑公式' : undefined}
      onDoubleClick={beginEdit}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Word 原生公式在富文本里的原子节点：显示 KaTeX，序列化时保留 LaTeX 与原始 OMML 键。 */
const DocFormula = Node.create({
  name: 'docFormula',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      formulaKey: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-formula-key') ?? '',
        renderHTML: (attributes: Record<string, unknown>) => ({ 'data-formula-key': attributes.formulaKey })
      },
      latex: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-latex') ?? element.textContent ?? '',
        renderHTML: (attributes: Record<string, unknown>) => ({ 'data-latex': attributes.latex })
      }
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-formula-key]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'rich-formula' }), String(node.attrs.latex ?? '')];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FormulaNodeView);
  }
});

const EXTENSIONS = [
  StarterKit.configure({ link: false }),
  DocFormula,
  TableKit.configure({ table: { resizable: true } }),
  Link.configure({ openOnClick: false, protocols: ['http', 'https', 'mailto'] }),
  Image.configure({ allowBase64: true })
];

function commandButton(editor: ReturnType<typeof useEditor>, label: string, run: () => void, active = false, readOnly = false, toggle = true) {
  // 撤销/重做不是开关按钮，不应带 aria-pressed；格式按钮则要暴露当前是否生效
  return <button type="button" className={active ? 'active' : ''} aria-pressed={toggle ? active : undefined} disabled={!editor || readOnly} onClick={run}>{label}</button>;
}

export default function RichDocumentEditor({ id, html, readOnly, onChange }: Props) {
  const editor = useEditor({
    extensions: EXTENSIONS,
    content: html,
    onUpdate: ({ editor: current }) => onChange(current.getHTML())
  }, [id]);

  useEffect(() => { editor?.setEditable(!readOnly); }, [editor, readOnly]);

  return (
    <section className="document-editor-column" aria-label="Word 文档编辑区">
      <PanelHeader variant="document" title="富文本编辑" meta="常用段落、标题、列表、表格、图片与 Word 公式" />
      <div className="rich-editor-toolbar">
        {commandButton(editor, '粗体', () => editor?.chain().focus().toggleBold().run(), editor?.isActive('bold'), readOnly)}
        {commandButton(editor, '斜体', () => editor?.chain().focus().toggleItalic().run(), editor?.isActive('italic'), readOnly)}
        {commandButton(editor, '标题', () => editor?.chain().focus().toggleHeading({ level: 1 }).run(), editor?.isActive('heading'), readOnly)}
        {commandButton(editor, '项目符号', () => editor?.chain().focus().toggleBulletList().run(), editor?.isActive('bulletList'), readOnly)}
        {commandButton(editor, '编号', () => editor?.chain().focus().toggleOrderedList().run(), editor?.isActive('orderedList'), readOnly)}
        {commandButton(editor, '撤销', () => editor?.chain().focus().undo().run(), false, readOnly, false)}
        {commandButton(editor, '重做', () => editor?.chain().focus().redo().run(), false, readOnly, false)}
      </div>
      <EditorContent editor={editor} className="rich-editor-content" />
    </section>
  );
}
