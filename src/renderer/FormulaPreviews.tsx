/**
 * 公式预览展示组件。
 *
 * 这两个组件此前内联在 App.tsx 顶部，但它们只依赖 props、不触碰 App 的任何状态，
 * 属于天然的独立单元。抽出后模板网格与模板抽屉都可直接复用。
 */

import { useMemo, useRef } from 'react';
import { renderLatex } from '../domain/mathPreview';
import { useFitScale } from './useFitScale';

/** 模板卡片预览：结果只计算一次，避免同一公式重复执行 KaTeX 渲染。 */
export function TemplateCardPreview({ latex, macros, fallback }: { latex: string; macros: Record<string, string>; fallback: string }) {
  const html = useMemo(() => {
    const result = renderLatex(latex, 'block', macros);
    return result.ok ? result.html : '';
  }, [latex, macros]);
  if (!html) return <>{fallback}</>;
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

/** 按容器宽度自适应缩放的公式预览，用于模板网格卡片。 */
export function FitMathPreview({ latex, macros }: { latex: string; macros: Record<string, string> }) {
  const frameRef = useRef<HTMLSpanElement>(null);
  const contentRef = useRef<HTMLSpanElement>(null);
  // 模板网格里每张卡片都会挂这个组件；不 memo 会让每次 App 重渲染都重跑一遍 KaTeX
  const rendered = useMemo(() => renderLatex(latex, 'block', macros), [latex, macros]);
  const { scale } = useFitScale(frameRef, contentRef, [latex]);

  if (!rendered.ok) return <span className="math-template-preview-error">{latex}</span>;
  return <span ref={frameRef} className="fit-math-frame"><span ref={contentRef} className="fit-math-content" style={{ transform: `scale(${scale})` }} dangerouslySetInnerHTML={{ __html: rendered.html }} /></span>;
}