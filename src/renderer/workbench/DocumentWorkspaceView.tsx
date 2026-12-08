import { lazy, Suspense } from 'react';
import { Spinner } from '@fluentui/react-components';
import type { LayoutMode } from '../workbenchOptions';
import type { SplitOrientation } from '../useWorkbenchPreferences';
import type { useDocumentWorkspace } from '../useDocumentWorkspace';
import SourceDocumentEditor from '../SourceDocumentEditor';
import DocumentPreview from '../DocumentPreview';
import RichDocumentPreview from '../RichDocumentPreview';
import ReadonlyDocumentPreview from '../ReadonlyDocumentPreview';
import EmptyState from '../components/EmptyState';

const RichDocumentEditor = lazy(() => import('../RichDocumentEditor'));
const PdfDocumentEditor = lazy(() => import('../PdfDocumentEditor'));

type Workspace = ReturnType<typeof useDocumentWorkspace>;

type Props = {
  session: Workspace['session'];
  actions: Workspace;
  layoutMode: LayoutMode;
  splitOrientation: SplitOrientation;
  onBeginResize: (target: 'editor' | 'height', options?: { sidebarVisible?: boolean }) => void;
};

/**
 * 整文档工作区的内容区：只负责把会话映射到主窗口的 editor-panel / preview-panel，
 * 标题栏、命令区与状态栏都由 App 的统一骨架提供。
 */
export default function DocumentWorkspaceView({ session, actions, layoutMode, splitOrientation, onBeginResize }: Props) {
  if (!session) {
    return (
      <section className="document-full-panel">
        <EmptyState
          icon="文"
          title="在工作台中编辑整份文档"
          description="支持 Markdown、文本、LaTeX、Word、ODT、PDF 和更多可查看格式。"
          action={<button onClick={() => { void actions.openDocument(); }}>打开文档</button>}
        />
      </section>
    );
  }

  if (session.mode === 'source' || session.mode === 'rich-text') {
    return (
      <>
        <section className="editor-panel">
          {session.mode === 'source'
            ? <SourceDocumentEditor value={session.text} format={session.format} readOnly={actions.busy} onChange={actions.changeSource} />
            : <Suspense fallback={<div className="loading-state"><Spinner size="small" /><span>正在加载 Word 编辑器…</span></div>}><RichDocumentEditor key={session.id} id={session.id} html={session.html} readOnly={actions.busy} onChange={actions.changeRichHtml} /></Suspense>}
        </section>
        <section className="preview-panel">
          {session.mode === 'source'
            ? <DocumentPreview format={session.format} source={session.text} />
            : <RichDocumentPreview html={session.html} />}
        </section>
        {layoutMode === 'split' && splitOrientation === 'vertical' && <div className="workspace-splitter splitter-horizontal" onPointerDown={() => onBeginResize('height')} role="separator" aria-label="调整编辑区高度" />}
        {layoutMode === 'split' && <div className="workspace-splitter splitter-editor sidebar-hidden" onPointerDown={() => onBeginResize('editor', { sidebarVisible: false })} role="separator" aria-label="调整编辑区和预览区宽度" />}
      </>
    );
  }

  if (session.mode === 'pdf-annotation') {
    return (
      <section className="document-full-panel">
        <Suspense fallback={<div className="loading-state"><Spinner size="small" /><span>正在加载 PDF 查看器…</span></div>}>
          <PdfDocumentEditor key={session.id} session={session} busy={actions.busy} onAnnotationsChange={actions.changePdfAnnotations} onOcrCopy={() => { void actions.createOcrCopy(); }} />
        </Suspense>
      </section>
    );
  }

  return (
    <section className="document-full-panel">
      <ReadonlyDocumentPreview session={session} />
    </section>
  );
}
