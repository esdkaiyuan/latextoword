/**
 * 公式预览展示组件。
 *
 * 这两个组件此前内联在 App.tsx 顶部，但它们只依赖 props、不触碰 App 的任何状态，
 * 属于天然的独立单元。抽出后模板网格与模板抽屉都可直接复用。
 */

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { renderLatex } from '../domain/mathPreview';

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
  const [scale, setScale] = useState(1);
  // 模板网格里每张卡片都会挂这个组件；不 memo 会让每次 App 重渲染都重跑一遍 KaTeX
  const rendered = useMemo(() => renderLatex(latex, 'block', macros), [latex, macros]);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const content = contentRef.current;
    if (!frame || !content) return;
    const measure = () => {
      const frameWidth = frame.clientWidth;
      const contentWidth = content.scrollWidth;
      if (!frameWidth || !contentWidth) return;
      setScale(Math.max(0.42, Math.min(1, (frameWidth - 8) / contentWidth)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [latex]);

  if (!rendered.ok) return <span className="math-template-preview-error">{latex}</span>;
  return <span ref={frameRef} className="fit-math-frame"><span ref={contentRef} className="fit-math-content" style={{ transform: `scale(${scale})` }} dangerouslySetInnerHTML={{ __html: rendered.html }} /></span>;
}