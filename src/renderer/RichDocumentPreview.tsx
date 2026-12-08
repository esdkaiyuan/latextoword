import { useDeferredValue, useMemo } from 'react';
import { renderRichDocumentPreview } from '../domain/richDocument';
import PanelHeader from './components/PanelHeader';

type Props = { html: string };

export default function RichDocumentPreview({ html }: Props) {
  // 富文本每次输入都会产生新 HTML；延迟预览，避免大文档输入被 KaTeX/净化阻塞。
  const deferredHtml = useDeferredValue(html);
  const rendered = useMemo(() => renderRichDocumentPreview(deferredHtml), [deferredHtml]);
  return (
    <section className="document-preview-column" aria-label="Word 文档预览">
      <PanelHeader variant="document" title="文档预览" meta="转换预览" />
      <article className="document-preview-content" dangerouslySetInnerHTML={{ __html: rendered }} />
    </section>
  );
}
