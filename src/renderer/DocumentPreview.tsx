import { useDeferredValue, useMemo } from 'react';
import { renderSourcePreview } from '../domain/markdownPreview';
import PanelHeader from './components/PanelHeader';

type Props = { format: string; source: string };

const PREVIEW_HINTS: Record<string, string> = {
  latex: '实时预览支持常见章节标题与数学环境；完整 LaTeX 宏包排版请使用 TeX 编译器。',
  rtf: 'RTF 以纯文本形式预览，保存仍保留 RTF 源文件结构。',
  'structured-text': '科研标记和脚本文件以安全文本方式预览。'
};

export default function DocumentPreview({ format, source }: Props) {
  // 大文档预览包含 Markdown 解析与 KaTeX 渲染：让输入优先，预览在空闲时追平。
  const deferredSource = useDeferredValue(source);
  const html = useMemo(() => renderSourcePreview(format, deferredSource), [format, deferredSource]);
  return (
    <section className="document-preview-column" aria-label="文档实时预览">
      <PanelHeader variant="document" title="实时预览" meta={format.toUpperCase()} />
      {PREVIEW_HINTS[format] && <div className="document-preview-hint">{PREVIEW_HINTS[format]}</div>}
      <article className="document-preview-content" dangerouslySetInnerHTML={{ __html: html }} />
    </section>
  );
}
